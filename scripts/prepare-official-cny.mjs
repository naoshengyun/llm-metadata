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

function officialLifecycleEvent(change, source) {
  return {
    state: change.status === 'withdrawal' ? 'withdrawn' : 'restored',
    at: change.observed.effectiveAt ?? change.evidence.obtainedAt,
    quoteId: change.status === 'withdrawal' ? change.id : change.candidate.record.id,
    evidence: { ...source, detail: change.observed[change.status].statement },
  };
}

function withRestorationEvidence(record, previousPolicy, selected, nativeKey) {
  const event = previousPolicy.lifecycle[nativeKey]?.at(-1);
  return selected && event?.state === 'restored' && event.quoteId === record.id
    ? { ...record, restorationEvidence: event.evidence }
    : record;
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
      policy.lifecycle[nativeKey] = [...history, officialLifecycleEvent(change, source)];
    }
    if (status !== 'withdrawal') {
      const record = modelRecord(change, source, policy.providerAliases);
      if (existing)
        assert.equal(record.id, existing.id, 'An existing official price cannot change identity');
      if (!existing && records.has(record.id))
        throw Error('Official quote collides with an existing record: ' + record.id);
      records.set(record.id, withRestorationEvidence(record, published.policy, selected, nativeKey));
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

function readCandidateFile(root, manifest, name) {
  const bytes = readFileSync(join(root, name));
  assert.deepEqual(
    { bytes: bytes.length, sha256: sha256(bytes) },
    manifest.files[name],
    'File does not match its manifest: ' + name,
  );
  return JSON.parse(bytes);
}

function zaiApproval(policy) {
  return policy?.regionalDisplayPolicy?.officialPrimaries?.find(
    ({ providerId, priceList }) => providerId === 'zai' && priceList === ZAI_STANDARD_PRICE_LIST,
  );
}

function formalPublications(published, changes, previousCoverage, config, selection) {
  const formerRows = new Map(previousCoverage.models.filter(({ syncable }) => syncable)
    .map((row) => [row.nativeKey, row]));
  const formerQuotes = new Map(previousCoverage.quotes.map((quote) => [quote.quoteId, quote]));
  const updates = new Map(changes.filter(({ selected, status }) => selected || status === 'restoration')
    .map((change) => [change.nativeKey, change]));
  return new Map(Object.entries(config.billing_expr).map(([modelId, expression]) => {
    const change = updates.get(modelId);
    const former = formerRows.get(modelId);
    let providerId;
    let unit;
    if (change) {
      providerId = change.observed.identity.providerId;
      const { record } = change.candidate;
      unit = record.kind === 'task' ? 'task' : record.cost?.per_image !== undefined ? 'image' : 'token';
    } else {
      assert.ok(former && former.selectedQuoteId === published.selection[modelId],
        'Missing verified publication owner: ' + modelId);
      providerId = former.providerId;
      const quote = formerQuotes.get(former.selectedQuoteId) ?? former.upstreamPrice;
      unit = quote.unit;
    }
    return [modelId, { providerId, unit, expression, quoteId: selection[modelId] }];
  }));
}

function validatePublications(name, providers, expected, providerOnly) {
  const seen = new Set();
  for (const [providerId, provider] of Object.entries(providers)) {
    for (const [modelId, model] of Object.entries(provider.models)) {
      const publication = expected.get(modelId);
      const owner = publication?.providerId === providerId ? publication : undefined;
      const address = name + ': ' + providerId + '/' + modelId;
      assert.equal(model.cost?.publication_expr, owner?.expression, 'Wrong provider copy expression: ' + address);
      assert.equal(model.cost?.publication_unit, owner?.unit, 'Wrong provider copy unit: ' + address);
      assert.equal(model.cnyPrice?.expr, owner?.expression, 'Wrong public billing expression: ' + address);
      assert.equal(model.cnyPrice?.exported ?? false, Boolean(owner), 'Wrong public export flag: ' + address);
      assert.equal(model.cnyPrice?.selectedQuoteId ?? null, owner?.quoteId ?? null, 'Wrong public billing owner: ' + address);
      assert.equal(model.pricing_view?.selectedQuoteId ?? null, owner?.quoteId ?? null, 'Wrong public selected quote: ' + address);
      if (owner) seen.add(modelId);
    }
  }
  for (const [modelId, publication] of expected) {
    if (providerOnly && publication.providerId !== providerOnly) continue;
    assert.ok(seen.has(modelId), 'Missing public billing owner: ' + name + ': ' + modelId);
  }
}

const visibleQuotes = (model) => model?.pricing_view?.groups.flatMap(({ quotes }) => quotes) ?? [];

function standardQuoteOwner(quote, knownQuotes) {
  for (const id of [quote.quoteId, quote.originalQuote?.id, quote.sourceRecordId?.replace(/^official-record:/, '')]) {
    const registered = knownQuotes.get(id);
    if (registered) return registered;
  }
  if (isZaiStandardDisplayOnlyIdentity(quote)) return knownQuotes.get(quote.modelId);
  const record = quote.originalQuote;
  if (record && isZaiStandardDisplayOnlyIdentity({
    providerId: record.provider,
    modelId: record.model,
    endpoint: record.endpoint,
    priceList: record.priceList,
  }, record.source)) return knownQuotes.get(record.model);
}

function validatePublicQuoteOwners(name, providers, knownQuotes, priorZai, changes) {
  const plannedZai = new Map(changes.filter(({ candidate, observed }) =>
    candidate?.record && observed.identity.providerId === 'zai',
  ).map(({ candidate }) => [candidate.record.id, candidate.record.model]));
  for (const [providerId, provider] of Object.entries(providers)) {
    for (const [modelId, model] of Object.entries(provider.models)) {
      const formerQuotes = providerId === 'zai'
        ? new Map(visibleQuotes(priorZai?.models[modelId]).map((quote) => [quote.quoteId, quote]))
        : undefined;
      const seen = new Set();
      for (const quote of visibleQuotes(model)) {
        const owner = standardQuoteOwner(quote, knownQuotes);
        const address = name + ': ' + providerId + '/' + modelId + '/' + quote.quoteId;
        if (owner) {
          assert.ok(
            providerId === owner.providerId && modelId === owner.modelId,
            'Misplaced Z.AI regional quote: ' + address,
          );
        } else if (formerQuotes && plannedZai.get(quote.quoteId) !== modelId) {
          const former = formerQuotes.get(quote.quoteId);
          assert.ok(former, 'Unexpected public Z.AI quote: ' + address);
          const withdrawal = changes.find((change) => change.id === quote.quoteId &&
            change.status === 'withdrawal' && change.nativeKey === modelId &&
            change.observed.identity.providerId === providerId);
          if (withdrawal) {
            const { billing_expr, unit, ...retained } = former;
            const source = {
              url: withdrawal.evidence.finalUrl,
              sha256: withdrawal.evidence.sha256,
              checkedAt: withdrawal.evidence.obtainedAt.slice(0, 10),
            };
            assert.deepEqual(quote, {
              ...retained,
              lifecycle: officialLifecycleEvent(withdrawal, source),
              status: 'withdrawn', reason: 'official-price-withdrawn',
              selected: false, syncable: false,
            }, 'Wrong public withdrawn Z.AI quote: ' + address);
          } else {
            assert.deepEqual(quote, former, 'Unreviewed change to a public Z.AI quote: ' + address);
          }
        }
        if (formerQuotes || owner) {
          assert.ok(!seen.has(quote.quoteId), 'Duplicate public Z.AI quote: ' + address);
          assert.equal(quote.providerId, providerId, 'Wrong public quote provider: ' + address);
          assert.equal(quote.modelId, modelId, 'Wrong public quote model: ' + address);
          seen.add(quote.quoteId);
        }
      }
    }
  }
}

function validateZaiDisplayChanges(published, changes, candidateRoot, manifest, config, selection) {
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
  const file = (name) => readCandidateFile(candidateRoot, manifest, name);
  // The verified predecessor tells us which approvals were visible before this plan.
  // A planned formal lifecycle change may explicitly hide or restore a native model.
  const previousManifest = read(join(published.root, 'manifest.json'));
  const prior = readCandidateFile(published.root, previousManifest, 'api/all.json').zai;
  const previousCoverage = readCandidateFile(published.root, previousManifest, 'coverage.json');
  const publications = formalPublications(published, changes, previousCoverage, config, selection);
  const knownQuotes = new Map(zaiStandardAdapter.targets.flatMap((target) => [
    [target.quoteId, target],
    [target.modelId, target],
  ]));
  const lifecycle = new Map(
    changes.filter(({ status }) => status === 'withdrawal' || status === 'restoration')
      .map(({ nativeKey, status }) => [nativeKey, status]),
  );
  const candidatePolicy = file('policy.json');
  const approval = zaiApproval(candidatePolicy);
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
    const publication = publications.get(modelId);
    const formalPrimary = publication?.providerId === providerId ? publication.quoteId : null;
    const required = !formalPrimary && lifecycle.get(modelId) !== 'withdrawal' &&
      Boolean(change || previousPrimary === quoteId || lifecycle.get(modelId) === 'restoration');
    return { target, record, formalPrimary, required, plannedExpression: change?.candidate.expression };
  });
  const { expressions, output: compiled } = compileCny({
    upstream: { providers: {} },
    records: approved.map(({ record }) => record),
    selection: {},
  });

  const prefixes = ['api/', 'api/i18n/zh/', 'api/i18n/ja/'];
  const providers = prefixes.flatMap((prefix) => {
    const catalogName = prefix + 'all.json';
    const supplierName = prefix + 'providers/zai.json';
    const catalog = file(catalogName);
    const supplier = file(supplierName);
    validatePublications(catalogName, catalog, publications);
    validatePublications(supplierName, { zai: supplier }, publications, 'zai');
    validatePublicQuoteOwners(catalogName, catalog, knownQuotes, prior, changes);
    validatePublicQuoteOwners(supplierName, { zai: supplier }, knownQuotes, prior, changes);
    return [[catalogName, catalog.zai], [supplierName, supplier]];
  });
  for (const [index, { target, record, formalPrimary, required, plannedExpression }] of approved.entries()) {
    const { quoteId, modelId } = target;
    const event = candidatePolicy.lifecycle[modelId]?.at(-1);
    const withdrawn = event?.state === 'withdrawn';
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
      const model = provider?.models?.[modelId];
      const view = model?.pricing_view;
      const quotes = visibleQuotes(model).filter((quote) => standardQuoteOwner(quote, knownQuotes));
      if (formalPrimary) {
        assert.equal(view?.summary.quoteId, formalPrimary, 'Missing formal primary quote: ' + address);
        const primary = visibleQuotes(model).filter((quote) => quote.quoteId === formalPrimary);
        assert.equal(primary.length, 1, 'Missing formal primary entry: ' + address);
        const previousPrimary = visibleQuotes(prior?.models?.[modelId])
          .find((quote) => quote.quoteId === formalPrimary);
        const planned = changes.find((change) => (change.selected || change.status === 'restoration') &&
          change.nativeKey === modelId && change.candidate?.record?.id === formalPrimary);
        assert.ok(previousPrimary || planned, 'Missing verified formal primary: ' + address);
        let expectedPrimary = previousPrimary;
        if (planned) {
          const record = withRestorationEvidence(
            planned.candidate.record, published.policy, planned.selected, modelId,
          );
          // Upstream association remains in the public record. Price compilation, as in
          // officialRows and the checker, uses only the independently verified tariff.
          const { upstreamKey, ...compileRecord } = record;
          const { output: { catalog: [normalized] } } = compileCny({
            upstream: { providers: {} },
            records: [compileRecord],
            selection: { [modelId]: record.id },
          });
          expectedPrimary = {
            quoteId: formalPrimary,
            providerId: record.provider,
            sourceProviderId: record.provider,
            sourceRecordId: 'official-record:' + formalPrimary,
            modelId,
            nativeKey: modelId,
            endpoint: record.endpoint,
            priceList: record.priceList,
            originalQuote: record,
            sourceCurrency: record.currency,
            sourceUnit: record.unit,
            sourcePrice: record.cost,
            cnyCost: normalized.cnyCost,
            unit: publications.get(modelId).unit,
            outputKind: 'model',
            status: 'ready',
            reason: null,
            ...(planned.status === 'restoration'
              ? { lifecycle: officialLifecycleEvent(planned, record.source) }
              : previousPrimary?.lifecycle && { lifecycle: previousPrimary.lifecycle }),
            selected: true,
            syncable: true,
            billing_expr: planned.candidate.expression,
            source: { ...record.source, recordSha256: hash(record) },
            displayRows: expectedDisplayRows({
              quoteId: formalPrimary, originalQuote: record,
              sourceCurrency: record.currency, sourceUnit: record.unit,
            }),
            ...(expectedDisplayFeeTerms(record, hash(record)).length && {
              displayFeeTerms: expectedDisplayFeeTerms(record, hash(record)),
            }),
            ...(expectedDisplayExamples(record).length && {
              displayExamples: expectedDisplayExamples(record),
            }),
          };
        }
        assert.deepEqual(primary[0], expectedPrimary, 'Wrong formal primary entry: ' + address);
        assert.deepEqual(view.summary, expectedPricingSummary(expectedPrimary, view.status, false),
          'Wrong formal primary summary: ' + address);
        assert.equal(primary[0].selected, true, 'Formal primary is not selected: ' + address);
        assert.equal(primary[0].syncable, true, 'Formal primary is not syncable: ' + address);
        assert.deepEqual(model.cost, {
          ...expectedPrimary.cnyCost,
          publication_expr: publications.get(modelId).expression,
          publication_unit: publications.get(modelId).unit,
        }, 'Wrong formal model cost: ' + address);
      } else {
        if (!required && !quotes.length) continue;
        if (withdrawn) {
          assert.deepEqual(view.summary, expectedPricingSummary(null, view.status, true),
            'Wrong withdrawn regional summary: ' + address);
        } else {
          assert.equal(view?.summary.quoteId, quoteId, 'Missing primary regional quote: ' + address);
        }
        assert.equal(view.selectedQuoteId, null, 'Regional display became formal billing: ' + address);
      }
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
      const { sourcePrice, cnyCost: actualCnyCost, displayRows, displayFeeTerms, displayExamples,
        originalQuote, source, billing_expr, ...metadata } = quote;
      assert.deepEqual(metadata, {
        quoteId,
        providerId: target.providerId,
        modelId,
        nativeKey: modelId,
        priceList: target.priceList,
        endpoint: target.endpoint,
        sourceProviderId: target.providerId,
        sourceRecordId: 'official-record:' + quoteId,
        sourceCurrency: expected.sourceCurrency,
        sourceUnit: expected.sourceUnit,
        ...(!formalPrimary && !withdrawn && { unit: 'token' }),
        outputKind: 'model',
        status: withdrawn ? 'withdrawn' : 'ready',
        reason: withdrawn ? 'official-price-withdrawn' : null,
        ...(event && { lifecycle: event }),
        selected: false,
        syncable: false,
      }, 'Wrong public regional quote fields: ' + address);
      if (!formalPrimary && !withdrawn) {
        assert.deepEqual(model.cost, cnyCost, 'Wrong regional model cost: ' + address);
        assert.deepEqual(
          view.summary,
          expectedPricingSummary(expected, view.status, true),
          'Wrong regional summary: ' + address,
        );
      }
      assert.deepEqual(sourcePrice, record.cost, 'Candidate still displays the old tariff: ' + address);
      assert.deepEqual(actualCnyCost, cnyCost, 'Wrong regional CNY rates: ' + address);
      assert.deepEqual(displayRows, rows, 'Wrong regional amount rows: ' + address);
      assert.deepEqual(displayFeeTerms ?? [], terms, 'Wrong regional fee terms: ' + address);
      assert.deepEqual(displayExamples ?? [], examples, 'Wrong regional examples: ' + address);
      assert.deepEqual(originalQuote, record, 'Wrong regional original quote: ' + address);
      assert.deepEqual(
        source,
        { ...record.source, recordSha256 },
        'Wrong regional public evidence: ' + address,
      );
      assert.equal(billing_expr, formalPrimary || withdrawn ? undefined : expression, 'Wrong regional formula: ' + address);
    }
  }
}

export function validateOfficialBuild(published, plan, candidateRoot) {
  assert.deepEqual(plan.version, published.version);
  const { candidateId, ...manifest } = read(join(candidateRoot, 'manifest.json'));
  assert.equal(hash(manifest), candidateId, 'Invalid candidate manifest identity');
  const expectedLifecycle = structuredClone(published.policy.lifecycle);
  for (const change of plan.changes.filter(({ status }) =>
    status === 'withdrawal' || status === 'restoration')) {
    const source = {
      url: change.evidence.finalUrl,
      sha256: change.evidence.sha256,
      checkedAt: change.evidence.obtainedAt.slice(0, 10),
    };
    expectedLifecycle[change.nativeKey] = [
      ...(expectedLifecycle[change.nativeKey] ?? []), officialLifecycleEvent(change, source),
    ];
  }
  assert.deepEqual(readCandidateFile(candidateRoot, manifest, 'policy.json').lifecycle,
    expectedLifecycle, 'Wrong reviewed lifecycle policy');
  const config = readCandidateFile(candidateRoot, manifest, 'api/newapi/ratio_config.json').data;
  const selected = readCandidateFile(candidateRoot, manifest, 'selection.json');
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
      assert.equal(config.billing_expr[key], change.candidate.expression, 'Wrong planned billing expression: ' + key);
    }
  }
  validateZaiDisplayChanges(published, plan.changes, candidateRoot, manifest, config, selected);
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
