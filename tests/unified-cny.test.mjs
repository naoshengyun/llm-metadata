import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { useSnapshotWithKnownDeepSeekModels } from './helpers/deepseek-weekly-snapshot.mjs';
import { readHistoricalCny } from './fixtures/november-2026-cny.mjs';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';

const input = (name) => JSON.parse(readFileSync('data/cny/' + name));
const QWEN_CURRENT_UPSTREAM_SELECTION = {
  'qwen3.5-122b-a10b': 'upstream:alibaba:qwen3.5-122b-a10b:USD',
  'qwen3.5-27b': 'upstream:alibaba:qwen3.5-27b:USD',
  'qwen3.5-35b-a3b': 'upstream:alibaba:qwen3.5-35b-a3b:USD',
  'qwen3.6-27b': 'upstream:alibaba:qwen3.6-27b:USD',
  'qwen3.6-35b-a3b': 'upstream:alibaba:qwen3.6-35b-a3b:USD',
};
const QWEN_MISSING_DOMESTIC_COST = {
  'qwen3.5-122b-a10b': {
    input: 0.119773,
    output: 0.958184,
    tiers: [{ input: 0.299433, output: 2.395461, tier: { size: 128000, type: 'context' } }],
  },
  'qwen3.5-27b': {
    input: 0.08983,
    output: 0.718638,
    tiers: [{ input: 0.269489, output: 2.155915, tier: { size: 128000, type: 'context' } }],
  },
  'qwen3.5-35b-a3b': {
    input: 0.059887,
    output: 0.479092,
    tiers: [{ input: 0.239546, output: 1.916369, tier: { size: 128000, type: 'context' } }],
  },
  'qwen3.6-27b': { input: 0.449149, output: 2.694894 },
  'qwen3.6-35b-a3b': { input: 0.269489, output: 1.616936 },
};
const run = (output, args = []) =>
  execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', output, ...args], {
    encoding: 'utf8',
  });

test('unified candidate covers the researched catalog and exports every selected model and task', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'unified-cny-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, 'candidate');
  run(out);
  const read = (name) => JSON.parse(readFileSync(join(out, name)));
  const config = read('api/newapi/ratio_config.json');
  const {
    data: { billing_mode, billing_expr },
  } = config;
  const manifest = read('manifest.json');
  const coverage = read('coverage.json');
  assert.deepEqual(Object.keys(billing_mode), Object.keys(billing_expr));
  assert.equal(config.success, true);
  assert.equal(manifest.stats.models, coverage.models.length);
  assert.equal(
    manifest.stats.subscriptions,
    coverage.models.filter(({ outputKind }) => outputKind === 'subscription').length,
  );
  const officialRecords = input('official-catalog.json').records.filter(
    ({ provider }) => provider !== 'hunyuan',
  );
  assert.equal(manifest.stats.officialQuotes, officialRecords.length);
  const quoteIds = new Set(coverage.quotes.map(({ quoteId }) => quoteId));
  for (const { id } of officialRecords) assert.ok(quoteIds.has(id), id);
  assert.equal(manifest.stats.apiModels, Object.keys(billing_expr).length);
  const syncable = coverage.models.filter(({ syncable }) => syncable);
  assert.deepEqual(Object.keys(billing_expr).sort(), syncable.map(({ modelId }) => modelId).sort());
  const selectedQuoteIds = new Map(coverage.quotes.map((quote) => [quote.quoteId, quote]));
  const english = read('api/all.json');
  const { modelReleaseDates, notOfferedModels, nativeCapabilityExclusions } =
    input('unified-policy.json');
  for (const locale of ['en', 'zh', 'ja']) {
    const catalog = locale === 'en' ? english : read('api/i18n/' + locale + '/all.json');
    for (const { providers, dates } of modelReleaseDates) {
      for (const provider of providers) {
        for (const [id, date] of Object.entries(dates)) {
          assert.equal(catalog[provider].models[id].release_date, date, provider + '/' + id);
        }
      }
    }
    assert.equal(catalog['alibaba-cn'].models['wan2.7-t2v-2026-06-12'].release_date, '2026-07-01');
    assert.equal(
      catalog.volcengine.models['doubao-seedance-2-5-260628'].release_date,
      '2026-07-31',
    );
    const wan = catalog['alibaba-cn'].models['wan3.0-video'].cnyPrice;
    const singapore = catalog.alibaba.models['wan3.0-video'].cnyPrice;
    assert.equal(wan.exported, true);
    assert.equal(singapore.exported, false);
    const rates = (price) =>
      price.quotes[0].sourcePrice.map(({ name, charges: [{ amount, currency }] }) => [
        name,
        amount,
        currency,
      ]);
    assert.deepEqual(rates(wan), [
      ['1080P', 1.2, 'CNY'],
      ['720P', 0.6, 'CNY'],
      ['480P', 0.3, 'CNY'],
    ]);
    assert.deepEqual(rates(singapore), [
      ['1080P', 0.2, 'USD'],
      ['720P', 0.1, 'USD'],
      ['480P', 0.05, 'USD'],
    ]);
    for (const id of ['wan2.7-r2v', 'wan2.7-r2v-2026-06-12', 'wan2.7-videoedit']) {
      assert.ok(!Object.hasOwn(billing_expr, id), id);
      for (const provider of ['alibaba-cn', 'alibaba']) {
        const quote = catalog[provider].models[id].cnyPrice.quotes[0];
        assert.equal(quote.status, 'unsupported-shape', id);
        assert.equal(quote.sourcePrice.length, 2, id);
      }
    }
  }
  const foreignExclusions = Object.entries(nativeCapabilityExclusions).filter(
    ([, price]) => price.currency === 'USD',
  );
  assert.ok(foreignExclusions.some(([id]) => id === 'lyria-3-clip-preview'));
  for (const [id, price] of foreignExclusions) {
    assert.ok(!Object.hasOwn(billing_expr, id), id);
    const model = english[price.providerId].models[id];
    if (!model) {
      assert.ok(
        !coverage.models.some((row) => row.providerId === price.providerId && row.modelId === id),
        id,
      );
      continue;
    }
    const notOffered = notOfferedModels.includes(id);
    assert.equal(model.cnyPrice.status, notOffered ? 'not-offered' : 'unsupported', id);
    assert.equal(model.cnyPrice.exported, false, id);
    const quote = notOffered
      ? coverage.models.find(
          ({ modelId, providerId }) => modelId === id && providerId === price.providerId,
        ).upstreamPrice
      : model.cnyPrice.quotes.find(({ source }) => source?.sha256 === price.source.sha256);
    assert.equal(quote.source.sha256, price.source.sha256, id);
    assert.equal(quote.sourceCurrency, 'USD', id);
    assert.equal(quote.sourceUnit, price.sourceUnit, id);
    assert.deepEqual(quote.sourcePrice, price.sourcePrice, id);
    assert.equal(quote.cnyCost, undefined, id);
  }
  for (const { modelId, providerId, selectedQuoteId } of syncable) {
    assert.equal(billing_mode[modelId], 'tiered_expr', modelId);
    const published = english[providerId].models[modelId];
    assert.equal(billing_expr[modelId], published.cnyPrice.expr, modelId);
    const selectedQuote = selectedQuoteIds.get(selectedQuoteId);
    if (selectedQuote) assert.equal(billing_expr[modelId], selectedQuote.billing_expr, modelId);
  }
  for (const { nativeKey } of coverage.quotes.filter(
    ({ outputKind }) => outputKind === 'tool-reference',
  ))
    assert.ok(!Object.hasOwn(billing_expr, nativeKey));
  for (const [path, meta] of Object.entries(manifest.files)) {
    const bytes = readFileSync(join(out, path));
    assert.equal(bytes.byteLength, meta.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), meta.sha256);
  }
});

test('local Seedance metadata additions join exact selected task prices in all locales', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cny-local-seedance-additions-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const candidate = join(dir, 'candidate');
  run(candidate);
  const read = (file) => JSON.parse(readFileSync(join(candidate, file), 'utf8'));
  const expected = [
    {
      modelId: 'doubao-seedance-2-6-261215',
      releaseDate: '2026-12',
      resolutions: ['720p', '1080p', '4k'],
      quoteId: 'volcengine--doubao-seedance-2-6-261215--cn-beijing-task-online-original',
      amounts: [70, 42, 77, 46, 31, 19],
    },
    {
      modelId: 'doubao-seedance-2-5-flash-261115',
      releaseDate: '2026-11',
      resolutions: ['480p', '720p'],
      quoteId: 'volcengine--doubao-seedance-2-5-flash-261115--cn-beijing-task-online-original',
      amounts: [46, 28, 46, 28],
    },
    {
      modelId: 'doubao-seedance-2-6-flash-261215',
      releaseDate: '2026-12',
      resolutions: ['480p', '720p', '1080p'],
      quoteId: 'volcengine--doubao-seedance-2-6-flash-261215--cn-beijing-task-online-original',
      amounts: [31, 19, 28, 17, 25, 15],
    },
  ];
  const coverage = read('coverage.json');
  const selected = read('selection.json');
  for (const locale of ['en', 'zh', 'ja']) {
    const prefix = locale === 'en' ? 'api/' : 'api/i18n/' + locale + '/';
    const catalog = read(prefix + 'all.json');
    for (const item of expected) {
      const model = catalog.volcengine.models[item.modelId];
      assert.equal(model.id, item.modelId);
      assert.equal(model.release_date, item.releaseDate);
      assert.deepEqual(model.outputDuration, { minSeconds: 4, maxSeconds: 30 });
      assert.equal(model.cnyPrice.exported, true);
      assert.equal(model.cnyPrice.selectedQuoteId, item.quoteId);
      assert.equal(model.pricing_view.selectedQuoteId, item.quoteId);
      assert.deepEqual(model.pricing_view.summary.resolutions, item.resolutions);
      assert.deepEqual(model.modalities, {
        input: ['text', 'image', 'video', 'audio'],
        output: ['video'],
      });
      const row = coverage.models.find(
        (entry) => entry.providerId === 'volcengine' && entry.modelId === item.modelId,
      );
      assert.equal(row?.status, 'selected');
      assert.equal(selected[item.modelId], item.quoteId);
      const quote = coverage.quotes.find(({ quoteId }) => quoteId === item.quoteId);
      assert.equal(quote.outputKind, 'task-model');
      assert.deepEqual(quote.originalQuote.conditions.syncableResolutions, item.resolutions);
      assert.deepEqual(quote.sourcePrice.map((tier) => tier.charges[0].amount), item.amounts);
    }
  }
  assert.ok(read('manifest.json').inputs['naoshengyun/model-additions']);
});

test('Seedance display names use official product titles while preserving dated model IDs', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cny-seedance-display-names-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const candidate = join(dir, 'candidate');
  run(candidate);
  const read = (file) => JSON.parse(readFileSync(join(candidate, file), 'utf8'));
  const additions = JSON.parse(readFileSync('data/naoshengyun/model-additions.json', 'utf8'));
  for (const locale of ['en', 'zh', 'ja']) {
    const prefix = locale === 'en' ? 'api/' : 'api/i18n/' + locale + '/';
    const catalog = read(prefix + 'all.json');
    for (const { providerId, modelId, name } of additions.modelNameOverrides) {
      const model = catalog[providerId].models[modelId];
      assert.equal(model.id, modelId);
      assert.equal(model.name, name);
    }
  }
});

test('subscription and retired providers are omitted from the catalog and official checks', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cny-subscription-scope-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const candidate = join(dir, 'candidate');
  run(candidate);
  const load = (file) => JSON.parse(readFileSync(join(candidate, file)));
  const coverage = load('coverage.json');
  const { upstreamDirectory } = input('unified-policy.json');
  const upstream = JSON.parse(readFileSync(join(upstreamDirectory, 'en.json')));
  const subscriptions = Object.values(upstream).filter(({ subscription }) => subscription);
  assert.ok(subscriptions.some(({ id }) => id === 'alibaba-coding-plan-cn'));
  const excluded = new Set([...subscriptions.map(({ id }) => id), 'hunyuan']);
  assert.deepEqual(coverage.excludedProviderIds, [...excluded].sort());
  const removed = new Set([...excluded, 'dashscope-anthropic']);
  assert.ok(coverage.models.every(({ providerId }) => !removed.has(providerId)));
  assert.ok(coverage.quotes.every(({ providerId }) => !removed.has(providerId)));
  for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
    const catalog = load(prefix + 'all.json');
    const { providers } = load(prefix + 'providers.json');
    const { models } = load(prefix + 'index.json');
    for (const id of removed) {
      assert.ok(!Object.hasOwn(catalog, id), id);
      assert.ok(!existsSync(join(candidate, prefix, 'providers', id + '.json')), id);
    }
    assert.ok(providers.every(({ id, subscription }) => !removed.has(id) && !subscription));
    assert.ok(models.every(({ providerId }) => !removed.has(providerId)));
    assert.ok(models.every(({ id }) => id !== 'hunyuan-a13b'));
    for (const id of ['hy3', 'hy3-preview', 'hy4', 'hy4-preview'])
      assert.ok(catalog['tencent-tokenhub'].models[id], id);
    const qwen = catalog['alibaba-cn'].models['qwen3.7-max'].cnyPrice;
    assert.equal(
      qwen.selectedQuoteId,
      'dashscope--qwen3.7-max--cn-beijing-online-original-explicit',
    );
    const anthropicQuotes = qwen.quotes.filter(
      ({ sourceProviderId }) => sourceProviderId === 'dashscope-anthropic',
    );
    assert.equal(anthropicQuotes.length, 2);
    for (const quote of anthropicQuotes) {
      assert.equal(quote.providerId, 'alibaba-cn');
      assert.equal(quote.endpoint, 'https://dashscope.aliyuncs.com/apps/anthropic');
      assert.equal(quote.syncable, false);
    }
  }

  const targets = subscriptions.map(({ id, models }) => ({
    quoteId: 'upstream:' + id + ':test',
    providerId: id,
    modelId: Object.keys(models)[0],
    group: id,
  }));
  targets.push({
    quoteId: 'hunyuan--hunyuan-a13b--mainland-legacy-hunyuan-online-postpaid-published',
    providerId: 'hunyuan',
    modelId: 'hunyuan-a13b',
    group: 'hunyuan-a13b',
  });
  const report = await checkOfficialPrices({
    baseline: candidate,
    adapters: [
      {
        id: 'subscription-test',
        url: 'https://example.com/pricing',
        targets,
      },
    ],
    getResponse: async () => assert.fail('Excluded provider triggered a network check'),
  });
  assert.ok(report.results.every(({ identity }) => !removed.has(identity.providerId)));
  assert.deepEqual(report.changes, []);
  assert.ok(load('api/newapi/ratio_config.json').data.billing_expr['MiniMax-M3']);
});

test('service scope and lifecycle remove only approved native prices', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cny-service-scope-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const policy = input('unified-policy.json');
  useSnapshotWithKnownDeepSeekModels(t, policy, '6d80a46e');
  const policyPath = join(dir, 'policy.json');
  writeFileSync(policyPath, JSON.stringify(policy));
  const priorPolicy = join(dir, 'prior-policy.json');
  const { notOfferedModels: keys, lifecycle, ...before } = policy;
  const lifecycleKeys = Object.keys(lifecycle);
  const deprecated = lifecycleKeys.filter((key) => lifecycle[key].at(-1).reason === 'model-deprecated');
  writeFileSync(priorPolicy, JSON.stringify({ ...before, lifecycle: {} }));
  const prior = join(dir, 'prior');
  const candidate = join(dir, 'candidate');
  run(prior, [priorPolicy]);
  run(candidate, [
    policyPath,
    'data/cny/official-catalog.json',
    'data/cny/proposed-selection.json',
    policy.upstreamDirectory,
    prior,
  ]);
  const load = (directory, filename) => JSON.parse(readFileSync(join(directory, filename)));
  const filename = 'api/newapi/ratio_config.json';
  const config = load(prior, filename);
  assert.ok(keys.includes('MiniMax-M2'));
  assert.ok(deprecated.includes('doubao-seed-1-8-251228'));
  const excludedKeys = [...keys, ...lifecycleKeys];
  const alreadyUnpriced = excludedKeys.filter(
    (key) => !Object.hasOwn(config.data.billing_expr, key),
  );
  assert.ok(alreadyUnpriced.includes('gemini-embedding-2'));
  const removed = excludedKeys.filter((key) => !alreadyUnpriced.includes(key));
  for (const key of removed) {
    assert.ok(Object.hasOwn(config.data.billing_expr, key), key);
    delete config.data.billing_mode[key];
    delete config.data.billing_expr[key];
  }
  assert.deepEqual(load(candidate, filename), config);
  const { changes } = load(candidate, 'price-diff.json');
  assert.deepEqual(changes.map(({ nativeKey }) => nativeKey).sort(), removed.sort());
  assert.ok(
    changes.every(
      ({ nativeKey, type, reason, evidence }) =>
        type === 'removed' &&
        (lifecycleKeys.includes(nativeKey)
          ? reason === (deprecated.includes(nativeKey) ? 'model-deprecated' : 'formal-withdrawal') &&
            evidence.sha256 === lifecycle[nativeKey][0].evidence.sha256
          : reason === 'naoshengyun-service-scope' && evidence.url === policy.sources.notOffered),
    ),
  );

  const coverage = load(candidate, 'coverage.json');
  const excluded = coverage.models.filter(
    ({ nativeKey }) => keys.includes(nativeKey) || lifecycleKeys.includes(nativeKey),
  );
  assert.ok(excluded.every(({ syncable }) => !syncable));
  for (const path of ['api/all.json', 'api/i18n/zh/all.json', 'api/i18n/ja/all.json']) {
    const catalog = load(candidate, path);
    assert.equal(catalog.minimax.models['image-01'].cnyPrice.status, 'not-offered');
    assert.equal(catalog['minimax-cn'].models['image-01'].cnyPrice.status, 'not-offered');
    for (const provider of Object.values(catalog)) {
      for (const model of Object.values(provider.models)) {
        if (model.type === 'embedding') assert.equal(model.cnyPrice.status, 'not-offered');
      }
    }
    for (const { providerId, modelId, status, lifecycle: event } of excluded) {
      const model = catalog[providerId].models[modelId];
      const expectedStatus = keys.includes(modelId)
        ? 'not-offered'
        : deprecated.includes(modelId)
          ? 'deprecated'
          : 'withdrawn';
      assert.equal(status, expectedStatus);
      assert.equal(model.cnyPrice.status, status);
      assert.equal(model.cnyPrice.exported, false);
      if (status === 'withdrawn') {
        assert.deepEqual(model.pricing_view.groups, []);
        continue;
      }
      assert.deepEqual(model.cnyPrice.lifecycle, event);
      assert.equal(model.cnyPrice.quotes, undefined);
      assert.equal(model.cost, undefined);
      assert.equal(model.sourceCost, undefined);
    }
  }

  const model = excluded.find(
    ({ providerId, modelId }) => providerId === 'minimax' && modelId === 'image-01',
  );
  const entry = model.upstreamPrice;
  const report = await checkOfficialPrices({
    baseline: candidate,
    adapters: [
      {
        id: 'excluded-test',
        url: 'https://example.com/pricing',
        targets: [
          {
            quoteId: entry.quoteId,
            providerId: entry.providerId,
            modelId: entry.modelId,
            endpoint: entry.endpoint,
            currency: entry.sourceCurrency,
            priceList: entry.priceList,
            group: entry.modelId,
          },
        ],
      },
    ],
    getResponse: async () => assert.fail('Excluded model triggered a network check'),
  });
  const skipped = report.results.find(({ quoteId }) => quoteId === entry.quoteId);
  assert.equal(skipped.status, 'not-offered');
  assert.equal(skipped.latestAttemptedAt, null);
  assert.equal(skipped.selected, false);
  const deprecatedModel = excluded.find(({ modelId }) => modelId === 'doubao-seed-1-8-251228');
  const deprecatedResult = report.results.find(
    ({ quoteId }) => quoteId === deprecatedModel.upstreamPrice.quoteId,
  );
  assert.equal(deprecatedResult.status, 'deprecated');
  assert.equal(deprecatedResult.latestAttemptedAt, null);
  assert.deepEqual(report.changes, []);
});

function fixture(t, useCurrentPolicy = false) {
  const dir = mkdtempSync(join(tmpdir(), 'unified-cny-fixture-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const [historicalPolicy, catalog, selection] = readHistoricalCny();
  const policy = useCurrentPolicy ? input('unified-policy.json') : historicalPolicy;
  // The historical catalog predates the reviewed Singapore official tariffs.
  if (useCurrentPolicy) delete policy.regionalDisplayPolicy.officialPrimaries;
  let upstreamDir;
  return {
    policy,
    catalog,
    selection,
    upstream(edit) {
      upstreamDir = join(dir, 'upstream');
      mkdirSync(upstreamDir, { recursive: true });
      const source = JSON.parse(readFileSync(join(policy.upstreamDirectory, 'source.json')));
      for (const file of Object.keys(source.files)) {
        const raw = readFileSync(join(policy.upstreamDirectory, file));
        const data = JSON.parse(raw);
        if (file !== 'native.json') edit(data);
        const bytes = JSON.stringify(data);
        source.files[file].sha256 = createHash('sha256').update(bytes).digest('hex');
        writeFileSync(join(upstreamDir, file), bytes);
      }
      writeFileSync(join(upstreamDir, 'source.json'), JSON.stringify(source));
    },
    build(name, previous) {
      const out = join(dir, name);
      for (const [filename, value] of Object.entries({ policy, catalog, selection }))
        writeFileSync(join(dir, filename + '.json'), JSON.stringify(value));
      const args = ['policy', 'catalog', 'selection'].map((file) => join(dir, file + '.json'));
      if (upstreamDir || previous) args.push(upstreamDir ?? resolve(policy.upstreamDirectory));
      if (previous) args.push(join(dir, previous));
      run(out, args);
      return (file) => JSON.parse(readFileSync(join(out, file)));
    },
  };
}

test('the historical Kimi tariff and Seedance hold retain their exact published conditions', (t) => {
  const { build } = fixture(t);
  const read = build('historical');
  const zh = read('api/i18n/zh/all.json');
  const { billing_expr } = read('api/newapi/ratio_config.json').data;
  assert.deepEqual(zh['moonshotai-cn'].models['kimi-k3.1-pro'].cost, {
    input: 13,
    output: 68,
    cache_read: 1.3,
    cache_write: 13,
    cache_write_1h: 26,
    currency: 'CNY',
    publication_expr: 'tier("standard", p * 13 + cr * 1.3 + cc * 13 + cc1h * 26 + c * 68)',
    publication_unit: 'token',
  });
  const seedance = read('coverage.json').quotes.find(
    ({ modelId }) => modelId === 'doubao-seedance-2-5-260628',
  );
  assert.deepEqual(seedance.sourcePrice.rows, [
    ['480p,720p', 70, 42],
    ['1080p', 77, 46],
    ['4K', 31, 19],
  ]);
  assert.equal(seedance.syncable, false);
  assert.ok(!Object.hasOwn(billing_expr, seedance.modelId));
  assert.ok(zh.volcengine.models[seedance.modelId]);
});

test('a selected price cannot silently disappear, and withdrawal blocks all alternate identities', (t) => {
  const { policy, catalog, selection, build } = fixture(t);
  delete selection.selection['kimi-k3.1-pro'];
  assert.throws(() => build('deleted'), /Selected price removed without withdrawal: kimi-k3.1-pro/);
  const key = 'kimi-k3.1-pro';
  const quoteId = 'cn-moonshot-kimi-k3.1-pro-standard';
  const withdrawal = {
    state: 'withdrawn',
    quoteId,
    at: '2026-11-17T09:00:00+08:00',
    evidence: {
      url: 'https://platform.kimi.com/docs/pricing/chat',
      checkedAt: '2026-11-17',
      sha256: '1'.repeat(64),
    },
  };
  policy.lifecycle[key] = [withdrawal];
  const removed = build('withdrawn');
  assert.ok(!Object.hasOwn(removed('api/newapi/ratio_config.json').data.billing_expr, key));
  assert.equal(
    removed('coverage.json').models.filter(
      (row) => row.modelId === key && row.status === 'withdrawn',
    ).length,
    2,
  );
  selection.selection[key] = quoteId;
  const restored = {
    state: 'restored',
    quoteId,
    at: '2026-11-18T12:00:00+08:00',
    evidence: { url: withdrawal.evidence.url, checkedAt: '2026-11-18', sha256: '2'.repeat(64) },
  };
  policy.lifecycle[key].push(restored);
  policy.asOf = '2026-11-18T13:00:00+08:00';
  assert.throws(
    () => build('stale-restore'),
    /Restored quote needs matching new official evidence/,
  );
  catalog.records.find(({ id }) => id === quoteId).source = restored.evidence;
  assert.ok(build('restored')('api/newapi/ratio_config.json').data.billing_expr[key]);
});

test('pending official schedules require explicit activation at or after the zoned effective time', (t) => {
  const { policy, catalog, selection, build } = fixture(t);
  const key = 'kimi-k3.1-pro';
  const oldId = selection.selection[key];
  const oldQuote = catalog.records.find(({ id }) => id === oldId);
  const next = structuredClone(oldQuote);
  next.id += '-future';
  next.effectiveAt = '2026-11-23T00:00:00+08:00';
  next.cost.input = 14;
  catalog.records.push(next);
  const pending = build('pending');
  assert.equal(
    pending('coverage.json').quotes.find(({ quoteId }) => quoteId === next.id).status,
    'pending-effective',
  );
  assert.match(pending('api/newapi/ratio_config.json').data.billing_expr[key], /p \* 13/);
  selection.selection[key] = next.id;
  assert.throws(() => build('early'), /Selected quote is not yet effective/);
  policy.asOf = '2026-11-23T00:00:00+08:00';
  assert.match(
    build('activated')('api/newapi/ratio_config.json').data.billing_expr[key],
    /p \* 14/,
  );
});

test('a changed selected quote cannot drop required prices, currencies or native conditions', (t) => {
  const { catalog, build } = fixture(t);
  const kimi = catalog.records.find(({ id }) => id === 'cn-moonshot-kimi-k3.1-pro-standard');
  delete kimi.cost.cache_write_1h;
  assert.throws(() => build('missing'), /Selected quote incomplete.*cache_write_1h/);
  kimi.required = kimi.required.filter((name) => name !== 'cache_write_1h');
  assert.throws(
    () => build('deleted-required'),
    /Selected quote dropped charge or condition.*cache_write_1h/,
  );
  kimi.cost.cache_write_1h = 26;
  kimi.required.push('cache_write_1h');
  const task = catalog.records.find(({ model }) => model === 'doubao-seedance-2-0-260128');
  task.task.tiers[0].charges[0].currency = 'USD';
  assert.throws(() => build('mixed'), /Selected quote incomplete.*task.currency/);
  task.task.tiers[0].charges[0].currency = 'CNY';
  task.task.tiers.shift();
  assert.throws(
    () => build('missing-branch'),
    /Selected quote dropped charge or condition.*4k-video/,
  );
});

test('an existing selected quote cannot lose official charging conditions', (t) => {
  const { catalog, build } = fixture(t);
  const quote = catalog.records.find(({ id }) => id === 'cn-moonshot-kimi-k3.1-pro-standard');
  quote.conditions = { cacheStorage: 'per-hour', cacheStorageUnit: 'per_million_token_hours' };
  build('baseline');
  delete quote.conditions;
  assert.throws(
    () => build('missing-conditions', 'baseline'),
    /Selected quote dropped charge or condition.*conditions\.cacheStorage/,
  );
});

test('a selected quote may drop limited-time-free cache storage and writes', (t) => {
  const { catalog, build } = fixture(t);
  const quote = catalog.records.find(({ id }) => id === 'cn-moonshot-kimi-k3.1-pro-standard');
  quote.conditions = {
    cacheStorage: 'limited-time-free',
    cacheStorageUnit: 'per_million_token_hours',
    cacheWrite: 'limited-time-free',
  };
  build('baseline');
  delete quote.conditions;
  build('free-terms-dropped', 'baseline');
});

test('a default cache TTL change appears in the price diff even with the same expression', (t) => {
  const { catalog, build } = fixture(t);
  const quote = catalog.records.find(({ id }) => id === 'cn-moonshot-kimi-k3.1-pro-standard');
  quote.conditions = { defaultCacheTtlSeconds: 300 };
  build('baseline');
  quote.source.checkedAt = '2026-11-18';
  quote.source.sha256 = 'b'.repeat(64);
  assert.deepEqual(build('evidence-only', 'baseline')('price-diff.json').changes, []);
  quote.conditions.defaultCacheTtlSeconds = 3600;
  const report = build('changed-ttl', 'baseline')('price-diff.json');
  assert.equal(report.changes.length, 1);
  const { nativeKey, before, after } = report.changes[0];
  assert.equal(nativeKey, 'kimi-k3.1-pro');
  assert.equal(before.billing_expr, after.billing_expr);
  assert.equal(before.conditions.defaultCacheTtlSeconds, 300);
  assert.equal(after.conditions.defaultCacheTtlSeconds, 3600);
});

test('candidate reports the published wrong-currency keys and produces deterministic bytes', (t) => {
  const { build } = fixture(t);
  const first = build('first');
  const second = build('second');
  assert.deepEqual(first('manifest.json'), second('manifest.json'));
  assert.deepEqual(first('api/newapi/ratio_config.json'), second('api/newapi/ratio_config.json'));
  const report = first('price-diff.json');
  assert.equal(report.baseline.releaseId, input('publication/upstream-release.json').releaseId);
  for (const key of ['sarvam-105b']) {
    const correction = report.changes.find((entry) => entry.nativeKey === key);
    assert.equal(correction.type, 'removed');
    assert.equal(correction.reason, 'source-currency-correction');
    assert.ok(correction.before.billing_expr);
    assert.ok(correction.evidence.url);
    assert.ok(!Object.hasOwn(first('api/newapi/ratio_config.json').data.billing_expr, key));
  }
});

test('source selection rejects equal-price ambiguity and survives the loss of upstream metadata', (t) => {
  const { policy, build, upstream } = fixture(t);
  const key = 'fixture-same-model';
  const china = { id: key, cost: { currency: 'CNY', input: 13, output: 13 } };
  const usa = { id: key, cost: { currency: 'USD', input: 10, output: 10 } };
  upstream((catalog) => {
    catalog['alibaba-cn'].models[key] = china;
    catalog['moonshotai-cn'].models[key] = china;
    catalog.openai.models[key] = usa;
    delete catalog['moonshotai-cn'].models['kimi-k3.1-pro'];
  });
  assert.throws(() => build('ambiguous'), /Ambiguous upstream price identity.*fixture-same-model/);
  policy.upstreamSelection[key] = 'upstream:openai:' + key + ':USD';
  const explicit = build('explicit')('api/newapi/ratio_config.json').data.billing_expr;
  assert.match(explicit[key], /p \* 70/);
  assert.match(explicit['kimi-k3.1-pro'], /p \* 13/);
  policy.upstreamSelection[key] = 'upstream:moonshotai-cn:' + key + ':USD';
  assert.throws(() => build('wrong-identity'), /Explicit upstream price is no longer eligible/);
});

test('a newly withdrawn key and its selection remain sticky against the last fixed candidate', (t) => {
  const { policy, catalog, selection, build } = fixture(t);
  const key = 'new-fixture-model';
  const quote = structuredClone(
    catalog.records.find((row) => row.id === 'cn-zhipu-glm-5.3-standard'),
  );
  quote.model = key;
  quote.id = 'fixture-model-quote';
  catalog.records.push(quote);
  selection.selection[key] = quote.id;
  build('original');
  delete selection.selection[key];
  assert.throws(
    () => build('silently-deleted', 'original'),
    /Selected price removed without withdrawal/,
  );
  policy.lifecycle[key] = [
    {
      state: 'withdrawn',
      quoteId: quote.id,
      at: '2026-11-17T09:00:00+08:00',
      evidence: { url: quote.source.url, checkedAt: '2026-11-17', sha256: '4'.repeat(64) },
    },
  ];
  const withdrawn = build('later-withdrawn', 'original');
  assert.equal(
    withdrawn('price-diff.json').changes.find((row) => row.nativeKey === key).reason,
    'formal-withdrawal',
  );
  delete policy.lifecycle[key];
  selection.selection[key] = quote.id;
  assert.throws(
    () => build('silently-reintroduced', 'later-withdrawn'),
    /Lifecycle history was removed or rewritten/,
  );
});

test('an automatic upstream selection cannot disappear or switch providers without review', (t) => {
  const { policy, build, upstream } = fixture(t);
  const key = 'kimi-k2.6';
  const domestic = 'upstream:moonshotai-cn:kimi-k2.6:CNY';
  const international = 'upstream:moonshotai:kimi-k2.6:USD';
  assert.equal(build('reviewed')('selection.json')[key], domestic);

  upstream((catalog) => {
    delete catalog['moonshotai-cn'].models[key];
    delete catalog.moonshotai.models[key];
  });
  assert.throws(
    () => build('missing', 'reviewed'),
    /Selected price removed without withdrawal or replacement: kimi-k2.6/,
  );

  upstream((catalog) => {
    delete catalog['moonshotai-cn'].models[key];
  });
  assert.throws(
    () => build('automatic-replacement', 'reviewed'),
    /Selected price identity changed without explicit replacement: kimi-k2.6/,
  );
  policy.upstreamSelection[key] = international;
  assert.equal(build('explicit-replacement', 'reviewed')('selection.json')[key], international);

  delete policy.upstreamSelection[key];
  policy.lifecycle[key] = [
    {
      state: 'withdrawn',
      quoteId: domestic,
      at: '2026-11-17T09:00:00+08:00',
      evidence: {
        url: 'https://example.com/withdrawal',
        checkedAt: '2026-11-17',
        sha256: '5'.repeat(64),
      },
    },
  ];
  const withdrawn = build('withdrawn', 'reviewed');
  assert.ok(!Object.hasOwn(withdrawn('api/newapi/ratio_config.json').data.billing_expr, key));
  assert.equal(
    withdrawn('price-diff.json').changes.find((row) => row.nativeKey === key).reason,
    'formal-withdrawal',
  );
});

test('explicit pins preserve five eligible Qwen prices when missing domestic identities appear', (t) => {
  const { policy, build, upstream } = fixture(t, true);
  const models = Object.keys(QWEN_CURRENT_UPSTREAM_SELECTION);
  upstream((catalog) => {
    for (const model of models) delete catalog['alibaba-cn'].models[model];
  });
  const reviewed = build('reviewed');
  const beforeSelection = reviewed('selection.json');
  const beforeBilling = reviewed('api/newapi/ratio_config.json');
  const beforeCoverage = reviewed('coverage.json');
  for (const [model, quoteId] of Object.entries(QWEN_CURRENT_UPSTREAM_SELECTION))
    assert.equal(policy.upstreamSelection[model], quoteId, model);

  for (const model of models) delete policy.upstreamSelection[model];
  const oldAutomatic = build('old-automatic');
  assert.deepEqual(oldAutomatic('selection.json'), beforeSelection);
  assert.deepEqual(oldAutomatic('api/newapi/ratio_config.json'), beforeBilling);

  const addMissingDomestic = (catalog) => {
    for (const model of models) {
      const international = catalog.alibaba.models[model];
      assert.ok(international, model);
      catalog['alibaba-cn'].models[model] = {
        ...structuredClone(international),
        canonical_model_id: 'alibaba/' + model,
        cost: structuredClone(QWEN_MISSING_DOMESTIC_COST[model]),
      };
    }
  };
  upstream(addMissingDomestic);
  assert.throws(
    () => build('missing-domestic-pool', 'old-automatic'),
    /Selected price removed without withdrawal or replacement: qwen3\.5-122b-a10b/,
  );

  Object.assign(policy.upstreamSelection, QWEN_CURRENT_UPSTREAM_SELECTION);
  const preserved = build('preserved', 'old-automatic');
  assert.deepEqual(preserved('selection.json'), beforeSelection);
  assert.deepEqual(preserved('api/newapi/ratio_config.json'), beforeBilling);
  const afterCoverage = preserved('coverage.json');
  for (const model of models) {
    const beforeRow = beforeCoverage.models.find(
      (row) => row.providerId === 'alibaba' && row.modelId === model,
    );
    const oldRow = afterCoverage.models.find(
      (row) => row.providerId === 'alibaba' && row.modelId === model,
    );
    assert.equal(oldRow.status, 'selected', model);
    assert.deepEqual(oldRow.upstreamPrice, beforeRow.upstreamPrice, model);
    const domestic = afterCoverage.models.find(
      (row) => row.providerId === 'alibaba-cn' && row.modelId === model,
    );
    assert.equal(domestic.status, 'missing', model);
    assert.equal(domestic.reason, 'missing-original-CNY', model);
    assert.equal(domestic.upstreamPrice.originalCurrencyEligible, false, model);
    assert.equal(domestic.upstreamPrice.billing_expr, undefined, model);
    assert.deepEqual(domestic.upstreamPrice.sourcePrice, QWEN_MISSING_DOMESTIC_COST[model], model);
  }

  const first = models[0];
  upstream((catalog) => {
    addMissingDomestic(catalog);
    delete catalog.alibaba.models[first];
  });
  assert.throws(
    () => build('pin-cannot-revive-missing', 'preserved'),
    /Explicit upstream price is no longer eligible/,
  );

  upstream((catalog) => {
    addMissingDomestic(catalog);
    catalog.alibaba.models[first].cost = { input: 0.4, output: 3.2, per_second: 1 };
  });
  assert.throws(
    () => build('pin-cannot-revive-unsupported', 'preserved'),
    /Explicit upstream price is no longer eligible/,
  );

  upstream(addMissingDomestic);
  policy.lifecycle[first] = [
    {
      state: 'withdrawn',
      quoteId: QWEN_CURRENT_UPSTREAM_SELECTION[first],
      at: policy.asOf,
      evidence: {
        url: 'https://www.alibabacloud.com/help/en/model-studio/models',
        checkedAt: '2026-11-19',
        sha256: '6'.repeat(64),
      },
    },
  ];
  const withdrawn = build('pin-does-not-override-withdrawal', 'preserved');
  assert.ok(!Object.hasOwn(withdrawn('selection.json'), first));
  assert.ok(!Object.hasOwn(withdrawn('api/newapi/ratio_config.json').data.billing_expr, first));
  assert.equal(
    withdrawn('price-diff.json').changes.find((row) => row.nativeKey === first).reason,
    'formal-withdrawal',
  );
});

test('an upstream endpoint cannot drift under an unchanged quote ID', (t) => {
  const { policy, build, upstream } = fixture(t);
  const key = 'kimi-k2.6';
  const read = build('reviewed');
  upstream((catalog) => {
    catalog['moonshotai-cn'].api = 'https://different.example.com/v1';
  });
  assert.throws(
    () => build('automatic-endpoint-change', 'reviewed'),
    /Selected price identity changed under the same quote ID: kimi-k2.6/,
  );
  policy.upstreamSelection[key] = read('selection.json')[key];
  assert.throws(
    () => build('explicit-same-quote-id', 'reviewed'),
    /Selected price identity changed under the same quote ID: kimi-k2.6/,
  );
});

test('an incomplete domestic official quote blocks an automatic international fallback', (t) => {
  const { policy, catalog, build, upstream } = fixture(t);
  const model = 'fixture-kimi-missing-domestic';
  const id = 'fixture-missing-domestic-quote';
  const international = 'upstream:moonshotai:' + model + ':USD';
  const template = catalog.records.find((row) => row.id === 'cn-moonshot-kimi-k3.1-pro-standard');
  const { upstreamKey, ...quote } = structuredClone(template);
  build('reviewed');
  catalog.records.push({ ...quote, id, model, cost: {} });
  upstream((providers) => {
    providers.moonshotai.models[model] = { id: model, cost: { input: 1, output: 2 } };
  });

  const candidate = build('unselected', 'reviewed');
  const { models, quotes } = candidate('coverage.json');
  assert.equal(quotes.find(({ quoteId }) => quoteId === id).status, 'incomplete');
  assert.deepEqual(
    models
      .filter(({ modelId }) => modelId === model)
      .map(({ providerId }) => providerId)
      .sort(),
    ['moonshotai', 'moonshotai-cn'],
  );
  assert.ok(!Object.hasOwn(candidate('api/newapi/ratio_config.json').data.billing_expr, model));

  policy.upstreamSelection[model] = international;
  assert.equal(build('explicit', 'reviewed')('selection.json')[model], international);
});

test('an unverified unsuffixed Singapore quote cannot replace a removed domestic identity', (t) => {
  const { policy, build, upstream } = fixture(t, true);
  const model = 'qwen3-vl-30b-a3b';
  const quoteId = 'upstream:alibaba:' + model + ':USD';
  const addMissingDomestic = (catalog) => {
    catalog['alibaba-cn'].models[model] = {
      ...structuredClone(catalog.alibaba.models[model]),
      canonical_model_id: 'alibaba/' + model,
    };
  };
  upstream(addMissingDomestic);
  const domestic = build('domestic-missing');
  assert.ok(!Object.hasOwn(domestic('selection.json'), model));
  assert.ok(!Object.hasOwn(domestic('api/newapi/ratio_config.json').data.billing_expr, model));

  upstream((catalog) => {
    delete catalog['alibaba-cn'].models[model];
  });
  const candidate = build('domestic-removed', 'domestic-missing');
  assert.ok(!Object.hasOwn(candidate('selection.json'), model));
  const config = candidate('api/newapi/ratio_config.json').data;
  assert.ok(!Object.hasOwn(config.billing_expr, model));
  assert.ok(!Object.hasOwn(config.billing_mode, model));
  assert.ok(!candidate('price-diff.json').changes.some((row) => row.nativeKey === model));

  const row = candidate('coverage.json').models.find(
    (entry) => entry.providerId === 'alibaba' && entry.modelId === model,
  );
  assert.equal(row.status, 'deferred');
  assert.equal(row.reason, 'approved-deferred-model');
  assert.equal(row.selected, false);
  assert.equal(row.syncable, false);
  assert.equal(row.upstreamPrice.quoteId, quoteId);
  assert.equal(
    row.upstreamPrice.endpoint,
    'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
  );
  assert.equal(row.upstreamPrice.billing_expr, undefined);
  assert.equal(
    row.upstreamPrice.tariffEvidence.sha256,
    'bf4dbadddac8ea3ce37948a0a100b2d9159583ccd42baf28fe95c86182c94da6',
  );
  assert.equal(row.upstreamPrice.conditions.modelMarketStatus, 'MODEL_NOT_FOUND');
  assert.ok(policy.deferredModels.alibaba.includes(model));

  for (const locale of ['en', 'zh', 'ja']) {
    const prefix = locale === 'en' ? 'api/' : 'api/i18n/' + locale + '/';
    const detail = candidate(prefix + 'all.json').alibaba.models[model];
    assert.equal(detail.cnyPrice.status, 'deferred');
    assert.equal(detail.cnyPrice.exported, false);
    assert.equal(detail.pricing_view.status, 'deferred');
    assert.equal(detail.pricing_view.selectedQuoteId, null);
    assert.equal(detail.pricing_view.summary.kind, 'unavailable');
    assert.ok(
      detail.pricing_view.groups.every((group) =>
        group.quotes.every((quote) => !quote.syncable && quote.displayRows.length === 0),
      ),
    );
  }

  upstream((catalog) => {
    catalog.alibaba.api = 'https://different-region.example/compatible-mode/v1';
    for (const [id, evidence] of Object.entries(policy.upstreamTariffEvidence))
      if (id !== model && evidence.providerId === 'alibaba') delete catalog.alibaba.models[id];
  });
  assert.throws(
    () => build('endpoint-drift'),
    /Upstream tariff evidence identity changed: qwen3-vl-30b-a3b/,
  );
});

test('unselected official models and providers stay searchable in every locale without exporting a price', (t) => {
  const { catalog, build } = fixture(t);
  const template = catalog.records.find((row) => row.id === 'cn-zhipu-glm-5.3-standard');
  const associations = [
    { provider: template.provider, model: 'fixture-new-model', quoteCount: 1 },
    { provider: 'fixture-new-provider', model: 'fixture-new-endpoint-model', quoteCount: 2 },
  ];
  for (const { provider, model, quoteCount } of associations) {
    for (let index = 0; index < quoteCount; index++) {
      const { upstreamKey, ...quote } = structuredClone(template);
      catalog.records.push({
        ...quote,
        id: model + '-' + index,
        provider,
        model,
        priceList: 'Fixture price list ' + index,
        endpoint: 'https://endpoint-' + index + '.example.com/v1',
      });
    }
  }

  const read = build('official-associations');
  const coverage = read('coverage.json');
  const config = read('api/newapi/ratio_config.json').data;
  const { stats } = read('manifest.json');
  for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
    assert.equal(read(prefix + 'providers.json').providers.length, stats.providers);
  }
  for (const { provider, model, quoteCount } of associations) {
    const row = coverage.models.find(
      ({ providerId, modelId }) => providerId === provider && modelId === model,
    );
    assert.equal(row?.status, 'not-selected', provider + '/' + model);
    assert.equal(row.syncable, false);
    assert.equal(row.quoteIds.length, quoteCount);
    assert.ok(!Object.hasOwn(config.billing_mode, model));
    assert.ok(!Object.hasOwn(config.billing_expr, model));
    for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
      assert.ok(read(prefix + 'providers.json').providers.some(({ id }) => id === provider));
      assert.ok(
        read(prefix + 'index.json').models.some(
          ({ id, providerId }) => id === model && providerId === provider,
        ),
      );
      const detail = read(prefix + 'providers/' + provider + '.json').models[model];
      assert.deepEqual(detail, read(prefix + 'all.json')[provider].models[model]);
      assert.equal(detail.cnyPrice.status, 'not-selected');
      assert.equal(detail.cnyPrice.exported, false);
      assert.deepEqual(
        detail.cnyPrice.quotes.map(({ quoteId }) => quoteId),
        row.quoteIds,
      );
      assert.equal(
        new Set(detail.cnyPrice.quotes.map(({ endpoint }) => endpoint)).size,
        quoteCount,
      );
    }
  }
});

test('zai/glm-5.3-flashx-legal exact deferral preserves raw zero fields, blocks cc*0, isolates zhipuai and other Z.AI models, and rejects drift or bypass', (t) => {
  const { policy, build, upstream } = fixture(t, true);
  const model = 'glm-5.3-flashx-legal';
  const quoteId = 'upstream:zai:' + model + ':USD';
  const candidate = build('glm-legal-deferred');
  const coverage = candidate('coverage.json');
  const selection = candidate('selection.json');
  const config = candidate('api/newapi/ratio_config.json').data;

  assert.ok(!Object.hasOwn(selection, model));
  assert.ok(!Object.hasOwn(config.billing_expr, model));
  assert.ok(!Object.hasOwn(config.billing_mode, model));

  const zaiRow = coverage.models.find(
    (entry) => entry.providerId === 'zai' && entry.modelId === model,
  );
  assert.equal(zaiRow.status, 'deferred');
  assert.equal(zaiRow.reason, 'approved-deferred-model');
  assert.equal(zaiRow.selected, false);
  assert.equal(zaiRow.syncable, false);
  assert.equal(zaiRow.upstreamPrice.quoteId, quoteId);
  assert.equal(zaiRow.upstreamPrice.endpoint, 'https://api.z.ai/api/paas/v4');
  assert.equal(zaiRow.upstreamPrice.cnyCost, undefined);
  assert.equal(zaiRow.upstreamPrice.billing_expr, undefined);
  assert.deepEqual(zaiRow.upstreamPrice.sourcePrice, {
    input: 0.37,
    cache_read: 0.075,
    cache_write: 0,
    output: 1.25,
  });
  assert.deepEqual(zaiRow.upstreamPrice.upstreamReportedCost, {
    input: 0.37,
    cache_read: 0.075,
    cache_write: 0,
    output: 1.25,
  });
  assert.deepEqual(zaiRow.upstreamPrice.conditions, {});
  assert.deepEqual(zaiRow.upstreamPrice.tariffEvidence, {
    url: 'https://docs.z.ai/guides/overview/pricing.md',
    sha256: '47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f',
    checkedAt: '2026-12-04',
  });

  // Domestic zhipuai row and other Z.AI models are unaffected.
  const zhipuRow = coverage.models.find(
    (entry) => entry.providerId === 'zhipuai' && entry.modelId === model,
  );
  assert.equal(zhipuRow.status, 'missing');
  assert.equal(zhipuRow.reason, 'missing-original-CNY');
  assert.equal(zhipuRow.upstreamPrice.tariffEvidence, undefined);
  const zaiSelected = coverage.models.find(
    (entry) => entry.providerId === 'zai' && entry.modelId === 'glm-4-32b-0414-128k',
  );
  assert.equal(zaiSelected.status, 'selected');
  assert.equal(zaiSelected.syncable, true);
  for (const freeModel of ['glm-4.6v-flash', 'glm-4.7-flash']) {
    const freeRow = coverage.models.find(
      (entry) => entry.providerId === 'zai' && entry.modelId === freeModel,
    );
    assert.equal(freeRow.status, 'not-selected');
    assert.equal(freeRow.syncable, false);
    const freeDetail = candidate('api/all.json').zai.models[freeModel];
    assert.equal(freeDetail.cnyPrice.exported, false);
    assert.equal(freeDetail.pricing_view.selectedQuoteId, null);
    assert.equal(freeDetail.pricing_view.summary.quoteId, `upstream:zai:${freeModel}:USD`);
    assert.ok(freeDetail.pricing_view.groups[0].quotes[0].billing_expr);
  }

  for (const prefix of ['api/', 'api/i18n/zh/', 'api/i18n/ja/']) {
    const detail = candidate(prefix + 'all.json').zai.models[model];
    assert.equal(detail.sourceCost.cache_write, 0);
    assert.equal(detail.cost?.publication_expr, undefined);
    assert.equal(detail.cnyPrice.status, 'deferred');
    assert.equal(detail.cnyPrice.exported, false);
    assert.equal(detail.cnyPrice.selectedQuoteId, null);
    assert.equal(detail.pricing_view.status, 'deferred');
    assert.equal(detail.pricing_view.selectedQuoteId, null);
    assert.equal(detail.pricing_view.summary.kind, 'unavailable');
    assert.deepEqual(detail.pricing_view.groups, []);
  }

  // Historical fixture (without Stage 2 domestic M4) keeps foreign M4 regionally displayed and out of unified selection.
  assert.ok(!Object.hasOwn(selection, 'MiniMax-M4'));
  assert.ok(!Object.hasOwn(config.billing_expr, 'MiniMax-M4'));
  const m4Intl = candidate('api/all.json').minimax.models['MiniMax-M4'];
  assert.equal(m4Intl.cnyPrice.exported, false);
  assert.equal(m4Intl.cnyPrice.selectedQuoteId, null);
  assert.equal(m4Intl.cost?.publication_expr, undefined);
  assert.equal(m4Intl.pricing_view.selectedQuoteId, null);
  assert.equal(m4Intl.pricing_view.summary.quoteId, 'upstream:minimax:MiniMax-M4:USD');
  assert.equal(
    m4Intl.pricing_view.groups[0].quotes[0].billing_expr,
    'tier("standard", p * 5.6 + cr * 0.35 + c * 21.7)',
  );
  const m4Cn = candidate('api/all.json')['minimax-cn'].models['MiniMax-M4'];
  assert.equal(m4Cn.cnyPrice.status, 'missing');
  assert.equal(m4Cn.cnyPrice.reason, 'missing-original-CNY');
  assert.equal(m4Cn.pricing_view.summary.kind, 'unavailable');
  assert.deepEqual(m4Cn.pricing_view.groups, []);

  // Explicit upstreamSelection bypass must fail.
  policy.upstreamSelection[model] = quoteId;
  assert.throws(() => build('glm-legal-bypass'), /Explicit upstream price is no longer eligible/);
  delete policy.upstreamSelection[model];

  // Endpoint drift on zai must fail.
  upstream((catalog) => {
    catalog.zai.api = 'https://different-zai.example/api/paas/v4';
  });
  assert.throws(
    () => build('glm-legal-drift'),
    /Upstream tariff evidence identity changed: glm-5\.3-flashx-legal/,
  );
});

test('Stage 2 domestic MiniMax-M4 selects official CNY tariff while foreign MiniMax-M4 stays regionally independent', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'minimax-m4-stage2-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, 'candidate');
  run(out);
  const read = (file) => JSON.parse(readFileSync(join(out, file)));
  const selection = read('selection.json');
  const config = read('api/newapi/ratio_config.json').data;
  assert.equal(selection['MiniMax-M4'], 'cn-minimax-MiniMax-M4-standard');
  assert.equal(
    config.billing_expr['MiniMax-M4'],
    'tier("standard", p * 5 + cr * 0.3 + c * 20)',
  );
  const all = read('api/all.json');
  const m4Cn = all['minimax-cn'].models['MiniMax-M4'];
  assert.equal(m4Cn.cnyPrice.status, 'eligible');
  assert.equal(m4Cn.pricing_view.status, 'selected');
  assert.equal(m4Cn.cnyPrice.exported, true);
  assert.equal(m4Cn.cnyPrice.selectedQuoteId, 'cn-minimax-MiniMax-M4-standard');
  assert.equal(m4Cn.pricing_view.selectedQuoteId, 'cn-minimax-MiniMax-M4-standard');
  assert.equal(m4Cn.pricing_view.summary.quoteId, 'cn-minimax-MiniMax-M4-standard');
  assert.equal(
    m4Cn.pricing_view.groups[0].quotes[0].billing_expr,
    'tier("standard", p * 5 + cr * 0.3 + c * 20)',
  );
  assert.deepEqual(m4Cn.pricing_view.groups[0].quotes[0].originalQuote.conditions, {
    cachePrefixMatch: true,
  });

  const m4Intl = all.minimax.models['MiniMax-M4'];
  assert.equal(m4Intl.cnyPrice.status, 'not-selected');
  assert.equal(m4Intl.cnyPrice.exported, false);
  assert.equal(m4Intl.cnyPrice.selectedQuoteId, null);
  assert.equal(m4Intl.cost?.publication_expr, undefined);
  assert.equal(m4Intl.pricing_view.selectedQuoteId, null);
  assert.equal(m4Intl.pricing_view.summary.quoteId, 'upstream:minimax:MiniMax-M4:USD');
  assert.equal(
    m4Intl.pricing_view.groups[0].quotes[0].billing_expr,
    'tier("standard", p * 5.6 + cr * 0.35 + c * 21.7)',
  );
});
