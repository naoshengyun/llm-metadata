import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';
import { adapter } from '../scripts/official-sources/kimi-global.mjs';

const tariffs = [
  [
    'kimi-k3',
    'standard',
    [3, 15, 0.3, 3, 6],
    [21, 105, 2.1, 21, 42],
    'tier("standard", p * 21 + cr * 2.1 + cc * 21 + cc1h * 42 + c * 105)',
    'tier("standard", p * 20 + cr * 2 + cc * 20 + cc1h * 40 + c * 100)',
  ],
  [
    'kimi-k3.1-pro',
    'standard',
    [2, 10, 0.2, 2, 4],
    [14, 70, 1.4, 14, 28],
    'tier("standard", p * 14 + cr * 1.4 + cc * 14 + cc1h * 28 + c * 70)',
    'tier("standard", p * 13 + cr * 1.3 + cc * 13 + cc1h * 26 + c * 68)',
  ],
  [
    'kimi-k3.1-pro-highspeed',
    'highspeed',
    [4, 20, 0.2, 4, 8],
    [28, 140, 1.4, 28, 56],
    'tier("standard", p * 28 + cr * 1.4 + cc * 28 + cc1h * 56 + c * 140)',
    'tier("standard", p * 26 + cr * 1.3 + cc * 26 + cc1h * 52 + c * 136)',
  ],
];
const charges = ['input', 'output', 'cache_read', 'cache_write', 'cache_write_1h'];
const ttl = { cache_write: 300, cache_write_1h: 3600 };
const endpoint = 'https://api.moonshot.ai/v1';
const quoteId = (id) => `usd-moonshot-${id}-online`;
const rateShape = (rates) => Object.fromEntries(charges.map((key, i) => [key, rates[i]]));
const fixture = (name) =>
  gunzipSync(readFileSync(new URL(`./fixtures/official-check/${name}.gz`, import.meta.url)));
const sourceBodies = new Map([
  ['kimi-global-k3', fixture('kimi-global-k3-2026-12-07')],
  ['currency', fixture('kimi-balance-2026-11-18')],
  ['cache', fixture('kimi-global-k3-cache-2026-12-07')],
  ['chat', fixture('kimi-global-k3-chat-2026-12-07')],
]);

function parseK3(mutate = (_, body) => body) {
  const source = adapter.find(({ id }) => id === 'kimi-global-k3');
  const bodies = new Map([...sourceBodies].map(([id, body]) => [id, mutate(id, body)]));
  return source.parse({
    body: bodies.get('kimi-global-k3'),
    supplemental: new Map(
      ['currency', 'cache', 'chat'].map((id) => [id, { body: bodies.get(id) }]),
    ),
  });
}

test('the official adapter verifies all K3 rates, including independent Highspeed reads and both write TTLs', () => {
  const parsed = parseK3();
  assert.deepEqual([...parsed.keys()].sort(), tariffs.map(([id]) => quoteId(id)).sort());
  for (const [id, , usd] of tariffs) {
    const price = parsed.get(quoteId(id));
    assert.equal(price.identity.endpoint, endpoint);
    assert.equal(price.identity.modelId, id);
    assert.equal(price.identity.currency, 'USD');
    assert.equal(price.sourceUnit, 'per_million_tokens');
    assert.deepEqual(price.sourcePrice, rateShape(usd));
    assert.deepEqual(price.conditions.cacheWriteTtlSeconds, ttl);
    assert.equal(price.conditions.cacheHitRenewsTtl, true);
    assert.equal(price.conditions.chargeWriteOnCacheHit, false);
    assert.equal(price.conditions.cacheEntryTtlLocked, true);
    assert.equal(price.conditions.cacheTtlTiersIndependent, true);
    assert.equal(price.conditions.inputCacheChargesMutuallyExclusive, true);
    assert.equal(price.conditions.cacheWriteIncludedInInput, false);
  }
});

test('K3 checking fails for a missing long write column, changed default or undocumented cache behavior', () => {
  for (const [source, original, changed, reason] of [
    ['kimi-global-k3', '1h writes', 'Writes', /Unexpected Kimi international price columns/],
    ['chat', 'supported (default `5m`)', 'supported (default `1h`)', /default `5m`/],
    [
      'chat',
      'the two tiers are independent',
      'the two tiers share cache entries',
      /tiers are independent/,
    ],
    [
      'cache',
      'the entry is renewed for free under the original TTL',
      'the entry does not renew',
      /renewed for free/,
    ],
    [
      'cache',
      'mutually exclusive and sum to total input tokens',
      'both charged',
      /mutually exclusive/,
    ],
    [
      'cache',
      'billed at the regular input (cache-miss) rate',
      'billed at the 5m write rate',
      /smaller than one full block/,
    ],
    [
      'cache',
      'Msh-Usage-Cache-Write-Tokens-1h',
      'Msh-Usage-Cache-Write-Tokens',
      /Msh-Usage-Cache-Write-Tokens-1h/,
    ],
    [
      'chat',
      '`kimi-k3.1-pro`, `kimi-k3.1-pro-highspeed`, and `kimi-k3`',
      '`kimi-k3.1-pro` and `kimi-k3`',
      /Cache Write is supported by/,
    ],
  ]) {
    const parsed = parseK3((id, body) => {
      if (id !== source) return body;
      const text = body.toString('utf8');
      assert.ok(text.includes(original));
      return Buffer.from(text.replace(original, changed));
    });
    for (const [id] of tariffs) assert.match(parsed.get(quoteId(id)).error, reason);
  }
});

function buildCandidate(t) {
  const directory = mkdtempSync(join(tmpdir(), 'kimi-global-k3-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const candidate = join(directory, 'candidate');
  execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', candidate]);
  const read = (name) => JSON.parse(readFileSync(join(candidate, name)));
  return { candidate, read };
}

test('Kimi international K3 shows verified rates and formulas independently of the selected China tariff', (t) => {
  const { read } = buildCandidate(t);
  const config = read('api/newapi/ratio_config.json').data.billing_expr;
  const selection = read('selection.json');
  for (const file of ['api/all.json', 'api/i18n/zh/all.json', 'api/i18n/ja/all.json']) {
    const catalog = read(file);
    for (const [id, service, usd, cny, formula, selected] of tariffs) {
      const international = catalog.moonshotai.models[id];
      const china = catalog['moonshotai-cn'].models[id];
      const view = international.pricing_view;
      assert.equal(view.summary.quoteId, quoteId(id), id);
      assert.equal(view.selectedQuoteId, null);
      assert.equal(international.cnyPrice.exported, false);
      assert.equal(international.cost.publication_expr, undefined);
      const quotes = view.groups.flatMap(({ quotes }) => quotes);
      const quote = quotes.find((quote) => quote.quoteId === quoteId(id));
      assert.ok(!quotes.some((quote) => quote.quoteId === `upstream:moonshotai:${id}:USD`));
      assert.equal(quote.endpoint, endpoint);
      assert.equal(quote.originalQuote.officialServiceTier, service);
      assert.equal(quote.sourceCurrency, 'USD');
      assert.equal(quote.selected, false);
      assert.equal(quote.syncable, false);
      assert.equal(quote.source.url, 'https://platform.kimi.ai/docs/pricing/chat');
      assert.deepEqual(quote.sourcePrice, rateShape(usd));
      assert.deepEqual(quote.cnyCost, { ...rateShape(cny), currency: 'CNY' });
      assert.equal(quote.billing_expr, formula);
      assert.deepEqual(quote.displayFeeTerms, [
        { usageKey: 'cache_write', retentionMinutes: 5 },
        { usageKey: 'cache_write_1h', retentionMinutes: 60 },
      ]);
      assert.equal(quote.originalQuote.conditions.cacheMode, 'implicit');
      assert.equal(quote.originalQuote.conditions.cacheHitRenewsTtl, true);
      assert.equal(quote.originalQuote.conditions.cacheEntryTtlLocked, true);
      assert.equal(quote.originalQuote.conditions.cacheTtlTiersIndependent, true);
      assert.equal(quote.originalQuote.conditions.cacheWriteIncludedInInput, false);
      assert.equal(quote.originalQuote.conditions.inputCacheChargesMutuallyExclusive, true);
      assert.equal(quote.originalQuote.conditions.defaultCacheTtlSeconds, 300);
      assert.deepEqual(quote.originalQuote.conditions.cacheWriteTtlSeconds, ttl);
      assert.equal(quote.originalQuote.conditions.chargeWriteOnCacheHit, false);
      assert.equal(china.pricing_view.selectedQuoteId, selection[id]);
      assert.equal(china.cost.publication_expr, selected);
      assert.equal(config[id], selected);
    }
  }
});

test('the review check recognizes all three approved display tariffs against captured official responses', async (t) => {
  const { candidate, read } = buildCandidate(t);
  const source = adapter.find(({ id }) => id === 'kimi-global-k3');
  const attemptedAt = '2026-12-07T03:19:50Z';
  const result = await checkOfficialPrices({
    baseline: candidate,
    attemptedAt,
    adapters: [source],
    getResponse: async ({ id, url }) => ({
      url,
      body: sourceBodies.get(id.replace(/^kimi-global-k3--/, '')),
      obtainedAt: '2026-12-07T03:20:00Z',
    }),
  });
  const results = result.results.filter(({ sourceId }) => sourceId === 'kimi-global-k3');
  assert.equal(results.length, tariffs.length);
  for (const [id, , usd, , formula] of tariffs) {
    const quote = results.find((quote) => quote.id === quoteId(id));
    assert.equal(quote.status, 'unchanged', quote.reason);
    assert.equal(quote.selected, false);
    assert.deepEqual(quote.observed.sourcePrice, rateShape(usd));
    const { pricing_view } = read('api/all.json').moonshotai.models[id];
    const primary = pricing_view.groups
      .flatMap((group) => group.quotes)
      .find(({ quoteId }) => quoteId === quote.id);
    assert.equal(primary.billing_expr, formula);
    assert.equal(primary.source.sha256, quote.evidence.sha256);
    assert.deepEqual(
      primary.originalQuote.source.supplemental.map(({ sha256 }) => sha256),
      Object.values(quote.evidence.supplemental).map(({ sha256 }) => sha256),
    );
  }
});
