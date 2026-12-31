import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { imageBillingVectors } from '../scripts/newapi-image-acceptance.mjs';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';
import { adapter as geminiDeveloperAdapter } from '../scripts/official-sources/gemini-developer.mjs';

const directory = mkdtempSync(join(tmpdir(), 'official-usd-'));
const baseline = join(directory, 'baseline');
after(() => rmSync(directory, { recursive: true, force: true }));
const adapterPolicy = join(directory, 'adapter-policy.json');
const policy = JSON.parse(readFileSync('data/cny/unified-policy.json'));
delete policy.notOfferedModels;
policy.lifecycle = {};
policy.nativeCapabilityExclusions = Object.fromEntries(
  Object.entries(policy.nativeCapabilityExclusions).filter(([, price]) => price.currency === 'CNY'),
);
// Fixed historical responses exercise the exact immutable catalog snapshot they were captured against.
policy.upstreamDirectory = 'data/upstream/469531fd';
// The Omni quotes were added after this historical fixture.
delete policy.upstreamSelection['qwen3.5-omni-flash'];
delete policy.upstreamSelection['qwen3.5-omni-plus'];
writeFileSync(adapterPolicy, JSON.stringify(policy));
const historicalSelection = JSON.parse(readFileSync('data/cny/proposed-selection.json'));
// The November Standard tables predate Astra 6.3 and Claude 5.6.
for (const id of ['gpt-6.3-astra', 'claude-opus-5-6', 'claude-sonnet-5-6'])
  delete historicalSelection.selection[id];
const selectionPath = join(directory, 'november-selection.json');
writeFileSync(selectionPath, JSON.stringify(historicalSelection));
execFileSync(process.execPath, [
  'scripts/build-unified-cny.mjs', baseline, adapterPolicy, 'data/cny/official-catalog.json', selectionPath,
]);
const fixtures = {
  'openai-upstream': 'osm',
  'openai-upstream--chatgpt-image-latest': 'o-model-chatgpt-image-latest',
  'openai-upstream--gpt-image-1-5': 'o-model-gpt-image-1.5',
  'openai-upstream--o4-mini': 'o-model-o4-mini',
  'openai-upstream--o3-mini': 'o-model-o3-mini',
  'openai-upstream--o1-pro': 'o-model-o1-pro',
  'openai-upstream--o1': 'o-model-o1',
  'openai-upstream--gpt-5-6': 'o-model-gpt-5.6',
  'openai-upstream--gpt-4o': 'o-model-gpt-4o',
  'openai-upstream--gpt-4-1-nano': 'o-model-gpt-4.1-nano',
  'openai-upstream--gpt-4-turbo': 'o-model-gpt-4-turbo',
  'openai-upstream--gpt-4': 'o-model-gpt-4',
  'openai-upstream--gpt-3-5-turbo': 'o-model-gpt-3.5-turbo',
  'openai-standard': 'osm',
  'anthropic-global': 'anth',
  'morph-list': 'morph',
  'kimi-global': 'kimi-global',
  'minimax-international': 'minimax-md',
  'minimax-international--video-api': 'minimax-video-api',
  'stepfun-international': 'step-intl',
  'stepfun-international--cache': 'step-cache',
  'upstage-api': 'upstage',
  'upstage-api--solar-pro4': 'up-pro4',
  'upstage-api--solar-mini4': 'up-mini4',
  'sakana-namazu': 'sakana-namazu',
  'alibaba-international': 'alibaba',
  'alibaba-international--singapore': 'alibaba-sg-endpoint',
  'gemini-developer': 'gemini-developer',
  'gemini-routed': 'gemini-developer',
  'mistral-standard': 'mistral',
  'mistral-standard--archive-medium': 'm-model-mistral-medium-3-5-26-04',
  'mistral-standard--alias-embed': 'm-model-mistral-embed-23-12',
  'mistral-standard--alias-small': 'm-model-mistral-small-4-0-26-03',
  'mistral-standard--alias-large': 'm-model-mistral-large-4-0',
  'mistral-standard--alias-ministral8': 'm-model-ministral-3-8b-25-12',
  'mistral-standard--alias-ministral3': 'm-model-ministral-3-3b-25-12',
  'mistral-standard--alias-codestral': 'm-model-codestral-25-08',
  'mistral-standard--api-ids': 'mistral-md',
  'zai-international': 'zai',
  'cohere-api': 'co-pricing',
  'cohere-api--command-a': 'co-a',
  'cohere-api--command-r': 'co-r',
  'cohere-api--command-r-plus': 'co-plus',
  'cohere-api--command-r7b': 'co-7b',
  'cohere-api--aya-expanse': 'co-aya',
  'xai-text': 'xai-text',
  'xai-text--cache': 'xcache',
  'xai-video': 'xai-video-current',
  'openai-standard--currency': 'openai-currency',
  'openai-standard--cache': 'oic',
  'openai-standard--images': 'ois',
  'anthropic-global--opus-4-5': 'anth-opus45',
  'anthropic-global--ids': 'anthids',
  'morph-list--api-docs': 'morph-docs',
  'kimi-global--currency': 'kimi-balance',
};
const kimiK3Fixtures = {
  'kimi-global-k3': 'kimi-global-k3-2026-12-07',
  'kimi-global-k3--currency': 'kimi-balance-2026-11-18',
  'kimi-global-k3--cache': 'kimi-global-k3-cache-2026-12-07',
  'kimi-global-k3--chat': 'kimi-global-k3-chat-2026-12-07',
};
const mistralLegacyFixtures = Object.fromEntries(
  [
    'devstral-small-2-25-12',
    'zai-glm-5-2',
    'magistral-medium-1-2-25-09',
    'mistral-medium-3-25-05',
    'mistral-medium-3-1-25-08',
    'mistral-small-3-2-25-06',
    'mistral-nemo-12b-24-07',
  ].map((id) => ['mistral-legacy-' + id, 'm-legacy-' + id + '-2026-11-19']),
);
Object.assign(mistralLegacyFixtures, {
  'mistral-legacy-devstral-2-25-12': 'm-model-devstral-2-25-12-2026-11-18',
  'mistral-legacy-mistral-large-3-25-12': 'm-model-mistral-large-3-25-12-2026-11-18',
  'mistral-legacy-mistral-medium-3-5-26-04': 'm-model-mistral-medium-3-5-26-04-2026-11-18',
  'mistral-voxtral': 'mistral-2026-11-18',
  'mistral-voxtral--model': 'm-legacy-voxtral-small-25-07-2026-11-19',
});
const attemptedAt = '2026-11-18T12:44:58Z';
const fixedImageRates = {
  openai: { input: 5, cache_read: 1.25, input_image: 8, cache_read_image: 2, output: 30 },
  google: { input: 1.5, input_image: 1.5, output: 7.5, output_image: 30 },
};

function run(mutate = (body) => body, options = {}) {
  const checkedAt = options.attemptedAt ?? attemptedAt;
  return checkOfficialPrices({
    baseline,
    attemptedAt: checkedAt,
    previous: options.previous,
    getResponse: async ({ id, url }) => {
      const filename =
        options.fixtures?.[id] ??
        kimiK3Fixtures[id] ??
        (fixtures[id] && fixtures[id] + '-2026-11-18');
      if (!filename) throw Error('Outside foreign fixture scope');
      const fixture = new URL('./fixtures/official-check/' + filename + '.gz', import.meta.url);
      return {
        url,
        body: mutate(gunzipSync(readFileSync(fixture)), id),
        obtainedAt: checkedAt,
      };
    },
  });
}

test('verifies precise OpenAI Standard and direct image quotes, Claude global quotes and Morph list prices', async () => {
  const report = await run();
  for (const [sourceId, count] of Object.entries({
    'openai-standard': 13,
    'anthropic-global': 18,
    'morph-list': 11,
  })) {
    const scoped = report.results.filter(
      (result) =>
        result.sourceId === sourceId &&
        (sourceId !== 'anthropic-global' || result.id.startsWith('us-anthropic-')),
    );
    assert.equal(scoped.length, count, sourceId);
    // The November page advertised GPT-5.6 Sol's Standard row as a promotion and gave no list price.
    const promoted = sourceId === 'openai-standard' ? ['us-openai-gpt-5.6-sol-standard'] : [];
    for (const row of scoped) {
      if (promoted.includes(row.id)) continue;
      if (row.id.startsWith('us-openai-gpt-image-2.6-') && row.status === 'changed') {
        assert.deepEqual(Object.keys(row.difference), ['amounts']);
        assert.deepEqual(row.observed.sourcePrice, fixedImageRates.openai);
      } else assert.equal(row.status, 'unchanged', row.id + ' ' + row.reason);
    }
    for (const id of promoted) {
      const row = scoped.find((result) => result.id === id);
      assert.equal(row.status, 'failed');
      assert.match(row.reason, /advertised promotion, not the list price/);
    }
  }
  const price = (id) => report.results.find((row) => row.id === id).observed;
  const openai = price('us-openai-gpt-6.1-terra-standard');
  assert.equal(openai.sourcePrice.tiers[0].cache_write_12h, 5);
  assert.equal(openai.cnyCost.tiers[0].cache_write_12h, 35);
  assert.deepEqual(price('us-openai-gpt-image-2-direct-images-standard').sourcePrice, {
    input: 5,
    input_image: 8,
    output: 30,
  });
  const haiku = price('us-anthropic-claude-haiku-5-5-standard');
  assert.equal(haiku.sourcePrice.tiers[0].tier.size, 100000);
  assert.equal(haiku.cnyCost.tiers[0].output, 17.5);
  assert.equal(price('upstream:morph:morph-dsv4flash:USD').sourcePrice.input, 0.141953125);
  assert.equal(price('upstream:morph:morph-dsv4flash:USD').cnyCost.input, 0.993671875);
  assert.equal(
    report.results.find(({ id }) => id === 'upstream:morph:auto:USD').status,
    'deferred',
  );
});

test('Kimi international K2 preserves cache-read-only quotes on the matching USD endpoint', async () => {
  const report = await run();
  const results = report.results.filter((row) => row.sourceId === 'kimi-global');
  assert.equal(results.length, 3);
  assert.ok(results.every(({ status }) => status === 'unchanged'));
  const result = results.find(({ nativeKey }) => nativeKey === 'kimi-k2.7-code-highspeed');
  assert.equal(result.selected, false);
  assert.equal(result.observed.identity.endpoint, 'https://api.moonshot.ai/v1');
  assert.deepEqual(result.observed.sourcePrice, { input: 1.9, output: 8, cache_read: 0.38 });
  assert.deepEqual(result.observed.conditions, { cacheHitRenewsTtl: true });
});

test('xAI task quotes preserve media units and per-resolution original USD rates', async () => {
  for (const historical of [false, true]) {
    const report = await run((body, id) =>
      historical && id === 'xai-video'
        ? gunzipSync(
            readFileSync(
              new URL('./fixtures/official-check/xai-video-earlier-2026-11-18.gz', import.meta.url),
            ),
          )
        : body,
    );
    const ids = [
      'us-xai-grok-imagine-video-standard',
      'us-xai-grok-imagine-video-1.5-standard',
      'us-xai-grok-imagine-video-1.5-lite-standard',
    ];
    const results = ids.map((id) => report.results.find((row) => row.id === id));
    assert.ok(
      results.every((row) => row?.status === 'unchanged'),
      JSON.stringify(results.map((row) => [row?.status, row?.reason])),
    );
    const [original, next, lite] = results;
    assert.equal(original.selected, false);
    assert.equal(original.observed.identity.endpoint, 'https://api.x.ai/v1/videos/generations');
    assert.equal(original.observed.sourcePrice[0].when.resolution, '720p');
    assert.equal(
      original.observed.sourcePrice[0].charges.find(
        (charge) => charge.usageKey === 'input_video_seconds',
      ).amount,
      0.01,
    );
    assert.equal(
      next.observed.cnyCost.find(({ name }) => name === '1080p').charges[0].amount,
      1.75,
    );
    assert.equal(
      lite.observed.sourcePrice.find(({ name }) => name === '1080p').charges[0].amount,
      0.14,
    );
  }
});

test('USD review binds the official documents carrying charge conditions and currency evidence', async () => {
  const report = await run();
  const price = (source, support) => report.responses[source]?.supplemental?.[support];
  assert.ok(price('openai-standard', 'cache')?.sha256);
  assert.ok(price('openai-standard', 'images')?.sha256);
  assert.ok(price('anthropic-global', 'ids')?.sha256);
  assert.ok(price('morph-list', 'api-docs')?.sha256);
  assert.ok(price('kimi-global', 'currency')?.sha256);
});

test('Cohere verifies five priced production IDs and preserves the exact deferred rows', async () => {
  const report = await run();
  const results = report.results.filter(({ sourceId }) => sourceId === 'cohere-api');
  assert.equal(results.length, 5);
  assert.ok(results.every(({ status }) => status === 'unchanged'));
  const r7b = results.find(({ nativeKey }) => nativeKey === 'command-r7b-12-2024');
  assert.equal(r7b.observed.sourcePrice.input, 0.0375);
  assert.equal(r7b.observed.cnyCost.input, 0.2625);
  assert.equal(
    report.results.find(({ nativeKey }) => nativeKey === 'command-a-plus-05-2026').status,
    'deferred',
  );
});

test('xAI global long context starts at exactly 200,000 tokens', async () => {
  const reviewedId = 'us-xai-grok-4.7-global-standard';
  const recent = {
    fixtures: { 'xai-text': 'xai-text-2026-11-19' },
    attemptedAt: '2026-11-19T11:18:40.561Z',
  };
  for (const options of [{}, recent]) {
    const report = await run(undefined, options);
    const rows = report.results.filter(({ sourceId }) => sourceId === 'xai-text');
    assert.equal(rows.length, 9);
    assert.equal(
      rows.filter(({ status, selected }) => status === 'unchanged' && selected).length,
      8,
    );
    assert.equal(
      rows.find(({ id }) => id === reviewedId).observed.sourcePrice.tiers[0].tier.comparison,
      'gte',
    );
    const old = rows.find(({ nativeKey }) => nativeKey === 'grok-4.7-build-fast');
    assert.equal(old.status, 'failed');
    assert.match(old.reason, /Exact xAI text price row/);
  }
  const config = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  assert.match(config.data.billing_expr['grok-4.7'], /len <= 199999 \?/);

  const report = await run(
    (body, id) =>
      id === 'xai-text'
        ? replaceEvidence(body, 'Long context ≥ <!-- -->200k', 'Long context &gt; <!-- -->200k')
        : body,
    recent,
  );
  const change = report.changes.find(({ id }) => id === reviewedId);
  assert.equal(change.difference.amounts, undefined);
  assert.equal(change.observed.sourcePrice.tiers[0].tier.comparison, undefined);
  assert.match(change.candidate.expression, /len <= 200000 \?/);
  assert.equal(change.candidate.record.id, reviewedId);
});

test('Mistral binds active global USD rates to exact API IDs, and reports older missing IDs', async () => {
  const report = await run();
  const rows = report.results.filter(({ sourceId }) => sourceId === 'mistral-standard');
  assert.equal(rows.length, 19);
  assert.equal(rows.filter(({ status }) => status === 'unchanged').length, 14);
  assert.equal(
    rows.find(({ nativeKey }) => nativeKey === 'mistral-embed').observed.sourcePrice.cache_read,
    0.01,
  );
  const row = rows.find(({ nativeKey }) => nativeKey === 'ministral-3b-2512');
  assert.equal(row.observed.sourcePrice.cache_read, 0.01);
  assert.equal(row.observed.cnyCost.cache_read, 0.07);
  assert.equal(rows.find(({ nativeKey }) => nativeKey === 'pixtral-12b').status, 'failed');
});
test('Z.AI explicit Free rows are distinct from limited-time free storage and missing Turbo IDs', async () => {
  const report = await run();
  const rows = report.results.filter(({ sourceId }) => sourceId === 'zai-international');
  assert.equal(rows.length, 18);
  const flash = rows.find(({ nativeKey }) => nativeKey === 'glm-4.5-flash');
  assert.equal(flash.status, 'unchanged');
  assert.equal(flash.observed.sourcePrice.cache_read, 0);
  assert.match(
    rows.find(({ nativeKey }) => nativeKey === 'glm-5.3').reason,
    /limited-time free storage/,
  );
  assert.match(rows.find(({ nativeKey }) => nativeKey === 'glm-5-turbo').reason, /Exact price row/);
});

test('Google Developer API takes the undiscounted rate from a dated discount and keeps modality prices and context tiers', async () => {
  const report = await run();
  const rows = report.results.filter(({ sourceId }) => sourceId === 'gemini-developer');
  assert.equal(rows.length, 38);
  const get = (id) => rows.find(({ nativeKey }) => nativeKey === id);
  assert.equal(get('gemini-helium').quoteId, 'us-google-gemini-helium-developer-standard');
  assert.equal(get('gemini-helium').status, 'failed');
  assert.match(get('gemini-helium').reason, /Exact model ID absent/);
  assert.match(get('gemini-4-neon').reason, /Exact model ID absent/);
  const carbon = get('gemini-4-carbon');
  // "$2.00 through November 30, 2026. $4.00 starting December 1, 2026." is a temporary discount.
  assert.equal(carbon.observed.sourcePrice.input, 4);
  assert.equal(carbon.observed.cnyCost.output, 140);
  assert.equal(carbon.observed.conditions.announcedPrices, undefined);
  const pro = get('gemini-3.1-pro-preview');
  assert.equal(pro.observed.sourcePrice.tiers[0].tier.size, 200000);
  assert.equal(pro.observed.conditions.explicitCacheStorage.amount, 4.5);
  assert.equal(get('gemini-3.1-flash-image').observed.sourcePrice.output_image, 60);
  assert.equal(get('gemini-3.1-flash-lite-image').observed.sourcePrice.output_image, 30);
  assert.equal(get('gemini-3.5-live-translate-preview').observed.sourcePrice.output_audio, 21);
  assert.equal(get('gemini-2.5-flash').status, 'unsupported');
  assert.equal(
    report.results.find(({ nativeKey }) => nativeKey === 'gemini-omni-flash-preview').status,
    'deferred',
  );
});

test('Gemini 4 Neon verifies the Standard rates and keeps the last success if cache terms disappear', async () => {
  const fixture = { 'gemini-developer': 'gemini-neon-pricing-2026-11-20' };
  const id = 'us-google-gemini-4-neon-developer-standard';
  const get = (report) => report.results.find((result) => result.id === id);
  const capturedAt = '2026-11-20T06:31:00Z';
  const original = await run(undefined, { attemptedAt: capturedAt, fixtures: fixture });
  const quote = get(original);
  assert.equal(quote.status, 'unchanged', quote.reason);
  assert.equal(quote.selected, true);
  assert.deepEqual(quote.observed.sourcePrice, {
    input: 3,
    input_audio: 3,
    output: 15,
    cache_read: 0.15,
  });
  assert.deepEqual(quote.observed.conditions, { cacheMode: 'implicit-only' });
  assert.equal(quote.observed.cnyCost.output, 105);

  const changed = await run(
    (body, source) => {
      if (source !== 'gemini-developer') return body;
      const text = body.toString('utf8');
      const [neon] = text.split(/^## /m).filter((block) => block.startsWith('Gemini 4 Neon '));
      assert.ok(neon);
      return replaceEvidence(
        body,
        neon,
        replaceEvidence(
          Buffer.from(neon),
          'Implicit caching only (explicit caching is not supported).',
          'Consult the product page for cache policy.',
        ).toString('utf8'),
      );
    },
    { attemptedAt: '2026-11-20T06:32:00Z', fixtures: fixture, previous: original },
  );
  const failure = get(changed);
  assert.equal(failure.status, 'failed');
  assert.equal(failure.latestSuccessfulAt, capturedAt);
  assert.ok(!changed.changes.some((row) => row.id === id));
});

const googleRoutingEvidence = {
  attemptedAt: '2026-11-19T04:45:00Z',
  fixtures: { 'gemini-routed--deprecations': 'gemini-deprecations-2026-11-19' },
};

test('Google records routed Standard tariffs as reference evidence for the exact request IDs', async () => {
  const report = await run(undefined, googleRoutingEvidence);
  for (const [requested, routed] of [
    ['gemini-3.5-flash', 'gemini-3.6-flash'],
    ['gemini-3.7-flash', 'gemini-3.8-flash'],
  ]) {
    const id = 'upstream:google:' + requested + ':USD';
    const row = report.results.find((result) => result.id === id);
    assert.equal(row.status, 'unsupported', row.reason);
    assert.match(row.reason, /billing terms.*base rates.*unverified/i);
    assert.equal(row.selected, true);
    assert.equal(row.observed.identity.modelId, requested);
    assert.equal(row.observed.identity.endpoint, 'https://generativelanguage.googleapis.com');
    assert.equal(row.observed.identity.currency, 'USD');
    // Rates "through December 31, 2026" before higher ones "starting January 1, 2027" are a discount.
    assert.deepEqual(row.observed.sourcePrice, {
      input: 1.5,
      input_audio: 1.5,
      output: 7.5,
      cache_read: 0.15,
    });
    assert.equal(row.observed.cnyCost, undefined);
    assert.equal(row.observed.conditions.routedModelId, routed);
    assert.equal(row.observed.conditions.explicitCacheStorage.amount, 1);
    assert.equal(row.observed.conditions.explicitCacheStorage.announcedPrice, undefined);
    assert.equal(row.observed.conditions.announcedPrices, undefined);
    assert.match(row.evidence.supplemental.deprecations.sha256, /^[0-9a-f]{64}$/);
    assert.ok(!report.changes.some((change) => change.id === id));
  }
});

test('A Gemini migration recommendation cannot price the old request ID', async () => {
  const report = await run(
    (body, id) =>
      id === 'gemini-routed--deprecations'
        ? Buffer.from(
            body
              .toString()
              .replace(
                'automatically routes API requests to `gemini-3.6-flash`',
                'recommends upgrading to `gemini-3.6-flash`',
              ),
          )
        : body,
    googleRoutingEvidence,
  );
  const affected = report.results.find(({ id }) => id === 'upstream:google:gemini-3.5-flash:USD');
  assert.equal(affected.status, 'failed');
  assert.match(affected.reason, /No exact automatic routing/);
  assert.equal(affected.observed, undefined);
  assert.ok(!report.changes.some(({ id }) => id === affected.id));
  const other = report.results.find(({ id }) => id === 'upstream:google:gemini-3.7-flash:USD');
  assert.equal(other.status, 'unsupported', other.reason);
});

test('Routed Gemini pricing requires an hourly storage tariff or explicit implicit-only caching', async () => {
  const storagePrices =
    /^\s*\$0\.50 \/ 1,000,000 tokens per hour \(storage price\) through December 31, 2026\.\s*\n\s*\$1\.00 \/ 1,000,000 tokens per hour \(storage price\) starting January 1, 2027\.$/m;
  const implicitOnly = '  Implicit caching only (explicit caching is not supported).';
  for (const [replacement, expected] of [
    ['', 'failed'],
    ['\n' + implicitOnly, 'unsupported'],
    ['$&\n' + implicitOnly, 'failed'],
  ]) {
    const report = await run((body, id) => {
      if (!['gemini-routed', 'gemini-developer'].includes(id)) return body;
      const page = body.toString();
      const start = page.indexOf('## Gemini 3.6 Flash ');
      const end = page.indexOf('\n## ', start + 3);
      const section = page.slice(start, end);
      assert.match(section, storagePrices);
      const updated = section.replace(storagePrices, replacement);
      return Buffer.from(page.slice(0, start) + updated + page.slice(end));
    }, googleRoutingEvidence);
    const result = (model) =>
      report.results.find(
        ({ sourceId, nativeKey }) =>
          ['gemini-routed', 'gemini-developer'].includes(sourceId) && nativeKey === model,
      );
    const routed = result('gemini-3.5-flash');
    assert.equal(routed.status, expected, routed.reason);
    if (expected === 'failed') {
      assert.match(routed.reason, /explicit cache storage/);
      assert.ok(!report.changes.some(({ id }) => id === routed.id));
    } else {
      assert.equal(routed.observed.conditions.cacheMode, 'implicit-only');
      assert.equal(routed.observed.conditions.explicitCacheStorage, undefined);
    }
    assert.equal(result('gemini-3.6-flash').status, 'changed');
    assert.equal(result('gemini-3.7-flash').status, 'unsupported');
  }
});

test('Routed Gemini prices require current evidence at their announced rollover', async () => {
  const report = await run(undefined, {
    ...googleRoutingEvidence,
    attemptedAt: '2027-01-01T00:00:00Z',
  });
  const routed = report.results.filter(({ sourceId }) => sourceId === 'gemini-routed');
  assert.equal(routed.length, 2);
  for (const row of routed) {
    assert.equal(row.status, 'failed');
    assert.match(row.reason, /rate needs current price and effective timezone/);
    assert.ok(!report.changes.some(({ id }) => id === row.id));
  }
});

test('MiniMax international preserves the Standard threshold and charges H3 only beyond its free image quota', async () => {
  const report = await run();
  const row = (id) => report.results.find(({ id: resultId }) => resultId === id);
  const llm = row('upstream:minimax:MiniMax-M3:USD');
  assert.equal(llm.observed.sourcePrice.tiers[0].tier.size, 512000);
  // "~~$0.60~~ $0.30 Permanent 50% off": the struck-through $0.60 is the undiscounted list price.
  assert.equal(llm.observed.sourcePrice.input, 0.6);
  assert.equal(llm.observed.sourcePrice.tiers[0].input, 1.2);
  assert.deepEqual(llm.observed.conditions, {});
  const video = row('us-minimax-minimax-h3-global-video');
  assert.equal(video.status, 'unchanged', video.reason);
  assert.equal(video.observed.identity.endpoint, 'https://api.minimax.io/v2/video_generation');
  assert.equal(video.observed.sourcePrice[0].charges[2].freeQuantity, 5);
  assert.equal(video.observed.cnyCost[0].charges[2].amount, 0.28);
  assert.match(row('upstream:minimax:MiniMax-H3-Max:USD').reason, /native.*binding/);

  const adjusted = await run((body, id) =>
    id === 'minimax-international'
      ? Buffer.from(body.toString().replace('first **5 images**', 'first **6 images**'))
      : body,
  );
  const change = adjusted.changes.find(({ id }) => id === 'us-minimax-minimax-h3-global-video');
  assert.match(
    change.candidate.expression,
    /u\("input_images"\) > 6 \? u\("input_images"\) - 6 : 0/,
  );
  assert.equal(change.difference.amounts, undefined);
});

test('MiniMax international keeps the list price across promotion wording and reads an unlabeled tariff as the list price', async () => {
  const id = 'upstream:minimax:MiniMax-M3:USD';
  const observed = async (mutate) =>
    (
      await run((body, source) =>
        source === 'minimax-international' ? Buffer.from(mutate(body.toString())) : body,
      )
    ).results.find((result) => result.id === id).observed;
  const original = await observed((page) => page);
  const deadline = await observed((page) =>
    page.replaceAll(' Permanent 50% off', ' Offer through Dec 7'),
  );
  assert.deepEqual(deadline, original);
  const unlabeled = await observed((page) =>
    page.replaceAll(' Permanent 50% off', '').replace(/~~[^~]+~~ +/g, ''),
  );
  assert.equal(original.sourcePrice.input, 0.6);
  assert.equal(unlabeled.sourcePrice.input, 0.3);
});

test('MiniMax international rejects unrecognized request conditions and formal future prices', async () => {
  const id = 'upstream:minimax:MiniMax-M3:USD';
  const cases = [
    [
      '≤ 512k input tokens Permanent 50% off',
      '≤ 512k input tokens Batch requests only',
      'Batch requests only',
    ],
    [
      '> 512k input tokens\\* Permanent 50% off',
      '> 512k input tokens\\* Formal price effective December 1, 2026 00:00 UTC',
      'Formal price effective December 1, 2026',
    ],
    [
      '≤ 512k input tokens Permanent 50% off',
      '≤ 512k input tokens Permanent 50% off Batch requests only',
      'Batch requests only',
    ],
  ];
  for (const [original, replacement, reason] of cases) {
    const report = await run((body, source) => {
      if (source !== 'minimax-international') return body;
      const page = body.toString();
      assert.ok(page.includes(original));
      return Buffer.from(page.replace(original, replacement));
    });
    const result = report.results.find((result) => result.id === id);
    assert.equal(result.status, 'failed', result.reason);
    assert.ok(result.reason.includes(reason), result.reason);
    assert.equal(result.observed, undefined);
    assert.ok(!report.changes.some((change) => change.id === id));
    assert.equal(
      report.results.find(({ id }) => id === 'us-minimax-minimax-h3-global-video').status,
      'unchanged',
    );
  }
});

test('international Step and Upstage retain USD precision and distinguish retired services', async () => {
  const report = await run();
  const row = (id) => report.results.find(({ id: resultId }) => resultId === id);
  assert.equal(row('upstream:stepfun-ai:step-5-preview:USD').status, 'unchanged');
  assert.equal(row('upstream:stepfun-ai:step-3.7-flash:USD').observed.cnyCost.output, 8.05);
  assert.equal(row('upstream:upstage:solar-pro4:USD').status, 'unchanged');
  assert.equal(row('upstream:upstage:solar-mini4:USD').observed.sourcePrice.cache_read, 0.01);
  for (const model of ['solar-pro2', 'solar-pro3']) {
    const retired = row('upstream:upstage:' + model + ':USD');
    assert.equal(retired.status, 'unsupported', retired.reason);
    assert.deepEqual(retired.observed.sourcePrice, { input: 0.15, cache_read: 0.015, output: 0.6 });
    assert.equal(retired.observed.conditions.endOfServiceDate, '2026-10-30');
    assert.equal(retired.observed.conditions.timeZone, 'Asia/Seoul');
    assert.ok(!report.changes.some(({ id }) => id === retired.id));
  }
});
test('Sakana reports a formal future Namazu rate without treating it as currently effective', async () => {
  const report = await run();
  const row = report.results.find(({ id }) => id === 'upstream:sakana:sakana-namazu:USD');
  assert.equal(row?.status, 'future-effective', row?.reason);
  assert.equal(row.observed.effectiveAt, '2026-12-01T10:00:00+09:00');
  assert.equal(row.observed.sourcePrice.input, 1.9);
  assert.equal(row.observed.conditions.currentTariff.input, 0.95);
  assert.equal(row.observed.cnyCost.input, 13.3);
});

test('OpenAI upstream models use the correct Standard tables and retain explicit old ID gaps', async () => {
  const report = await run();
  const row = (model) =>
    report.results.find(
      ({ sourceId, nativeKey }) => sourceId === 'openai-upstream' && nativeKey === model,
    );
  assert.equal(row('gpt-5').status, 'unchanged');
  assert.equal(row('gpt-5.4').observed.sourcePrice.tiers[0].output, 22.5);
  assert.equal(row('gpt-6.2-astra').observed.sourcePrice.cache_write_12h, 20);
  assert.equal(row('gpt-5.6').status, 'failed');
  assert.match(row('gpt-5.6').reason, /advertised promotion, not the list price/);
  assert.equal(row('gpt-5.6').observed, undefined);
  assert.equal(row('text-embedding-3-large').observed.cnyCost.input, 0.91);
  assert.equal(row('gpt-image-1.5').observed.sourcePrice.output_image, 32);
  assert.match(row('gpt-4o-2024-05-13').reason, /Shut down/);
  assert.match(row('gpt-5.3-codex-spark').reason, /Exact price row/);
});

const imageFixtures = {
  attemptedAt: '2026-12-30T04:00:00Z',
  fixtures: {
    'gemini-developer': 'gemini-developer-2026-12-29',
    'openai-standard': 'osm-2026-12-30',
    'openai-standard--images': 'ois-2026-12-30',
  },
};

test('the reviewed image tariffs match the fixed official tables and reject missing cache rates', async () => {
  const options = imageFixtures;
  const { results } = await run(undefined, options);
  const records = JSON.parse(readFileSync('data/cny/official-catalog.json')).records;
  for (const model of ['gemini-nano-banana-3', 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst']) {
    const record = records.find((row) => row.model === model);
    const row = results.find(({ id }) => id === record.id);
    assert.equal(row.selected, true, model);
    const fixed = fixedImageRates[record.provider];
    assert.equal(
      row.status,
      isDeepStrictEqual(fixed, record.cost) ? 'unchanged' : 'changed',
      row.reason,
    );
    assert.deepEqual(row.observed.sourcePrice, fixed);
    if (record.provider === 'openai') {
      assert.equal(row.observed.conditions.tokensPerPartialImage, 100);
      assert.equal(row.observed.conditions.cachedRatesApply, 'measured-by-modality-only');
    }
  }
  const missing = await run(
    (body, id) =>
      id === 'openai-standard'
        ? replaceEvidence(
            body,
            '| gpt-image-2.6-flare | Image | $8.00 | $30.00 | $2.00 |',
            '| gpt-image-2.6-flare | Image | $8.00 | $30.00 | - |',
          )
        : body,
    options,
  );
  const failed = missing.results.find(
    ({ id }) => id === 'us-openai-gpt-image-2.6-flare-direct-images-standard',
  );
  assert.equal(failed.status, 'failed');
  assert.match(failed.reason, /Invalid USD price/);
});

test('Nano Banana 3 requires one shared text, image and video input rate', () => {
  const body = gunzipSync(
    readFileSync('tests/fixtures/official-check/gemini-developer-2026-12-29.gz'),
  );
  const start = body.indexOf('## Gemini Nano Banana 3');
  assert.ok(start > 0);
  const rate = '$1.50 (text/image/video)';
  const separate = '</th></tr><tr><td>Image input price</td><td>Not available</td><th>$4.00';
  for (const replacement of [
    '$1.50 (text)',
    '$1.50 (text/image)',
    rate + separate,
    '$1.50 (text)' + separate,
  ]) {
    const parsed = geminiDeveloperAdapter.parse({
      body: Buffer.concat([
        body.subarray(0, start),
        replaceEvidence(body.subarray(start), rate, replacement),
      ]),
      evidence: { obtainedAt: imageFixtures.attemptedAt },
    });
    assert.match(
      parsed.get('us-google-gemini-nano-banana-3-developer-standard').error ?? '',
      /input modalities/,
    );
    assert.equal(parsed.get('us-google-gemini-3-pro-image-developer-standard').error, undefined);
  }
});

test('GPT Image cache scope changes require review even when the old restriction remains', async () => {
  const note = 'only apply to images generated with the Responses API.';
  for (const [source, before, after] of [
    [
      'openai-standard--images',
      'For GPT-Image-2 and GPT-Image-2.5,',
      'For GPT-Image-2, GPT-Image-2.5 and GPT-Image-2.6,',
    ],
    [
      'openai-standard--images',
      '### Cached input pricing',
      '### Cached input pricing\n\nGPT-Image-2.6 cached rates exclude edits.',
    ],
    ['openai-standard', note, note + ' GPT-Image-2.6 cache pricing only applies to Responses.'],
    [
      'openai-standard--images',
      'per million cached text input tokens.',
      'per million cached text input tokens. No cached rates apply to direct Images requests.',
    ],
    [
      'openai-standard',
      'Prices per 1M tokens.',
      'Prices per 1M tokens. GPT-Image-2.6 cache pricing now includes edits.',
    ],
    [
      'openai-standard--images',
      '### Calculating costs',
      '### Calculating costs\n\nCache discounts apply only to Flare.',
    ],
  ]) {
    const { results } = await run(
      (body, id) => (source === id ? replaceEvidence(body, before, after) : body),
      imageFixtures,
    );
    for (const variant of ['flare', 'sunburst']) {
      const row = results.find(
        ({ id }) => id === 'us-openai-gpt-image-2.6-' + variant + '-direct-images-standard',
      );
      assert.equal(row.status, 'failed', variant);
      assert.match(row.reason, /cache scope/);
    }
    // The checker treats the direct Images table as one atomic price list.
    const older = results.find(({ id }) => id === 'us-openai-gpt-image-2-direct-images-standard');
    assert.match(older.reason, /Shared tariff rejected/);
  }
});

for (const [scenario, restriction] of [
  ['global direct API rule', 'Cached input rates do not apply to direct Images API requests.'],
  ['wrapped model rule', 'GPT-Image-2.6\nCached input rates apply only to the Responses API.'],
  ['model heading', '### GPT Image 2.6\n\nCaching is unavailable for edits.'],
  [
    'separate table cells',
    '| Model | Input | Output | Cached input |\n| --- | --- | --- | --- |\n| All images | - | - | No cache discounts |',
  ],
  [
    'restriction under a cache column',
    '| Model | Input | Output | Cached input |\n| --- | --- | --- | --- |\n| GPT-Image-2.6 | $5 | - | Responses API only |',
  ],
]) {
  test('GPT Image rejects unreviewed cache scope outside Standard: ' + scenario, async () => {
    const { results, changes } = await run(
      (body, id) =>
        id === 'openai-standard'
          ? Buffer.from(body.toString() + '\n\n' + restriction + '\n')
          : body,
      imageFixtures,
    );
    for (const variant of ['flare', 'sunburst']) {
      const id = 'us-openai-gpt-image-2.6-' + variant + '-direct-images-standard';
      const row = results.find((entry) => entry.id === id);
      assert.equal(row.status, 'failed', variant);
      assert.match(row.reason, /cache scope/);
      assert.ok(!changes.some((entry) => entry.id === id));
    }
  });
}

test('unverified direct image cache terms block an image price change but preserve text changes', async () => {
  // Both Standard readers receive the same modified snapshot.
  const { changes, results } = await run((body, id) => {
    if (id !== 'openai-standard' && id !== 'openai-upstream') return body;
    const text = replaceEvidence(
      body,
      '| gpt-6.1-terra | $1.00 | $5.00 |',
      '| gpt-6.1-terra | $1.00 | $5.25 |',
    );
    const image = replaceEvidence(
      text,
      '| gpt-image-2.6-flare | Image | $8.00 |',
      '| gpt-image-2.6-flare | Image | $9.00 |',
    );
    return Buffer.from(
      'Direct Images API requests do not qualify for cached input rates.\n\n' + image,
    );
  });
  assert.equal(
    changes.find((row) => row.id === 'us-openai-gpt-6.1-terra-standard').observed.sourcePrice
      .output,
    5.25,
  );
  assert.ok(!changes.some((row) => row.id.endsWith('-direct-images-standard')));
  const flare = results.find(
    (row) => row.id === 'us-openai-gpt-image-2.6-flare-direct-images-standard',
  );
  assert.equal(flare.status, 'failed');
  assert.match(flare.reason, /cache scope/);
});

test('reflowing reviewed cache notes does not change GPT Image eligibility', async () => {
  const { results } = await run(
    (body, id) =>
      id === 'openai-standard'
        ? replaceEvidence(body, 'only apply to images generated', 'only apply to images\ngenerated')
        : body,
    imageFixtures,
  );
  const flare = results.find(
    (row) => row.id === 'us-openai-gpt-image-2.6-flare-direct-images-standard',
  );
  assert.equal(flare.observed.conditions.cachedRatesApply, 'measured-by-modality-only');
});

test('GPT Image repricing refreshes every fee and rebuilds the selected New API tariff', async () => {
  const { changes } = await run((body, id) => {
    if (id !== 'openai-standard') return body;
    for (const variant of ['flare', 'sunburst']) {
      const prefix = '| gpt-image-2.6-' + variant + ' | ';
      body = replaceEvidence(
        body,
        prefix + 'Text | $5.00 | - | $1.25 |',
        prefix + 'Text | $6.00 | - | $1.50 |',
      );
      body = replaceEvidence(
        body,
        prefix + 'Image | $8.00 | $30.00 | $2.00 |',
        prefix + 'Image | $9.00 | $31.00 | $2.50 |',
      );
    }
    return body;
  }, imageFixtures);
  const catalog = JSON.parse(readFileSync('data/cny/official-catalog.json'));
  const expected = {
    'text input': 6,
    'cached text input': 1.5,
    'image input': 9,
    'cached image input': 2.5,
    'image output': 31,
  };
  const expressions = {};
  for (const variant of ['flare', 'sunburst']) {
    const model = 'gpt-image-2.6-' + variant;
    const index = catalog.records.findIndex((row) => row.model === model);
    const old = catalog.records[index];
    const { candidate } = changes.find((row) => row.id === old.id);
    catalog.records[index] = candidate.record;
    expressions[model] = candidate.expression;
    assert.deepEqual(candidate.cnyCost, {
      currency: 'CNY',
      input: 42,
      cache_read: 10.5,
      input_image: 63,
      cache_read_image: 17.5,
      output: 217,
    });
    assert.deepEqual(
      candidate.record.fees,
      old.fees.map((fee) => ({ ...fee, amount: expected[fee.name] ?? fee.amount })),
    );
  }
  const path = join(directory, 'image-mutated-catalog.json');
  writeFileSync(path, JSON.stringify(catalog));
  const out = join(directory, 'image-mutated-candidate');
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs',
    out,
    adapterPolicy,
    path,
    'data/cny/proposed-selection.json',
    policy.upstreamDirectory,
    baseline,
  ]);
  const actual = JSON.parse(readFileSync(join(out, 'api/newapi/ratio_config.json')));
  const vectors = imageBillingVectors(
    JSON.parse(readFileSync('data/naoshengyun/model-additions.json')),
    JSON.parse(readFileSync(join(out, 'coverage.json'))),
    JSON.parse(readFileSync(join(out, 'selection.json'))),
    actual.data,
    catalog.records,
  );
  for (const [model, expression] of Object.entries(expressions)) {
    assert.equal(actual.data.billing_expr[model], expression);
    assert.equal(
      expression,
      'tier("standard", p * 42 + cr * 10.5 + img * 63 + img_cr * 17.5 + c * 217)',
    );
    const mixed = vectors.find((vector) => vector.name === 'openai/' + model + ':mixed');
    assert.equal(mixed.expected, 64050);
    assert.equal(mixed.expectedQuota, 25620);
  }
});

test('current Gemini HTML pricing response preserves separately metered image input and output rates', () => {
  const body = gunzipSync(
    readFileSync('tests/fixtures/official-check/gemini-developer-2026-12-29.gz'),
  );
  const parsed = geminiDeveloperAdapter.parse({
    body,
    evidence: { obtainedAt: '2026-12-29T00:00:00Z' },
  });
  for (const [model, rates] of Object.entries({
    'gemini-nano-banana-3': { input: 1.5, output: 7.5, output_image: 30 },
    'gemini-3-pro-image': { input: 2, output: 12, output_image: 120 },
    'gemini-3.1-flash-image': { input: 0.5, output: 3, output_image: 60 },
    'gemini-3.1-flash-lite-image': { input: 0.25, output: 1.5, output_image: 30 },
  })) {
    const quote = parsed.get('us-google-' + model + '-developer-standard');
    assert.equal(quote.error, undefined, quote.error);
    assert.deepEqual(quote.sourcePrice, {
      input: rates.input,
      input_image: rates.input,
      output: rates.output,
      output_image: rates.output_image,
    });
    assert.deepEqual(quote.required, ['input', 'input_image', 'output', 'output_image']);
  }
});

test('fixed current official responses confirm Gemini image input/output, resolution references and OpenAI image scope', async () => {
  const report = await run(undefined, {
    attemptedAt: '2026-11-19T11:30:38Z',
    fixtures: {
      'gemini-developer': 'gemini-developer-2026-11-19',
      'openai-upstream': 'openai-upstream-2026-11-19',
      'openai-upstream--gpt-5-6': 'openai-upstream--gpt-5-6-2026-11-19',
    },
  });
  const { billing_expr } = JSON.parse(
    readFileSync(join(baseline, 'api/newapi/ratio_config.json')),
  ).data;
  for (const [model, rates] of Object.entries({
    'gemini-3-pro-image': {
      input: 2,
      output: 120,
      equivalents: [
        ['1K/2K', 1120, 0.134],
        ['4K', 2000, 0.24],
      ],
      inputEquivalent: [560, 0.0011],
    },
    'gemini-3.1-flash-image': {
      input: 0.5,
      output: 60,
      equivalents: [
        ['0.5K', 747, 0.045],
        ['1K', 1120, 0.067],
        ['2K', 1680, 0.101],
        ['4K', 2520, 0.151],
      ],
    },
    'gemini-3.1-flash-lite-image': {
      input: 0.25,
      output: 30,
      equivalents: [['1K', 1120, 0.0336]],
    },
  })) {
    const row = report.results.find(
      ({ id }) => id === 'us-google-' + model + '-developer-standard',
    );
    assert.equal(row.selected, true);
    assert.equal(row.status, 'unchanged', row.reason);
    assert.equal(row.observed.sourcePrice.input_image, rates.input);
    assert.equal(row.observed.sourcePrice.output_image, rates.output);
    assert.ok(billing_expr[model].includes('img * ' + rates.input * 7));
    assert.ok(billing_expr[model].includes('img_o * ' + rates.output * 7));

    const officialCatalog = JSON.parse(readFileSync('data/cny/official-catalog.json'));
    const imageReference = officialCatalog.excludedQuotes.find(
      ({ officialModel }) => officialModel === model,
    );
    assert.deepEqual(
      imageReference.imageOutputEquivalents.map(
        ({ resolution, outputTokens, publishedApproxUSD }) => [
          resolution,
          outputTokens,
          publishedApproxUSD,
        ],
      ),
      rates.equivalents,
    );
    if (rates.inputEquivalent)
      assert.deepEqual(imageReference.inputImageEquivalent, {
        tokens: rates.inputEquivalent[0],
        publishedApproxUSD: rates.inputEquivalent[1],
      });

    const quotes = JSON.parse(readFileSync(join(baseline, 'api/all.json'))).google.models[
      model
    ].pricing_view.groups.flatMap(({ quotes }) => quotes);
    const selectedQuote = quotes.find(({ selected }) => selected);
    const imageReferenceQuote = quotes.find(
      ({ originalQuote }) => originalQuote?.imageOutputEquivalents?.length,
    );
    assert.deepEqual(
      imageReferenceQuote.displayRows
        .filter(({ usageKey }) => usageKey === 'image_output_equivalent')
        .map(({ conditions, cnyAmount }) => [conditions.resolution, cnyAmount]),
      rates.equivalents.map(([resolution, , amount]) => [
        resolution,
        Number((amount * 7).toPrecision(12)),
      ]),
    );
    if (rates.inputEquivalent)
      assert.deepEqual(
        imageReferenceQuote.displayRows
          .filter(({ usageKey }) => usageKey === 'image_input_equivalent')
          .map(({ conditions, amount, cnyAmount }) => [conditions.inputTokens, amount, cnyAmount]),
        [
          [
            rates.inputEquivalent[0],
            rates.inputEquivalent[1],
            Number((rates.inputEquivalent[1] * 7).toPrecision(12)),
          ],
        ],
      );
  }
  for (const model of ['gpt-image-2', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst']) {
    const row = report.results.find(
      ({ id }) => id === 'us-openai-' + model + '-direct-images-standard',
    );
    assert.equal(row.selected, true);
    assert.deepEqual(row.observed.sourcePrice, { input: 5, input_image: 8, output: 30 });
    assert.ok(billing_expr[model].includes('img * 56'));
    assert.ok(billing_expr[model].includes('c * 210'));
    assert.doesNotMatch(billing_expr[model], /img_cr|img_o/);
  }
  const records = JSON.parse(readFileSync('data/cny/official-catalog.json')).records;
  // This snapshot advertises the alias's Sol row as promotional. Keep the reviewed list price.
  const alias = report.results.find((item) => item.id === 'us-openai-gpt-5.6-global-standard');
  assert.equal(alias.status, 'failed');
  assert.match(alias.reason, /advertised promotion/);
  assert.ok(!report.changes.some((item) => item.id === alias.id));
  const listedAlias = records.find((record) => record.id === alias.id).cost.cache_write_12h;
  assert.ok(billing_expr['gpt-5.6'].includes('cc12h * ' + listedAlias * 7));
  assert.ok(billing_expr['gpt-5.6'].includes('cc12h * ' + listedAlias * 14));
  for (const [model, rate] of Object.entries({
    'gpt-6.2-astra': 20,
    'gpt-6.2-sol': 5,
  })) {
    const id = 'us-openai-' + model + '-global-standard';
    const row = report.results.find((result) => result.id === id);
    assert.equal(row.selected, true);
    // The 2026-11-19 page is a fixed snapshot; the catalog may have moved on to a later list price.
    const listed = records.find((record) => record.id === id).cost.cache_write_12h;
    assert.equal(row.status, rate === listed ? 'unchanged' : 'changed', row.reason);
    assert.equal(row.observed.sourcePrice.cache_write_12h, rate);
    assert.equal(row.observed.sourcePrice.tiers[0].cache_write_12h, rate * 2);
    assert.ok(billing_expr[model].includes('cc12h * ' + listed * 7));
    assert.ok(billing_expr[model].includes('cc12h * ' + listed * 14));
  }
});

test('Alibaba International uses the Singapore service scope and preserves mode tariffs', async () => {
  const report = await run();
  const rows = report.results.filter(({ sourceId }) => sourceId === 'alibaba-international');
  assert.equal(rows.length, 32);
  const id = (model) => rows.find(({ nativeKey }) => nativeKey === model);
  assert.equal(id('qwen3-vl-30b-a3b'), undefined);
  assert.equal(id('qwen3.6-35b-a3b').observed.sourcePrice.input, 0.375);
  assert.equal(id('qwen3.6-35b-a3b').observed.cnyCost.output, 15.75);
  assert.equal(id('qwen-plus-character-ja').observed.sourcePrice.input, 0.5);
  assert.match(id('qwen-mt-turbo').reason, /Exact Singapore International tariff absent/);
});

test('the selected Claude Opus 4.5 API alias has its own reviewed identity and complete cache TTLs', async () => {
  const report = await run();
  const alias = report.results.find(({ id }) => id === 'us-anthropic-claude-opus-4-5-standard');
  assert.equal(alias.selected, true);
  assert.equal(alias.status, 'unchanged');
  assert.equal(alias.observed.sourcePrice.cache_write, 6.25);
  assert.equal(alias.observed.sourcePrice.cache_write_1h, 10);
  assert.equal(alias.observed.cnyCost.cache_write_1h, 70);
  assert.deepEqual(alias.observed.conditions.cacheWriteTtlSeconds, {
    cache_write: 300,
    cache_write_1h: 3600,
  });
});

function replaceEvidence(body, from, to) {
  assert.ok(body.includes(from));
  return Buffer.from(body.toString().replace(from, to));
}

test('a changed selected USD price passes candidate rebuild with precisely one conversion', async () => {
  const report = await run((body, id) =>
    id === 'openai-standard' || id === 'openai-upstream'
      ? replaceEvidence(
          body,
          '| gpt-6.1-terra | $1.00 | $5.00 |',
          '| gpt-6.1-terra | $1.00 | $5.25 |',
        )
      : body,
  );
  const change = report.changes.find(({ id }) => id === 'us-openai-gpt-6.1-terra-standard');
  assert.equal(change.observed.sourcePrice.output, 5.25);
  assert.equal(change.observed.cnyCost.output, 36.75);
  const catalog = JSON.parse(readFileSync('data/cny/official-catalog.json'));
  catalog.records = catalog.records.map((entry) =>
    entry.id === change.id ? change.candidate.record : entry,
  );
  const path = join(directory, 'foreign-mutated-catalog.json');
  writeFileSync(path, JSON.stringify(catalog));
  const out = join(directory, 'foreign-mutated-candidate');
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs',
    out,
    adapterPolicy,
    path,
    'data/cny/proposed-selection.json',
    policy.upstreamDirectory,
    baseline,
  ]);
  const actual = JSON.parse(readFileSync(join(out, 'api/newapi/ratio_config.json')));
  assert.equal(actual.data.billing_expr['gpt-6.1-terra'], change.candidate.expression);
  assert.match(change.candidate.expression, /c \* 36\.75/);
});

test('loss of a charged field, a table migration and a network timeout preserve the last successful check', async () => {
  const previous = await run();
  const attempts = [
    {
      id: 'openai-standard',
      result: 'us-openai-gpt-6.1-terra-standard',
      mutate: (body) => replaceEvidence(body, '| gpt-6.1-terra | $1.00 |', '| gpt-6.1-terra | - |'),
      reason: /Invalid USD price/,
    },
    {
      id: 'anthropic-global',
      result: 'us-anthropic-claude-fable-5-2-standard',
      mutate: (body) => replaceEvidence(body, '5m cache writes |', '30m writes |'),
      reason: /changed pricing table/,
    },
    {
      id: 'morph-list',
      result: 'upstream:morph:morph-v3-fast:USD',
      mutate: () => {
        throw Error('fixture timeout');
      },
      reason: /timeout/,
    },
  ];
  for (const { id, result, mutate, reason } of attempts) {
    const report = await run((body, source) => (source === id ? mutate(body) : body), {
      previous,
      attemptedAt: '2026-11-18T13:17:00Z',
    });
    const failure = report.results.find((row) => row.id === result);
    assert.equal(failure.status, 'failed');
    assert.equal(failure.latestSuccessfulAt, attemptedAt);
    assert.match(failure.reason, reason);
    assert.ok(!report.changes.some((change) => change.id === result));
  }
});

test('Morph checks prior real API JSON and rejects the third-party channel response URL', async () => {
  const previous = await run((body, id) =>
    id === 'morph-list'
      ? gunzipSync(
          readFileSync(
            new URL('./fixtures/official-check/morph-earlier-2026-11-18.gz', import.meta.url),
          ),
        )
      : body,
  );
  assert.equal(
    previous.results.find(({ id }) => id === 'upstream:morph:morph-dsv4flash:USD').status,
    'unchanged',
  );
  const { adapter } = await import('../scripts/official-sources/morph-list.mjs');
  const incorrect = await checkOfficialPrices({
    baseline,
    attemptedAt,
    adapters: [adapter],
    getResponse: async ({ url }) => ({
      url: url.replace('?prices=list', ''),
      body: Buffer.from('{}'),
      obtainedAt: attemptedAt,
    }),
  });
  const row = incorrect.results.find(({ id }) => id === 'upstream:morph:morph-v3-fast:USD');
  assert.equal(row.status, 'failed');
  assert.match(row.reason, /unregistered official URL|unregistered URL/);
});

test('Gemini preserves per-song and distinct audio-cache rates without compiling partial quotes', async () => {
  for (const file of ['gemini-developer-2026-11-18', 'gemini-reference-2026-11-19']) {
    const report = await run(undefined, { fixtures: { 'gemini-developer': file } });
    const find = (modelId) =>
      report.results.find(({ id }) => id === 'upstream:google:' + modelId + ':USD');
    const clip = find('lyria-3-clip-preview');
    const pro = find('lyria-3-pro-preview');
    const flash = find('gemini-2.5-flash');
    assert.equal(clip.status, 'unsupported', clip.reason);
    assert.equal(pro.status, 'unsupported', pro.reason);
    assert.equal(clip.observed.sourceUnit, 'per_song');
    assert.deepEqual(clip.observed.sourcePrice, { output: 0.04 });
    assert.deepEqual(clip.observed.conditions, { durationSeconds: 30 });
    assert.deepEqual(pro.observed.sourcePrice, { output: 0.08 });
    assert.deepEqual(pro.observed.conditions, { fullSong: true });
    assert.equal(flash.status, 'unsupported', flash.reason);
    assert.equal(flash.observed.sourcePrice.cache_read, 0.03);
    assert.equal(flash.observed.conditions.audioCacheRead.amount, 0.1);
    assert.equal(flash.observed.conditions.explicitCacheStorage.amount, 1);
    assert.ok(!report.changes.some(({ id }) => [clip.id, pro.id, flash.id].includes(id)));
  }
});

test('Gemini reference results require the exact duration, modality, and storage units', async () => {
  const report = await run((body, id) =>
    id === 'gemini-developer'
      ? replaceEvidence(
          replaceEvidence(body, '$0.04 per song', '$0.04 per second'),
          '$0.1 (audio)',
          '$0.1 (video)',
        )
      : body,
  );
  const result = (id) => report.results.find(({ nativeKey }) => nativeKey === id);
  assert.equal(result('lyria-3-clip-preview').status, 'failed');
  assert.equal(result('lyria-3-pro-preview').status, 'unsupported');
  assert.equal(result('gemini-2.5-flash').status, 'failed');
});

test('Upstage keeps a future or mismatched retired card out of historical results', async () => {
  const report = await run(undefined, { attemptedAt: '2026-10-30T14:59:00Z' });
  const result = (report) =>
    report.results.find(({ id }) => id === 'upstream:upstage:solar-pro3:USD');
  assert.equal(result(report).status, 'failed');
  assert.match(result(report).reason, /Past end of service/);

  const altered = await run((body, id) =>
    id === 'upstage-api'
      ? Buffer.from(body.toString().replaceAll('utm_content=solar-pro3"', 'utm_content=unknown"'))
      : body,
  );
  assert.equal(result(altered).status, 'failed');
  assert.match(result(altered).reason, /Exact Upstage alias/);
});

test('Mistral exact model cards supply archival fees and distinguish future retirement', async () => {
  const report = await run(undefined, { fixtures: mistralLegacyFixtures });
  const historical = report.results.filter(({ sourceId }) =>
    sourceId?.startsWith('mistral-legacy-'),
  );
  assert.equal(historical.length, 13);
  assert.ok(historical.every(({ status }) => status === 'unsupported'));
  const find = (model) => historical.find(({ nativeKey }) => nativeKey === model).observed;
  assert.deepEqual(find('devstral-medium-latest').sourcePrice, { input: 0.4, output: 2 });
  assert.equal(find('devstral-medium-latest').conditions.historical, true);
  assert.equal(find('mistral-medium-latest').conditions.historical, false);
  assert.equal(find('mistral-medium-latest').conditions.retirementDate, '2027-04-30');
  assert.equal(find('glm-5-2').sourcePrice.cache_read, 0.14);
  assert.equal(find('mistral-small-2506').conditions.cacheReadRatePublished, false);
  for (const model of ['voxtral-small-2507', 'voxtral-small-latest']) {
    const quote = report.results.find(({ nativeKey }) => nativeKey === model);
    assert.equal(quote.status, 'unsupported', quote.reason);
    assert.deepEqual(quote.observed.sourcePrice.cachedAudioInput, {
      amount: 0.0004,
      unit: 'per_minute',
    });
    assert.equal(quote.observed.sourcePrice.output, 0.4);
  }
  const named = await run(
    (body, id) =>
      id === 'mistral-legacy-zai-glm-5-2'
        ? Buffer.from(body.toString().replace('`glm-5-2`', '`another-id`'))
        : body,
    { fixtures: mistralLegacyFixtures },
  );
  assert.equal(named.results.find(({ nativeKey }) => nativeKey === 'glm-5-2').status, 'failed');
  assert.equal(
    named.results.find(({ nativeKey }) => nativeKey === 'zai-glm-5-2').status,
    'unsupported',
  );
  assert.ok(!report.changes.some(({ id }) => historical.some((row) => row.id === id)));

  const outage = await run(
    (body, id) => {
      if (id === 'mistral-legacy-zai-glm-5-2') throw Error('Official model card unavailable');
      return body;
    },
    { fixtures: mistralLegacyFixtures },
  );
  assert.equal(
    outage.results.find(({ nativeKey }) => nativeKey === 'zai-glm-5-2').status,
    'failed',
  );
  assert.equal(
    outage.results.find(({ nativeKey }) => nativeKey === 'devstral-2512').status,
    'unsupported',
  );
});

test('OpenAI shutdown tariffs and Realtime cache evidence cannot create a price candidate', async () => {
  const report = await run();
  const result = (model) =>
    report.results.find(({ id }) => id === 'upstream:openai:' + model + ':USD');
  const old = result('gpt-4.1-nano');
  assert.equal(old.status, 'unsupported', old.reason);
  assert.deepEqual(old.observed.sourcePrice, { input: 0.1, output: 0.4, cache_read: 0.025 });
  assert.deepEqual(old.observed.conditions, { historical: true, status: 'shut-down' });
  const realtime = result('gpt-realtime-2.1');
  assert.equal(realtime.status, 'unsupported', realtime.reason);
  assert.equal(realtime.observed.sourcePrice.input_audio, 32);
  assert.equal(realtime.observed.conditions.audioCacheRead.amount, 0.4);
  assert.ok(!report.changes.some(({ id }) => [old.id, realtime.id].includes(id)));

  const renamed = await run((body, id) =>
    id === 'openai-upstream--gpt-4-1-nano'
      ? replaceEvidence(body, 'Status: Shut down', 'Status: Available')
      : body,
  );
  assert.equal(renamed.results.find(({ id }) => id === old.id).status, 'failed');
});

test('Gemini preserves independent media amounts and units without using a partial price', async () => {
  const report = await run(undefined, {
    fixtures: { 'gemini-developer': 'gemini-reference-2026-11-19' },
  });
  const row = (model) => report.results.find(({ nativeKey }) => nativeKey === model);
  const image = row('gemini-2.5-flash-image');
  const live = row('gemini-3.1-flash-live-preview');
  const embed = row('gemini-embedding-2');
  assert.equal(image.status, 'unsupported', image.reason);
  assert.equal(image.observed.conditions.imageEquivalent.amount, 0.039);
  assert.equal(image.observed.conditions.imageEquivalent.outputTokens, 1290);
  assert.equal(image.observed.conditions.textOutputTariffReference, 'gemini-2.5-flash');
  assert.equal(live.status, 'unsupported', live.reason);
  assert.equal(live.observed.conditions.videoInput.amount, 1);
  assert.equal(embed.status, 'unsupported', embed.reason);
  assert.equal(embed.observed.conditions.videoInput.amount, 12);
  assert.ok(!report.changes.some(({ id }) => [image.id, live.id, embed.id].includes(id)));
});

test('Gemini verifies the complete official text tariff link for the image model', async () => {
  const statement =
    'Text input and output is priced the same as [2.5\nFlash](/docs/pricing#gemini-2.5-flash).';
  const alternate =
    'Text input and output is priced the same as [3.1 Flash Lite](/docs/pricing#gemini-3.1-flash-lite).';
  const quoteId = 'upstream:google:gemini-2.5-flash-image:USD';
  const check = async (replacement) => {
    const report = await run(
      (body, id) =>
        id === 'gemini-developer' ? replaceEvidence(body, statement, replacement) : body,
      { fixtures: { 'gemini-developer': 'gemini-reference-2026-11-19' } },
    );
    assert.ok(!report.changes.some(({ id }) => id === quoteId));
    return report.results.find(({ id }) => id === quoteId);
  };

  const changed = await check(alternate);
  assert.equal(changed.status, 'unsupported');
  assert.equal(changed.observed.conditions.textOutputTariffReference, 'gemini-3.1-flash-lite');
  assert.equal(
    changed.difference.chargingConditions.after.declared.textOutputTariffReference,
    'gemini-3.1-flash-lite',
  );

  for (const invalid of [
    '',
    'Text input and output is priced the same as 2.5 Flash.',
    statement.replace('#gemini-2.5-flash', '#gemini-does-not-exist'),
    statement.replace('/docs/pricing', 'https://example.com/docs/pricing'),
    statement + ' ' + alternate,
  ]) {
    const result = await check(invalid);
    assert.equal(result.status, 'failed', invalid);
    assert.match(result.reason, /Gemini image text tariff reference/);
    assert.equal(result.observed, undefined);
  }
});

function geminiCarbon(body, from, to) {
  const page = body.toString();
  const start = page.indexOf('## Gemini 4 Carbon ');
  const end = page.indexOf('\n## ', start + 3);
  const section = page.slice(start, end);
  assert.ok(section.includes(from));
  return Buffer.from(page.slice(0, start) + section.replace(from, to) + page.slice(end));
}

test('a dated Gemini price cut keeps the current list price and records the cut as announced', async () => {
  const report = await run((body, id) =>
    id === 'gemini-developer'
      ? geminiCarbon(body, '$2.00 through November 30, 2026.', '$6.00 through November 30, 2026.')
      : body,
  );
  const carbon = report.results.find(
    ({ nativeKey, sourceId }) => sourceId === 'gemini-developer' && nativeKey === 'gemini-4-carbon',
  ).observed;
  // $6.00 falling to $4.00 is a future cut: the current $6.00 stays the list price until then.
  assert.equal(carbon.sourcePrice.input, 6);
  assert.deepEqual(carbon.conditions.announcedPrices.input, {
    amount: 4,
    currency: 'USD',
    through: 'November 30, 2026',
    starts: 'December 1, 2026',
  });
  // The output's lower-then-higher schedule is still a discount, so its later rate is the list price.
  assert.equal(carbon.sourcePrice.output, 20);
  assert.equal(carbon.conditions.announcedPrices.output, undefined);
});

function writeCatalog(records, name) {
  const replaced = new Map([records].flat().map((record) => [record.id, record]));
  const catalog = JSON.parse(readFileSync('data/cny/official-catalog.json'));
  catalog.records = catalog.records.map((entry) => replaced.get(entry.id) ?? entry);
  const path = join(directory, name + '-catalog.json');
  writeFileSync(path, JSON.stringify(catalog));
  return path;
}

function buildWithCandidate(records, name, previous = baseline) {
  const output = join(directory, name + '-candidate');
  execFileSync(
    process.execPath,
    [
      'scripts/build-unified-cny.mjs',
      output,
      adapterPolicy,
      writeCatalog(records, name),
      'data/cny/proposed-selection.json',
      policy.upstreamDirectory,
      ...(previous ? [previous] : []),
    ],
    { stdio: 'pipe' },
  );
  return output;
}

const listRecord = (id) =>
  structuredClone(
    JSON.parse(readFileSync('data/cny/official-catalog.json')).records.find(
      (record) => record.id === id,
    ),
  );
const announcement = (amount, currency) => ({
  amount,
  currency,
  through: 'December 31, 2026',
  starts: 'January 1, 2027',
});

test('the undiscounted Gemini rate replaces a satisfied announcement without dropping a condition', async () => {
  const id = 'us-google-gemini-4-carbon-developer-standard';
  const observed = (await run()).results.find((result) => result.id === id).observed;
  // The adapter takes the later, higher rate of a lower-then-higher schedule and announces nothing.
  assert.equal(observed.sourcePrice.input, 4);
  assert.equal(observed.conditions.announcedPrices, undefined);

  // The release before the rule quoted the discount and announced the list price.
  const list = listRecord(id);
  Object.assign(list.cost, { input: 4, output: 20, cache_read: 0.2 });
  delete list.conditions.announcedPrices;
  const announced = structuredClone(list);
  announced.conditions.announcedPrices = {};
  for (const [key, discount] of Object.entries({ input: 2, output: 10, cache_read: 0.1 })) {
    announced.conditions.announcedPrices[key] = announcement(list.cost[key], list.currency);
    announced.cost[key] = discount;
  }
  const previous = buildWithCandidate(announced, 'gemini-announced', null);
  // Before the guard accepted it, this rebuild failed with
  // "Selected quote dropped charge or condition: ... conditions.announcedPrices.input.amount".
  buildWithCandidate(list, 'gemini-satisfied', previous);

  const unrelated = structuredClone(list);
  unrelated.cost.input = 5;
  assert.throws(
    () => buildWithCandidate(unrelated, 'gemini-unsatisfied', previous),
    (error) =>
      /Selected quote dropped charge or condition: .*conditions\.announcedPrices\.input\./.test(
        error.stderr.toString(),
      ),
  );
});

test('the undiscounted Gemini cache storage rate replaces its satisfied announcement', async () => {
  const id = 'us-google-gemini-3.6-flash-developer-standard';
  const observed = (await run()).results.find((result) => result.id === id).observed;
  assert.equal(observed.conditions.explicitCacheStorage.amount, 1);
  assert.equal(observed.conditions.explicitCacheStorage.announcedPrice, undefined);

  const list = listRecord(id);
  delete list.conditions.announcedPrices;
  list.conditions.explicitCacheStorage = { ...list.conditions.explicitCacheStorage, amount: 1 };
  delete list.conditions.explicitCacheStorage.announcedPrice;
  const announced = structuredClone(list);
  announced.conditions.explicitCacheStorage.amount = 0.5;
  announced.conditions.explicitCacheStorage.announcedPrice = announcement(1, list.currency);
  const previous = buildWithCandidate(announced, 'gemini-storage-announced', null);
  // Before the guard accepted it, the proposal build failed with
  // "Selected quote dropped charge or condition: ... conditions.explicitCacheStorage.announcedPrice.amount".
  buildWithCandidate(list, 'gemini-storage-satisfied', previous);

  const unrelated = structuredClone(list);
  unrelated.conditions.explicitCacheStorage.amount = 0.75;
  assert.throws(
    () => buildWithCandidate(unrelated, 'gemini-storage-unsatisfied', previous),
    (error) =>
      /Selected quote dropped charge or condition: .*conditions\.explicitCacheStorage\.announcedPrice\./.test(
        error.stderr.toString(),
      ),
  );
});

// Z.AI standard Chat uses its own fixed baseline and exercises preparation with the raw response.
test('every proposed change from the historical source fixtures builds together', async () => {
  const report = await run();
  buildWithCandidate(
    report.changes.filter((entry) => entry.candidate).map((entry) => entry.candidate.record),
    'all-changes',
  );
});

test('Z.AI 2026-12-04 fixed response confirms Legal limited-time-free deferral, rejects newly charged or malformed rows, and verifies all-Free rows', async () => {
  const { createHash } = await import('node:crypto');
  const { adapter: zaiAdapter } = await import('../scripts/official-sources/zai-international.mjs');
  const raw = gunzipSync(
    readFileSync(new URL('./fixtures/official-check/zai-2026-12-04.gz', import.meta.url)),
  );
  assert.equal(
    createHash('sha256').update(raw).digest('hex'),
    '47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f',
  );

  const parsed = zaiAdapter.parse({ body: raw });
  const legal = parsed.get('upstream:zai:glm-5.3-flashx-legal:USD');
  assert.ok(legal?.error);
  assert.match(legal.error, /limited-time free storage/i);
  assert.equal(legal.sourcePrice, undefined);

  const unifiedPolicy = JSON.parse(
    readFileSync(new URL('../data/cny/unified-policy.json', import.meta.url), 'utf8'),
  );
  const zaiVerifiedZero = (unifiedPolicy.regionalDisplayPolicy?.verifiedZeroQuotes ?? []).filter(
    (entry) => entry.providerId === 'zai',
  );
  assert.equal(zaiVerifiedZero.length, 2);
  for (const entry of zaiVerifiedZero) {
    assert.equal(entry.source.sha256, createHash('sha256').update(raw).digest('hex'));
    const freeRow = parsed.get(entry.quoteId);
    assert.equal(freeRow.error, undefined, entry.modelId);
    assert.equal(freeRow.identity.endpoint, entry.endpoint);
    assert.equal(freeRow.identity.currency, entry.sourceCurrency);
    assert.equal(freeRow.sourceUnit, entry.sourceUnit);
    assert.deepEqual(freeRow.sourcePrice, entry.sourcePrice);
    assert.deepEqual(freeRow.conditions, entry.conditions);
  }

  const text = raw.toString('utf8');
  const charged = Buffer.from(
    text.replace(
      '| GLM-5.3-FlashX-Legal | \\$0.37 | \\$0.075 | Limited-time Free | \\$1.25 |',
      '| GLM-5.3-FlashX-Legal | \\$0.37 | \\$0.075 | \\$0.10 | \\$1.25 |',
    ),
  );
  assert.match(
    zaiAdapter.parse({ body: charged }).get('upstream:zai:glm-5.3-flashx-legal:USD').error,
    /No verified Z\.AI cache-write or storage terms for glm-5\.3-flashx-legal/,
  );

  const deletedRow = Buffer.from(
    text.replace('| GLM-5.3-FlashX-Legal | \\$0.37 | \\$0.075 | Limited-time Free | \\$1.25 |\n', ''),
  );
  assert.match(
    zaiAdapter.parse({ body: deletedRow }).get('upstream:zai:glm-5.3-flashx-legal:USD').error,
    /Exact price row/,
  );

  const badPrice = Buffer.from(
    text.replace(
      '| GLM-5.3-FlashX-Legal | \\$0.37 | \\$0.075 | Limited-time Free | \\$1.25 |',
      '| GLM-5.3-FlashX-Legal | TBD | \\$0.075 | Limited-time Free | \\$1.25 |',
    ),
  );
  assert.ok(zaiAdapter.parse({ body: badPrice }).get('upstream:zai:glm-5.3-flashx-legal:USD').error);

  const badHeader = Buffer.from(text.replace('Cached Input Storage', 'Storage Fee'));
  assert.throws(() => zaiAdapter.parse({ body: badHeader }));

  // Deferred target stays skipped in regular checkOfficialPrices and is never reported as live-verified.
  const currentBaseline = join(directory, 'zai-legal-current');
  execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', currentBaseline]);
  const liveSkip = await checkOfficialPrices({
    baseline: currentBaseline,
    adapters: [zaiAdapter],
    attemptedAt: '2026-12-04T05:00:00Z',
    getResponse: async ({ url }) => ({ url, body: raw, obtainedAt: '2026-12-04T05:00:00Z' }),
  });
  const skippedLegal = liveSkip.results.find(
    ({ quoteId }) => quoteId === 'upstream:zai:glm-5.3-flashx-legal:USD',
  );
  assert.equal(skippedLegal.status, 'deferred');
  assert.equal(skippedLegal.reason, 'approved-deferred-model');
  assert.equal(skippedLegal.observed, undefined);
});
