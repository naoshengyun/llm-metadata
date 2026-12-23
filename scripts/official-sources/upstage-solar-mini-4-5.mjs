import { markdown, requireText } from '../official-source-helpers/markdown-table.mjs';

const quoteId = 'us-upstage-solar-mini-4-5-standard';
const identity = {
  providerId: 'upstage',
  endpoint: 'https://api.upstage.ai/v1/solar',
  modelId: 'solar-mini-4-5',
  priceList: 'Upstage Solar API / standard list price',
  currency: 'USD',
};

export const adapter = {
  id: 'upstage-solar-mini-4-5',
  url: 'https://console.upstage.ai/docs/models/solar-mini-4-5',
  targets: [{ quoteId, ...identity, group: identity.modelId }],
  parse({ body }) {
    const html = markdown(body);
    requireText(html, 'Alias: <!-- -->solar-mini-4-5</div>');
    const listPrices = [...html.matchAll(
      /List price<\/div><div[^>]*><div>\$(\d+(?:\.\d+)?) input \/ \$(\d+(?:\.\d+)?) output \/ \$(\d+(?:\.\d+)?) cached per 1M tokens\./g,
    )];
    if (listPrices.length !== 1) throw Error('Expected one complete Solar Mini 4.5 USD list price');
    const [, input, output, cacheRead] = listPrices[0];
    const sourcePrice = { input: Number(input), cache_read: Number(cacheRead), output: Number(output) };
    if (!Object.values(sourcePrice).every((price) => Number.isFinite(price) && price > 0))
      throw Error('Invalid Solar Mini 4.5 USD list price');
    return new Map([[quoteId, {
      identity,
      recordId: quoteId,
      sourcePrice,
      required: Object.keys(sourcePrice),
      conditions: {},
      sourceUnit: 'per_million_tokens',
    }]]);
  },
};
