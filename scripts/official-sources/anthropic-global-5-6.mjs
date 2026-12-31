import {
  exactRow,
  markdown,
  modelMarkdown,
  requireText,
  section,
  table,
  usd,
} from '../official-source-helpers/markdown-table.mjs';

const providerId = 'anthropic';
const endpoint = 'https://api.anthropic.com/v1/messages';
const priceList = 'Claude API / Standard / global';
const currency = 'USD';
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

function standardPrices(rows) {
  const prices = new Map();
  for (const [modelId, label] of Object.entries(labels)) {
    const row = exactRow(rows, ([name]) => name === label, label, columns.length);
    const amounts = charges.map((key, index) => [
      key,
      usd(row[index + 1], /^\$(\d+(?:\.\d+)?) \/ MTok(?:<sup>[1-3]<\/sup>)?$/),
    ]);
    prices.set(modelId, Object.fromEntries(amounts));
  }
  return prices;
}

export const adapter = Object.keys(labels).map((modelId) => {
  const pageId = modelPages[modelId];
  const quoteId = 'us-anthropic-' + modelId + '-standard';
  const target = {
    quoteId,
    providerId,
    endpoint,
    modelId,
    priceList,
    currency,
    group: 'global-standard',
  };

  return {
    id: 'anthropic-global-5-6-' + pageId,
    url: 'https://platform.claude.com/docs/en/about-claude/pricing.md',
    supplemental: [
      {
        id: pageId,
        url: 'https://platform.claude.com/docs/en/models/' + pageId + '/overview.md',
        scope: 'quote',
      },
    ],
    targets: [target],
    parse({ body, supplemental }) {
      const text = markdown(body);
      requireText(text, 'All prices are in USD.');
      requireText(text, 'Global routing (the default) uses standard pricing.');
      const standard = section(text, '## Model pricing');
      requireText(standard, '**MTok:** Million tokens.');
      requireText(standard, 'Writing a prompt prefix to the 5-minute prompt cache.');
      requireText(standard, 'Writing a prompt prefix to the 1-hour prompt cache.');
      requireText(
        standard,
        'Reading a prompt prefix from the prompt cache, which also refreshes it.',
      );
      const sourcePrice = standardPrices(table(standard, columns)).get(modelId);
      try {
        const page = modelMarkdown(supplemental, pageId);
        requireText(page, 'Model ID: `' + modelId + '`');
      } catch (error) {
        return new Map([[quoteId, { error: error.message, scope: 'quote' }]]);
      }
      return new Map([
        [
          quoteId,
          {
            identity: { providerId, endpoint, modelId, priceList, currency },
            recordId: quoteId,
            sourcePrice,
            sourceUnit: 'per_million_tokens',
            required: [...charges],
            conditions,
          },
        ],
      ]);
    },
  };
});
