import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  exactRow,
  markdown,
  requireText,
  usd,
} from '../official-source-helpers/markdown-table.mjs';
import { readRates } from './zai-international.mjs';

const providerId = 'zai';
const endpoint = 'https://api.z.ai/api/paas/v4';
export const ZAI_STANDARD_PRICE_LIST = 'Z.AI international standard Chat pay-as-you-go';
export const ZAI_STANDARD_PRICING_URL = 'https://docs.z.ai/guides/overview/pricing.md';
export const ZAI_STANDARD_SUPPLEMENTAL = [
  {
    id: 'cache',
    url: 'https://docs.z.ai/guides/capabilities/cache.md',
    sha256: 'f8a6ec50993c2767e2e07f52566613050a096094757a11e4beab3e5952620b31',
  },
  {
    id: 'chat',
    url: 'https://docs.z.ai/api-reference/llm/chat-completion.md',
    sha256: 'e7d934a503b38665232690a42a292e35ceda1f30c49eac87f22b3255ab439deb',
  },
];
const currency = 'USD';
const required = ['input', 'output', 'cache_read'];
export const ZAI_STANDARD_CONDITIONS = Object.freeze({
  region: 'International',
  cacheMode: 'implicit',
  cacheWriteIncludedInInput: true,
});
const models = [
  'glm-4.5-air',
  'glm-4.5v',
  'glm-4.6v',
  'glm-4.7',
  'glm-4.7-flashx',
  'glm-5',
  'glm-5.1',
  'glm-5.2',
  'glm-5.3',
  'glm-5.3-flash',
  'glm-5.3-flashx',
  'glm-5.4',
];

const quoteIdFor = (modelId) => `us-zai-${modelId}-international-standard`;
const displayOnlyQuoteIds = new Set(models.map(quoteIdFor));
export const isZaiStandardDisplayOnlyQuote = (quoteId) => displayOnlyQuoteIds.has(quoteId);
export const isZaiStandardQuote = (provider, modelId, quoteId) =>
  provider === providerId && models.includes(modelId) && quoteId === quoteIdFor(modelId);

const standardEndpoint = new URL(endpoint);
const standardDocument = new URL(ZAI_STANDARD_PRICING_URL);
const priceListKey = (label) => label.trim().replace(/\s+/g, ' ').toLowerCase();
const standardPriceListKey = priceListKey(ZAI_STANDARD_PRICE_LIST);

function publicUrl(value) {
  try {
    const url = new URL(value);
    return !url.username && !url.password ? url : undefined;
  } catch {
    return undefined;
  }
}

function normalizedPath(url) {
  return url.pathname.replace(/%[\da-f]{2}/gi, (escape) => {
    const char = String.fromCharCode(Number.parseInt(escape.slice(1), 16));
    return /^[a-z0-9._~-]$/i.test(char) ? char : escape;
  }).replace(/\/+$/, '');
}

function isStandardPricingDocument(value) {
  const url = publicUrl(value);
  if (url?.origin !== standardDocument.origin) return false;
  const path = normalizedPath(url);
  return path === standardDocument.pathname || path + '.md' === standardDocument.pathname;
}

export function isZaiStandardDisplayOnlyIdentity(identity, source = identity?.source) {
  if (identity?.providerId !== providerId || !models.includes(identity.modelId)) return false;
  const api = publicUrl(identity.endpoint);
  if (api?.origin !== standardEndpoint.origin || api.search ||
      normalizedPath(api) !== standardEndpoint.pathname) return false;

  // HTML and Markdown are the same official price table. Query, fragment and response
  // history identify a representation or receipt, not a separate tariff.
  return (
    (typeof identity.priceList === 'string' && priceListKey(identity.priceList) === standardPriceListKey) ||
    isStandardPricingDocument(source?.url)
  );
}

export const adapter = {
  id: 'zai-international-standard',
  url: ZAI_STANDARD_PRICING_URL,
  supplemental: ZAI_STANDARD_SUPPLEMENTAL.map(({ id, url }) => ({ id, url })),
  targets: models.map((modelId) => ({
    quoteId: quoteIdFor(modelId),
    providerId,
    endpoint,
    modelId,
    priceList: ZAI_STANDARD_PRICE_LIST,
    currency,
    group: 'standard-chat',
  })),
  parse,
};

// Reuse the scheduled adapter's exact same structural and supplemental checks
// for a live manual review and for the response files archived by Actions.
export function verifyZaiResponseSet(pricing, supplemental) {
  const sources = [
    { url: adapter.url, response: pricing },
    ...adapter.supplemental.map(({ id, url }) => ({ url, response: supplemental.get(id) })),
  ];
  const receipt = sources.map(({ url, response }) => {
    const { evidence, body } = response;
    assert.equal(evidence.finalUrl, url);
    assert.equal(evidence.status, 200);
    assert.equal(evidence.sha256, createHash('sha256').update(body).digest('hex'));
    assert.ok(Number.isFinite(Date.parse(evidence.obtainedAt)), 'Invalid Z.AI response time');
    return { url, sha256: evidence.sha256, checkedAt: evidence.obtainedAt.slice(0, 10) };
  });
  const results = adapter.parse({ body: pricing.body, supplemental });
  for (const [quoteId, result] of results)
    assert.ok(!result.error, quoteId + ': ' + result.error);
  const [primary, ...support] = receipt;
  return { ...primary, supplemental: support };
}

function publishedCacheConditions(supplemental) {
  const cache = markdown(supplemental.get('cache').body);
  const chat = markdown(supplemental.get('chat').body);
  requireText(cache, 'Automatic Cache Recognition');
  requireText(cache, 'Implicit caching');
  requireText(cache, 'New content tokens: Billed at standard prices');
  requireText(cache, 'Cache hit tokens: Billed at discounted prices');
  requireText(cache, 'Output tokens: Billed at standard prices');
  requireText(cache, 'Total input tokens: 2000');
  requireText(cache, 'Cache hit tokens: 1200');
  requireText(cache, 'New content tokens: 800');
  requireText(chat, 'prompt_tokens:');
  requireText(chat, 'completion_tokens:');
  requireText(chat, 'cached_tokens:');
  requireText(chat, 'Number of tokens served from cache');
  if (/\bTTL\b|\bminimum\b|fixed (?:cache )?(?:lifetime|expiry|expiration)/i.test(cache)) {
    throw Error('Z.AI published a cache threshold or TTL that requires review');
  }
  for (const { id, sha256 } of ZAI_STANDARD_SUPPLEMENTAL) {
    if (supplemental.get(id)?.evidence?.sha256 !== sha256) {
      throw Error('Z.AI supplemental evidence changed; review required');
    }
  }
  return ZAI_STANDARD_CONDITIONS;
}

export const ZAI_CURRENT_PRICING_SHAPE =
  'f725e24513f2d4e34f402833564ce9b1c4f07153af219fd499723e5280f7e41b';
export const ZAI_INITIAL_PRICING_SHA256 =
  '47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f';
export const ZAI_INITIAL_PRICING_SHAPE =
  'f725e24513f2d4e34f402833564ce9b1c4f07153af219fd499723e5280f7e41b';
const usdCell = /^\\\$(\d+(?:\.\d+)?)$/;

export function zaiPricingShapeSha256(body) {
  // Only the three approved rate cells can change without separate review.
  const shape = markdown(body)
    .split('\n')
    .map((line) => {
      const columns = line.split(' | ');
      if (!models.includes(columns[0].replace(/^(?:> )?\| /, '').toLowerCase())) return line;
      for (const column of [1, 2, 4]) {
        columns[column] = columns[column]?.replace(usdCell, '\\$<rate>');
      }
      return columns.join(' | ');
    })
    .join('\n');
  return createHash('sha256').update(shape).digest('hex');
}

export function readZaiStandardPrices(body, reviewedShape = ZAI_CURRENT_PRICING_SHAPE) {
  const rows = readRates(body);
  const results = new Map(
    adapter.targets.map(({ quoteId, modelId }) => {
      try {
        const [, input, read, storage, output] = exactRow(
          rows,
          ([name]) => name.toLowerCase() === modelId,
          modelId,
          5,
        );
        if (storage !== 'Limited-time Free') {
          throw Error('Z.AI cache storage is no longer limited-time free for ' + modelId);
        }
        const [inputRate, readRate, outputRate] = [input, read, output].map((cell) =>
          usd(cell, usdCell),
        );
        if (![inputRate, readRate, outputRate].every((rate) => Number.isFinite(rate) && rate > 0)) {
          throw Error('Z.AI standard Chat rates must be positive; review required for ' + modelId);
        }
        return [
          quoteId,
          { sourcePrice: { input: inputRate, output: outputRate, cache_read: readRate } },
        ];
      } catch (error) {
        return [quoteId, { error: error.message }];
      }
    }),
  );
  try {
    if (zaiPricingShapeSha256(body) !== reviewedShape)
      throw Error('Z.AI pricing text or structure changed; review required');
  } catch (error) {
    for (const [quoteId, result] of results) {
      if (!result.error) results.set(quoteId, { error: error.message });
    }
  }
  return results;
}

function parse({ body, supplemental }) {
  try {
    const cacheConditions = publishedCacheConditions(supplemental);
    const rates = readZaiStandardPrices(body);
    // A shared table must be reviewable as a whole before any of its changes can enter a proposal.
    const invalid = [...rates].find(([, rate]) => rate.error);
    return new Map(
      adapter.targets.map(({ quoteId, modelId, priceList }) => {
        const rate = rates.get(quoteId);
        if (rate.error) return [quoteId, rate];
        if (invalid)
          return [
            quoteId,
            { error: 'Z.AI shared pricing response requires review: ' + invalid[1].error },
          ];
        return [
          quoteId,
          {
            ...rate,
            identity: { providerId, endpoint, modelId, priceList, currency },
            recordId: quoteId,
            sourceUnit: 'per_million_tokens',
            required,
            conditions: cacheConditions,
          },
        ];
      }),
    );
  } catch (error) {
    return new Map(adapter.targets.map(({ quoteId }) => [quoteId, { error: error.message }]));
  }
}
