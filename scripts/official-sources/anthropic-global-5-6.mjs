import {
  exactRow,
  markdown,
  requireText,
  section,
  table,
  usd,
} from '../official-source-helpers/markdown-table.mjs';

const providerId = 'anthropic';
const endpoint = 'https://api.anthropic.com/v1/messages';
const priceList = 'Claude API / Standard / global';
const currency = 'USD';
const upstreamPriceList = 'fixed upstream primary or original CNY sheet';
const conditions = {
  cacheWriteTtlSeconds: { cache_write: 300, cache_write_1h: 3600 },
  cacheHitRenewsTtl: true,
};
const columns = [
  'Model',
  'Base input tokens',
  '5m cache writes',
  '1h cache writes',
  'Cache hits and refreshes',
  'Output tokens',
];
const charges = ['input', 'cache_write', 'cache_write_1h', 'cache_read', 'output'];
const labels = {
  'claude-opus-5-6': 'Claude Opus 5.6',
  'claude-sonnet-5-6': 'Claude Sonnet 5.6',
};
const modelPages = {
  'claude-opus-5-6': 'opus-5-6',
  'claude-sonnet-5-6': 'sonnet-5-6',
};

export const adapter = {
  id: 'anthropic-global-5-6',
  url: 'https://platform.claude.com/docs/en/about-claude/pricing.md',
  supplemental: [
    { id: 'opus-5-6', url: 'https://platform.claude.com/docs/en/models/opus-5-6/overview.md' },
    { id: 'sonnet-5-6', url: 'https://platform.claude.com/docs/en/models/sonnet-5-6/overview.md' },
  ],
  targets: Object.keys(labels).map((modelId) => ({
    quoteId: 'upstream:anthropic:' + modelId + ':USD',
    providerId,
    endpoint,
    modelId,
    priceList,
    currency,
    baselineIdentity: { endpoint: null, priceList: upstreamPriceList },
    baselineConditions: conditions,
    group: 'global-standard-5-6',
  })),
  parse({ body, supplemental }) {
    const backtick = String.fromCharCode(96);
    for (const modelId of Object.keys(labels)) {
      const page = markdown(supplemental.get(modelPages[modelId]).body);
      requireText(page, 'Model ID: ' + backtick + modelId + backtick);
    }
    const text = markdown(body);
    requireText(text, 'All prices are in USD.');
    requireText(text, 'Global routing (the default) uses standard pricing.');
    const standard = section(text, '## Model pricing');
    requireText(standard, '**MTok:** Million tokens.');
    requireText(standard, 'Writing a prompt prefix to the 5-minute prompt cache.');
    requireText(standard, 'Writing a prompt prefix to the 1-hour prompt cache.');
    requireText(standard, 'Reading a prompt prefix from the prompt cache, which also refreshes it.');
    const rows = table(standard, columns);
    return new Map(
      adapter.targets.map(({ quoteId, modelId }) => {
        const row = exactRow(rows, ([name]) => name === labels[modelId], labels[modelId], columns.length);
        const sourcePrice = Object.fromEntries(
          charges.map((key, index) => [
            key,
            usd(row[index + 1], /^\$(\d+(?:\.\d+)?) \/ MTok(?:<sup>[1-3]<\/sup>)?$/),
          ]),
        );
        return [
          quoteId,
          {
            identity: { providerId, endpoint, modelId, priceList, currency },
            recordId: 'us-anthropic-' + modelId + '-standard',
            sourcePrice,
            sourceUnit: 'per_million_tokens',
            required: [...charges],
            conditions,
          },
        ];
      }),
    );
  },
};
