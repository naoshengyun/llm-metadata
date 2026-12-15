import ts from 'typescript-compiler-api';
import {
  array,
  componentProps,
  mintlifyTables,
  properties,
  string,
} from '../official-source-helpers/mintlify-tables.mjs';
import {
  exactRow,
  markdown,
  requireText,
  usd,
} from '../official-source-helpers/markdown-table.mjs';

const providerId = 'moonshotai';
const endpoint = 'https://api.moonshot.ai/v1';
const standardPriceList = 'Kimi international standard synchronous pay-as-you-go';
const highspeedPriceList = 'Kimi international Highspeed synchronous pay-as-you-go';
const currency = 'USD';
const url = 'https://platform.kimi.ai/docs/pricing/chat';
const balance = { id: 'currency', url: 'https://platform.kimi.ai/docs/api/balance.md' };
const k2Models = ['kimi-k2.6', 'kimi-k2.7-code', 'kimi-k2.7-code-highspeed'];
const k3Models = ['kimi-k3', 'kimi-k3.1-pro', 'kimi-k3.1-pro-highspeed'];
const cacheHit =
  "Cached input is billed at this rate; each hit automatically refreshes the cache entry's TTL (time-to-live).";
const shortWrite =
  'Writing a prompt prefix into the context cache with a 5-minute TTL (time-to-live); this is the default tier when no TTL is specified.';
const longWrite = 'Writing a prompt prefix into the context cache with a 1-hour TTL.';
const renewal = { cacheHitRenewsTtl: true };

const k2 = {
  id: 'kimi-global',
  url,
  supplemental: [balance],
  targets: k2Models.map((modelId) => ({
    quoteId: 'upstream:moonshotai:' + modelId + ':USD',
    providerId,
    endpoint,
    modelId,
    priceList: standardPriceList,
    currency,
    group: 'k2',
    baselineIdentity: { priceList: 'fixed upstream primary or original CNY sheet' },
    baselineConditions: renewal,
  })),
  parse(response) {
    return parseGroup(response, 'k2', k2.targets);
  },
};

const k3 = {
  id: 'kimi-global-k3',
  url,
  supplemental: [
    balance,
    { id: 'cache', url: 'https://platform.kimi.ai/docs/guide/context-caching.md' },
    { id: 'chat', url: 'https://platform.kimi.ai/docs/api/chat.md' },
  ],
  targets: k3Models.map((modelId) => ({
    quoteId: `usd-moonshot-${modelId}-online`,
    providerId,
    endpoint,
    modelId,
    priceList: modelId === 'kimi-k3.1-pro-highspeed' ? highspeedPriceList : standardPriceList,
    currency,
    group: 'k3',
  })),
  parse(response) {
    return parseGroup(response, 'k3', k3.targets);
  },
};

export const adapter = [k2, k3];

function cacheConditions(supplemental) {
  const cache = markdown(supplemental.get('cache').body);
  const chat = markdown(supplemental.get('chat').body);
  requireText(cache, 'Cache Write is billed as a separate item');
  requireText(cache, "A cache entry's TTL is locked at first write and cannot be changed later");
  requireText(cache, 'the entry is renewed for free under the original TTL');
  requireText(
    cache,
    'cache reads, cache writes, and the uncached remainder are mutually exclusive and sum to total input tokens',
  );
  requireText(
    cache,
    'A portion smaller than one full block cannot be written to cache; it counts as a cache miss and is billed at the regular input (cache-miss) rate.',
  );
  requireText(cache, '`Msh-Usage-Cache-Write-Tokens-5m`');
  requireText(cache, '`Msh-Usage-Cache-Write-Tokens-1h`');
  requireText(
    chat,
    'Cache Write is supported by `kimi-k3.1-pro`, `kimi-k3.1-pro-highspeed`, and `kimi-k3`',
  );
  requireText(
    chat,
    'Only `implicit` is supported: automatically writes the request prefix to the cache',
  );
  requireText(
    chat,
    'Only `5m` and `1h` are supported (default `5m`); the two tiers are independent',
  );
  return {
    region: 'International',
    cacheMode: 'implicit',
    cacheEntryTtlLocked: true,
    cacheTtlTiersIndependent: true,
    cacheWriteIncludedInInput: false,
    inputCacheChargesMutuallyExclusive: true,
    cacheWriteWholeBlocksOnly: true,
  };
}

function chargeTable(sectionTables, paragraphs, group) {
  const tables = sectionTables.get(group + '-series-models');
  if (tables?.length !== 1) throw Error('Expected one Kimi international table for ' + group);
  const component = componentProps(tables[0], 'DocTable');
  const charges = ['input', 'output', 'cache_read'];
  const isLong = group === 'k3';
  const expected = [
    ['Model', ''],
    ['Input', ''],
    ['Output', ''],
    ['Cached Input', cacheHit],
  ];
  const conditions = { ...renewal };
  if (isLong) {
    expected.push(['5m writes', shortWrite], ['1h writes', longWrite]);
    charges.push('cache_write', 'cache_write_1h');
    const text = paragraphs.join('\n');
    requireText(text, 'with a default TTL (time-to-live) of 5m.');
    requireText(
      text,
      'cached input is billed at the cache-hit price only, with no additional cache write charge.',
    );
    Object.assign(conditions, {
      cacheWriteTtlSeconds: { cache_write: 300, cache_write_1h: 3600 },
      defaultCacheTtlSeconds: 300,
      chargeWriteOnCacheHit: false,
    });
  }
  const groups = array(component.get('groups')).map((group) => {
    const props = properties(group);
    return [string(props.get('title')), props.get('span')?.getText()];
  });
  const columns = array(component.get('columns')).map((column) => {
    const name = properties(column).get('title');
    if (!ts.isCallExpression(name)) return [string(name), ''];
    const tooltip = componentProps(name, 'Tooltip');
    return [string(tooltip.get('children')), string(tooltip.get('tip'))];
  });
  if (
    JSON.stringify(groups) !==
      JSON.stringify([
        ['Base tokens', '2'],
        ['Prompt caching', isLong ? '3' : '1'],
      ]) ||
    JSON.stringify(columns) !== JSON.stringify(expected)
  ) {
    throw Error('Unexpected Kimi international price columns or conditions');
  }
  const rows = array(component.get('rows')).map((row) => {
    const [id, ...amounts] = array(row);
    const name = ts.isCallExpression(id) ? componentProps(id, '_components.a').get('children') : id;
    return [string(name), ...amounts];
  });
  return { charges, conditions, rows };
}

function parseGroup({ body, supplemental }, group, targets) {
  const balance = markdown(supplemental.get('currency').body);
  requireText(balance, 'https://api.moonshot.ai/v1/users/me/balance');
  requireText(balance, 'The available balance (unit: USD)');
  const { sectionTables, paragraphs } = mintlifyTables(body);
  requireText(paragraphs.join('\n'), '1 MTok = 1,000,000 tokens.');
  const results = new Map();
  try {
    const { charges, conditions, rows } = chargeTable(sectionTables, paragraphs, group);
    if (group === 'k3') Object.assign(conditions, cacheConditions(supplemental));
    for (const { quoteId, modelId, priceList } of targets) {
      const [, ...amounts] = exactRow(rows, ([id]) => id === modelId, modelId, charges.length + 1);
      results.set(quoteId, {
        identity: { providerId, endpoint, modelId, priceList, currency },
        recordId: group === 'k3' ? quoteId : `usd-moonshot-${modelId}-standard`,
        sourcePrice: Object.fromEntries(
          charges.map((key, index) => [
            key,
            usd(string(amounts[index]), /^\$(\d+(?:\.\d+)?) \/ MTok$/),
          ]),
        ),
        sourceUnit: 'per_million_tokens',
        required: charges,
        conditions,
      });
    }
  } catch (error) {
    for (const { quoteId } of targets) results.set(quoteId, { error: error.message });
  }
  return results;
}
