/** Convert a verified official check into reviewable changes to the three CNY inputs. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { canonical, compileCny, hash } from '../.cache/cny-build/cny/generate.js';
import {
  isZaiStandardQuote,
  adapter as zaiStandardAdapter,
  isZaiStandardDisplayOnlyIdentity,
  ZAI_CURRENT_PRICING_SHAPE,
  ZAI_STANDARD_PRICE_LIST,
  ZAI_STANDARD_CONDITIONS,
  zaiPricingShapeSha256,
} from './official-sources/zai-international-standard.mjs';
import {
  expectedDisplayExamples,
  expectedDisplayFeeTerms,
  expectedDisplayRows,
  expectedPricingSummary,
  hasZaiStandardRecordFields,
} from './pricing-view-check.mjs';

const inputNames = ['official-catalog.json', 'proposed-selection.json', 'unified-policy.json'];
const json = (value) => JSON.stringify(value, null, 2) + '\n';
const read = (file) => JSON.parse(readFileSync(file));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const time = (raw) => {
  assert.match(raw, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/);
  assert.ok(Number.isFinite(Date.parse(raw)), 'Invalid official check time');
  return Date.parse(raw);
};

export function loadPublished(snapshot) {
  const pointer = read(join(snapshot, 'current.json'));
  assert.equal(pointer.schemaVersion, 3);
  assert.match(pointer.releaseId, /^[a-f0-9]{64}$/);
  assert.equal(pointer.fixedBase, 'versions/' + pointer.releaseId + '/');
  const root = join(snapshot, pointer.fixedBase);
  const manifestBytes = readFileSync(join(root, 'manifest.json'));
  assert.equal(sha256(manifestBytes), pointer.manifestSha256);
  const { candidateId, ...manifest } = JSON.parse(manifestBytes);
  assert.equal(candidateId, pointer.releaseId);
  assert.equal(hash(manifest), candidateId);
  assert.equal(manifest.sourceSha, pointer.sourceSha);
  const file = (name) => {
    const bytes = readFileSync(join(root, name));
    assert.equal(sha256(bytes), manifest.files[name].sha256, name);
    return JSON.parse(bytes);
  };
  const version = {
    candidateId,
    sourceSha: manifest.sourceSha,
    coverageSha256: manifest.files['coverage.json'].sha256,
  };
  return {
    root,
    version,
    inputs: manifest.inputs,
    manifestSha256: pointer.manifestSha256,
    selection: file('selection.json'),
    policy: file('policy.json'),
    config: file('api/newapi/ratio_config.json').data,
  };
}

function confirmEvidence(change, responses, attemptedAt) {
  const evidence = change.evidence;
  const response = Object.values(responses).find((response) => response.file === evidence?.file);
  assert.ok(
    response && response.status === 200 && canonical(response) === canonical(evidence),
    'Official evidence is missing from the run: ' + change.id,
  );
  assert.match(evidence.sha256, /^[a-f0-9]{64}$/);
  assert.equal(new URL(evidence.finalUrl).protocol, 'https:');
  assert.ok(time(evidence.obtainedAt) >= time(attemptedAt), 'Official evidence predates the run');
  return {
    url: evidence.finalUrl,
    sha256: evidence.sha256,
    checkedAt: evidence.obtainedAt.slice(0, 10),
  };
}

function modelRecord(change, source, providerAliases) {
  const record = change.candidate?.record;
  const { identity, sourcePrice, sourceUnit, conditions, effectiveAt } = change.observed;
  assert.ok(
    record && /^[a-zA-Z0-9][a-zA-Z0-9:._/-]*$/.test(record.id),
    'Missing reviewable quote record',
  );
  assert.deepEqual(
    [
      providerAliases?.[record.provider] ?? record.provider,
      record.endpoint ?? identity.endpoint,
      record.model,
      record.priceList,
      record.currency,
    ],
    [
      identity.providerId,
      identity.endpoint,
      identity.modelId,
      identity.priceList,
      identity.currency,
    ],
  );
  assert.equal(record.model, change.nativeKey);
  assert.equal(record.unit, sourceUnit);
  assert.deepEqual(record.task ? record.task.tiers : record.cost, sourcePrice);
  assert.deepEqual(record.conditions, conditions);
  assert.equal(record.effectiveAt, effectiveAt);
  for (const [key, value] of Object.entries(source)) assert.equal(record.source[key], value);
  return record;
}

function syncRegionalDisplayReview(policy, record, evidence, readResponse) {
  for (const approval of policy.regionalDisplayPolicy?.officialPrimaries ?? []) {
    if (
      approval.providerId !== record.provider ||
      approval.endpoint !== record.endpoint ||
      approval.priceList !== record.priceList ||
      approval.byModel?.[record.model] !== record.id ||
      !approval.reviewedSourceByModel ||
      !approval.sourcePriceByModel
    )
      continue;
    // The display approval advances only with the same official-check candidate as the quote.
    approval.reviewedSourceByModel[record.model] = structuredClone(record.source);
    approval.sourcePriceByModel[record.model] = structuredClone(record.cost);
    if (isZaiStandardQuote(record.provider, record.model, record.id)) {
      const body = readResponse?.(evidence.file)?.toString('utf8');
      assert.ok(
        body && sha256(body) === record.source.sha256,
        'Missing verified Z.AI price response',
      );
      const shapeSha256 = zaiPricingShapeSha256(Buffer.from(body));
      assert.equal(
        shapeSha256,
        ZAI_CURRENT_PRICING_SHAPE,
        'Unreviewed Z.AI price response structure',
      );
      const responses = {
        ...approval.reviewedPricingResponses,
        [record.source.sha256]: { body, shapeSha256 },
      };
      const used = new Set(
        Object.values(approval.reviewedSourceByModel).map(({ sha256 }) => sha256),
      );
      approval.reviewedPricingResponses = Object.fromEntries(
        Object.entries(responses).filter(([digest]) => used.has(digest)),
      );
    }
  }
}

export function prepareOfficialChanges(published, report, inputs, { readResponse } = {}) {
  assert.equal(report.schemaVersion, 1);
  assert.deepEqual(report.publishedVersion, published.version);
  const { attemptedAt } = report;
  const attempt = time(attemptedAt);
  const { catalog, selection, policy } = structuredClone(inputs);
  assert.equal(policy.asOf, published.policy.asOf);
  assert.deepEqual(policy.lifecycle, published.policy.lifecycle);
  const records = new Map(catalog.records.map((record) => [record.id, record]));
  assert.equal(records.size, catalog.records.length);
  const results = new Map(report.results.map((result) => [result.id, result]));
  assert.equal(results.size, report.results.length);
  const seen = new Set();
  const applied = [];
  const changedKeys = new Set();
  let cutoff = Math.max(time(policy.asOf), attempt);
  for (const change of report.changes) {
    const { id, nativeKey, status, observed } = change;
    assert.ok(!seen.has(id), 'Duplicate official change: ' + id);
    seen.add(id);
    const result = results.get(id);
    assert.ok(
      result &&
        result.status === status &&
        result.nativeKey === nativeKey &&
        result.selected === change.selected &&
        canonical(result.observed) === canonical(observed) &&
        canonical(result.difference) === canonical(change.difference),
      'Official change does not match its result: ' + id,
    );
    if (!['changed', 'withdrawal', 'restoration'].includes(status)) continue;
    const selected = published.selection[nativeKey] === id;
    assert.equal(
      change.selected,
      selected,
      'Official change selection differs from the release: ' + id,
    );
    const existing = records.get(id);
    if (!selected && status !== 'restoration' && (status !== 'changed' || !existing)) continue;
    assert.ok(
      typeof nativeKey === 'string' && nativeKey && !Object.hasOwn(Object.prototype, nativeKey),
    );
    const source = confirmEvidence(change, report.responses, attemptedAt);
    if (observed.effectiveAt)
      assert.ok(time(observed.effectiveAt) <= attempt, 'Official price is not effective');
    const lifecycle = status === 'withdrawal' || status === 'restoration';
    if (lifecycle) {
      const statement = observed[status]?.statement;
      assert.ok(
        typeof statement === 'string' && statement.trim(),
        'Missing formal lifecycle evidence',
      );
      const history = Object.hasOwn(policy.lifecycle, nativeKey) ? policy.lifecycle[nativeKey] : [];
      const prior = history.at(-1);
      assert.ok(
        status === 'restoration'
          ? prior?.state === 'withdrawn' &&
              prior.quoteId === id &&
              !prior.reason &&
              source.sha256 !== prior.evidence.sha256
          : prior?.state !== 'withdrawn',
        'Official lifecycle does not match the reviewed state: ' + id,
      );
      const at = observed.effectiveAt ?? change.evidence.obtainedAt;
      cutoff = Math.max(cutoff, time(at));
      const quoteId = status === 'withdrawal' ? id : change.candidate?.record.id;
      policy.lifecycle[nativeKey] = [
        ...history,
        {
          state: status === 'withdrawal' ? 'withdrawn' : 'restored',
          at,
          quoteId,
          evidence: { ...source, detail: statement },
        },
      ];
    }
    if (status !== 'withdrawal') {
      const record = modelRecord(change, source, policy.providerAliases);
      if (existing)
        assert.equal(record.id, existing.id, 'An existing official price cannot change identity');
      if (!existing && records.has(record.id))
        throw Error('Official quote collides with an existing record: ' + record.id);
      const reviewedRestoration = published.policy.lifecycle[nativeKey]?.at(-1);
      if (
        selected &&
        reviewedRestoration?.state === 'restored' &&
        reviewedRestoration.quoteId === record.id
      ) {
        // Keep the lifecycle evidence when a later price has a new response hash.
        records.set(record.id, { ...record, restorationEvidence: reviewedRestoration.evidence });
      } else {
        records.set(record.id, record);
      }
      syncRegionalDisplayReview(policy, record, change.evidence, readResponse);
      if (selected || status === 'restoration') selection.selection[nativeKey] = record.id;
    }
    if (selected || lifecycle) {
      assert.ok(
        !changedKeys.has(nativeKey),
        'Two changes affect the same selected model: ' + nativeKey,
      );
      changedKeys.add(nativeKey);
      delete policy.upstreamSelection[nativeKey];
      if (status === 'withdrawal') delete selection.selection[nativeKey];
    }
    applied.push(change);
  }
  if (!applied.length) return { plan: { version: published.version, attemptedAt, changes: [] } };
  catalog.records = [...records.values()];
  policy.asOf = new Date(cutoff).toISOString();
  const changes = applied.sort((left, right) => left.id.localeCompare(right.id));
  const digest = hash(
    changes.map(({ id, nativeKey, status, selected, observed, difference }) => ({
      id,
      nativeKey,
      status,
      selected,
      identity: observed.identity,
      ...(status === 'changed'
        ? { difference }
        : {
            effectiveAt: observed.effectiveAt,
            sourcePrice: observed.sourcePrice,
            sourceUnit: observed.sourceUnit,
            conditions: observed.conditions,
          }),
    })),
  );
  return {
    catalog,
    selection,
    policy,
    plan: {
      version: published.version,
      attemptedAt,
      digest,
      changedKeys: [...changedKeys].sort(),
      changes,
    },
  };
}

function zaiApproval(policy) {
  return policy?.regionalDisplayPolicy?.officialPrimaries?.find(
    ({ providerId, priceList }) => providerId === 'zai' && priceList === ZAI_STANDARD_PRICE_LIST,
  );
}

function validateZaiDisplayChanges(published, changes, candidateRoot, manifest) {
  const previousApproval = zaiApproval(published.policy);
  const regional = new Map(changes.filter(
    ({ observed, id, selected, status }) =>
      !selected &&
      status === 'changed' &&
      isZaiStandardQuote(observed.identity.providerId, observed.identity.modelId, id),
  ).map((change) => [change.id, change]));
  const targets = zaiStandardAdapter.targets.filter(({ quoteId, modelId }) =>
    previousApproval?.byModel[modelId] || regional.has(quoteId),
  );
  if (!targets.length) return;
  const file = (name, root = candidateRoot, inventory = manifest) => {
    const bytes = readFileSync(join(root, name));
    assert.deepEqual(
      { bytes: bytes.length, sha256: sha256(bytes) },
      inventory.files[name],
      'File does not match its manifest: ' + name,
    );
    return JSON.parse(bytes);
  };
  // The verified predecessor tells us which approvals were visible before this plan.
  // A planned formal lifecycle change may explicitly hide or restore a native model.
  const prior = previousApproval
    ? file('api/all.json', published.root, read(join(published.root, 'manifest.json'))).zai
    : undefined;
  const lifecycle = new Map(
    changes.filter(({ status }) => status === 'withdrawal' || status === 'restoration')
      .map(({ nativeKey, status }) => [nativeKey, status]),
  );
  const approval = zaiApproval(file('policy.json'));
  const approved = targets.map((target) => {
    const { quoteId, providerId, modelId, endpoint, priceList, currency } = target;
    const change = regional.get(quoteId);
    const cost = change?.candidate.record.cost ?? previousApproval?.sourcePriceByModel[modelId];
    const source = change?.candidate.record.source ?? previousApproval?.reviewedSourceByModel[modelId];
    assert.equal(approval?.byModel[modelId], quoteId, 'Wrong regional quote approval: ' + quoteId);
    assert.deepEqual(approval.sourcePriceByModel[modelId], cost, 'Wrong reviewed display rates: ' + quoteId);
    assert.deepEqual(approval.reviewedSourceByModel[modelId], source, 'Wrong reviewed display evidence: ' + quoteId);
    assert.ok(source && cost, 'Incomplete regional quote approval: ' + quoteId);
    const response = approval.reviewedPricingResponses[source.sha256];
    assert.ok(
      response?.body && sha256(response.body) === source.sha256,
      'Missing reviewed display response: ' + quoteId,
    );
    const record = {
      id: quoteId,
      provider: providerId,
      model: modelId,
      endpoint,
      priceList,
      officialServiceTier: 'standard',
      origin: 'foreign',
      currency,
      unit: 'per_million_tokens',
      required: ['input', 'output', 'cache_read'],
      conditions: ZAI_STANDARD_CONDITIONS,
      cost,
      source,
    };
    const previousPrimary = prior?.models?.[modelId]?.pricing_view?.summary?.quoteId;
    const required = lifecycle.get(modelId) !== 'withdrawal' &&
      Boolean(change || previousPrimary === quoteId || lifecycle.get(modelId) === 'restoration');
    return { target, record, required, plannedExpression: change?.candidate.expression };
  });
  const { expressions, output: compiled } = compileCny({
    upstream: { providers: {} },
    records: approved.map(({ record }) => record),
    selection: {},
  });

  const prefixes = ['api/', 'api/i18n/zh/', 'api/i18n/ja/'];
  const providers = prefixes.flatMap((prefix) => [
    [prefix + 'all.json', file(prefix + 'all.json').zai],
    [prefix + 'providers/zai.json', file(prefix + 'providers/zai.json')],
  ]);
  for (const [index, { target, record, required, plannedExpression }] of approved.entries()) {
    const { quoteId, modelId } = target;
    const expected = {
      quoteId,
      sourcePrice: record.cost,
      originalQuote: record,
      sourceCurrency: record.currency,
      sourceUnit: record.unit,
    };
    const { cnyCost, diagnostic } = compiled.catalog[index];
    assert.equal(diagnostic.status, 'ready', 'Unusable reviewed display tariff: ' + quoteId);
    const expression = expressions.get(quoteId);
    if (plannedExpression !== undefined)
      assert.equal(expression, plannedExpression, 'Wrong planned regional formula: ' + quoteId);
    const recordSha256 = hash(record);
    const rows = expectedDisplayRows(expected);
    const terms = expectedDisplayFeeTerms(record, recordSha256);
    const examples = expectedDisplayExamples(record);
    for (const [name, provider] of providers) {
      const address = name + ': ' + quoteId;
      const view = provider?.models?.[modelId]?.pricing_view;
      const quotes = view?.groups.flatMap(({ quotes }) => quotes).filter((quote) =>
        quote.quoteId === quoteId ||
        quote.originalQuote?.id === quoteId ||
        isZaiStandardDisplayOnlyIdentity(quote),
      ) ?? [];
      if (!required && !quotes.length) continue;
      assert.equal(view?.summary.quoteId, quoteId, 'Missing primary regional quote: ' + address);
      assert.equal(view.selectedQuoteId, null, 'Regional display became formal billing: ' + address);
      assert.equal(quotes.length, 1, 'Expected one regional display quote: ' + address);
      const [quote] = quotes;
      assert.equal(quote.quoteId, quoteId, 'Wrong public regional quote ID: ' + address);
      assert.ok(
        hasZaiStandardRecordFields(quote.originalQuote),
        'Unexpected public regional record fields: ' + address,
      );
      assert.deepEqual(
        quote.originalQuote.conditions,
        ZAI_STANDARD_CONDITIONS,
        'Wrong regional original quote conditions: ' + address,
      );
      assert.equal(quote.conditions, undefined, 'Unexpected alternate regional conditions: ' + address);
      assert.equal(quote.reason, null, 'Unexpected regional price note: ' + address);
      assert.equal(quote.selected, false, address);
      assert.equal(quote.syncable, false, address);
      for (const field of ['providerId', 'modelId', 'priceList', 'endpoint', 'sourceCurrency', 'sourceUnit'])
        assert.equal(quote[field], target[field] ?? expected[field], 'Wrong regional quote ' + field + ': ' + address);
      assert.deepEqual(quote.sourcePrice, record.cost, 'Candidate still displays the old tariff: ' + address);
      assert.deepEqual(quote.cnyCost, cnyCost, 'Wrong regional CNY rates: ' + address);
      assert.deepEqual(
        view.summary,
        expectedPricingSummary(expected, view.status, true),
        'Wrong regional summary: ' + address,
      );
      assert.deepEqual(quote.displayRows, rows, 'Wrong regional amount rows: ' + address);
      assert.deepEqual(quote.displayFeeTerms ?? [], terms, 'Wrong regional fee terms: ' + address);
      assert.deepEqual(quote.displayExamples ?? [], examples, 'Wrong regional examples: ' + address);
      assert.deepEqual(quote.originalQuote, record, 'Wrong regional original quote: ' + address);
      assert.deepEqual(
        quote.source,
        { ...record.source, recordSha256 },
        'Wrong regional public evidence: ' + address,
      );
      assert.equal(quote.billing_expr, expression, 'Wrong regional formula: ' + address);
    }
  }
}

export function validateOfficialBuild(published, plan, candidateRoot) {
  assert.deepEqual(plan.version, published.version);
  const config = read(join(candidateRoot, 'api/newapi/ratio_config.json')).data;
  const selected = read(join(candidateRoot, 'selection.json'));
  const { candidateId, ...manifest } = read(join(candidateRoot, 'manifest.json'));
  assert.equal(hash(manifest), candidateId, 'Invalid candidate manifest identity');
  assert.deepEqual(
    manifest.inputs['previous/manifest.json'],
    published.manifestSha256 ?? sha256(readFileSync(join(published.root, 'manifest.json'))),
  );
  const changed = new Set(plan.changedKeys);
  for (const key of new Set([
    ...Object.keys(config.billing_expr),
    ...Object.keys(published.config.billing_expr),
  ])) {
    if (changed.has(key)) continue;
    assert.equal(config.billing_expr[key], published.config.billing_expr[key], key);
    assert.equal(config.billing_mode[key], published.config.billing_mode[key], key);
    assert.equal(selected[key], published.selection[key], key);
  }
  for (const change of plan.changes) {
    if (!changed.has(change.nativeKey) || (change.status === 'changed' && !change.selected))
      continue;
    const key = change.nativeKey;
    if (change.status === 'withdrawal') {
      assert.ok(!Object.hasOwn(config.billing_expr, key) && !Object.hasOwn(selected, key));
    } else {
      assert.equal(selected[key], change.candidate.record.id);
      assert.equal(config.billing_mode[key], 'tiered_expr');
      assert.ok(config.billing_expr[key]);
    }
  }
  validateZaiDisplayChanges(published, plan.changes, candidateRoot, manifest);
  return candidateId;
}

// Replace changed JSON values while preserving unrelated lines in the review diff.
function reviewJson(original, updated) {
  const before = JSON.parse(original);
  const source = ts.parseJsonText('cny-input.json', original);
  const edits = [];
  const pretty = (value, depth) =>
    JSON.stringify(value, null, 2).replaceAll('\n', '\n' + '  '.repeat(depth));
  function walk(node, oldValue, newValue, depth) {
    if (JSON.stringify(oldValue) === JSON.stringify(newValue)) return;
    if (
      ts.isArrayLiteralExpression(node) &&
      Array.isArray(newValue) &&
      oldValue.length &&
      oldValue.length <= newValue.length
    ) {
      for (let index = 0; index < oldValue.length; index++) {
        walk(node.elements[index], oldValue[index], newValue[index], depth + 1);
      }
      if (oldValue.length < newValue.length) {
        const end = node.elements.at(-1).end;
        const extension = newValue.slice(oldValue.length).map((value) => pretty(value, depth + 1));
        edits.push([
          end,
          end,
          ',\n' + '  '.repeat(depth + 1) + extension.join(',\n' + '  '.repeat(depth + 1)),
        ]);
      }
      return;
    }
    if (
      ts.isObjectLiteralExpression(node) &&
      newValue !== null &&
      typeof newValue === 'object' &&
      JSON.stringify(Object.keys(oldValue)) === JSON.stringify(Object.keys(newValue))
    ) {
      for (const property of node.properties) {
        const key = property.name.text;
        walk(property.initializer, oldValue[key], newValue[key], depth + 1);
      }
      return;
    }
    edits.push([node.getStart(source), node.end, pretty(newValue, depth)]);
  }
  walk(source.statements[0].expression, before, updated, 0);
  const result = edits
    .sort(([a], [b]) => b - a)
    .reduce(
      (content, [start, end, replacement]) =>
        content.slice(0, start) + replacement + content.slice(end),
      original,
    );
  assert.deepEqual(JSON.parse(result), updated);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [operation, snapshot, source, destination] = process.argv.slice(2);
  assert.ok(
    snapshot && source && destination,
    'Pass operation, published snapshot, report or plan, and output',
  );
  const published = loadPublished(snapshot);
  if (operation === 'prepare') {
    const values = inputNames.map((name) => {
      const bytes = readFileSync(join('data/cny', name));
      const field = {
        'official-catalog.json': 'official-catalog',
        'proposed-selection.json': 'official-selection',
        'unified-policy.json': 'unified-policy',
      }[name];
      assert.equal(
        sha256(bytes),
        published.inputs[field],
        'Source changed since public release: ' + name,
      );
      return bytes.toString('utf8');
    });
    const [catalog, selection, policy] = values.map((value) => JSON.parse(value));
    const report = read(source);
    const readResponse = (file) => readFileSync(join(dirname(source), file));
    for (const [id, response] of Object.entries(report.responses)) {
      assert.match(id, /^[a-z0-9][a-z0-9-]*$/);
      assert.equal(response.file, 'responses/' + id + '.body');
      assert.equal(
        sha256(readResponse(response.file)),
        response.sha256,
        'Official response hash mismatch: ' + id,
      );
    }
    const proposal = prepareOfficialChanges(
      published,
      report,
      { catalog, selection, policy },
      { readResponse },
    );
    mkdirSync(destination);
    writeFileSync(join(destination, 'plan.json'), json(proposal.plan));
    if (proposal.plan.changes.length) {
      [proposal.catalog, proposal.selection, proposal.policy].forEach((value, index) =>
        writeFileSync(join(destination, inputNames[index]), reviewJson(values[index], value)),
      );
    }
    console.log(
      JSON.stringify({ changes: proposal.plan.changes.length, digest: proposal.plan.digest }),
    );
  } else if (operation === 'validate') {
    console.log(validateOfficialBuild(published, read(source), destination));
  } else {
    throw Error('Unknown official candidate operation: ' + operation);
  }
}
