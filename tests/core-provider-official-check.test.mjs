import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { adapter as anthropicAdapters } from '../scripts/official-sources/anthropic-global-5-6.mjs';
import { adapter as deepseekAdapter } from '../scripts/official-sources/deepseek-cn.mjs';
import { adapter as geminiAdapter } from '../scripts/official-sources/gemini-developer.mjs';
import { adapter as openaiAdapter } from '../scripts/official-sources/openai-upstream.mjs';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';

const fixture = (name) =>
  gunzipSync(readFileSync(new URL('./fixtures/official-check/' + name + '.gz', import.meta.url)));

function replaceOnce(body, pattern, replacement) {
  const text = body.toString('utf8');
  const changed = text.replace(pattern, replacement);
  assert.notEqual(changed, text, String(pattern));
  return Buffer.from(changed);
}

test('Anthropic 5.6 IDs map to the exact global standard tariff rows', () => {
  const opusPage = fixture('anthropic-opus56-2026-12-30').toString('utf8');
  const sonnetPage = fixture('anthropic-sonnet56-2026-12-30').toString('utf8');
  assert.match(opusPage, /Model ID: .claude-opus-5-6./);
  assert.match(sonnetPage, /Model ID: .claude-sonnet-5-6./);
  assert.equal(anthropicAdapters.length, 2);
  const parseModel = (modelId, pageId, page) =>
    anthropicAdapters.find((source) => source.targets[0].modelId === modelId).parse({
      body: fixture('anthropic-global-2026-12-30'),
      supplemental: new Map([[pageId, { body: page }]]),
    }).get('us-anthropic-' + modelId + '-standard');
  const opus = parseModel('claude-opus-5-6', 'opus-5-6', fixture('anthropic-opus56-2026-12-30'));
  const sonnet = parseModel(
    'claude-sonnet-5-6',
    'sonnet-5-6',
    fixture('anthropic-sonnet56-2026-12-30'),
  );
  assert.deepEqual(opus.sourcePrice, {
    input: 4,
    cache_write: 5,
    cache_write_1h: 8,
    cache_read: 0.2,
    output: 20,
  });
  assert.deepEqual(sonnet.sourcePrice, {
    input: 2,
    cache_write: 2.5,
    cache_write_1h: 4,
    cache_read: 0.1,
    output: 10,
  });
  assert.equal(opus.conditions.cacheWriteTtlSeconds.cache_write_1h, 3600);
  assert.equal(sonnet.conditions.cacheHitRenewsTtl, true);
});

test('Anthropic fixed malformed model response fails only its own quote', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'anthropic-page-isolation-'));
  try {
    const baseline = join(directory, 'candidate');
    execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', baseline]);
    const malformedOpusPage = Buffer.from(
      fixture('anthropic-opus56-2026-12-30')
        .toString('utf8')
        .replace('Model ID: `claude-opus-5-6`', 'Model ID: `claude-opus-5-5`'),
    );
    assert.notEqual(
      malformedOpusPage.toString('utf8'),
      fixture('anthropic-opus56-2026-12-30').toString('utf8'),
    );
    const responses = new Map([
      ['anthropic-global-5-6-opus-5-6', fixture('anthropic-global-2026-12-30')],
      ['anthropic-global-5-6-opus-5-6--opus-5-6', malformedOpusPage],
      ['anthropic-global-5-6-sonnet-5-6', fixture('anthropic-global-2026-12-30')],
      ['anthropic-global-5-6-sonnet-5-6--sonnet-5-6', fixture('anthropic-sonnet56-2026-12-30')],
    ]);
    const report = await checkOfficialPrices({
      baseline,
      attemptedAt: '2026-12-30T12:00:00.000Z',
      adapters: anthropicAdapters,
      getResponse: async ({ id, url }) => {
        const body = responses.get(id);
        assert.ok(body, 'Missing fixed response for ' + id);
        return { url, body, obtainedAt: '2026-12-30T13:00:00.000Z' };
      },
    });
    const row = (modelId) =>
      report.results.find((result) => result.nativeKey === modelId && result.selected);
    const opus = row('claude-opus-5-6');
    assert.equal(opus.status, 'failed');
    assert.match(opus.reason, /claude-opus-5-6/);
    const sonnet = row('claude-sonnet-5-6');
    assert.equal(sonnet.status, 'unchanged');
    assert.equal(sonnet.observed.sourcePrice.cache_write_1h, 4);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('DeepSeek CNY source maps versioned models and refuses Pro version drift', () => {
  const body = fixture('deepseek-cn-2026-12-30');
  const results = deepseekAdapter.parse({ body });
  const flash = results.get('upstream:deepseek:deepseek-v4.1-flash-1017:CNY');
  const pro = results.get('upstream:deepseek:deepseek-v4-pro-0813:CNY');
  assert.equal(flash.sourcePrice.input, 1);
  assert.equal(flash.sourcePrice.output, 4);
  assert.equal(flash.sourcePrice.cache_read, 0.02);
  assert.equal(flash.sourcePrice.schedule.timezone, 'Asia/Shanghai');
  assert.deepEqual(flash.sourcePrice.schedule.windows[0].hours, ['09:00-12:00', '14:00-18:00']);
  assert.equal(flash.sourcePrice.schedule.windows[0].input, 2);
  assert.deepEqual(flash.conditions, {
    chineseLegalHolidays: 'off_peak',
    billedAsModel: 'deepseek-flash',
    servingModel: 'DeepSeek-V4.1-Flash-1214',
  });
  assert.equal(pro.sourcePrice.input, 4.5);
  assert.equal(pro.sourcePrice.output, 13.5);
  assert.equal(pro.sourcePrice.cache_read, 0.15);
  assert.equal(pro.sourcePrice.schedule.timezone, 'Asia/Shanghai');
  assert.deepEqual(pro.sourcePrice.schedule.windows[0].hours, ['09:00-12:00', '14:00-18:00']);
  assert.equal(pro.sourcePrice.schedule.windows[0].output, 27);

  const changedBody = body.toString('utf8').replace('DeepSeek-V4-Pro-0813', 'DeepSeek-V4-Pro-0901');
  assert.notEqual(changedBody, body.toString('utf8'));
  const changedResults = deepseekAdapter.parse({ body: Buffer.from(changedBody) });
  const mismatchedPro = changedResults.get('upstream:deepseek:deepseek-v4-pro-0813:CNY');
  assert.match(mismatchedPro.error, /model version mismatch/);
  assert.equal(mismatchedPro.scope, 'quote');
  assert.ok(changedResults.get('upstream:deepseek:deepseek-v4-pro:CNY').sourcePrice);
});

test('Gemini Helium standard USD prices include the shared audio input rate', () => {
  const results = geminiAdapter.parse({
    body: fixture('gemini-developer-2026-12-30'),
    evidence: {
      finalUrl: 'https://aistudio.google.com/docs/pricing.md',
      obtainedAt: '2026-12-30T00:00:00Z',
    },
  });
  const row = results.get('us-google-gemini-helium-developer-standard');
  assert.equal(row.conditions.cacheMode, 'implicit-only');
  assert.equal(row.sourcePrice.input, 1.5);
  assert.equal(row.sourcePrice.input_audio, 1.5);
  assert.equal(row.sourcePrice.output, 7.5);
  assert.equal(row.sourcePrice.cache_read, 0.075);
  assert.equal(row.sourceUnit, 'per_million_tokens');
});

test('Helium rejects missing implicit caching evidence and text-only input prices', () => {
  const body = fixture('gemini-developer-2026-12-30');
  const text = body.toString('utf8');
  const section = text.split(/^## /m).find((part) => part.startsWith('Gemini Helium '));
  assert.ok(section);
  for (const [original, replacement] of [
    ['Implicit caching only (explicit caching is not supported).', ''],
    ['$1.50', '$1.50 (text)'],
    ['Input price', 'Input price (text, image, video)'],
  ]) {
    const changed = replaceOnce(body, section, () => section.replace(original, replacement));
    const result = geminiAdapter.parse({
      body: changed,
      evidence: { obtainedAt: '2026-12-30T00:00:00Z' },
    }).get('us-google-gemini-helium-developer-standard');
    assert.ok(result.error, original);
    assert.equal(result.sourcePrice, undefined);
  }
});

test('OpenAI Astra Standard verifies audio input and refuses healthcare promotion as base price', () => {
  const results = openaiAdapter.parse({
    body: fixture('osm-2026-12-30'),
    supplemental: new Map(),
  });
  const astra = results.get('us-openai-gpt-6.3-astra-global-standard');
  assert.equal(astra.sourcePrice.input, 8);
  assert.equal(astra.sourcePrice.input_audio, 8);
  assert.equal(astra.sourcePrice.output, 40);
  assert.equal(astra.sourcePrice.cache_read, 0.4);
  assert.equal(astra.sourcePrice.cache_write, 10);
  assert.equal(astra.sourcePrice.cache_write_12h, 20);
  assert.equal(astra.sourcePrice.tiers[0].tier.size, 272000);
  assert.equal(astra.sourcePrice.context_over_200k.input_audio, 16);
  assert.equal(astra.sourcePrice.tiers[0].input_audio, 16);
  assert.ok(astra.required.includes('context_over_200k.input_audio'));
  assert.ok(astra.required.includes('tiers.0.input_audio'));
  assert.equal(astra.sourcePrice.tiers[0].cache_write_12h, 40);
  assert.deepEqual(astra.conditions.cacheWriteTtlSeconds, {
    cache_write: 1800,
    cache_write_12h: 43200,
  });
  for (const modelId of [
    'gpt-6-luna-healthcare',
    'gpt-6.1-terra-healthcare',
    'gpt-6.3-astra-healthcare',
  ]) {
    const row = results.get('upstream:openai:' + modelId + ':USD');
    assert.match(row.error, /promotional; undiscounted list price is unavailable/);
  }
});

test('Astra long-audio rate is bound to the fixed current official model-page evidence', () => {
  const body = fixture('o-model-gpt-6.3-astra-2026-12-31');
  const evidence = JSON.parse(readFileSync('data/cny/unified-policy.json', 'utf8'))
    .upstreamTariffEvidence['gpt-6.3-astra'].source;
  assert.equal(evidence.url, 'https://developers.openai.com/api/docs/models/gpt-6.3-astra.md');
  assert.equal(evidence.checkedAt, '2026-12-31');
  assert.equal(createHash('sha256').update(body).digest('hex'), evidence.sha256);
  const text = body.toString('utf8');
  assert.match(text, /Input modalities: text, image, audio/);
  assert.match(text, /Above 272,000 input tokens, long-context rates apply to the entire request/);
  assert.match(text, /Standard input costs \$16, cached input costs \$0\.80, and output costs \$60 per million tokens/);
});

test('all nine core identities run through official quote registration without billing healthcare promotions', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'core-provider-official-'));
  try {
    const baseline = join(directory, 'candidate');
    execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', baseline]);
    const coverage = JSON.parse(readFileSync(join(baseline, 'coverage.json'), 'utf8'));
    const selection = JSON.parse(readFileSync(join(baseline, 'selection.json'), 'utf8'));
    const ratio = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json'), 'utf8')).data;
    const api = JSON.parse(readFileSync(join(baseline, 'api/all.json'), 'utf8'));
    const astraModel = api.openai.models['gpt-6.3-astra'];
    const astraQuote = astraModel.pricing_view.groups
      .flatMap((group) => group.quotes)
      .find((quote) => quote.selected);
    assert.equal(astraQuote.sourcePrice.input_audio, 8);
    assert.equal(astraQuote.sourcePrice.context_over_200k.input_audio, 16);
    assert.equal(astraQuote.sourcePrice.tiers[0].input_audio, 16);
    assert.equal(astraQuote.cnyCost.input_audio, 56);
    assert.equal(astraQuote.cnyCost.context_over_200k.input_audio, 112);
    assert.equal(astraQuote.cnyCost.tiers[0].input_audio, 112);
    assert.equal(
      ratio.billing_expr['gpt-6.3-astra'],
      'len <= 272000 ? tier("0_272k", p * 56 + cr * 2.8 + cc * 70 + cc12h * 140 + ai * 56 + c * 280) : tier("272k_plus", p * 112 + cr * 5.6 + cc * 140 + cc12h * 280 + ai * 112 + c * 420)',
    );
    for (const modelId of [
      'gpt-6-luna-healthcare',
      'gpt-6.1-terra-healthcare',
      'gpt-6.3-astra-healthcare',
    ]) {
      const model = coverage.models.find((row) => row.providerId === 'openai' && row.modelId === modelId);
      assert.equal(model.status, 'excluded', modelId);
      assert.equal(model.reason, 'upstream-promotional-discount-not-undiscounted-list-price', modelId);
      assert.equal(model.selected, false, modelId);
      assert.equal(model.upstreamPrice.selected, false, modelId);
      assert.equal(model.upstreamPrice.syncable, false, modelId);
      assert.equal(model.upstreamPrice.sourcePrice, null, modelId);
      assert.equal(Object.hasOwn(ratio.billing_expr, modelId), false, modelId);
      assert.equal(Object.hasOwn(ratio.billing_mode, modelId), false, modelId);
    }
    const selectedTargets = (source, modelIds) => ({
      ...source,
      targets: source.targets.filter(({ modelId }) => modelIds.includes(modelId)),
    });
    const openaiModels = [
      'gpt-6.2-astra',
      'gpt-6-luna-healthcare',
      'gpt-6.1-terra-healthcare',
      'gpt-6.3-astra',
      'gpt-6.3-astra-healthcare',
    ];
    const openaiSource = {
      ...selectedTargets(openaiAdapter, openaiModels),
      supplemental: [],
    };
    const responses = new Map([
      ['anthropic-global-5-6-opus-5-6', fixture('anthropic-global-2026-12-30')],
      ['anthropic-global-5-6-opus-5-6--opus-5-6', fixture('anthropic-opus56-2026-12-30')],
      ['anthropic-global-5-6-sonnet-5-6', fixture('anthropic-global-2026-12-30')],
      ['anthropic-global-5-6-sonnet-5-6--sonnet-5-6', fixture('anthropic-sonnet56-2026-12-30')],
      ['deepseek-cn', fixture('deepseek-cn-2026-12-30')],
      ['gemini-developer', fixture('gemini-developer-2026-12-30')],
      ['openai-upstream', fixture('osm-2026-12-30')],
    ]);
    const check = (pages) => checkOfficialPrices({
      baseline,
      attemptedAt: '2026-12-30T12:00:00.000Z',
      adapters: [
        ...anthropicAdapters,
        selectedTargets(deepseekAdapter, ['deepseek-v4.1-flash-1017', 'deepseek-v4-pro-0813']),
        selectedTargets(geminiAdapter, ['gemini-helium']),
        openaiSource,
      ],
      getResponse: async ({ id, url }) => {
        const body = pages.get(id);
        assert.ok(body, 'Missing fixed response for ' + id);
        return { url, body, obtainedAt: '2026-12-30T13:00:00.000Z' };
      },
    });
    const report = await check(responses);
    const row = (quoteId) => report.results.find((result) => result.quoteId === quoteId);
    for (const modelId of [
      'claude-opus-5-6',
      'claude-sonnet-5-6',
      'deepseek-v4.1-flash-1017',
      'deepseek-v4-pro-0813',
      'gemini-helium',
      'gpt-6.3-astra',
    ]) {
      const result = row(selection[modelId]);
      assert.equal(result?.nativeKey, modelId);
      assert.equal(result.selected, true, modelId);
      assert.equal(result.status, 'unchanged', modelId + ' ' + result.reason);
      assert.deepEqual(result.difference, {}, modelId);
      assert.equal(result.latestSuccessfulAt, '2026-12-30T12:00:00.000Z', modelId);
    }
    assert.deepEqual(report.changes, []);
    for (const modelId of [
      'gpt-6-luna-healthcare',
      'gpt-6.1-terra-healthcare',
      'gpt-6.3-astra-healthcare',
    ]) {
      const result = row('upstream:openai:' + modelId + ':USD');
      assert.equal(result.status, 'excluded');
      assert.equal(result.coverageReason, 'upstream-promotional-discount-not-undiscounted-list-price');
    }

    await t.test('incomplete shared tables block otherwise valid price changes', async () => {
      const pages = new Map(responses);
      const sonnet = replaceOnce(
        fixture('anthropic-global-2026-12-30'),
        '| Claude Sonnet 5.6 | $2 / MTok',
        '| Claude Sonnet 5.6 | $3 / MTok',
      );
      const astra = replaceOnce(
        fixture('osm-2026-12-30'),
        '| gpt-6.3-astra | $8.00 | $40.00',
        '| gpt-6.3-astra | $8.00 | $41.00',
      );
      for (const { id } of anthropicAdapters) pages.set(id, sonnet);
      pages.set('openai-upstream', astra);
      const valid = await check(pages);
      assert.deepEqual(valid.changes.map(({ nativeKey }) => nativeKey).sort(), [
        'claude-sonnet-5-6', 'gpt-6.3-astra',
      ]);

      const missingOpus = replaceOnce(sonnet, /^\| Claude Opus 5\.6 \|.*$/m, '');
      for (const { id } of anthropicAdapters) pages.set(id, missingOpus);
      pages.set(
        'openai-upstream',
        replaceOnce(astra, '| gpt-6.2-astra | $8.00', '| gpt-6.2-astra | invalid'),
      );
      const rejected = await check(pages);
      const selected = (modelId) => rejected.results.find(({ id }) => id === selection[modelId]);
      for (const modelId of ['claude-opus-5-6', 'claude-sonnet-5-6', 'gpt-6.2-astra', 'gpt-6.3-astra'])
        assert.equal(selected(modelId).status, 'failed', modelId);
      assert.deepEqual(rejected.changes, []);
      assert.equal(selected('gemini-helium').status, 'unchanged');
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
