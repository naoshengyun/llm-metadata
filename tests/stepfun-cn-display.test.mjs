import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';

const directory = mkdtempSync(join(tmpdir(), 'stepfun-cn-display-'));
const baseline = join(directory, 'candidate');
after(() => rmSync(directory, { recursive: true, force: true }));
execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', baseline]);

const attemptedAt = '2026-12-07T03:20:30Z';
const pricingUrl = 'https://platform.stepfun.com/docs/zh/guides/pricing/details.md';
const cacheUrl = 'https://platform.stepfun.com/docs/zh/guides/developer/prompt-cache.md';
const fixture = (name) =>
  gunzipSync(
    readFileSync(
      new URL(`./fixtures/official-check/domestic/${name}-2026-12-07.gz`, import.meta.url),
    ),
  );
const pricing = fixture('stepfun');
const cache = fixture('stepfun-cache');
const quoteId = (model) => `cn-stepfun-${model}-standard`;

function check({ pricingBody = pricing, cacheBody = cache } = {}) {
  return checkOfficialPrices({
    baseline,
    attemptedAt,
    getResponse: async ({ url }) => {
      if (url === pricingUrl) return { body: pricingBody, url, obtainedAt: attemptedAt };
      if (url === cacheUrl) return { body: cacheBody, url, obtainedAt: attemptedAt };
      throw Error('Response outside fixture scope');
    },
  });
}

const publishedRates = [
  [
    'step-5',
    { input: 7, output: 20, cache_read: 0.7 },
    'tier("standard", p * 7 + cr * 0.7 + c * 20)',
  ],
  [
    'step-1o-turbo-vision',
    { input: 2.5, output: 8, cache_read: 0.5 },
    'tier("standard", p * 2.5 + cr * 0.5 + c * 8)',
  ],
];

test('StepFun China verifies two current CNY tariffs with automatic prefix caching', async () => {
  const report = await check();
  for (const [model, rates] of publishedRates) {
    const result = report.results.find(({ id }) => id === quoteId(model));
    assert.equal(result?.status, 'unchanged', result?.reason ?? model);
    assert.equal(result.selected, false);
    assert.equal(result.observed.identity.currency, 'CNY');
    assert.equal(result.observed.sourceUnit, 'per_million_tokens');
    assert.deepEqual(result.observed.sourcePrice, rates);
    assert.deepEqual(result.observed.conditions, {
      cacheMode: 'implicit',
      cacheMinimumInputTokens: 257,
      cacheBlockTokens: 256,
      cachePrefixMatch: true,
      cacheEviction: 'LRU',
      cacheTtl: 'no fixed TTL',
      cacheWriteIncludedInInput: true,
    });
    assert.equal(
      result.evidence.sha256,
      'f1962430b743ea4125859804a4faa77af94e7dd4840f9662d8317a35419306c0',
    );
    assert.equal(result.evidence.supplemental.cache.finalUrl, cacheUrl);
    assert.equal(
      result.evidence.supplemental.cache.sha256,
      '5d72764cec67f6318389e77c7156915b0a5a945ed22bbb0b076af7140a498d76',
    );
  }
});

test('StepFun China fails closed when a listed model loses cache support', async () => {
  const report = await check({
    cacheBody: cache
      .toString()
      .replace('`step-1o-turbo-vision` 等模型', '`step-1o-turbo-vision` 以外的模型'),
  });
  const vision = report.results.find(({ id }) => id === quoteId('step-1o-turbo-vision'));
  assert.equal(vision.status, 'failed');
  const preview = report.results.find(({ id }) => id === quoteId('step-5-preview'));
  assert.equal(preview.status, 'unchanged', preview.reason);
});

test('StepFun China sends changed cache semantics or additional charges for review', async (t) => {
  for (const [label, before, after, reason] of [
    ['inclusive activation', '当请求超过 256', '当请求达到 256', /cache activation or block size/],
    [
      'fixed lifetime',
      '缓存则会拥有更长的生命周期。',
      '缓存有效期固定为一小时。',
      /published price condition/,
    ],
    [
      'separate write charge',
      '### 我是否可以手动清除 Prompt 缓存？',
      '首次写入缓存另收费用。\n\n### 我是否可以手动清除 Prompt 缓存？',
      /first-write billing/,
    ],
  ]) {
    await t.test(label, async () => {
      const report = await check({ cacheBody: cache.toString().replace(before, after) });
      for (const [model] of publishedRates) {
        const result = report.results.find(({ id }) => id === quoteId(model));
        assert.equal(result.status, 'failed');
        assert.match(result.reason, reason);
      }
    });
  }
});

test('StepFun China publishes its own reference formulas and preserves the formal Preview formula', () => {
  const catalog = JSON.parse(readFileSync(join(baseline, 'api/all.json')));
  const { data } = JSON.parse(readFileSync(join(baseline, 'api/newapi/ratio_config.json')));
  for (const [modelId, rates, formula] of publishedRates) {
    const model = catalog.stepfun.models[modelId];
    const view = model.pricing_view;
    const id = quoteId(modelId);
    assert.equal(view.summary.quoteId, id);
    assert.equal(view.summary.currency, 'CNY');
    assert.deepEqual(model.cost, { ...rates, currency: 'CNY' });
    const quotes = view.groups.flatMap(({ quotes }) => quotes);
    assert.equal(quotes.length, 1);
    const [quote] = quotes;
    assert.equal(quote.quoteId, id);
    assert.equal(quote.endpoint, 'https://api.stepfun.com/v1');
    assert.equal(quote.source.url, pricingUrl);
    assert.equal(quote.source.supplemental[0].url, cacheUrl);
    assert.equal(quote.billing_expr, formula);
    assert.equal(quote.selected, false);
    assert.equal(quote.syncable, false);
    assert.equal(view.selectedQuoteId, null);
    assert.equal(model.cnyPrice.exported, false);
    assert.equal(model.cnyPrice.expr, undefined);
    assert.equal(model.publication_expr, undefined);
    assert.equal(Object.hasOwn(data.billing_expr, modelId), false);
  }
  assert.equal(data.billing_expr['step-5-preview'], 'tier("standard", p * 7 + cr * 0.7 + c * 20)');
});
