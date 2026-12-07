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
const priceList = 'Z.AI international standard Chat pay-as-you-go';
const currency = 'USD';
const required = ['input', 'output', 'cache_read'];
const conditions = {
  region: 'International',
  cacheMode: 'implicit',
  cacheWriteIncludedInInput: true,
};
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

export const adapter = {
  id: 'zai-international-standard',
  url: 'https://docs.z.ai/guides/overview/pricing.md',
  supplemental: [
    { id: 'cache', url: 'https://docs.z.ai/guides/capabilities/cache.md' },
    { id: 'chat', url: 'https://docs.z.ai/api-reference/llm/chat-completion.md' },
  ],
  targets: models.map((modelId) => ({
    quoteId: `us-zai-${modelId}-international-standard`,
    providerId,
    endpoint,
    modelId,
    priceList,
    currency,
    group: 'standard-chat',
  })),
  parse,
};

// These documents authorize omission of cache bounds. Any changed bytes require fresh review.
const expectedSupplementalSha256 = {
  cache: 'f8a6ec50993c2767e2e07f52566613050a096094757a11e4beab3e5952620b31',
  chat: 'e7d934a503b38665232690a42a292e35ceda1f30c49eac87f22b3255ab439deb',
};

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
  for (const [id, expected] of Object.entries(expectedSupplementalSha256)) {
    if (supplemental.get(id)?.evidence?.sha256 !== expected) {
      throw Error('Z.AI supplemental evidence changed; review required');
    }
  }
  return conditions;
}

const expectedPricingShapeSha256 =
  '372f68893dad94b45c0a345c82e3721d98524415b1ce4e643a16e454a5515975';

function verifyPricingShape(body) {
  // Pure rate edits remain reviewable; pricing prose and charge-structure changes fail closed.
  const shape = markdown(body).replace(/\\?\$\d+(?:\.\d+)?/g, () => '\\$<rate>');
  if (createHash('sha256').update(shape).digest('hex') !== expectedPricingShapeSha256) {
    throw Error('Z.AI pricing text or structure changed; review required');
  }
}

function parse({ body, supplemental }) {
  const targets = adapter.targets;
  try {
    const rows = readRates(body);
    const cacheConditions = publishedCacheConditions(supplemental);
    const results = new Map(
      targets.map(({ quoteId, modelId }) => {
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
            usd(cell, /^\\\$(\d+(?:\.\d+)?)$/),
          );
          return [
            quoteId,
            {
              identity: { providerId, endpoint, modelId, priceList, currency },
              recordId: quoteId,
              sourcePrice: { input: inputRate, output: outputRate, cache_read: readRate },
              sourceUnit: 'per_million_tokens',
              required,
              conditions: cacheConditions,
            },
          ];
        } catch (error) {
          return [quoteId, { error: error.message }];
        }
      }),
    );
    if ([...results.values()].some((result) => result.error)) return results;
    verifyPricingShape(body);
    return results;
  } catch (error) {
    return new Map(targets.map(({ quoteId }) => [quoteId, { error: error.message }]));
  }
}
