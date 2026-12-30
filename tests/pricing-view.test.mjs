import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pairedCacheTariffs } from '../.cache/cny-build/cny/cache-tariff.js';
import { buildDisplayData, reconcileDisplayCoverage } from '../scripts/pricing-view.mjs';
import { addV2ImageMetadata } from '../scripts/models-dev-v2-images.mjs';
import { useSnapshotWithKnownDeepSeekModels } from './helpers/deepseek-weekly-snapshot.mjs';

function buildCandidate(t, editOfficial, editPolicy) {
  const directory = mkdtempSync(join(tmpdir(), 'pricing-view-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = join(directory, 'candidate');
  const args = [];
  if (editOfficial || editPolicy) {
    let policyPath = 'data/cny/unified-policy.json';
    if (editPolicy) {
      const policy = JSON.parse(readFileSync(policyPath, 'utf8'));
      editPolicy(policy);
      policyPath = join(directory, 'policy.json');
      writeFileSync(policyPath, JSON.stringify(policy));
    }
    let officialPath = 'data/cny/official-catalog.json';
    if (editOfficial) {
      const official = JSON.parse(readFileSync(officialPath, 'utf8'));
      editOfficial(official);
      officialPath = join(directory, 'official.json');
      writeFileSync(officialPath, JSON.stringify(official));
    }
    args.push(policyPath, officialPath);
  }
  execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', output, ...args], {
    encoding: 'utf8',
  });
  const read = (name) => JSON.parse(readFileSync(join(output, name), 'utf8'));
  read.bytes = (name) => readFileSync(join(output, name));
  return read;
}

function rawReconciliationInputs() {
  const policy = JSON.parse(readFileSync('data/cny/unified-policy.json', 'utf8'));
  const upstream = JSON.parse(readFileSync(join(policy.upstreamDirectory, 'en.json'), 'utf8'));
  const localAdditions = JSON.parse(
    readFileSync('data/naoshengyun/model-additions.json', 'utf8'),
  );
  addV2ImageMetadata(localAdditions, {});
  for (const [providerId, models] of Object.entries(localAdditions.locales.en))
    for (const [modelId, model] of Object.entries(models))
      upstream[providerId].models[modelId] ??= model;
  for (const { providerId, modelId, name } of localAdditions.modelNameOverrides) {
    const model = upstream[providerId].models[modelId] ?? { id: modelId };
    model.name = name;
    upstream[providerId].models[modelId] = model;
  }
  return {
    official: JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8')),
    policy,
    selection: JSON.parse(readFileSync('data/cny/proposed-selection.json', 'utf8')).selection,
    upstream,
    source: JSON.parse(readFileSync(join(policy.upstreamDirectory, 'source.json'), 'utf8')),
  };
}

test('cache retention comes from exact tariff evidence across the full catalog', (t) => {
  const read = buildCandidate(t);
  const catalog = read('api/all.json');
  const official = JSON.parse(readFileSync('data/cny/official-catalog.json'));
  let checked = 0;
  for (const record of official.records) {
    const seconds = record.conditions?.cacheWriteTtlSeconds;
    const description = record.description ?? '';
    const expected =
      typeof seconds === 'number'
        ? seconds / 60
        : seconds?.cache_write / 60 ||
          (/cache[-_]write (?:is |=)5[- ]minute/i.test(description) ? 5 : undefined);
    if (!expected) continue;
    const matches = Object.values(catalog)
      .flatMap((provider) => Object.values(provider.models))
      .flatMap((model) => model.pricing_view?.groups.flatMap((group) => group.quotes) ?? [])
      .filter((quote) => quote.quoteId === record.id);
    for (const quote of matches) {
      assert.equal(
        quote.displayFeeTerms.find((term) => term.usageKey === 'cache_write')?.retentionMinutes,
        expected,
        record.id,
      );
      checked++;
    }
  }
  assert.ok(checked >= 30);
  const explicitEndpoint = catalog['alibaba-cn'].models['qwen3.7-max'].pricing_view.groups
    .flatMap((group) => group.quotes)
    .find(
      (quote) =>
        quote.quoteId === 'dashscope-anthropic--qwen3.7-max--cn-beijing-online-original-explicit',
    );
  assert.equal(
    explicitEndpoint.displayFeeTerms.find((term) => term.usageKey === 'cache_write')
      .retentionMinutes,
    5,
  );
  const quotes = (provider, model) =>
    catalog[provider].models[model].pricing_view.groups.flatMap((group) => group.quotes);
  for (const model of ['gpt-5.6', 'gpt-6.2-astra', 'gpt-6.2-sol']) {
    const all = quotes('openai', model);
    assert.equal(
      all
        .find((quote) => quote.selected)
        .displayFeeTerms.find((term) => term.usageKey === 'cache_write').retentionMinutes,
      30,
    );
    assert.equal(all.find((quote) => quote.quoteId.startsWith('upstream:')), undefined);
  }
  assert.deepEqual(
    Object.keys(read('api/newapi/ratio_config.json').data.billing_expr).sort(),
    Object.keys(read('selection.json')).sort(),
  );
});

const localizedCatalogs = (read) => ({
  en: read('api/all.json'),
  zh: read('api/i18n/zh/all.json'),
  ja: read('api/i18n/ja/all.json'),
});

const modelQuotes = (catalog, provider, model) =>
  catalog[provider].models[model].pricing_view.groups.flatMap(({ quotes }) => quotes);

test('regional block hides the Singapore quote without changing unified billing selection', (t) => {
  const read = buildCandidate(t);
  const modelId = 'qwen4-35b-a3b';
  const quoteId = 'upstream:alibaba:qwen4-35b-a3b:USD';
  const blockReason = 'regional-display-blocked:incomplete-official-cache-conditions';
  const unblocked = buildCandidate(t, null, (policy) => {
    policy.regionalDisplayPolicy.blockedQuotes = policy.regionalDisplayPolicy.blockedQuotes.filter(
      (entry) => entry.quoteId !== quoteId,
    );
  });
  const catalog = read('api/all.json');
  const model = catalog.alibaba.models[modelId];
  const blockedQuote = modelQuotes(catalog, 'alibaba', modelId).find(
    (quote) => quote.quoteId === quoteId,
  );
  const selected = read('selection.json');
  const unblockedCatalog = unblocked('api/all.json');
  const unblockedModel = unblockedCatalog.alibaba.models[modelId];
  const unblockedDisplayCoverage = unblocked('display-coverage.json');
  const displayCoverage = read('display-coverage.json');

  assert.deepEqual(selected, unblocked('selection.json'));
  assert.deepEqual(
    read.bytes('api/newapi/ratio_config.json'),
    unblocked.bytes('api/newapi/ratio_config.json'),
  );
  assert.equal(model.cnyPrice.exported, unblockedModel.cnyPrice.exported);
  assert.equal(model.cnyPrice.selectedQuoteId, unblockedModel.cnyPrice.selectedQuoteId);
  assert.equal(model.cnyPrice.expr, unblockedModel.cnyPrice.expr);
  assert.equal(model.cost.publication_expr, unblockedModel.cost.publication_expr);
  assert.equal(model.pricing_view.selectedQuoteId, null);
  assert.deepEqual(blockedQuote.displayRows, []);
  const blockedGroup = model.pricing_view.groups.find((group) =>
    group.quotes.some((quote) => quote.quoteId === quoteId),
  );
  assert.equal(blockedGroup.kind, 'status');

  const displayModel = displayCoverage.models.find(
    (entry) => entry.providerId === 'alibaba' && entry.modelId === modelId,
  );
  assert.equal(
    displayModel.selectedQuoteId,
    unblockedDisplayCoverage.models.find(
      (entry) => entry.providerId === 'alibaba' && entry.modelId === modelId,
    ).selectedQuoteId,
  );
  assert.equal(displayModel.notDisplayedReason, blockReason);
  assert.ok(
    displayModel.groups.some(
      (group) => group.groupId === blockedGroup.groupId && group.quoteIds.includes(quoteId),
    ),
  );
  assert.ok(displayModel.categories.includes('no-current-price'));
  assert.equal(displayModel.categories.includes('cache-and-ttl'), false);
  assert.equal(displayModel.notDisplayedReason, blockReason);
  const source = displayCoverage.sourceRecords.find(
    (entry) => entry.sourceRecordId === 'upstream:' + quoteId,
  );
  assert.equal(source.disposition, 'not-displayed');
  assert.deepEqual(source.locations, []);
  assert.equal(source.notDisplayedReason, blockReason);
});

test('Singapore official prices have their own summary and formula while Beijing alone is exported', (t) => {
  const read = buildCandidate(t);
  const selection = read('selection.json');
  const config = read('api/newapi/ratio_config.json').data.billing_expr;
  for (const catalog of Object.values(localizedCatalogs(read))) {
    for (const [id, mode, expr] of [
      ['qwen3.8-max', 'explicit', 'tier("standard", p * 14 + cr * 1.19 + cc * 17.5 + c * 42)'],
      ['qwen-max', 'implicit', 'tier("standard", p * 11.2 + cr * 2.24 + c * 44.8)'],
    ]) {
      const foreign = catalog.alibaba.models[id];
      const domestic = catalog['alibaba-cn'].models[id];
      const view = foreign.pricing_view;
      const expected = `dashscope--${id}--sg-international-online-original-${mode}`;
      assert.equal(view.summary.quoteId, expected);
      assert.equal(view.selectedQuoteId, null);
      const primary = modelQuotes(catalog, 'alibaba', id).find((q) => q.quoteId === expected);
      assert.equal(primary.billing_expr, expr);
      assert.equal(primary.unit, 'token');
      assert.equal(primary.selected, false);
      assert.equal(primary.syncable, false);
      assert.deepEqual(foreign.cost, primary.cnyCost);
      assert.equal(foreign.cnyPrice.exported, false);
      assert.equal(foreign.cost?.publication_expr, undefined);
      assert.equal(selection[id], domestic.pricing_view.summary.quoteId);
      assert.equal(config[id], domestic.cost.publication_expr);
      assert.notEqual(config[id], expr);
    }
    const plus = catalog.alibaba.models['qwen-plus'];
    assert.equal(plus.cost.cache_read, 0.28);
    assert.equal(plus.cost.cache_write, 3.5);
    assert.equal(plus.cost.tiers[0].cache_read, 0.84);
    const quotes = modelQuotes(catalog, 'alibaba', 'qwen-plus');
    const selected = quotes.find((q) => q.quoteId === plus.pricing_view.summary.quoteId);
    assert.equal(selected.originalQuote.conditions.cacheMode, 'explicit');
    assert.match(selected.billing_expr, /param\("enable_thinking"\) == true/);
    assert.match(selected.billing_expr, /cr \* 0\.28 \+ cc \* 3\.5 \+ c \* 28/);
    const implicit = quotes.find((q) => q.originalQuote.conditions.cacheMode === 'implicit');
    assert.equal(implicit.cnyCost.cache_read, 0.56);
    assert.equal(implicit.billing_expr, undefined);
    assert.equal(implicit.syncable, false);
    assert.ok(pairedCacheTariffs(selected, implicit));
    assert.equal(
      pairedCacheTariffs(selected, { ...implicit, endpoint: 'another endpoint' }),
      false,
    );
    assert.equal(
      pairedCacheTariffs(selected, {
        ...implicit,
        originalQuote: { ...implicit.originalQuote, officialServiceTier: 'batch' },
      }),
      false,
    );
    assert.equal(
      pairedCacheTariffs(selected, {
        ...implicit,
        priceList: 'sg-international-batch-original-implicit',
      }),
      false,
    );
  }
});

test('official display approval is exact, independent of ordering and separate from billing', (t) => {
  const read = buildCandidate(t, (official) => official.records.reverse());
  const foreign = read('api/all.json').alibaba.models['qwen-plus'];
  assert.equal(
    foreign.pricing_view.summary.quoteId,
    'dashscope--qwen-plus--sg-international-online-original-explicit',
  );
  const inputs = rawReconciliationInputs();
  const coverage = read('coverage.json');
  const displayCoverage = read('display-coverage.json');
  const catalogs = localizedCatalogs(read);
  for (const catalog of Object.values(catalogs)) {
    const model = catalog.alibaba.models['qwen-plus'];
    const primary = modelQuotes(catalog, 'alibaba', 'qwen-plus').find(
      (q) => q.quoteId === model.pricing_view.summary.quoteId,
    );
    primary.billing_expr = catalog['alibaba-cn'].models['qwen-plus'].cost.publication_expr;
    model.cost.cache_read = 0.56;
  }
  const report = reconcileDisplayCoverage({ ...inputs, coverage, displayCoverage, catalogs });
  assert.ok(report.failures.some((f) => f.field === 'billing_expr'));
  assert.ok(report.failures.some((f) => f.field === 'cost'));
});

test('display approval pins the endpoint, tariff and mode and requires complete charges', (t) => {
  const id = 'dashscope--qwen-plus--sg-international-online-original-explicit';
  const change = (edit) => () =>
    buildCandidate(t, (official) => edit(official.records.find((q) => q.id === id)));
  assert.throws(
    change((q) => {
      q.endpoint = 'https://different.example/v1';
    }),
    /Official display identity mismatch/,
  );
  assert.throws(
    change((q) => {
      q.cost.cache_read = 0;
    }),
    /Unverified official display tariff/,
  );
  assert.throws(
    change((q) => {
      delete q.conditions.cacheWriteTtlSeconds;
    }),
    /Unverified official display tariff/,
  );
  assert.throws(
    change((q) => {
      q.priceList = 'batch';
    }),
    /Official display identity mismatch/,
  );
  assert.throws(
    change((q) => {
      q.conditions.region = 'Beijing';
    }),
    /Official display identity mismatch/,
  );
  assert.throws(
    change((q) => {
      q.conditions.cacheMode = 'implicit';
    }),
    /Official display identity mismatch/,
  );
});

test('image token rates preserve fee conditions and reject conflicting evidence', (context) => {
  const read = buildCandidate(context);
  const { official, policy, upstream } = rawReconciliationInputs();
  const { models, quotes } = read('coverage.json');
  const model = models.find(
    (entry) => entry.providerId === 'openai' && entry.modelId === 'gpt-image-2.6-flare',
  );
  const key = JSON.stringify([model.providerId, model.modelId]);
  const selected = quotes.find((quote) => quote.quoteId === model.selectedQuoteId);
  const sheet = selected.originalQuote;
  const generate = () =>
    buildDisplayData({
      records: new Map([[key, model]]),
      quotes: new Map(quotes.map((quote) => [quote.quoteId, quote])),
      selected: { [model.modelId]: selected },
      official,
      policy,
      upstream,
      expressions: new Map([[selected.quoteId, selected.billing_expr]]),
    }).views.get(key);
  const fee = sheet.fees.find((item) => item.name === 'cached image input');
  fee.condition = 'Revised applicability';
  const standard = generate()
    .groups.flatMap((group) => group.quotes)
    .find((quote) => quote.priceList === sheet.priceList);
  const rates = standard.displayRows.filter((row) => row.unit === 'per_million_tokens');
  assert.equal(rates.length, 5);
  assert.equal(
    rates.find((row) => row.usageKey === 'cache_read_image').conditions.condition,
    fee.condition,
  );
  assert.deepEqual(standard.originalQuote.fees, sheet.fees);
  for (const change of [
    { amount: 0 },
    { currency: 'CNY' },
    { unit: 'per_image' },
    { freeQuantity: 1 },
  ]) {
    const original = { ...fee };
    Object.assign(fee, change);
    assert.throws(generate, /image token fee conflicts/);
    delete fee.freeQuantity;
    Object.assign(fee, original);
  }
  sheet.fees.push({ ...fee });
  assert.throws(generate, /image token fee conflicts/);
});

test('official display is independent of missing upstream prices and refuses a dual implicit primary', (t) => {
  const read = buildCandidate(t);
  const { official, policy, upstream } = rawReconciliationInputs();
  const { models, quotes } = read('coverage.json');
  const model = models.find((m) => m.providerId === 'alibaba' && m.modelId === 'qwen-plus');
  const key = JSON.stringify([model.providerId, model.modelId]);
  const [explicit, implicit] = policy.regionalDisplayPolicy.officialPrimaries;
  const id = explicit.byModel[model.modelId];
  const alt = id.replace(/explicit$/, 'implicit');
  const main = modelQuotes(read('api/all.json'), 'alibaba', model.modelId).find(
    (q) => q.quoteId === id,
  );
  const generate = () =>
    buildDisplayData({
      records: new Map([[key, model]]),
      quotes: new Map(quotes.map((q) => [q.quoteId, q])),
      selected: {},
      official,
      policy,
      upstream,
      expressions: new Map([[id, main.billing_expr]]),
    }).views.get(key);
  upstream.alibaba.currency = 'CNY'; // Endpoint identity is independent of the catalog currency.
  for (const reason of ['missing-cost', 'missing-original-CNY']) {
    Object.assign(model, { status: 'missing', reason, upstreamPrice: null });
    assert.equal(generate().summary.quoteId, id);
    assert.equal(generate().selectedQuoteId, null);
  }
  model.reason = 'unreviewed-reason';
  assert.equal(generate().summary.quoteId, undefined);
  Object.assign(model, { status: 'deferred', reason: 'review-deferred' });
  assert.equal(generate().summary.quoteId, undefined);
  Object.assign(model, { status: 'not-selected', reason: 'explicit-official-price-selected' });
  implicit.byModel[model.modelId] = alt;
  assert.throws(generate, /Multiple official display approvals/);
  delete explicit.byModel[model.modelId];
  assert.throws(generate, /Explicit cache must remain primary/);
});

test('an approved tariff rejects mismatched service and inconsistent input bands', (t) => {
  for (const edit of [
    (q) => {
      q.officialServiceTier = 'batch';
    },
    (q) => {
      q.conditions.inputBands[1].upper = 128000;
    },
    (q) => {
      q.conditions.inputBands[1].lower = 255999;
    },
    (q) => {
      delete q.conditions.inputBands;
    },
  ]) {
    assert.throws(
      () =>
        buildCandidate(t, ({ records }) =>
          edit(
            records.find(
              (q) => q.id === 'dashscope--qwen-plus--sg-international-online-original-explicit',
            ),
          ),
        ),
      /Official display identity mismatch|Unverified official display tariff/,
    );
  }
});

test('Moonshot display-only pricing reconciles paid automatic writes with the official TTL conditions', (t) => {
  const model = 'kimi-k3';
  const providerId = 'moonshotai';
  const id = 'test-kimi-international-k3-standard';
  const endpoint = 'https://api.moonshot.ai/v1';
  const priceList = 'Kimi International online fixture';
  const identityConditions = { region: 'International', cacheMode: 'implicit' };
  const regions = (policy) => {
    const approvals = policy.regionalDisplayPolicy.officialPrimaries;
    for (const approval of approvals) {
      if (approval.providerId === providerId) delete approval.byModel[model];
    }
    approvals.push({ providerId, endpoint, priceList, conditions: identityConditions, byModel: { [model]: id } });
  };
  const pricing = (catalog, edit = () => {}) => {
    const conditions = {
      ...identityConditions,
      cacheWriteTtlSeconds: { cache_write: 300, cache_write_1h: 3600 },
      defaultCacheTtlSeconds: 300,
      cacheWriteIncludedInInput: false,
      cacheHitRenewsTtl: true,
      chargeWriteOnCacheHit: false,
      cacheEntryTtlLocked: true,
      cacheTtlTiersIndependent: true,
      inputCacheChargesMutuallyExclusive: true,
      cacheWriteWholeBlocksOnly: true,
    };
    const source = {
      url: 'https://example.com/kimi-official-price',
      checkedAt: '2026-12-07',
      sha256: 'a'.repeat(64),
      supplemental: [
        {
          url: 'https://platform.kimi.ai/docs/guide/context-caching.md',
          checkedAt: '2026-12-07',
          sha256: 'b'.repeat(64),
        },
        {
          url: 'https://platform.kimi.ai/docs/api/chat.md',
          checkedAt: '2026-12-07',
          sha256: 'c'.repeat(64),
        },
      ],
    };
    edit(conditions, source);
    catalog.records.push({
      id,
      provider: providerId,
      model,
      endpoint,
      priceList,
      origin: 'foreign',
      currency: 'USD',
      unit: 'per_million_tokens',
      conditions,
      required: ['input', 'output', 'cache_read', 'cache_write', 'cache_write_1h'],
      cost: { input: 3, output: 15, cache_read: 0.3, cache_write: 3, cache_write_1h: 6 },
      source,
    });
  };
  const read = buildCandidate(t, pricing, regions);
  const view = read('api/all.json')[providerId].models[model].pricing_view;
  assert.equal(view.summary.quoteId, id);
  assert.equal(view.selectedQuoteId, null);
  const quote = view.groups.flatMap((group) => group.quotes).find(({ quoteId }) => quoteId === id);
  assert.equal(quote.billing_expr, 'tier("standard", p * 21 + cr * 2.1 + cc * 21 + cc1h * 42 + c * 105)');
  assert.equal(read('selection.json')[model], 'cn-moonshot-kimi-k3-standard');
  for (const edit of [
    (conditions) => delete conditions.cacheWriteTtlSeconds.cache_write_1h,
    (conditions) => { conditions.cacheEntryTtlLocked = false; },
    (conditions) => { conditions.inputCacheChargesMutuallyExclusive = false; },
    (conditions) => {
      conditions.cacheWriteWholeBlocksOnly = false;
    },
    (conditions) => delete conditions.cacheWriteWholeBlocksOnly,
    (conditions) => {
      conditions.cacheTtlTiersIndependent = false;
    },
    (conditions) => delete conditions.cacheTtlTiersIndependent,
    (_, source) => delete source.supplemental,
    (_, source) => source.supplemental.pop(),
    (_, source) => {
      source.supplemental[0].sha256 = 'invalid-hash';
    },
  ]) {
    assert.throws(
      () => buildCandidate(t, (catalog) => pricing(catalog, edit), regions),
      /Unverified official display tariff/,
    );
  }
});

test('a pending explicit tariff cannot promote the implicit, upstream or domestic price', (t) => {
  const id = 'dashscope--qwen-plus--sg-international-online-original-explicit';
  const read = buildCandidate(t, (official) => {
    official.records.find((q) => q.id === id).effectiveAt = '2099-01-01T00:00:00Z';
  });
  const catalog = read('api/all.json');
  const view = catalog.alibaba.models['qwen-plus'].pricing_view;
  assert.equal(view.summary.quoteId, undefined);
  assert.equal(view.selectedQuoteId, null);
  assert.ok(modelQuotes(catalog, 'alibaba', 'qwen-plus').every((q) => !q.billing_expr));
  assert.ok(catalog['alibaba-cn'].models['qwen-plus'].cost.publication_expr);
});

test('incomplete new upstream quotes stay in the catalog without entering published prices', (t) => {
  const read = buildCandidate(t, undefined, (policy) => {
    useSnapshotWithKnownDeepSeekModels(t, policy, '6d80a46e');
  });
  const selection = read('selection.json');
  const billing = read('api/newapi/ratio_config.json').data.billing_expr;
  const coverage = read('coverage.json');
  const catalogs = localizedCatalogs(read);
  const reason = {
    excluded:
      'Official original rates are denominated in INR; upstream numbers cannot establish original USD.',
    cache: 'approved-deferred-evidence:complete-tariff-requires-cache-usage',
    deferred: 'approved-deferred-model',
    ordinary: 'approved-deferred-evidence:complete-tariff-requires-ordinary-list-price',
    applicability: 'approved-deferred-evidence:complete-tariff-requires-cache-applicability',
  };
  const held = new Map();
  for (const model of [
    'deepseekv4.1-flash-1017',
    'deepseekv4.1-flash-1017-interactive',
    'gemma4',
    'glm5.3',
    'glm5.3-flash',
    'sarvam-105b-conversations',
  ])
    held.set(model, ['sarvam', 'excluded', reason.excluded, 'INR']);
  for (const model of [
    'moonshotai/Kimi-K3.1-Pro:peft:262144',
    'thinkingmachines/Inkling-2-Mini',
    'thinkingmachines/Inkling-2-Mini:peft:262144',
    'thinkingmachines/Inkling-2-Small',
    'thinkingmachines/Inkling-2-Small:peft:262144',
  ])
    held.set(model, ['thinkingmachines', 'deferred', reason.cache, 'USD']);
  for (const model of ['north-mini-code-1.0', 'north-small-translate-1.0'])
    held.set(model, ['cohere', 'deferred', reason.deferred, 'USD']);
  for (const model of [
    'gpt-6-astra-healthcare',
    'gpt-6.1-sol-healthcare',
    'gpt-6.2-astra-healthcare',
    'gpt-6.2-sol-healthcare',
  ])
    held.set(model, ['openai', 'deferred', reason.ordinary, 'USD']);
  held.set('ministral-14b-latest', ['mistral', 'deferred', reason.applicability, 'USD']);
  assert.equal(held.size, 18);
  for (const [model, [provider, status, expectedReason, currency]] of held) {
    assert.ok(!Object.hasOwn(selection, model), model);
    assert.ok(!Object.hasOwn(billing, model), model);
    const row = coverage.models.find(
      (entry) => entry.providerId === provider && entry.modelId === model,
    );
    assert.ok(row, model);
    assert.equal(row.status, status, model);
    assert.equal(row.reason, expectedReason, model);
    assert.equal(row.upstreamPrice.sourceCurrency, currency, model);
    assert.equal(row.upstreamPrice.selected, false, model);
    assert.equal(row.upstreamPrice.syncable, false, model);
    assert.equal(row.upstreamPrice.billing_expr, undefined, model);
    assert.ok(row.upstreamPrice.upstreamReportedCost, model);
    for (const catalog of Object.values(catalogs)) {
      assert.ok(catalog[provider].models[model], model);
      assert.deepEqual(modelQuotes(catalog, provider, model), [], model);
    }
  }
  for (const [model, provider] of [
    ['glm-4-32b-0414-128k', 'zai'],
    ['qwen-plus-character-ja', 'alibaba'],
  ]) {
    const quoteId = `upstream:${provider}:${model}:USD`;
    assert.equal(selection[model], quoteId, model);
    assert.ok(billing[model], model);
  }
});

test('Historical Macaron tariffs expose their exact cache conditions in every locale', (t) => {
  const expectedConditions = {
    cacheMinimumInputTokens: 1024,
    cacheWriteTtlSeconds: 300,
    cacheHitRenewsTtl: true,
    cacheWriteIncludedInInput: false,
  };
  const cases = {
    'mindlab/macaron-v1-tall': {
      rates: [0.45, 2.6, 0.08, 0.08],
      url: 'https://www.alibabacloud.com/help/en/model-studio/macaron-v1-tall-by-mindlab',
      sha256: '8653a6da0bda80e5539d2702ca59606be5a4bb60cfc968602d78dfc185cadb2d',
    },
    'mindlab/macaron-v1.1-coding-venti': {
      rates: [1.19, 3.74, 0.22, 0.22],
      url: 'https://www.alibabacloud.com/help/en/model-studio/macaron-v1-1-coding-venti-by-mindlab',
      sha256: 'f0727f46547be73555eb1427a714c767c7614932f0e2a86da737dcc2935832b5',
    },
    'mindlab/macaron-v1.1-venti': {
      rates: [1.19, 3.74, 0.22, 0.22],
      url: 'https://www.alibabacloud.com/help/en/model-studio/macaron-v1-1-venti-by-mindlab',
      sha256: '1972f21a4c7b4d46613dfb2fa848bfd54c9db5b0f411b97982ca1f816c3cd916',
    },
    'mindlab/macaron-v1.1-venti-pro': {
      rates: [2, 10, 0.1, 0.1],
      url: 'https://www.alibabacloud.com/help/en/model-studio/macaron-v1-1-venti-pro-by-mindlab',
      sha256: '9df9428cc43b2077cf93ed1d4cf5d8935979dcf45bd4784638323388fc7a8c8f',
    },
  };
  const read = buildCandidate(t, undefined, (policy) => {
    useSnapshotWithKnownDeepSeekModels(t, policy, '6d80a46e');
    for (const model of Object.keys(cases)) delete policy.lifecycle[model];
  });
  for (const catalog of Object.values(localizedCatalogs(read))) {
    for (const [model, expected] of Object.entries(cases)) {
      const view = catalog.alibaba.models[model].pricing_view;
      const quote = modelQuotes(catalog, 'alibaba', model).find(
        (entry) => entry.quoteId === `upstream:alibaba:${model}:USD`,
      );
      assert.ok(quote, model);
      assert.equal(quote.selected, true, model);
      assert.equal(quote.syncable, true, model);
      assert.deepEqual(quote.conditions, expectedConditions, model);
      assert.deepEqual(quote.displayFeeTerms, [{ usageKey: 'cache_write', retentionMinutes: 5 }]);
      assert.equal(view.summary.hasMoreConditions, true, model);
      assert.equal(quote.tariffEvidence.url, expected.url, model);
      assert.equal(quote.tariffEvidence.sha256, expected.sha256, model);
      assert.equal(
        quote.tariffEvidence.supplemental[0].sha256,
        '674cd2e79a74e1fff9569651264c0d7a06a3a8eef835e00364ed3df06c3f7f3d',
        model,
      );
      const rows = Object.fromEntries(quote.displayRows.map((row) => [row.usageKey, row]));
      assert.deepEqual(Object.keys(rows).sort(), ['cache_read', 'cache_write', 'input', 'output']);
      for (const [index, usage] of ['input', 'output', 'cache_read', 'cache_write'].entries()) {
        assert.equal(rows[usage].amount, expected.rates[index], `${model} ${usage}`);
        assert.equal(rows[usage].currency, 'USD', `${model} ${usage}`);
        assert.equal(rows[usage].unit, 'per_million_tokens', `${model} ${usage}`);
      }
      assert.deepEqual(rows.cache_write.conditions, expectedConditions, model);
    }
  }
});

test('user display scope separates unified selected upstream prices from eligible regional foreign upstream quotes', (t) => {
  const read = buildCandidate(t);
  const catalogs = localizedCatalogs(read);
  const displayCoverage = read('display-coverage.json');
  const selectedQuoteIds = new Set(Object.values(read('selection.json')));
  const expectedUpstreamQuoteIds = new Set(
    [...selectedQuoteIds].filter((quoteId) => quoteId.startsWith('upstream:')),
  );
  assert.ok(expectedUpstreamQuoteIds.size > 0);
  const morphOfficial = new Map([
    ['morph-glm52-744b', 'us-morph-morph-glm52-744b-standard'],
    ['morph-glm53-744b', 'us-morph-morph-glm53-744b-standard'],
    ['morph-glm53flash', 'us-morph-morph-glm53flash-standard'],
  ]);
  for (const catalog of Object.values(catalogs)) {
    const selectedDisplayedUpstream = new Set();
    const regionalDisplayedUpstream = new Set();
    for (const provider of Object.values(catalog)) {
      for (const model of Object.values(provider.models)) {
        const view = model.pricing_view;
        assert.ok(view.groups.every((group) => group.quotes.length > 0));
        for (const quote of modelQuotes({ [provider.id]: provider }, provider.id, model.id)) {
          assert.notEqual(quote.originalQuote?.priceRole, 'background-reference');
          if (!quote.quoteId.startsWith('upstream:')) continue;
          if (quote.regionalDisplayBlocked) {
            assert.deepEqual(quote.displayRows, [], quote.quoteId);
            assert.equal(view.summary.kind, 'unavailable', quote.quoteId);
            continue;
          }
          if (quote.selected) {
            assert.equal(quote.syncable, true, quote.quoteId);
            assert.ok(selectedQuoteIds.has(quote.quoteId), quote.quoteId);
            selectedDisplayedUpstream.add(quote.quoteId);
          } else {
            assert.equal(quote.syncable, false, quote.quoteId);
            assert.equal(model.cnyPrice.exported, false, quote.quoteId);
            assert.equal(view.selectedQuoteId, null, quote.quoteId);
            assert.equal(view.summary.quoteId, quote.quoteId, quote.quoteId);
            assert.ok(typeof quote.billing_expr === 'string' && quote.billing_expr.length > 0, quote.quoteId);
            assert.ok(!selectedQuoteIds.has(quote.quoteId), quote.quoteId);
            regionalDisplayedUpstream.add(quote.quoteId);
          }
        }
      }
    }
    assert.deepEqual(selectedDisplayedUpstream, expectedUpstreamQuoteIds);
    assert.ok(regionalDisplayedUpstream.has('upstream:minimax:MiniMax-M4:USD'));
    assert.ok(regionalDisplayedUpstream.has('upstream:zai:glm-4.6v-flash:USD'));
    assert.ok(regionalDisplayedUpstream.has('upstream:zai:glm-4.7-flash:USD'));
    assert.ok(!regionalDisplayedUpstream.has('upstream:zai:glm-5.3-flashx-legal:USD'));
    assert.ok(!regionalDisplayedUpstream.has('upstream:zai:glm-5.3:USD'));
    assert.ok(!regionalDisplayedUpstream.has('upstream:minimax:MiniMax-M3:USD'));
    assert.ok(!regionalDisplayedUpstream.has('upstream:alibaba:qwen4-max:USD'));
    assert.ok(!regionalDisplayedUpstream.has('upstream:alibaba:qwen-plus-character:USD'));
    assert.ok(!regionalDisplayedUpstream.has('upstream:alibaba:qwen-flash:USD'));
    assert.ok(!regionalDisplayedUpstream.has('upstream:moonshotai:kimi-k3:USD'));
    for (const [modelId, officialQuoteId] of morphOfficial) {
      assert.equal(read('selection.json')[modelId], officialQuoteId);
      const quotes = modelQuotes(catalog, 'morph', modelId);
      assert.deepEqual(quotes.filter(({ selected }) => selected).map(({ quoteId }) => quoteId), [officialQuoteId]);
      assert.ok(!quotes.some(({ quoteId }) => quoteId.startsWith('upstream:')));
    }
  }
  for (const modelId of morphOfficial.keys()) {
    const ledger = displayCoverage.sourceRecords.find(
      (record) => record.sourceRecordId === `upstream:upstream:morph:${modelId}:USD`,
    );
    assert.ok(ledger, modelId);
    assert.equal(ledger.disposition, 'not-displayed', modelId);
    assert.equal(ledger.notDisplayedReason, 'user-hidden-unselected-upstream-reference', modelId);
    assert.deepEqual(ledger.locations, [], modelId);
  }
  const displayedUpstreamSourceIds = new Set();
  for (const provider of Object.values(catalogs.en))
    for (const model of Object.values(provider.models))
      for (const quote of model.pricing_view.groups
        .filter((group) => group.kind !== 'status')
        .flatMap((group) => group.quotes))
        if (quote.quoteId.startsWith('upstream:'))
          displayedUpstreamSourceIds.add(quote.sourceRecordId);
  const ledgerDisplayedUpstream = new Set();
  for (const ledger of displayCoverage.sourceRecords.filter(
    (record) => record.sourceType === 'upstream',
  )) {
    if (displayedUpstreamSourceIds.has(ledger.sourceRecordId)) {
      assert.equal(ledger.disposition, 'displayed', ledger.sourceRecordId);
      assert.equal(ledger.locations.length, 1, ledger.sourceRecordId);
      assert.equal(ledger.notDisplayedReason, null, ledger.sourceRecordId);
      ledgerDisplayedUpstream.add(ledger.sourceRecordId);
    } else {
      assert.equal(ledger.disposition, 'not-displayed', ledger.sourceRecordId);
      assert.deepEqual(ledger.locations, [], ledger.sourceRecordId);
      assert.ok(
        [
          'user-hidden-unselected-upstream-reference',
          'model-deprecated',
          'model-not-offered',
        ].includes(ledger.notDisplayedReason) ||
          ledger.notDisplayedReason.startsWith('regional-display-blocked:'),
        ledger.sourceRecordId + ':' + ledger.notDisplayedReason,
      );
    }
  }
  assert.deepEqual(ledgerDisplayedUpstream, displayedUpstreamSourceIds);
  assert.deepEqual(
    Object.keys(read('api/newapi/ratio_config.json').data.billing_expr).sort(),
    Object.keys(read('selection.json')).sort(),
  );
});

test('Qwen4 35B-A3B Singapore incomplete cache quote stays in audit but not regional display', (t) => {
  const modelId = 'qwen4-35b-a3b';
  const quoteId = `upstream:alibaba:${modelId}:USD`;
  const read = buildCandidate(t);
  const unblocked = buildCandidate(t, null, (policy) => {
    policy.regionalDisplayPolicy.blockedQuotes = policy.regionalDisplayPolicy.blockedQuotes.filter(
      (entry) => entry.quoteId !== quoteId,
    );
  });
  for (const locale of ['en', 'zh', 'ja']) {
    const path = locale === 'en' ? 'api/all.json' : `api/i18n/${locale}/all.json`;
    const catalog = read(path);
    const before = unblocked(path);
    const model = catalog.alibaba.models[modelId];
    assert.equal(model.name, 'Qwen4 35B-A3B');
    assert.equal(model.pricing_view.summary.kind, 'unavailable', locale);
    assert.equal(model.pricing_view.selectedQuoteId, null, locale);
    assert.equal(model.pricing_view.groups.length, 1, locale);
    const blockedGroup = model.pricing_view.groups[0];
    assert.equal(blockedGroup.kind, 'status', locale);
    assert.equal(blockedGroup.quotes[0].quoteId, quoteId, locale);
    assert.deepEqual(blockedGroup.quotes[0].displayRows, [], locale);
    assert.deepEqual(model.cost, before.alibaba.models[modelId].cost, locale);
    assert.equal(model.publication_expr, undefined, locale);
    assert.equal(model.cnyPrice.exported, false, locale);
    assert.equal(before.alibaba.models[modelId].pricing_view.summary.quoteId, quoteId);
    assert.equal(
      before.alibaba.models[modelId].pricing_view.groups[0].quotes[0].billing_expr,
      'tier("standard", p * 0.42 + cr * 0.021 + cc * 0.525 + c * 2.52)',
    );
    for (const [providerId, provider] of Object.entries(catalog)) {
      for (const [otherId, other] of Object.entries(provider.models)) {
        if (providerId === 'alibaba' && otherId === modelId) continue;
        assert.deepEqual(other, before[providerId].models[otherId], `${locale}/${providerId}/${otherId}`);
      }
    }
  }
  const ledger = read('display-coverage.json').sourceRecords.find(
    (record) => record.sourceRecordId === `upstream:${quoteId}`,
  );
  assert.equal(ledger.disposition, 'not-displayed');
  assert.equal(ledger.notDisplayedReason, 'regional-display-blocked:incomplete-official-cache-conditions');
  assert.deepEqual(ledger.locations, []);
  for (const path of ['coverage.json', 'selection.json', 'api/newapi/ratio_config.json', 'price-diff.json']) {
    assert.deepEqual(read.bytes(path), unblocked.bytes(path), path);
  }
});

test('reviewed Flex references retain exact source content and an exact display location', (t) => {
  const read = buildCandidate(t);
  const official = JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8'));
  const source = official.excludedQuotes.find(
    (quote) =>
      quote.provider === 'openai' &&
      quote.officialModel === 'gpt-6.1-sol' &&
      quote.priceList === 'Flex',
  );
  const view = read('api/all.json').openai.models['gpt-6.1-sol'].pricing_view;
  const ledger = read('display-coverage.json').sourceRecords.find(
    (record) =>
      record.sourceType === 'reviewed-reference' &&
      record.providerId === 'openai' &&
      record.modelId === 'gpt-6.1-sol' &&
      record.sourcePriceList === 'Flex',
  );
  assert.ok(ledger);
  assert.equal(ledger.disposition, 'displayed');
  assert.equal(ledger.locations.length, 1);
  const [location] = ledger.locations;
  assert.deepEqual(
    { providerId: location.providerId, modelId: location.modelId },
    { providerId: 'openai', modelId: 'gpt-6.1-sol' },
  );
  const group = view.groups.find(({ groupId }) => groupId === location.groupId);
  const quote = group?.quotes.find(({ quoteId }) => quoteId === location.quoteId);
  assert.ok(quote);
  assert.equal(quote.quoteId, location.quoteId);
  assert.deepEqual(quote.sourcePrice, source.cost);
  assert.equal(quote.sourceCurrency, 'USD');
  assert.equal(quote.sourceUnit, 'per_million_tokens');
  assert.deepEqual(quote.cnyCost, {
    input: 7,
    output: 35,
    cache_read: 0.35,
    cache_write: 8.75,
    cache_write_12h: 17.5,
    tiers: [
      {
        tier: { size: 272000, type: 'input' },
        input: 14,
        output: 52.5,
        cache_read: 0.7,
        cache_write: 17.5,
        cache_write_12h: 35,
      },
    ],
    currency: 'CNY',
  });
  assert.equal(quote.selected, false);
  assert.equal(quote.syncable, false);
  assert.equal(quote.status, 'reference-only');
  assert.deepEqual(quote.originalQuote, source);
  const standard = view.groups
    .flatMap(({ quotes }) => quotes)
    .find(({ quoteId }) => quoteId === 'us-openai-gpt-6.1-sol-standard');
  assert.equal(standard.selected, true);
  assert.equal(standard.sourcePrice.input, 2);
  assert.equal(standard.cnyCost.input, 14);
});

test('source-driven reconciliation rejects an omitted Flex group even when coverage omits it too', (t) => {
  const read = buildCandidate(t);
  const official = JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8'));
  const policy = JSON.parse(readFileSync('data/cny/unified-policy.json', 'utf8'));
  const displayCoverage = read('display-coverage.json');
  assert.ok(displayCoverage.stats.comparedFields > 0);
  assert.ok(
    displayCoverage.sourceRecords
      .filter(({ disposition }) => disposition === 'displayed')
      .every(({ comparisons }) =>
        ['sourcePrice', 'sourceCurrency', 'sourceUnit', 'conditions', 'status'].every((field) =>
          comparisons.some((row) => row.field === field && row.status === 'match'),
        ),
      ),
  );
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  const input = {
    ...rawReconciliationInputs(),
    coverage: read('coverage.json'),
    displayCoverage,
    catalogs,
  };
  const positive = reconcileDisplayCoverage(input);
  assert.equal(positive.status, 'passed', JSON.stringify(positive.failures));
  assert.equal(
    positive.sourceRecords.length,
    official.records.length +
      official.excludedQuotes.length +
      official.optionalToolFees.length +
      input.coverage.models.filter(({ upstreamPrice }) => upstreamPrice).length,
  );

  const flexLedger = displayCoverage.sourceRecords.find(
    (record) =>
      record.sourceType === 'reviewed-reference' &&
      record.providerId === 'openai' &&
      record.modelId === 'gpt-6.1-sol' &&
      record.sourcePriceList === 'Flex',
  );
  const flexQuoteId = flexLedger.locations[0].quoteId;
  for (const catalog of Object.values(catalogs)) {
    const view = catalog.openai.models['gpt-6.1-sol'].pricing_view;
    view.groups = view.groups.filter(({ quotes }) =>
      quotes.every(({ quoteId }) => quoteId !== flexQuoteId),
    );
  }
  const model = displayCoverage.models.find(
    ({ providerId, modelId }) => providerId === 'openai' && modelId === 'gpt-6.1-sol',
  );
  model.quoteIds = model.quoteIds.filter((quoteId) => quoteId !== flexQuoteId);
  model.groups = model.groups.filter(({ quoteIds }) => !quoteIds.includes(flexQuoteId));
  displayCoverage.sourceRecords = displayCoverage.sourceRecords.filter(
    ({ sourceRecordId }) => sourceRecordId !== flexLedger.sourceRecordId,
  );
  const negative = reconcileDisplayCoverage(input);
  assert.equal(negative.status, 'failed');
  assert.ok(
    negative.failures.some(
      ({ code, sourceRecordId }) =>
        code === 'missing-source-record' && sourceRecordId === flexLedger.sourceRecordId,
    ),
    JSON.stringify(negative.failures),
  );
});

test('source-driven reconciliation rejects a wrong Flex cache-write amount with unchanged coverage and billing', (t) => {
  const read = buildCandidate(t);
  const official = JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8'));
  const policy = JSON.parse(readFileSync('data/cny/unified-policy.json', 'utf8'));
  const displayCoverage = read('display-coverage.json');
  const coverage = read('coverage.json');
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  const nativeBytes = JSON.stringify(read('api/newapi/ratio_config.json'));
  const coverageBytes = JSON.stringify(displayCoverage);
  const flexLedger = displayCoverage.sourceRecords.find(
    (record) =>
      record.sourceType === 'reviewed-reference' &&
      record.providerId === 'openai' &&
      record.modelId === 'gpt-6.1-sol' &&
      record.sourcePriceList === 'Flex',
  );
  const { quoteId } = flexLedger.locations[0];
  for (const catalog of Object.values(catalogs)) {
    const quote = catalog.openai.models['gpt-6.1-sol'].pricing_view.groups
      .flatMap(({ quotes }) => quotes)
      .find((row) => row.quoteId === quoteId);
    quote.sourcePrice.cache_write = 9.99;
  }
  const negative = reconcileDisplayCoverage({
    ...rawReconciliationInputs(),
    coverage,
    displayCoverage,
    catalogs,
  });
  assert.equal(negative.status, 'failed');
  assert.ok(
    negative.failures.some(
      (failure) =>
        failure.code === 'content-mismatch' &&
        failure.quoteId === quoteId &&
        failure.field === 'sourcePrice',
    ),
    JSON.stringify(negative.failures),
  );
  const comparison = negative.sourceRecords
    .find(({ sourceRecordId }) => sourceRecordId === flexLedger.sourceRecordId)
    .comparisons.find(({ field }) => field === 'sourcePrice');
  assert.equal(comparison.status, 'mismatch');
  assert.equal(comparison.expected.cache_write, 1.25);
  assert.equal(comparison.actual.cache_write, 9.99);
  assert.equal(JSON.stringify(displayCoverage), coverageBytes);
  assert.equal(JSON.stringify(read('api/newapi/ratio_config.json')), nativeBytes);
});

test('reconciliation derives official expectations from raw records under lockstep artifact mutations', (t) => {
  const read = buildCandidate(t);
  const coverage = read('coverage.json');
  const displayCoverage = read('display-coverage.json');
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  const quoteId = 'us-openai-gpt-6.1-sol-standard';
  coverage.quotes.find((quote) => quote.quoteId === quoteId).sourcePrice.input = 999;
  coverage.quotes.find((quote) => quote.quoteId === quoteId).cnyCost.input = 6993;
  for (const catalog of Object.values(catalogs)) {
    const quote = catalog.openai.models['gpt-6.1-sol'].pricing_view.groups
      .flatMap(({ quotes }) => quotes)
      .find((row) => row.quoteId === quoteId);
    quote.sourcePrice.input = 999;
    quote.cnyCost.input = 6993;
  }
  const negative = reconcileDisplayCoverage({
    ...rawReconciliationInputs(),
    coverage,
    displayCoverage,
    catalogs,
  });
  assert.equal(negative.status, 'failed');
  for (const field of ['sourcePrice', 'cnyPrice'])
    assert.ok(
      negative.failures.some(
        (failure) =>
          failure.code === 'content-mismatch' &&
          failure.quoteId === quoteId &&
          failure.field === field,
      ),
      field,
    );
  const ledger = negative.sourceRecords.find(
    ({ sourceRecordId }) => sourceRecordId === 'official-record:' + quoteId,
  );
  assert.equal(ledger.comparisons.find(({ field }) => field === 'sourcePrice').expected.input, 2);
});

test('reconciliation rejects an omitted official group even when artifacts mark it non-displayed', (t) => {
  const read = buildCandidate(t);
  const coverage = read('coverage.json');
  const displayCoverage = read('display-coverage.json');
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  const quoteId = 'us-openai-gpt-6.1-sol-standard';
  const sourceRecordId = 'official-record:' + quoteId;
  coverage.quotes = coverage.quotes.filter((quote) => quote.quoteId !== quoteId);
  for (const catalog of Object.values(catalogs)) {
    const view = catalog.openai.models['gpt-6.1-sol'].pricing_view;
    view.groups = view.groups.filter(({ quotes }) =>
      quotes.every((quote) => quote.quoteId !== quoteId),
    );
  }
  const model = displayCoverage.models.find(
    ({ providerId, modelId }) => providerId === 'openai' && modelId === 'gpt-6.1-sol',
  );
  model.quoteIds = model.quoteIds.filter((id) => id !== quoteId);
  model.groups = model.groups.filter(({ quoteIds }) => !quoteIds.includes(quoteId));
  const ledger = displayCoverage.sourceRecords.find(
    (record) => record.sourceRecordId === sourceRecordId,
  );
  ledger.disposition = 'not-displayed';
  ledger.locations = [];
  ledger.notDisplayedReason = 'source-record-not-in-display-catalog';
  ledger.comparisons = [];
  const negative = reconcileDisplayCoverage({
    ...rawReconciliationInputs(),
    coverage,
    displayCoverage,
    catalogs,
  });
  assert.equal(negative.status, 'failed');
  assert.ok(
    negative.failures.some(
      ({ code, sourceRecordId: id }) => code === 'missing-candidate-quote' && id === sourceRecordId,
    ),
    JSON.stringify(negative.failures),
  );
  assert.ok(
    negative.failures.some(
      ({ code, sourceRecordId: id }) => code === 'missing-source-location' && id === sourceRecordId,
    ),
  );
});

test('reconciliation derives upstream expectations from the fixed raw snapshot under lockstep mutations', (t) => {
  const read = buildCandidate(t);
  const coverage = read('coverage.json');
  const displayCoverage = read('display-coverage.json');
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  const model = coverage.models.find(
    ({ providerId, modelId }) => providerId === 'moonshotai-cn' && modelId === 'kimi-k2.6',
  );
  const quoteId = model.upstreamPrice.quoteId;
  model.upstreamPrice.sourcePrice.input = 999;
  model.upstreamPrice.cnyCost.input = 999;
  for (const catalog of Object.values(catalogs)) {
    const view = catalog['moonshotai-cn'].models['kimi-k2.6'].pricing_view;
    const quote = view.groups
      .flatMap(({ quotes }) => quotes)
      .find((row) => row.quoteId === quoteId);
    quote.sourcePrice.input = 999;
    quote.cnyCost.input = 999;
    quote.displayRows.find(({ usageKey, tier }) => usageKey === 'input' && !tier).amount = 999;
    quote.displayRows.find(({ usageKey, tier }) => usageKey === 'input' && !tier).cnyAmount = 999;
    view.summary.input = 999;
  }
  const negative = reconcileDisplayCoverage({
    ...rawReconciliationInputs(),
    coverage,
    displayCoverage,
    catalogs,
  });
  assert.equal(negative.status, 'failed');
  assert.ok(
    negative.failures.some(
      (failure) =>
        failure.code === 'content-mismatch' &&
        failure.quoteId === quoteId &&
        failure.field === 'sourcePrice',
    ),
    JSON.stringify(negative.failures),
  );
});

test('reconciliation detects omitted nested rows and consistently miscalculated summaries', (t) => {
  const read = buildCandidate(t);
  const input = {
    ...rawReconciliationInputs(),
    coverage: read('coverage.json'),
    displayCoverage: read('display-coverage.json'),
    catalogs: {
      en: read('api/all.json'),
      zh: read('api/i18n/zh/all.json'),
      ja: read('api/i18n/ja/all.json'),
    },
  };
  const billingHash = createHash('sha256')
    .update(read.bytes('api/newapi/ratio_config.json'))
    .digest('hex');
  const glmQuoteId = 'cn-zhipu-glm-4.7-standard';
  const seedanceModelId = 'doubao-seedance-2-5-260628';
  for (const catalog of Object.values(input.catalogs)) {
    const glm = catalog.zhipuai.models['glm-4.7'].pricing_view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ quoteId }) => quoteId === glmQuoteId);
    glm.displayRows = glm.displayRows.filter(
      ({ rowId }) => !rowId.startsWith('cost:short_output:'),
    );

    const seedance = catalog.volcengine.models[seedanceModelId].pricing_view;
    const selected = seedance.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ selected }) => selected);
    for (const row of selected.displayRows) {
      row.amount += 100;
      row.cnyAmount += 100;
    }
    seedance.summary.minimum += 100;
    seedance.summary.maximum += 100;
  }
  const result = reconcileDisplayCoverage(input);
  assert.equal(result.status, 'failed');
  assert.ok(
    result.failures.some(({ field, quoteId }) => field === 'displayRows' && quoteId === glmQuoteId),
  );
  assert.ok(
    result.failures.some(
      ({ code, modelId }) => code === 'summary-mismatch' && modelId === seedanceModelId,
    ),
  );
  assert.ok(
    result.failures.some(
      ({ field, modelId }) => field === 'displayRows' && modelId === seedanceModelId,
    ),
  );
  assert.ok(!result.failures.some(({ code }) => code === 'locale-view-mismatch'));
  assert.equal(
    createHash('sha256').update(read.bytes('api/newapi/ratio_config.json')).digest('hex'),
    billingHash,
  );
});

test('token, task, media, and generic reference quotes expose structured display rows', (t) => {
  const read = buildCandidate(t);
  const catalog = read('api/all.json');
  const quotesFor = (provider, model) =>
    catalog[provider].models[model].pricing_view.groups.flatMap(({ quotes }) => quotes);
  const flex = quotesFor('openai', 'gpt-6.1-sol').find(
    ({ originalQuote }) => originalQuote?.priceList === 'Flex',
  );
  const flexCacheWrite = flex.displayRows.find(
    ({ usageKey, tier }) => usageKey === 'cache_write' && !tier,
  );
  assert.deepEqual(
    {
      amount: flexCacheWrite.amount,
      currency: flexCacheWrite.currency,
      unit: flexCacheWrite.unit,
      cnyAmount: flexCacheWrite.cnyAmount,
    },
    { amount: 1.25, currency: 'USD', unit: 'per_million_tokens', cnyAmount: 8.75 },
  );
  assert.ok(flex.displayRows.some(({ tier }) => tier?.size === 272000));

  const seedance = quotesFor('volcengine', 'doubao-seedance-2-5-260628');
  const selected = seedance.find(({ selected }) => selected);
  assert.equal(selected.displayRows.length, 6);
  assert.ok(selected.displayRows.every(({ unit }) => unit === 'per_million_tokens'));
  const reference4k = seedance.find(({ outputKind }) => outputKind === 'model-reference');
  assert.deepEqual(
    reference4k.displayRows.map(({ amount, conditions }) => [amount, conditions.resolution]),
    [
      [31, '4K'],
      [19, '4K'],
    ],
  );
  assert.match(reference4k.originalQuote.rawFees.minimumUsage, /successful video tasks/);
  assert.match(reference4k.originalQuote.rawFees.draft, /separately charged/);

  const gemini = quotesFor('google', 'gemini-3.8-flash').find(
    ({ outputKind }) => outputKind === 'model-reference',
  );
  const storage = gemini.displayRows.find(({ usageKey }) => usageKey === 'storage');
  assert.deepEqual(
    { amount: storage.amount, unit: storage.unit, cnyAmount: storage.cnyAmount },
    { amount: 0.5, unit: 'per_million_token_hours', cnyAmount: 3.5 },
  );
  const search = gemini.displayRows.find(({ usageKey }) => usageKey === 'Google Search');
  assert.equal(search.unit, 'per_thousand_search_queries');
  assert.match(search.conditions.condition, /First5000/);

  const deepseek = quotesFor('deepseek', 'deepseek-v4-pro').find(({ selected }) => selected);
  assert.equal(deepseek.outputKind, 'model');
  assert.equal(deepseek.syncable, true);
  const offPeak = deepseek.displayRows.find(
    ({ usageKey, rowId }) => usageKey === 'input' && rowId === 'cost:input',
  );
  assert.equal(offPeak.amount, 4.5);
  assert.equal(offPeak.cnyAmount, 4.5);
  assert.equal(deepseek.sourcePrice.schedule.timezone, 'Asia/Shanghai');
  assert.equal(
    deepseek.conditions.scheduleApplicability,
    'weekdays-ignore-chinese-legal-holidays-and-adjusted-workdays',
  );
});

test('fixed reviewed references retain scheduled rates, explicit applicability and source identity', (t) => {
  const read = buildCandidate(t);
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  const view = (catalog, provider, model) => catalog[provider].models[model].pricing_view;
  const references = (catalog, provider, model) =>
    view(catalog, provider, model)
      .groups.flatMap(({ quotes }) => quotes)
      .filter(({ outputKind }) => outputKind === 'model-reference');
  const gemini = references(catalogs.en, 'google', 'gemini-3.8-flash')[0];
  const byId = new Map(gemini.displayRows.map((row) => [row.rowId, row]));
  assert.equal(byId.get('fees:0:input').conditions.validThrough, '2026-12-31');
  assert.deepEqual(byId.get('raw:next:storage'), {
    rowId: 'raw:next:storage',
    usageKey: 'storage',
    amount: 1,
    currency: 'USD',
    unit: 'per_million_token_hours',
    cnyAmount: 7,
    cnyCurrency: 'CNY',
    conditions: { effectiveAfter: '2026-12-31', priceState: 'announced' },
  });
  assert.equal(byId.get('service:Batch:input').amount, 0.375);
  assert.equal(byId.get('service:Flex:next:input').conditions.serviceTier, 'Flex');
  assert.equal(byId.get('service:Priority:output').amount, 6.75);

  const minimax = references(catalogs.en, 'minimax-cn', 'MiniMax-M3')[0];
  assert.match(minimax.displayRows[0].conditions.officialCondition, /defaults standard/);
  assert.ok(!Object.hasOwn(minimax.displayRows[0].conditions, '0'));
  const volces = references(catalogs.en, 'volcengine', 'doubao-seed-2-0-lite-260428')[0];
  const storage = volces.displayRows.find(({ usageKey }) => usageKey === 'explicitCacheStorage');
  assert.equal(storage.amount, 0.017);
  assert.equal(storage.unit, 'CNY/million_token_hours');
  assert.equal(volces.displayRows[0].conditions.inputInterval, '[0,32000]');
  const held = references(catalogs.en, 'volcengine', 'doubao-seedance-2-5-260628')[0];
  assert.equal(held.status, 'validation-held');
  assert.equal(held.verification.actual4kBillingVerified, false);

  const coverage = read('coverage.json');
  const displayCoverage = read('display-coverage.json');
  const imageId = 'image-01-live';
  const imageIn = (models) =>
    models.find(({ providerId, modelId }) => providerId === 'minimax-cn' && modelId === imageId);
  const imageCoverage = imageIn(displayCoverage.models);
  imageCoverage.selectedQuoteId = null;
  imageCoverage.categories = ['single-token'];
  imageCoverage.groups[0].groupId = 'bogus';
  imageIn(coverage.models).selectedQuoteId = null;
  const deepseek = displayCoverage.models.find(
    ({ providerId, modelId }) => providerId === 'deepseek' && modelId === 'deepseek-v4-pro',
  );
  assert.ok(!deepseek.categories.includes('multimedia-usage'));
  for (const catalog of Object.values(catalogs)) {
    const openai = view(catalog, 'openai', 'gpt-6.1-sol');
    const group = openai.groups.find(({ priceList }) => priceList === 'Flex');
    group.priceList = group.quotes[0].priceList = 'Batch';
    group.endpoint = group.quotes[0].endpoint = 'unreviewed endpoint';

    const google = references(catalog, 'google', 'gemini-3.8-flash')[0];
    google.displayRows = google.displayRows.filter(
      ({ conditions }) => conditions.priceState === undefined,
    );
    const seedance = references(catalog, 'volcengine', 'doubao-seedance-2-5-260628')[0];
    delete seedance.verification;

    const image = view(catalog, 'minimax-cn', imageId);
    image.selectedQuoteId = null;
    image.summary = { kind: 'reference-only', status: image.status };
  }
  const negative = reconcileDisplayCoverage({
    ...rawReconciliationInputs(),
    coverage,
    displayCoverage,
    catalogs,
  });
  assert.equal(negative.status, 'failed');
  for (const [modelId, field] of [
    ['gpt-6.1-sol', 'quoteIdentity'],
    ['gpt-6.1-sol', 'groupIdentity'],
    ['gemini-3.8-flash', 'displayRows'],
    ['doubao-seedance-2-5-260628', 'verification'],
  ]) {
    assert.ok(
      negative.failures.some((row) => row.modelId === modelId && row.field === field),
      modelId + ' ' + field,
    );
  }
  for (const code of [
    'model-selection-mismatch',
    'model-category-mismatch',
    'coverage-view-group-mismatch',
    'summary-mismatch',
  ])
    assert.ok(
      negative.failures.some((row) => row.modelId === imageId && row.code === code),
      code,
    );
});

test('unselected upstream meters stay internal while selected upstream rows remain reconcilable', (t) => {
  const read = buildCandidate(t);
  const getView = (catalog, provider, model) => catalog[provider].models[model].pricing_view;
  const catalogs = localizedCatalogs(read);
  const getUpstream = (view) =>
    view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ sourceRecordId }) => sourceRecordId.startsWith('upstream:'));
  for (const [provider, model] of [
    ['mistral', 'voxtral-small-2507'],
    ['google', 'gemini-3.1-flash-live-preview'],
    ['openai', 'gpt-6.1-sol'],
  ]) {
    assert.equal(getUpstream(getView(catalogs.en, provider, model)), undefined);
    const ledger = read('display-coverage.json').sourceRecords.find(
      (record) => record.providerId === provider && record.modelId === model && record.sourceType === 'upstream',
    );
    assert.equal(ledger.disposition, 'not-displayed');
    assert.equal(ledger.notDisplayedReason, 'user-hidden-unselected-upstream-reference');
  }
  const selected = getUpstream(getView(catalogs.en, 'openai', 'gpt-5.4'));
  assert.equal(selected.selected, true);
  assert.equal(selected.syncable, true);
  assert.equal(selected.displayRows.length, 9);
  assert.ok(selected.displayRows.every((row) => row.unit === 'per_million_tokens'));
  assert.ok(selected.displayRows.every((row) => row.currency === 'USD' && row.cnyAmount !== null));

  const coverage = read('coverage.json');
  const displayCoverage = read('display-coverage.json');
  for (const catalog of Object.values(catalogs)) {
    const upstream = getUpstream(getView(catalog, 'openai', 'gpt-5.4'));
    upstream.displayRows[0].cnyAmount = 8.029;
    upstream.displayRows[0].cnyCurrency = 'CNY';
    const model = getView(catalog, 'minimax', 'image-01');
    model.status = 'ready';
    model.providerId = 'other-provider';
    const sol = getView(catalog, 'openai', 'gpt-6.1-sol');
    sol.groups.find(({ priceList }) => priceList === 'Flex').kind = 'status';
  }
  const solRow = displayCoverage.models.find(
    ({ providerId, modelId }) => providerId === 'openai' && modelId === 'gpt-6.1-sol',
  );
  solRow.categories = solRow.categories.filter((category) => category !== 'multi-service-tier');
  const negative = reconcileDisplayCoverage({
    ...rawReconciliationInputs(),
    coverage,
    displayCoverage,
    catalogs,
  });
  for (const [modelId, field] of [
    ['gpt-5.4', 'displayRows'],
    ['image-01', 'status'],
    ['image-01', 'providerId'],
    ['gpt-6.1-sol', 'groupKind'],
  ]) {
    assert.ok(
      negative.failures.some((row) => row.modelId === modelId && row.field === field),
      modelId + ' ' + field,
    );
  }
  assert.ok(
    negative.failures.some(
      ({ code, modelId }) => code === 'model-category-mismatch' && modelId === 'gpt-6.1-sol',
    ),
  );
});

test('summaries use only selected prices and never choose an arbitrary unit', (t) => {
  const read = buildCandidate(t);
  const catalog = read('api/all.json');
  const seedance = catalog.volcengine.models['doubao-seedance-2-5-260628'].pricing_view;
  assert.deepEqual(seedance.summary, {
    kind: 'range',
    quoteId: 'volcengine--doubao-seedance-2-5-260628--cn-beijing-task-online-original',
    currency: 'CNY',
    unit: 'per_million_tokens',
    minimum: 42,
    maximum: 77,
    resolutions: ['480p', '720p', '1080p'],
    hasAdditionalUnits: false,
    hasMoreConditions: true,
  });
  assert.ok(!JSON.stringify(seedance.summary).includes('4K'));

  const multiUnit = catalog['minimax-cn'].models['MiniMax-H3'].pricing_view.summary;
  assert.equal(multiUnit.kind, 'multiple-units');
  assert.equal(multiUnit.messageKey, 'multiple-billing-units');
  assert.deepEqual(multiUnit.units, ['per_count', 'per_second']);
  assert.equal(multiUnit.minimum, undefined);

  const single = Object.values(catalog)
    .flatMap((provider) => Object.values(provider.models))
    .find(
      (model) =>
        model.pricing_view?.selectedQuoteId &&
        model.pricing_view.groups.some(({ quotes }) =>
          quotes.some(
            (quote) => quote.selected && quote.outputKind === 'model' && !quote.sourcePrice?.tiers,
          ),
        ),
    );
  assert.ok(single);
  assert.equal(single.pricing_view.summary.kind, 'single-token');

  const unavailable = catalog.minimax.models['image-01'].pricing_view;
  assert.equal(unavailable.status, 'not-offered');
  assert.equal(unavailable.summary.kind, 'unavailable');
  assert.deepEqual(unavailable.groups, []);

  const primaryRead = buildCandidate(t, (official) => {
    official.records.find(({ id }) => id === 'cn-minimax-MiniMax-H3-video').display = {
      primaryUnit: 'per_second',
    };
  });
  const primary =
    primaryRead('api/all.json')['minimax-cn'].models['MiniMax-H3'].pricing_view.summary;
  assert.equal(primary.kind, 'range');
  assert.equal(primary.unit, 'per_second');
  assert.equal(primary.minimum, 0.5);
  assert.equal(primary.maximum, 0.8);
  assert.equal(primary.hasAdditionalUnits, true);
  assert.equal(primary.hasMoreConditions, true);
});

test('task summaries mark quote-wide charging conditions even with one unit and no tier predicate', (t) => {
  const read = buildCandidate(t);
  const catalog = read('api/all.json');
  for (const modelId of ['doubao-seedream-5-0-flash-260915', 'doubao-seedance-1-0-pro-250528']) {
    const view = catalog.volcengine.models[modelId].pricing_view;
    assert.ok(Object.keys(view.groups[0].quotes[0].originalQuote.conditions).length > 0);
    assert.equal(view.summary.hasMoreConditions, true, modelId);
  }
});

test('all nested and generic charge shapes are rows, while numeric metadata stays conditional', (t) => {
  const read = buildCandidate(t);
  const glm = read('api/all.json')
    .zhipuai.models['glm-4.7'].pricing_view.groups.flatMap(({ quotes }) => quotes)
    .find(({ quoteId }) => quoteId === 'cn-zhipu-glm-4.7-standard');
  const glmRows = new Map(glm.displayRows.map((row) => [row.rowId, row]));
  assert.equal(glmRows.get('cost:short_output:input').amount, 2);
  assert.equal(glmRows.get('cost:short_output:output').amount, 8);
  assert.equal(glmRows.get('cost:short_output:cache_read').amount, 0.4);
  assert.deepEqual(glmRows.get('cost:short_output:input').conditions.maxInput, 31999);
  assert.deepEqual(glmRows.get('cost:short_output:input').conditions.maxOutput, 199);
  assert.ok(!glm.displayRows.some(({ usageKey }) => ['maxInput', 'maxOutput'].includes(usageKey)));

  const fixtureRead = buildCandidate(t, (official) => {
    for (const [model, provider] of [
      ['doubao-seedream-5-0-pro-260628', 'volcengine'],
      ['ernie-5.1', 'qianfan'],
    ]) {
      const reference = official.excludedQuotes.find(
        ({ officialModel }) => officialModel === model,
      );
      reference.provider = provider;
      official.records.push({
        id: 'fixture-catalog-identity:' + model,
        provider,
        model,
        priceList: 'Fixture catalog identity',
        origin: 'domestic',
        currency: 'CNY',
        required: [],
        cost: {},
        source: reference.source,
      });
    }
  });
  const catalog = fixtureRead('api/all.json');
  const seedream = catalog.volcengine.models['doubao-seedream-5-0-pro-260628'].pricing_view.groups
    .flatMap(({ quotes }) => quotes)
    .find(({ outputKind }) => outputKind === 'model-reference');
  const seedreamRows = new Map(seedream.displayRows.map((row) => [row.rowId, row]));
  assert.equal(seedreamRows.get('raw-fees:singleImageOutput:0').amount, 0.3);
  assert.equal(seedreamRows.get('raw-fees:singleImageOutput:1').amount, 0.6);
  assert.equal(seedreamRows.get('raw-fees:layerDecompositionOutput:0').amount, 0.15);
  assert.equal(seedreamRows.get('raw-fees:layerDecompositionOutput:1').amount, 0.3);
  assert.equal(
    seedreamRows.get('raw-fees:input').sourceValue,
    'first image free, second onward0.02',
  );
  assert.equal(
    seedreamRows.get('raw-fees:singleImageOutput:0').conditions.outputPixelCutoff,
    2610000,
  );
  assert.ok(!seedream.displayRows.some(({ usageKey }) => usageKey === 'outputPixelCutoff'));

  const ernie = catalog.qianfan.models['ernie-5.1'].pricing_view.groups
    .flatMap(({ quotes }) => quotes)
    .find(({ outputKind }) => outputKind === 'model-reference');
  assert.deepEqual(
    ernie.displayRows.map(({ usageKey, amount, conditions }) => [
      usageKey,
      amount,
      conditions.officialCondition,
    ]),
    [
      ['input', 0.004, 'input<=32k'],
      ['output', 0.018, 'input<=32k'],
      ['input', 0.006, '32k<input<=128k'],
      ['output', 0.022, '32k<input<=128k'],
    ],
  );
  assert.ok(!ernie.displayRows.some(({ usageKey }) => usageKey === 'thresholdTokens'));
});

test('generic display amounts use candidate precision normalization', (t) => {
  const read = buildCandidate(t);
  const wan = read('api/all.json')
    .alibaba.models['wan3.0-video'].pricing_view.groups.flatMap(({ quotes }) => quotes)
    .find(({ sourceCurrency }) => sourceCurrency === 'USD');
  const row = wan.displayRows.find(({ amount }) => amount === 0.1);
  assert.equal(row.cnyAmount, 0.7);
});

test('selected per-image models are not categorized as single-token', (t) => {
  const read = buildCandidate(t);
  const row = read('display-coverage.json').models.find(
    ({ providerId, modelId }) => providerId === 'minimax-cn' && modelId === 'image-01-live',
  );
  assert.ok(row.selectedQuoteId);
  assert.deepEqual(
    row.categories.filter((category) => ['single-token', 'multimedia-usage'].includes(category)),
    ['multimedia-usage'],
  );
  const image = read('api/all.json')['minimax-cn'].models['image-01-live'].pricing_view;
  assert.deepEqual(image.summary, {
    kind: 'fixed',
    quoteId: row.selectedQuoteId,
    currency: 'CNY',
    unit: 'per_image',
    amount: 0.025,
    hasMoreConditions: false,
  });
  assert.ok(row.categories.includes('multimedia-usage'));
});

test('fixed reviewed rates declare mutually exclusive branches and reject lost applicability', (t) => {
  const read = buildCandidate(t);
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  for (const catalog of Object.values(catalogs)) {
    for (const id of ['glm-4.7', 'glm-4.5-air']) {
      const { pricing_view: view } = catalog.zhipuai.models[id];
      const quote = view.groups.flatMap(({ quotes }) => quotes).find(({ syncable }) => syncable);
      const rows = new Map(quote.displayRows.map((row) => [row.rowId, row]));
      for (const key of ['input', 'output', 'cache_read']) {
        assert.equal(rows.get('cost:' + key).conditions.minOutput, 200);
        const short = rows.get('cost:short_output:' + key).conditions;
        assert.deepEqual([short.maxInput, short.maxOutput], [31999, 199]);
        assert.equal(rows.get('cost:tier-0:' + key).tier.size, 31999);
        assert.equal(rows.get('cost:tier-0:' + key).conditions.minOutput, undefined);
      }
      delete rows.get('cost:input').conditions.minOutput;
    }
  }
  const result = reconcileDisplayCoverage({
    ...rawReconciliationInputs(),
    coverage: read('coverage.json'),
    displayCoverage: read('display-coverage.json'),
    catalogs,
  });
  for (const modelId of ['glm-4.7', 'glm-4.5-air'])
    assert.ok(
      result.failures.some(
        (failure) => failure.modelId === modelId && failure.field === 'displayRows',
      ),
    );
});

test('the reviewed input image equivalent is displayed and its omission fails reconciliation', (t) => {
  const read = buildCandidate(t);
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  let quoteId;
  for (const catalog of Object.values(catalogs)) {
    const { pricing_view: view } = catalog.google.models['gemini-3-pro-image'];
    const quote = view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ originalQuote }) => originalQuote?.inputImageEquivalent);
    quoteId = quote.quoteId;
    assert.equal(quote.syncable, false);
    assert.deepEqual(
      quote.displayRows.find(({ rowId }) => rowId === 'image-input-equivalent'),
      {
        rowId: 'image-input-equivalent',
        usageKey: 'image_input_equivalent',
        amount: 0.0011,
        currency: 'USD',
        unit: 'per_image',
        cnyAmount: 0.0077,
        cnyCurrency: 'CNY',
        conditions: { inputTokens: 560 },
        approximate: true,
      },
    );
    quote.displayRows = quote.displayRows.filter(({ rowId }) => rowId !== 'image-input-equivalent');
  }
  const result = reconcileDisplayCoverage({
    ...rawReconciliationInputs(),
    coverage: read('coverage.json'),
    displayCoverage: read('display-coverage.json'),
    catalogs,
  });
  assert.ok(
    result.failures.some(
      (failure) => failure.quoteId === quoteId && failure.field === 'displayRows',
    ),
  );
});

test('image equivalents supplement token tariffs that are supplied only by candidateCost', (t) => {
  const model = 'gemini-3-pro-image';
  const setup = (official) => {
    const source = official.excludedQuotes.find(({ officialModel }) => officialModel === model);
    delete source.fees;
    delete source.tools;
  };
  const read = buildCandidate(t, setup);
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  let quoteId;
  for (const catalog of Object.values(catalogs)) {
    const { pricing_view: view } = catalog.google.models[model];
    const quote = view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ originalQuote }) => originalQuote?.inputImageEquivalent);
    quoteId = quote.quoteId;
    const tokenRows = quote.displayRows.filter(({ unit }) => unit === 'per_million_tokens');
    assert.deepEqual(
      tokenRows.map(({ usageKey, amount, cnyAmount }) => [usageKey, amount, cnyAmount]),
      [
        ['input', 2, 14],
        ['input_image', 2, 14],
        ['output', 12, 84],
        ['output_image', 120, 840],
      ],
    );
    assert.deepEqual(
      quote.displayRows.filter(({ unit }) => unit === 'per_image').map(({ amount }) => amount),
      [0.0011, 0.134, 0.24],
    );
    quote.displayRows = quote.displayRows.filter(({ unit }) => unit !== 'per_million_tokens');
  }
  const inputs = rawReconciliationInputs();
  setup(inputs.official);
  const result = reconcileDisplayCoverage({
    ...inputs,
    coverage: read('coverage.json'),
    displayCoverage: read('display-coverage.json'),
    catalogs,
  });
  assert.ok(
    result.failures.some(
      (failure) => failure.quoteId === quoteId && failure.field === 'displayRows',
    ),
  );
});

test('candidateCost completes partially itemized Gemini rates in every locale', (t) => {
  const model = 'gemini-3-pro-image';
  const setup = (official) => {
    const source = official.excludedQuotes.find(({ officialModel }) => officialModel === model);
    source.fees = source.fees.filter(({ name }) => name !== 'output_image');
  };
  const read = buildCandidate(t, setup);
  const catalogs = {
    en: read('api/all.json'),
    zh: read('api/i18n/zh/all.json'),
    ja: read('api/i18n/ja/all.json'),
  };
  const quotes = Object.values(catalogs).map((catalog) =>
    catalog.google.models[model].pricing_view.groups
      .flatMap(({ quotes }) => quotes)
      .find(({ originalQuote }) => originalQuote?.inputImageEquivalent),
  );
  for (const { displayRows } of quotes) {
    assert.deepEqual(
      displayRows
        .filter(({ unit }) => unit === 'per_million_tokens')
        .map(({ rowId, usageKey, amount, currency, cnyAmount }) => [
          rowId,
          usageKey,
          amount,
          currency,
          cnyAmount,
        ]),
      [
        ['fees:0:input', 'input', 2, 'USD', 14],
        ['fees:1:input_image', 'input_image', 2, 'USD', 14],
        ['fees:2:output', 'output', 12, 'USD', 84],
        ['candidate-cost:output_image', 'output_image', 120, 'USD', 840],
      ],
    );
    assert.equal(displayRows.filter(({ approximate }) => approximate).length, 3);
    assert.equal(displayRows.filter(({ usageKey }) => usageKey === 'Google Search').length, 1);
  }

  const { quoteId, displayRows } = quotes[0];
  const inputs = rawReconciliationInputs();
  setup(inputs.official);
  const candidate = {
    ...inputs,
    coverage: read('coverage.json'),
    displayCoverage: read('display-coverage.json'),
    catalogs,
  };
  assert.equal(reconcileDisplayCoverage(candidate).status, 'passed');
  for (const { rowId } of displayRows) {
    // Simulate the same omission in all locales so only the source audit detects it.
    for (const quote of quotes)
      quote.displayRows = displayRows.filter((row) => row.rowId !== rowId);
    const result = reconcileDisplayCoverage(candidate);
    assert.ok(
      result.failures.some(
        (failure) => failure.quoteId === quoteId && failure.field === 'displayRows',
      ),
      `Expected an independent source mismatch after removing ${rowId}`,
    );
  }
});

test('candidateCost deduplicates only fees with matching amount, currency, unit and applicability', (t) => {
  const model = 'gemini-3-pro-image';
  const read = buildCandidate(t, (official) => {
    const source = official.excludedQuotes.find(({ officialModel }) => officialModel === model);
    // Give each explicit fee one independent reason to differ from the candidate rate.
    const differences = {
      input: { amount: 3 },
      input_image: { currency: 'CNY' },
      output: { unit: 'per_thousand_tokens' },
      output_image: { condition: 'Batch only' },
    };
    for (const fee of source.fees) Object.assign(fee, differences[fee.name]);
  });
  const view = read('api/all.json').google.models[model].pricing_view;
  const { displayRows } = view.groups
    .flatMap(({ quotes }) => quotes)
    .find(({ originalQuote }) => originalQuote?.inputImageEquivalent);
  const rates = displayRows
    .filter(({ rowId }) => rowId.startsWith('fees:') || rowId.startsWith('candidate-cost:'))
    .map(({ rowId, amount, currency, unit, conditions }) => [
      rowId,
      amount,
      currency,
      unit,
      conditions,
    ]);
  assert.deepEqual(rates, [
    ['fees:0:input', 3, 'USD', 'per_million_tokens', {}],
    ['fees:1:input_image', 2, 'CNY', 'per_million_tokens', {}],
    ['fees:2:output', 12, 'USD', 'per_thousand_tokens', {}],
    ['fees:3:output_image', 120, 'USD', 'per_million_tokens', { condition: 'Batch only' }],
    ['candidate-cost:input', 2, 'USD', 'per_million_tokens', {}],
    ['candidate-cost:input_image', 2, 'USD', 'per_million_tokens', {}],
    ['candidate-cost:output', 12, 'USD', 'per_million_tokens', {}],
    ['candidate-cost:output_image', 120, 'USD', 'per_million_tokens', {}],
  ]);
});

test('raw rates survive equal itemized amounts with different currency, unit or conditions', (t) => {
  const model = 'gemini-3.1-pro-preview';
  const edit = (official) => {
    const reference = official.excludedQuotes.find(
      (quote) => quote.officialModel === model && quote.raw?.tiers?.length,
    );
    const highFee = (usage) => reference.fees.find((fee) => fee.name === usage && fee.condition);
    highFee('input').currency = 'EUR';
    highFee('output').condition = 'Entire request prompt >300000 input tokens.';
    highFee('cache_read').unit = 'per_thousand_tokens';
  };
  const read = buildCandidate(t, edit);
  const catalogs = localizedCatalogs(read);
  for (const catalog of Object.values(catalogs)) {
    const quote = modelQuotes(catalog, 'google', model).find((q) => q.originalQuote?.raw?.tiers);
    const high = quote.displayRows.filter(({ rowId }) => rowId.startsWith('raw:tier-0:'));
    assert.deepEqual(
      high.map(({ usageKey, amount, currency, unit, cnyAmount, conditions }) => [
        usageKey,
        amount,
        currency,
        unit,
        cnyAmount,
        conditions.above,
      ]),
      [
        ['input', 4, 'USD', 'per_million_tokens', 28, 200000],
        ['output', 18, 'USD', 'per_million_tokens', 126, 200000],
        ['cache_read', 0.4, 'USD', 'per_million_tokens', 2.8, 200000],
      ],
    );
    const fees = quote.displayRows.filter(({ rowId }) => rowId.startsWith('fees:'));
    assert.deepEqual(
      fees.map(({ usageKey, currency, unit, conditions }) => [
        usageKey,
        currency,
        unit,
        conditions.condition,
      ]),
      [
        ['input', 'EUR', 'per_million_tokens', 'Entire request prompt >200000 input tokens.'],
        ['output', 'USD', 'per_million_tokens', 'Entire request prompt >300000 input tokens.'],
        ['cache_read', 'USD', 'per_thousand_tokens', 'Entire request prompt >200000 input tokens.'],
      ],
    );
    quote.displayRows = quote.displayRows.filter(({ rowId }) => rowId !== 'raw:tier-0:input');
  }
  const inputs = rawReconciliationInputs();
  edit(inputs.official);
  const result = reconcileDisplayCoverage({
    ...inputs,
    coverage: read('coverage.json'),
    displayCoverage: read('display-coverage.json'),
    catalogs,
  });
  assert.ok(
    result.failures.some((failure) => failure.modelId === model && failure.field === 'displayRows'),
  );
});

test('independent audit rejects altered native identity, cache TTL and example amount', (t) => {
  const read = buildCandidate(t);
  const inputs = {
    ...rawReconciliationInputs(),
    coverage: read('coverage.json'),
    displayCoverage: read('display-coverage.json'),
  };
  const cases = [
    [
      'anthropic',
      'claude-haiku-5-5',
      'nativeKey',
      (quote) => {
        quote.nativeKey = 'wrong-native-identity';
      },
    ],
    [
      'anthropic',
      'claude-haiku-5-5',
      'displayFeeTerms',
      (quote) => {
        delete quote.displayFeeTerms;
      },
    ],
    [
      'alibaba-cn',
      'wan3.0-video',
      'displayExamples',
      (quote) => {
        quote.displayExamples[0].amount = 999;
      },
    ],
  ];
  for (const [provider, model, field, mutate] of cases) {
    const catalogs = localizedCatalogs(read);
    for (const catalog of Object.values(catalogs)) {
      mutate(modelQuotes(catalog, provider, model).find(({ selected }) => selected));
    }
    const result = reconcileDisplayCoverage({ ...inputs, catalogs });
    assert.ok(
      result.failures.some(
        (failure) =>
          failure.providerId === provider && failure.modelId === model && failure.field === field,
      ),
      `Expected independent reconciliation to reject changed ${field}`,
    );
  }
});

test('independent audit rejects a false currency basis or price explanation', (t) => {
  const read = buildCandidate(t);
  const inputs = { ...rawReconciliationInputs(), coverage: read('coverage.json') };
  const cases = [
    [
      'openai',
      'gpt-5.4',
      'originalCurrencyEligible',
      (quote) => {
        quote.originalCurrencyEligible = false;
      },
    ],
    [
      'anthropic',
      'claude-haiku-5-5',
      'reason',
      (quote) => {
        quote.reason = 'model-not-offered';
      },
    ],
  ];
  for (const [provider, model, field, mutate] of cases) {
    const catalogs = localizedCatalogs(read);
    for (const catalog of Object.values(catalogs)) {
      const quote = modelQuotes(catalog, provider, model).find((quote) => quote.selected);
      mutate(quote);
    }
    const result = reconcileDisplayCoverage({
      ...inputs,
      catalogs,
      displayCoverage: read('display-coverage.json'),
    });
    assert.ok(
      result.failures.some(
        (failure) =>
          failure.providerId === provider && failure.modelId === model && failure.field === field,
      ),
      `Expected independent reconciliation to reject changed ${field}`,
    );
  }
  const displayCoverage = read('display-coverage.json');
  const model = displayCoverage.models.find((model) => model.notDisplayedReason);
  model.notDisplayedReason = 'wrong-exclusion-reason';
  const result = reconcileDisplayCoverage({
    ...inputs,
    displayCoverage,
    catalogs: localizedCatalogs(read),
  });
  assert.ok(
    result.failures.some(
      (failure) =>
        failure.providerId === model.providerId &&
        failure.modelId === model.modelId &&
        failure.field === 'notDisplayedReason',
    ),
  );
});

test('model state and absence reason must match policy even when all candidate artifacts agree', (t) => {
  const read = buildCandidate(t);
  const inputs = rawReconciliationInputs();
  const cases = [
    ['minimax', 'image-01', 'not-offered', 'deprecated', 'model-deprecated'],
    ['minimax', 'image-01', 'not-offered', 'not-offered', 'wrong-exclusion-reason'],
    ['google', 'gemini-2.5-flash', 'deprecated', 'not-offered', 'naoshengyun-service-scope'],
  ];
  for (const [providerId, modelId, originalStatus, status, reason] of cases) {
    const coverage = read('coverage.json');
    const belongsToModel = (row) => row.providerId === providerId && row.modelId === modelId;
    const record = coverage.models.find(belongsToModel);
    assert.equal(record.status, originalStatus);
    Object.assign(record, { status, reason });
    const key = JSON.stringify([providerId, modelId]);
    const regenerated = buildDisplayData({
      records: new Map([[key, record]]),
      quotes: new Map(coverage.quotes.map((quote) => [quote.quoteId, quote])),
      selected: {},
      official: inputs.official,
      policy: inputs.policy,
    });
    const displayCoverage = read('display-coverage.json');
    displayCoverage.models[displayCoverage.models.findIndex(belongsToModel)] =
      regenerated.coverage.models[0];
    const catalogs = localizedCatalogs(read);
    for (const catalog of Object.values(catalogs)) {
      catalog[providerId].models[modelId].pricing_view = structuredClone(
        regenerated.views.get(key),
      );
    }
    assert.equal(regenerated.coverage.models[0].notDisplayedReason, reason);
    const result = reconcileDisplayCoverage({ ...inputs, coverage, displayCoverage, catalogs });
    const fields = result.failures.filter(belongsToModel).map((failure) => failure.field);
    if (originalStatus !== status)
      assert.ok(fields.includes('status'), `${modelId}: expected a status mismatch`);
    assert.ok(fields.includes('reason'), `${modelId}: expected a reason mismatch`);
    assert.ok(
      fields.includes('notDisplayedReason'),
      `${modelId}: expected a no-display reason mismatch`,
    );
  }
  const catalogs = localizedCatalogs(read);
  const modelId = 'image-01';
  catalogs.ja.minimax.models[modelId].cnyPrice.status = 'deprecated';
  const result = reconcileDisplayCoverage({
    ...inputs,
    coverage: read('coverage.json'),
    displayCoverage: read('display-coverage.json'),
    catalogs,
  });
  assert.ok(
    result.failures.some(
      (failure) =>
        failure.modelId === modelId &&
        failure.locale === 'ja' &&
        failure.field === 'cnyPrice.status',
    ),
  );
});

test('zero-rate summaries stay unavailable across the fixed catalog', (t) => {
  const read = buildCandidate(t);
  const catalog = read('api/all.json');
  const displayCoverage = read('display-coverage.json');
  const rates = (view) =>
    view.groups.flatMap(({ quotes }) => quotes).flatMap(({ displayRows }) => displayRows);
  for (const { providerId, modelId, categories } of displayCoverage.models) {
    const view = catalog[providerId].models[modelId].pricing_view;
    if (rates(view).some(({ amount, sourceValue }) => amount !== null || sourceValue)) continue;
    assert.equal(view.summary.kind, 'unavailable', providerId + '/' + modelId);
    assert.ok(!categories.includes('reference-only'), providerId + '/' + modelId);
  }
  assert.equal(
    catalog['alibaba-cn'].models['qwen3-asr-flash'].pricing_view.summary.status,
    'missing',
  );
});

test('coverage categories compose across the full catalog and retain lifecycle states', (t) => {
  const read = buildCandidate(t, undefined, (policy) => {
    useSnapshotWithKnownDeepSeekModels(t, policy, '6d80a46e');
  });
  const display = read('display-coverage.json');
  const catalog = read('api/all.json');
  const row = (providerId, modelId) =>
    display.models.find((model) => model.providerId === providerId && model.modelId === modelId);
  const sol = row('openai', 'gpt-6.1-sol');
  for (const category of ['token-tiers', 'cache-and-ttl', 'multi-service-tier', 'reference-only'])
    assert.ok(sol.categories.includes(category), category);
  const haiku = row('anthropic', 'claude-haiku-5-5');
  assert.ok(haiku.categories.includes('multi-region-endpoint'));
  const seedance = row('volcengine', 'doubao-seedance-2-5-260628');
  assert.ok(seedance.categories.includes('task-conditions'));
  assert.ok(seedance.categories.includes('multimedia-usage'));
  assert.ok(row('minimax', 'image-01').categories.includes('not-offered'));
  assert.ok(row('volcengine', 'doubao-seed-1-8-251228').categories.includes('deprecated'));

  const pendingRead = buildCandidate(t, (official) => {
    const current = official.records.find(({ id }) => id === 'cn-moonshot-kimi-k3.1-pro-standard');
    official.records.push({
      ...structuredClone(current),
      id: current.id + '-pending-display',
      effectiveAt: '2099-01-01T00:00:00Z',
    });
  });
  const pendingCatalog = pendingRead('api/all.json');
  const pendingView = pendingCatalog['moonshotai-cn'].models['kimi-k3.1-pro'].pricing_view;
  assert.ok(
    pendingView.groups.some(({ quotes }) =>
      quotes.some(({ status }) => status === 'pending-effective'),
    ),
  );
  assert.ok(
    pendingRead('display-coverage.json')
      .models.find(
        ({ providerId, modelId }) => providerId === 'moonshotai-cn' && modelId === 'kimi-k3.1-pro',
      )
      .categories.includes('pending-effective'),
  );
  for (const model of display.models) {
    const view = catalog[model.providerId].models[model.modelId].pricing_view;
    if (['not-offered', 'deprecated'].includes(model.status)) assert.deepEqual(view.groups, []);
    for (const group of view.groups)
      if (!group.quotes.some((quote) => quote.displayRows.length))
        assert.equal(group.kind, 'status');
  }
});

test('display data is read-only and display-only edits leave native price bytes invariant', (t) => {
  const read = buildCandidate(t);
  const ratioPath = 'api/newapi/ratio_config.json';
  const baseline = read.bytes(ratioPath);
  const config = read(ratioPath);
  assert.deepEqual(Object.keys(config), ['success', 'message', 'data']);
  assert.deepEqual(Object.keys(config.data), ['billing_mode', 'billing_expr']);
  assert.deepEqual(
    Object.keys(config.data.billing_expr).sort(),
    Object.keys(read('selection.json')).sort(),
  );
  assert.deepEqual(Object.keys(config.data.billing_mode), Object.keys(config.data.billing_expr));

  const displayOnly = buildCandidate(t, (official) => {
    official.records.find(({ id }) => id === 'cn-minimax-MiniMax-H3-video').display = {
      primaryUnit: 'per_second',
    };
  });
  assert.ok(displayOnly.bytes(ratioPath).equals(baseline));
  assert.deepEqual(displayOnly('selection.json'), read('selection.json'));

  const selectedQuotes = new Set(Object.values(read('selection.json')));
  for (const provider of Object.values(read('api/all.json'))) {
    for (const model of Object.values(provider.models)) {
      for (const forbidden of ['variants', 'rate_card', 'context_pricing_rule'])
        assert.ok(!Object.hasOwn(model.cost ?? {}, forbidden), forbidden);
      for (const group of model.pricing_view.groups)
        for (const quote of group.quotes)
          if (quote.outputKind === 'model-reference') {
            assert.equal(quote.selected, false);
            assert.equal(quote.syncable, false);
            assert.equal(quote.billing_expr, undefined);
            assert.ok(!selectedQuotes.has(quote.quoteId));
          }
    }
  }
});

test('the unified build exposes one independent pricing view and coverage row per catalog model', (t) => {
  const read = buildCandidate(t);
  const coverage = read('coverage.json');
  const display = read('display-coverage.json');
  assert.equal(display.schemaVersion, 1);
  assert.equal(display.status, 'passed');
  assert.equal(display.models.length, coverage.models.length);
  assert.equal(
    new Set(display.models.map(({ providerId, modelId }) => providerId + '/' + modelId)).size,
    display.models.length,
  );
  for (const model of coverage.models) {
    const row = display.models.find(
      ({ providerId, modelId }) => providerId === model.providerId && modelId === model.modelId,
    );
    assert.ok(row, model.providerId + '/' + model.modelId);
    assert.equal(row.nativeKey, model.nativeKey);
    assert.equal(row.status, model.status);
    assert.ok(Array.isArray(row.categories));
    assert.ok(Array.isArray(row.quoteIds));
  }
  for (const path of ['api/all.json', 'api/i18n/zh/all.json', 'api/i18n/ja/all.json']) {
    const catalog = read(path);
    for (const { providerId, modelId } of coverage.models) {
      const view = catalog[providerId].models[modelId].pricing_view;
      assert.ok(view, path + ':' + providerId + '/' + modelId);
      assert.equal(view.providerId, providerId);
      assert.equal(view.modelId, modelId);
      assert.ok(Array.isArray(view.groups));
    }
  }
});

test('B1/B2/R3 regional display eligibility, dual-region expression independence, reconciliation tampering, and display-price-diff', async (t) => {
  const { evaluateRegionalUpstreamDisplay } = await import('../scripts/pricing-view.mjs');
  const baseUpstream = {
    quoteId: 'upstream:minimax:test-m:USD',
    providerId: 'minimax',
    modelId: 'test-m',
    endpoint: 'https://api.minimax.io/anthropic/v1',
    sourceCurrency: 'USD',
    originalCurrencyEligible: true,
    sourcePrice: { input: 1, output: 2, cache_read: 0.1 },
    sourceUnit: 'per_million_tokens',
    cnyCost: { input: 7, output: 14, cache_read: 0.7, currency: 'CNY' },
    status: 'eligible',
    outputKind: 'model',
    billing_expr: 'tier("standard", p * 7 + cr * 0.7 + c * 14)',
  };

  // Positive allowlist cases + default-deny unknown reason + same-provider explicit official rejection.
  assert.equal(
    evaluateRegionalUpstreamDisplay({
      providerId: 'minimax',
      modelId: 'test-m',
      domestic: false,
      status: 'not-selected',
      reason: 'domestic-price-identity-preferred',
      endpoint: baseUpstream.endpoint,
      upstreamPrice: baseUpstream,
      selectedQuote: null,
      globalSelected: null,
    }).eligible,
    true,
  );
  assert.equal(
    evaluateRegionalUpstreamDisplay({
      providerId: 'minimax',
      modelId: 'test-m',
      domestic: false,
      status: 'not-selected',
      reason: 'another-price-identity-selected',
      endpoint: baseUpstream.endpoint,
      upstreamPrice: baseUpstream,
      selectedQuote: null,
      globalSelected: { providerId: 'other-intl' },
    }).eligible,
    true,
  );
  assert.equal(
    evaluateRegionalUpstreamDisplay({
      providerId: 'minimax',
      modelId: 'test-m',
      domestic: false,
      status: 'not-selected',
      reason: 'explicit-official-price-selected',
      endpoint: baseUpstream.endpoint,
      upstreamPrice: baseUpstream,
      selectedQuote: null,
      globalSelected: { providerId: 'minimax-cn' },
    }).eligible,
    true,
  );
  assert.equal(
    evaluateRegionalUpstreamDisplay({
      providerId: 'minimax',
      modelId: 'test-m',
      domestic: false,
      status: 'not-selected',
      reason: 'explicit-official-price-selected',
      endpoint: baseUpstream.endpoint,
      upstreamPrice: baseUpstream,
      selectedQuote: null,
      globalSelected: { providerId: 'minimax' },
    }).eligible,
    false,
  );
  assert.equal(
    evaluateRegionalUpstreamDisplay({
      providerId: 'minimax',
      modelId: 'test-m',
      domestic: false,
      status: 'not-selected',
      reason: 'future-unknown-reason',
      endpoint: baseUpstream.endpoint,
      upstreamPrice: baseUpstream,
      selectedQuote: null,
      globalSelected: null,
    }).eligible,
    false,
  );

  // R3 Guard 1: same-provider official model quote blocks; cross-provider unaffected.
  assert.deepEqual(
    evaluateRegionalUpstreamDisplay({
      providerId: 'minimax',
      modelId: 'test-m',
      domestic: false,
      status: 'not-selected',
      reason: 'explicit-official-price-selected',
      endpoint: baseUpstream.endpoint,
      upstreamPrice: baseUpstream,
      selectedQuote: null,
      globalSelected: { providerId: 'minimax-cn' },
      hasSameProviderOfficialModelQuote: true,
    }),
    {
      eligible: false,
      blockReason: 'regional-display-blocked:same-provider-official-quote',
      verifiedZero: null,
    },
  );

  // R3 Guard 2 & P1-02: unverified partial zero blocked; verified all-Free binds exact shape/unit/currency/endpoint.
  const partialZero = {
    ...baseUpstream,
    sourcePrice: { input: 1, output: 2, cache_read: 0.1, cache_write: 0 },
    cnyCost: { input: 7, output: 14, cache_read: 0.7, cache_write: 0, currency: 'CNY' },
    billing_expr: 'tier("standard", p * 7 + cr * 0.7 + cc * 0 + c * 14)',
  };
  assert.equal(
    evaluateRegionalUpstreamDisplay({
      providerId: 'minimax',
      modelId: 'test-m',
      domestic: false,
      status: 'not-selected',
      reason: 'explicit-official-price-selected',
      endpoint: baseUpstream.endpoint,
      upstreamPrice: partialZero,
      selectedQuote: null,
      globalSelected: { providerId: 'minimax-cn' },
    }).blockReason,
    'regional-display-blocked:unverified-zero-charge',
  );
  const freePolicy = {
    regionalDisplayPolicy: {
      verifiedZeroQuotes: [
        {
          providerId: 'zai',
          modelId: 'glm-4.6v-flash',
          endpoint: 'https://api.z.ai/api/paas/v4',
          quoteId: 'upstream:zai:glm-4.6v-flash:USD',
          sourceCurrency: 'USD',
          sourceUnit: 'per_million_tokens',
          sourcePrice: { input: 0, cache_read: 0, cache_write: 0, output: 0 },
          source: {
            url: 'https://docs.z.ai/guides/overview/pricing.md',
            sha256: '47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f',
            checkedAt: '2026-12-04',
          },
          conditions: { listedFeeClass: 'free', cachedInputStorage: 'listed-free' },
        },
      ],
    },
  };
  const validFreeQuote = {
    quoteId: 'upstream:zai:glm-4.6v-flash:USD',
    providerId: 'zai',
    modelId: 'glm-4.6v-flash',
    endpoint: 'https://api.z.ai/api/paas/v4',
    sourceCurrency: 'USD',
    originalCurrencyEligible: true,
    sourcePrice: { input: 0, cache_read: 0, cache_write: 0, output: 0 },
    sourceUnit: 'per_million_tokens',
    cnyCost: { input: 0, cache_read: 0, cache_write: 0, output: 0, currency: 'CNY' },
    status: 'eligible',
    outputKind: 'model',
    billing_expr: 'tier("standard", p * 0 + cr * 0 + cc * 0 + c * 0)',
  };
  const evalFree = (quote) =>
    evaluateRegionalUpstreamDisplay({
      providerId: 'zai',
      modelId: 'glm-4.6v-flash',
      domestic: false,
      status: 'not-selected',
      reason: 'explicit-official-price-selected',
      endpoint: quote.endpoint,
      upstreamPrice: quote,
      selectedQuote: null,
      globalSelected: { providerId: 'zhipuai' },
      policy: freePolicy,
    });
  assert.equal(evalFree(validFreeQuote).eligible, true);
  // Missing field, extra zero field, unit change, partial/all non-zero, and endpoint drift all block.
  assert.equal(
    evalFree({
      ...validFreeQuote,
      sourcePrice: { input: 0, cache_read: 0, output: 0 },
      cnyCost: { input: 0, cache_read: 0, output: 0, currency: 'CNY' },
      billing_expr: 'tier("standard", p * 0 + cr * 0 + c * 0)',
    }).blockReason,
    'regional-display-blocked:unverified-zero-charge',
  );
  assert.equal(
    evalFree({
      ...validFreeQuote,
      sourcePrice: { input: 0, cache_read: 0, cache_write: 0, cache_write_1h: 0, output: 0 },
      cnyCost: { input: 0, cache_read: 0, cache_write: 0, cache_write_1h: 0, output: 0, currency: 'CNY' },
      billing_expr: 'tier("standard", p * 0 + cr * 0 + cc * 0 + cc1h * 0 + c * 0)',
    }).blockReason,
    'regional-display-blocked:unverified-zero-charge',
  );
  assert.equal(
    evalFree({ ...validFreeQuote, sourceUnit: 'per_image' }).blockReason,
    'regional-display-blocked:unverified-zero-charge',
  );
  assert.equal(
    evalFree({
      ...validFreeQuote,
      sourcePrice: { input: 0.1, cache_read: 0.01, cache_write: 0.05, output: 0.2 },
      cnyCost: { input: 0.7, cache_read: 0.07, cache_write: 0.35, output: 1.4, currency: 'CNY' },
      billing_expr: 'tier("standard", p * 0.7 + cr * 0.07 + cc * 0.35 + c * 1.4)',
    }).blockReason,
    'regional-display-blocked:unverified-zero-charge',
  );
  assert.equal(
    evalFree({ ...validFreeQuote, endpoint: 'https://drift.z.ai/api/paas/v4' }).blockReason,
    'regional-display-blocked:unverified-zero-charge',
  );

  // R3 Guard 3 & P1-01: full billing term, multiplier, display-row, unknown-var, and tier reconciliation.
  const cc1hBase = {
    ...baseUpstream,
    sourcePrice: { input: 1, output: 2, cache_read: 0.1, cache_write: 1 },
    cnyCost: { input: 7, output: 14, cache_read: 0.7, cache_write: 7, currency: 'CNY' },
    billing_expr: 'tier("standard", p * 7 + cr * 0.7 + cc * 7 + cc1h * 14 + c * 14)',
  };
  const validEvidence = {
    url: 'https://example.invalid/pricing',
    sha256: 'a'.repeat(64),
    checkedAt: '2026-12-04',
  };
  const evalTerm = (quote, rowsFor) =>
    evaluateRegionalUpstreamDisplay({
      providerId: 'minimax',
      modelId: 'test-m',
      domestic: false,
      status: 'not-selected',
      reason: 'explicit-official-price-selected',
      endpoint: quote.endpoint,
      upstreamPrice: quote,
      selectedQuote: null,
      globalSelected: { providerId: 'minimax-cn' },
      ...(rowsFor ? { rowsFor } : {}),
    });
  // Unverified cc1h -> blocked.
  assert.equal(evalTerm(cc1hBase).blockReason, 'regional-display-blocked:unverified-derived-billing-term');
  // TTL-only cc1h (even with tariffEvidence) -> blocked.
  assert.equal(
    evalTerm({
      ...cc1hBase,
      tariffEvidence: validEvidence,
      conditions: { cacheWriteTtlSeconds: { cache_write: 300, cache_write_1h: 3600 } },
    }).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  // Wrong derived cc1h coefficient (21 instead of 7 * 2 = 14) -> blocked.
  assert.equal(
    evalTerm(
      {
        ...cc1hBase,
        billing_expr: 'tier("standard", p * 7 + cr * 0.7 + cc * 7 + cc1h * 21 + c * 14)',
        tariffEvidence: validEvidence,
        conditions: { derivedMultipliers: { cache_write_1h: 2 } },
      },
      (q) => [
        { usageKey: 'input', unit: 'per_million_tokens', currency: 'USD', amount: 1, cnyAmount: 7 },
        { usageKey: 'cache_read', unit: 'per_million_tokens', currency: 'USD', amount: 0.1, cnyAmount: 0.7 },
        { usageKey: 'cache_write', unit: 'per_million_tokens', currency: 'USD', amount: 1, cnyAmount: 7 },
        { usageKey: 'cache_write_1h', unit: 'per_million_tokens', currency: 'USD', amount: 3, cnyAmount: 21 },
        { usageKey: 'output', unit: 'per_million_tokens', currency: 'USD', amount: 2, cnyAmount: 14 },
      ],
    ).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  // Right multiplier + coefficient, but missing cache_write_1h display row -> blocked.
  assert.equal(
    evalTerm({
      ...cc1hBase,
      tariffEvidence: validEvidence,
      conditions: { derivedMultipliers: { cache_write_1h: 2 } },
    }).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  // Right multiplier + coefficient + matching displayed rate row -> allowed.
  assert.equal(
    evalTerm(
      {
        ...cc1hBase,
        tariffEvidence: validEvidence,
        conditions: { derivedMultipliers: { cache_write_1h: 2 } },
      },
      () => [
        { usageKey: 'input', unit: 'per_million_tokens', currency: 'USD', amount: 1, cnyAmount: 7 },
        { usageKey: 'cache_read', unit: 'per_million_tokens', currency: 'USD', amount: 0.1, cnyAmount: 0.7 },
        { usageKey: 'cache_write', unit: 'per_million_tokens', currency: 'USD', amount: 1, cnyAmount: 7 },
        { usageKey: 'cache_write_1h', unit: 'per_million_tokens', currency: 'USD', amount: 2, cnyAmount: 14 },
        { usageKey: 'output', unit: 'per_million_tokens', currency: 'USD', amount: 2, cnyAmount: 14 },
      ],
    ).eligible,
    true,
  );
  // Unverified cc12h -> blocked.
  assert.equal(
    evalTerm({
      ...cc1hBase,
      billing_expr: 'tier("standard", p * 7 + cr * 0.7 + cc * 7 + cc12h * 28 + c * 14)',
    }).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  // Unknown variable -> blocked.
  assert.equal(
    evalTerm({
      ...baseUpstream,
      billing_expr: 'tier("standard", p * 7 + cr * 0.7 + foo * 1 + c * 14)',
    }).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  // Tier mismatch -> blocked; exact tier match -> allowed.
  const tieredQuote = {
    ...baseUpstream,
    sourcePrice: { input: 1, output: 2, context_over_200k: { input: 2, output: 4 } },
    cnyCost: { input: 7, output: 14, context_over_200k: { input: 14, output: 28 }, currency: 'CNY' },
    billing_expr:
      'len <= 200000 ? tier("0_200k", p * 7 + c * 14) : tier("200k_plus", p * 14 + c * 28)',
  };
  assert.equal(evalTerm(tieredQuote).eligible, true);
  assert.equal(
    evalTerm({
      ...tieredQuote,
      billing_expr:
        'len <= 128000 ? tier("0_128k", p * 7 + c * 14) : tier("128k_plus", p * 14 + c * 28)',
    }).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  // Legitimate tier inheritance (cache_read defined at base lo=0, inherited in >200k) -> allowed.
  const inheritedTierQuote = {
    ...baseUpstream,
    sourcePrice: { input: 1, output: 2, cache_read: 0.1, context_over_200k: { input: 2, output: 4 } },
    cnyCost: {
      input: 7,
      output: 14,
      cache_read: 0.7,
      context_over_200k: { input: 14, output: 28 },
      currency: 'CNY',
    },
    billing_expr:
      'len <= 200000 ? tier("0_200k", p * 7 + cr * 0.7 + c * 14) : tier("200k_plus", p * 14 + cr * 0.7 + c * 28)',
  };
  assert.equal(evalTerm(inheritedTierQuote).eligible, true);
  // Reverse completeness: sourcePrice + displayRows include cache_read, but billing_expr omits cr -> blocked.
  assert.equal(
    evalTerm({
      ...baseUpstream,
      billing_expr: 'tier("standard", p * 7 + c * 14)',
    }).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  // Duplicate conflicting tier thresholds (same size/comparison or gt 200000 vs gte 200001) -> blocked.
  assert.equal(
    evalTerm({
      ...baseUpstream,
      sourcePrice: {
        input: 1,
        output: 2,
        tiers: [
          { tier: { size: 200000, comparison: 'gt' }, input: 2, output: 4 },
          { tier: { size: 200000, comparison: 'gt' }, input: 3, output: 6 },
        ],
      },
      cnyCost: {
        input: 7,
        output: 14,
        tiers: [
          { tier: { size: 200000, comparison: 'gt' }, input: 14, output: 28 },
          { tier: { size: 200000, comparison: 'gt' }, input: 21, output: 42 },
        ],
        currency: 'CNY',
      },
      billing_expr:
        'len <= 200000 ? tier("0_200k", p * 7 + c * 14) : tier("200k_plus", p * 21 + c * 42)',
    }).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  assert.equal(
    evalTerm({
      ...baseUpstream,
      sourcePrice: {
        input: 1,
        output: 2,
        tiers: [
          { tier: { size: 200000, comparison: 'gt' }, input: 2, output: 4 },
          { tier: { size: 200001, comparison: 'gte' }, input: 3, output: 6 },
        ],
      },
      cnyCost: {
        input: 7,
        output: 14,
        tiers: [
          { tier: { size: 200000, comparison: 'gt' }, input: 14, output: 28 },
          { tier: { size: 200001, comparison: 'gte' }, input: 21, output: 42 },
        ],
        currency: 'CNY',
      },
      billing_expr:
        'len <= 200000 ? tier("0_200k", p * 7 + c * 14) : tier("200k_plus", p * 21 + c * 42)',
    }).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );
  // Wrong-tier display row matching (same numeric amount tagged with wrong tier threshold) -> blocked.
  assert.equal(
    evalTerm(tieredQuote, () => [
      { rowId: 'cost:input', usageKey: 'input', unit: 'per_million_tokens', currency: 'USD', amount: 1, cnyAmount: 7, conditions: {} },
      { rowId: 'cost:output', usageKey: 'output', unit: 'per_million_tokens', currency: 'USD', amount: 2, cnyAmount: 14, conditions: {} },
      {
        rowId: 'cost:tier-0:input',
        usageKey: 'input',
        unit: 'per_million_tokens',
        currency: 'USD',
        amount: 2,
        cnyAmount: 14,
        tier: { size: 128000, comparison: 'gt' },
        conditions: { tier: { size: 128000, comparison: 'gt' } },
      },
      {
        rowId: 'cost:tier-0:output',
        usageKey: 'output',
        unit: 'per_million_tokens',
        currency: 'USD',
        amount: 4,
        cnyAmount: 28,
        tier: { size: 128000, comparison: 'gt' },
        conditions: { tier: { size: 128000, comparison: 'gt' } },
      },
    ]).blockReason,
    'regional-display-blocked:unverified-derived-billing-term',
  );

  // B1 positive isolation + B2 dual-region expression independence + display-price-diff via full build.
  const root = mkdtempSync(join(tmpdir(), 'regional-b1-b2-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const policyPath = join(root, 'policy.json');
  const catalogPath = join(root, 'official.json');
  const selectionPath = join(root, 'selection.json');
  const upstreamDir = join(root, 'upstream');
  const basePolicy = JSON.parse(readFileSync('data/cny/unified-policy.json'));
  const baseCatalog = JSON.parse(readFileSync('data/cny/official-catalog.json'));
  const baseSelection = JSON.parse(readFileSync('data/cny/proposed-selection.json'));
  mkdirSync(upstreamDir, { recursive: true });
  const srcUpstream = basePolicy.upstreamDirectory;
  const copyUpstream = (mutate) => {
    const source = JSON.parse(readFileSync(join(srcUpstream, 'source.json')));
    for (const file of ['en.json', 'zh.json', 'ja.json']) {
      const data = JSON.parse(readFileSync(join(srcUpstream, file)));
      mutate(data);
      const body = JSON.stringify(data) + '\n';
      writeFileSync(join(upstreamDir, file), body);
      source.files[file].sha256 = createHash('sha256').update(body).digest('hex');
    }
    const nativeBody = readFileSync(join(srcUpstream, 'native.json'));
    writeFileSync(join(upstreamDir, 'native.json'), nativeBody);
    source.files['native.json'].sha256 = createHash('sha256').update(nativeBody).digest('hex');
    writeFileSync(join(upstreamDir, 'source.json'), JSON.stringify(source, null, 2) + '\n');
  };

  // B1: domestic incomplete manual tariff does NOT block foreign regional display.
  // B2: dual-region same-price & different-price models keep independent identities and expressions.
  // P1-01 build-level: duplicate conflicting tier thresholds block foreign regional display cleanly.
  const b1Model = 'fixture-b1-incomplete-domestic';
  const b2SameModel = 'fixture-b2-equal-price';
  const dupTierModel = 'fixture-p101-dup-tier';
  const b2Template = structuredClone(
    baseCatalog.records.find((r) => r.id === 'cn-minimax-MiniMax-M3.1-Flash-standard'),
  );
  delete b2Template.upstreamKey;
  const b1Catalog = structuredClone(baseCatalog);
  b1Catalog.records.push(
    { ...structuredClone(b2Template), id: 'cn-minimax-b1-incomplete', model: b1Model, cost: {} },
    {
      ...structuredClone(b2Template),
      id: 'cn-minimax-b2-same',
      model: b2SameModel,
      cost: { input: 7, output: 14, cache_read: 0.7 },
    },
  );
  const b1Selection = structuredClone(baseSelection);
  b1Selection.selection[b2SameModel] = 'cn-minimax-b2-same';
  const b1Policy = structuredClone(basePolicy);
  b1Policy.upstreamDirectory = upstreamDir;

  copyUpstream((data) => {
    data.minimax.models[b1Model] = { id: b1Model, name: b1Model, cost: { input: 1, output: 2 } };
    data.minimax.models[b2SameModel] = {
      id: b2SameModel,
      name: b2SameModel,
      cost: { input: 1, output: 2, cache_read: 0.1 },
    };
    data['minimax-cn'].models[b2SameModel] = {
      id: b2SameModel,
      name: b2SameModel,
      cost: { input: 7, output: 14, cache_read: 0.7, currency: 'CNY' },
    };
    data.minimax.models[dupTierModel] = {
      id: dupTierModel,
      name: dupTierModel,
      cost: {
        input: 1,
        output: 2,
        tiers: [
          { tier: { size: 200000, comparison: 'gt' }, input: 2, output: 4 },
          { tier: { size: 200000, comparison: 'gt' }, input: 3, output: 6 },
        ],
      },
    };
    data['minimax-cn'].models[dupTierModel] = { id: dupTierModel, name: dupTierModel };
  });
  writeFileSync(policyPath, JSON.stringify(b1Policy, null, 2));
  writeFileSync(catalogPath, JSON.stringify(b1Catalog, null, 2));
  writeFileSync(selectionPath, JSON.stringify(b1Selection, null, 2));

  const out1 = join(root, 'cand1');
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs',
    out1,
    policyPath,
    catalogPath,
    selectionPath,
    upstreamDir,
  ]);
  const all1 = JSON.parse(readFileSync(join(out1, 'api/all.json')));
  const ratio1 = JSON.parse(readFileSync(join(out1, 'api/newapi/ratio_config.json'))).data;
  // B1 assertions: domestic unavailable, foreign regionally displayed, no unified selection.
  assert.ok(!Object.hasOwn(ratio1.billing_expr, b1Model));
  assert.equal(all1['minimax-cn'].models[b1Model].pricing_view.summary.kind, 'unavailable');
  assert.equal(
    all1.minimax.models[b1Model].pricing_view.summary.quoteId,
    `upstream:minimax:${b1Model}:USD`,
  );
  assert.equal(
    all1.minimax.models[b1Model].pricing_view.groups[0].quotes[0].billing_expr,
    'tier("standard", p * 7 + c * 14)',
  );
  assert.equal(all1.minimax.models[b1Model].cnyPrice.exported, false);

  // P1-01 build-level assertion: duplicate conflicting tier thresholds block regional display & record ledger reason.
  assert.ok(!Object.hasOwn(ratio1.billing_expr, dupTierModel));
  assert.equal(all1.minimax.models[dupTierModel].pricing_view.summary.kind, 'unavailable');
  assert.deepEqual(all1.minimax.models[dupTierModel].pricing_view.groups, []);
  const dc1 = JSON.parse(readFileSync(join(out1, 'display-coverage.json')));
  const dupLedger = dc1.sourceRecords.find(
    (entry) => entry.sourceRecordId === `upstream:upstream:minimax:${dupTierModel}:USD`,
  );
  assert.equal(dupLedger.disposition, 'not-displayed');
  assert.equal(dupLedger.notDisplayedReason, 'regional-display-blocked:unverified-derived-billing-term');

  // B2 equal-price assertions: same formula string allowed while identities & exported stay independent.
  const cnSameExpr = all1['minimax-cn'].models[b2SameModel].pricing_view.groups[0].quotes[0].billing_expr;
  const intlSameExpr = all1.minimax.models[b2SameModel].pricing_view.groups[0].quotes[0].billing_expr;
  assert.equal(cnSameExpr, 'tier("standard", p * 7 + cr * 0.7 + c * 14)');
  assert.equal(intlSameExpr, cnSameExpr);
  assert.equal(all1['minimax-cn'].models[b2SameModel].cnyPrice.exported, true);
  assert.equal(all1.minimax.models[b2SameModel].cnyPrice.exported, false);
  assert.equal(all1.minimax.models[b2SameModel].pricing_view.selectedQuoteId, null);
  assert.equal(
    all1.minimax.models[b2SameModel].pricing_view.summary.quoteId,
    `upstream:minimax:${b2SameModel}:USD`,
  );

  // B2 mutation isolation: changing domestic price does NOT affect foreign regional expression, and display-price-diff tracks the exact change.
  const b2CatalogChanged = structuredClone(b1Catalog);
  b2CatalogChanged.records.find((r) => r.id === 'cn-minimax-b2-same').cost = {
    input: 8,
    output: 16,
    cache_read: 0.8,
  };
  writeFileSync(catalogPath, JSON.stringify(b2CatalogChanged, null, 2));
  const out2 = join(root, 'cand2');
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs',
    out2,
    policyPath,
    catalogPath,
    selectionPath,
    upstreamDir,
    out1,
  ]);
  const all2 = JSON.parse(readFileSync(join(out2, 'api/all.json')));
  assert.equal(
    all2['minimax-cn'].models[b2SameModel].pricing_view.groups[0].quotes[0].billing_expr,
    'tier("standard", p * 8 + cr * 0.8 + c * 16)',
  );
  assert.equal(
    all2.minimax.models[b2SameModel].pricing_view.groups[0].quotes[0].billing_expr,
    'tier("standard", p * 7 + cr * 0.7 + c * 14)',
  );
  const dpd = JSON.parse(readFileSync(join(out2, 'display-price-diff.json')));
  assert.equal(dpd.schemaVersion, 2);
  assert.equal(dpd.hasPreviousCandidate, true);
  assert.equal(dpd.baseline.candidateId, JSON.parse(readFileSync(join(out1, 'manifest.json'))).candidateId);
  assert.equal(dpd.changes.length, 1);
  assert.equal(dpd.changes[0].providerId, 'minimax-cn');
  assert.equal(dpd.changes[0].modelId, b2SameModel);
  assert.equal(dpd.changes[0].type, 'changed');
  assert.ok(dpd.changes[0].changedFields.includes('billing_expr'));
  assert.ok(dpd.changes[0].changedFields.includes('displayRows'));
  assert.ok(dpd.changes[0].changedFields.includes('summary'));
  assert.equal(dpd.changes[0].after.quoteExported, true);
  assert.equal(dpd.changes[0].after.modelExported, true);
  assert.ok(
    dpd.dispositionChanges.some(
      (item) =>
        item.kind === 'model-disposition-changed' &&
        item.providerId === 'minimax-cn' &&
        item.modelId === b2SameModel &&
        item.changedFields.includes('summary'),
    ),
  );

  // Verify buildDisplayPriceDiff captures hidden-reason changes and model deferral changes.
  const { buildDisplayPriceDiff } = await import('../scripts/display-price-diff.mjs');
  const synthDiff = buildDisplayPriceDiff({
    previous: {
      candidateId: 'prev-1',
      catalog: {
        zai: {
          models: {
            'glm-5.3-flashx-legal': {
              cnyPrice: { exported: false },
              pricing_view: {
                status: 'not-selected',
                reason: 'domestic-price-identity-preferred',
                selectedQuoteId: null,
                summary: { kind: 'unavailable', status: 'not-selected' },
                groups: [],
              },
            },
          },
        },
      },
      displayCoverage: {
        sourceRecords: [
          {
            sourceRecordId: 'upstream:upstream:zai:glm-5.3-flash:USD',
            sourceType: 'upstream',
            providerId: 'zai',
            modelId: 'glm-5.3-flash',
            disposition: 'not-displayed',
            notDisplayedReason: 'unselected-upstream-price',
          },
        ],
      },
      coverage: { models: [] },
    },
    currentCatalog: {
      zai: {
        models: {
          'glm-5.3-flashx-legal': {
            cnyPrice: { exported: false },
            pricing_view: {
              status: 'deferred',
              reason: 'deferred-policy',
              selectedQuoteId: null,
              summary: { kind: 'unavailable', status: 'deferred' },
              groups: [],
            },
          },
        },
      },
    },
    currentDisplayCoverage: {
      sourceRecords: [
        {
          sourceRecordId: 'upstream:upstream:zai:glm-5.3-flash:USD',
          sourceType: 'upstream',
          providerId: 'zai',
          modelId: 'glm-5.3-flash',
          disposition: 'not-displayed',
          notDisplayedReason: 'regional-display-blocked:unverified-zero-charge',
        },
      ],
    },
    currentCoverage: { models: [] },
  });
  assert.equal(synthDiff.stats.modelDispositionChanges, 1);
  assert.equal(synthDiff.stats.hiddenReasonChanges, 1);
  assert.equal(synthDiff.dispositionChanges[0].kind, 'model-disposition-changed');
  assert.equal(synthDiff.dispositionChanges[0].after.modelStatus, 'deferred');
  assert.equal(synthDiff.dispositionChanges[1].kind, 'hidden-reason-changed');
  assert.equal(
    synthDiff.dispositionChanges[1].currentHiddenReason,
    'regional-display-blocked:unverified-zero-charge',
  );

  // Reconciliation must reject tampered billing_expr on regional display quote.
  const tamperedCatalogs = {
    en: structuredClone(all1),
    zh: JSON.parse(readFileSync(join(out1, 'api/i18n/zh/all.json'))),
    ja: JSON.parse(readFileSync(join(out1, 'api/i18n/ja/all.json'))),
  };
  for (const loc of Object.values(tamperedCatalogs)) {
    loc.minimax.models[b1Model].pricing_view.groups[0].quotes[0].billing_expr =
      'tier("standard", p * 999 + c * 999)';
  }
  const recon = reconcileDisplayCoverage({
    official: b1Catalog,
    policy: b1Policy,
    selection: b1Selection.selection,
    upstream: JSON.parse(readFileSync(join(upstreamDir, 'en.json'))),
    source: JSON.parse(readFileSync(join(upstreamDir, 'source.json'))),
    coverage: JSON.parse(readFileSync(join(out1, 'coverage.json'))),
    displayCoverage: JSON.parse(readFileSync(join(out1, 'display-coverage.json'))),
    catalogs: tamperedCatalogs,
  });
  assert.equal(recon.status, 'failed');
  assert.ok(recon.failures.some((f) => f.code === 'content-mismatch' && f.field === 'billing_expr'));

  // Tampering with predecessor display-coverage.json must fail build.
  writeFileSync(join(out1, 'display-coverage.json'), '{"tampered":true}\n');
  assert.throws(
    () =>
      execFileSync(
        process.execPath,
        ['scripts/build-unified-cny.mjs', join(root, 'cand3'), policyPath, catalogPath, selectionPath, upstreamDir, out1],
        { stdio: 'pipe' },
      ),
    /Previous unified candidate file hash mismatch: display-coverage\.json/,
  );
});
