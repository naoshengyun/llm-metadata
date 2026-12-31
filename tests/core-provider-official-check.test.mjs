import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { adapter as anthropicAdapters } from '../scripts/official-sources/anthropic-global-5-6.mjs';
import { adapter as anthropicGlobal } from '../scripts/official-sources/anthropic-global.mjs';
import { adapter as deepseekAdapter } from '../scripts/official-sources/deepseek-cn.mjs';
import { adapter as geminiAdapter } from '../scripts/official-sources/gemini-developer.mjs';
import { adapter as openaiAdapter } from '../scripts/official-sources/openai-upstream.mjs';
import { adapter as openaiStandard } from '../scripts/official-sources/openai-standard.mjs';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';

const fixture = (name) =>
  gunzipSync(readFileSync(new URL('./fixtures/official-check/' + name + '.gz', import.meta.url)));
const healthcare = ['gpt-6-luna-healthcare', 'gpt-6.1-terra-healthcare', 'gpt-6.3-astra-healthcare'];
const promotion = 'upstream-promotional-discount-not-undiscounted-list-price';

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
  for (const modelId of healthcare) {
    const row = results.get('upstream:openai:' + modelId + ':USD');
    assert.equal(row.exclusionReason, promotion);
    assert.equal(row.sourcePrice, undefined);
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
    const ratio = JSON.parse(
      readFileSync(join(baseline, 'api/newapi/ratio_config.json'), 'utf8'),
    ).data;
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
    for (const modelId of healthcare) {
      const model = coverage.models.find(
        (row) => row.providerId === 'openai' && row.modelId === modelId,
      );
      assert.equal(model.status, 'excluded', modelId);
      assert.equal(model.reason, promotion, modelId);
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
      'gpt-5.4',
      'gpt-5.4-mini',
      'gpt-6.2-astra',
      'gpt-6.3-astra',
      ...healthcare,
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
    const check = (pages, previous, additional = []) =>
      checkOfficialPrices({
        baseline,
        previous,
        attemptedAt: previous ? '2026-12-30T13:00:00.000Z' : '2026-12-30T12:00:00.000Z',
        adapters: [
          ...anthropicAdapters,
          selectedTargets(deepseekAdapter, ['deepseek-v4.1-flash-1017', 'deepseek-v4-pro-0813']),
          selectedTargets(geminiAdapter, ['gemini-helium']),
          openaiSource,
          ...additional,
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
    const selectedRow = (check, modelId) =>
      check.results.find(({ id }) => id === selection[modelId]);

    await t.test(
      'Healthcare checks promotions daily and requests review when the notice changes',
      async () => {
        const pages = new Map(responses);
        pages.set(
          'openai-upstream',
          replaceOnce(
            pages.get('openai-upstream'),
            'promotional pricing is available at least through December 31, 2026.',
            'standard prices apply.',
          ),
        );
        const expired = await check(pages, report);
        for (const modelId of healthcare) {
          const id = 'upstream:openai:' + modelId + ':USD';
          const current = row(id);
          assert.equal(current.status, 'excluded', modelId);
          assert.equal(current.coverageReason, promotion);
          assert.equal(current.latestAttemptedAt, report.attemptedAt);
          assert.equal(current.latestSuccessfulAt, report.attemptedAt);
          assert.equal(current.evidence.sha256, report.responses['openai-upstream'].sha256);
          assert.equal(current.observed, undefined);
          const review = expired.results.find((result) => result.id === id);
          assert.equal(review.status, 'failed', modelId);
          assert.match(review.reason, /Healthcare.*review/i);
          assert.equal(review.latestAttemptedAt, expired.attemptedAt);
          assert.equal(review.latestSuccessfulAt, report.attemptedAt);
          assert.notEqual(review.evidence.sha256, current.evidence.sha256);
          assert.equal(review.selected, false);
        }
        assert.deepEqual(expired.changes, []);
        assert.equal(selectedRow(expired, 'gpt-6.3-astra').status, 'unchanged');
      },
    );

    await t.test(
      'a missing Healthcare Standard row cannot be supplied by another tier',
      async () => {
        const pages = new Map(responses);
        pages.set(
          'openai-upstream',
          replaceOnce(
            pages.get('openai-upstream'),
            /^\| Healthcare model configurations \| gpt-6-luna-healthcare \(long context\) \|.*\n/m,
            '',
          ),
        );
        const checked = await check(pages);
        for (const modelId of healthcare) {
          const result = checked.results.find(
            ({ id }) => id === 'upstream:openai:' + modelId + ':USD',
          );
          assert.equal(result.status, modelId === healthcare[0] ? 'failed' : 'excluded', modelId);
        }
        assert.deepEqual(checked.changes, []);
      },
    );

    const heliumPrices = (input, extra) =>
      replaceOnce(
        responses.get('gemini-developer'),
        /## Gemini Helium [\s\S]+?\$1\.50\s*<\/th>\s*<\/tr>/,
        (section) => section.replace('$1.50', () => '$' + input) + extra,
      );
    const audio = '<tr><td>Input price (audio)</td><td>Free of charge</td><td>$3.00</td></tr>';
    await t.test(
      'Helium converts independent audio prices even when only audio changes',
      async () => {
        for (const input of ['1.50', '2.00']) {
          const pages = new Map(responses);
          pages.set('gemini-developer', heliumPrices(input, audio));
          const checked = await check(pages);
          const result = selectedRow(checked, 'gemini-helium');
          assert.equal(result.status, 'changed', result.reason);
          assert.equal(result.observed.sourcePrice.input_audio, 3);
          assert.equal(result.observed.sourcePrice.input, Number(input));
          assert.equal(checked.changes.length, 1);
          assert.equal(
            checked.changes[0].candidate.expression,
            'tier("standard", p * ' + Number(input) * 7 + ' + cr * 0.525 + ai * 21 + c * 52.5)',
          );
        }
      },
    );

    await t.test('Helium refuses ambiguous or incomplete independent audio charges', async () => {
      for (const extra of [
        audio + audio,
        audio.replace('$3.00', 'missing'),
        audio.replace('(audio)', '(audio, video)'),
      ]) {
        const pages = new Map(responses);
        pages.set('gemini-developer', heliumPrices('2.00', extra));
        const checked = await check(pages);
        assert.equal(selectedRow(checked, 'gemini-helium').status, 'failed');
        assert.deepEqual(checked.changes, []);
      }
    });

    await t.test(
      'OpenAI Standard groups by tariff, independently of how the quote was selected',
      async () => {
        const pages = new Map(responses);
        const changed = replaceOnce(
          responses.get('openai-upstream'),
          '| gpt-6.3-astra | $8.00 | $40.00',
          '| gpt-6.3-astra | $8.00 | $41.00',
        );
        const independent = replaceOnce(
          changed,
          '| gpt-5.4-mini | $0.75',
          '| gpt-5.4-mini | $0.80',
        );
        pages.set(
          'openai-upstream',
          replaceOnce(
            independent,
            '| gpt-5.4 (<272K context length) | $2.50',
            '| gpt-5.4 (<272K context length) | malformed',
          ),
        );
        const checked = await check(pages);
        for (const modelId of ['gpt-5.4', 'gpt-6.2-astra', 'gpt-6.3-astra']) {
          assert.equal(selectedRow(checked, modelId).status, 'failed', modelId);
        }
        assert.deepEqual(
          checked.changes.map(({ nativeKey }) => nativeKey),
          ['gpt-5.4-mini'],
        );
      },
    );

    await t.test(
      'Claude rejects inconsistent pricing snapshots but isolates a missing model page',
      async () => {
        const pages = new Map(responses);
        const [opus, sonnet] = anthropicAdapters;
        const changed = replaceOnce(
          pages.get(sonnet.id),
          '| Claude Sonnet 5.6 | $2 / MTok',
          '| Claude Sonnet 5.6 | $3 / MTok',
        );
        pages.set(sonnet.id, changed);
        for (const body of [
          replaceOnce(changed, /^\| Claude Opus 5\.6 \|.*$/m, ''),
          responses.get(opus.id),
        ]) {
          pages.set(opus.id, body);
          const checked = await check(pages);
          assert.deepEqual(
            checked.changes.map(({ nativeKey }) => nativeKey),
            [],
          );
          for (const modelId of ['claude-opus-5-6', 'claude-sonnet-5-6'])
            assert.equal(selectedRow(checked, modelId).status, 'failed', modelId);
        }
        pages.set(opus.id, changed);
        pages.delete(opus.id + '--opus-5-6');
        const isolated = await check(pages);
        assert.equal(selectedRow(isolated, 'claude-opus-5-6').status, 'failed');
        assert.deepEqual(
          isolated.changes.map(({ nativeKey }) => nativeKey),
          ['claude-sonnet-5-6'],
        );
      },
    );

    await t.test(
      'selected rows from other adapters participate in the same tariff checks',
      async () => {
        const pages = new Map(responses);
        pages.set('anthropic-global--ids', fixture('anthids-2026-11-18'));
        pages.set('anthropic-global--opus-4-5', fixture('anth-opus45-2026-11-18'));
        pages.set('openai-standard--currency', fixture('openai-currency-2026-11-18'));
        pages.set('openai-standard--cache', fixture('oic-2026-11-18'));
        pages.set('openai-standard--images', fixture('ois-2026-12-30'));
        const setTariffs = (claude, openai) => {
          for (const { id } of [...anthropicAdapters, anthropicGlobal]) pages.set(id, claude);
          for (const { id } of [openaiSource, openaiStandard]) pages.set(id, openai);
        };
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
        const verify = () => check(pages, undefined, [anthropicGlobal, openaiStandard]);
        setTariffs(sonnet, astra);
        const valid = await verify();
        for (const modelId of ['claude-fable-5-2', 'gpt-6.1-terra']) {
          const result = selectedRow(valid, modelId);
          assert.equal(result.status, 'unchanged', result.reason);
        }
        assert.equal(selectedRow(valid, 'claude-sonnet-4-5').status, 'failed');
        assert.match(selectedRow(valid, 'claude-sonnet-4-5').reason, /retired/);
        for (const modelId of ['claude-sonnet-5-6', 'gpt-6.3-astra'])
          assert.equal(selectedRow(valid, modelId).status, 'changed', modelId);

        setTariffs(
          replaceOnce(sonnet, '| Claude Fable 5.2 | $8 / MTok', '| Claude Fable 5.2 | broken'),
          replaceOnce(astra, '| gpt-6.1-terra | $1.00', '| gpt-6.1-terra | broken'),
        );
        const rejected = await verify();
        for (const modelId of [
          'claude-fable-5-2',
          'claude-sonnet-5-6',
          'gpt-6.1-terra',
          'gpt-6.3-astra',
        ])
          assert.equal(selectedRow(rejected, modelId).status, 'failed', modelId);
        assert.deepEqual(
          rejected.changes.map(({ nativeKey }) => nativeKey),
          [],
        );
      },
    );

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
        'claude-sonnet-5-6',
        'gpt-6.3-astra',
      ]);

      const missingOpus = replaceOnce(sonnet, /^\| Claude Opus 5\.6 \|.*$/m, '');
      for (const { id } of anthropicAdapters) pages.set(id, missingOpus);
      pages.set(
        'openai-upstream',
        replaceOnce(astra, '| gpt-6.2-astra | $8.00', '| gpt-6.2-astra | invalid'),
      );
      const rejected = await check(pages);
      const selected = (modelId) => rejected.results.find(({ id }) => id === selection[modelId]);
      for (const modelId of [
        'claude-opus-5-6',
        'claude-sonnet-5-6',
        'gpt-6.2-astra',
        'gpt-6.3-astra',
      ])
        assert.equal(selected(modelId).status, 'failed', modelId);
      assert.deepEqual(rejected.changes, []);
      assert.equal(selected('gemini-helium').status, 'unchanged');
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
