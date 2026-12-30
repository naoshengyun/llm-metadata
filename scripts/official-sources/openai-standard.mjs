import {
  exactRow,
  markdown,
  requireText,
  section,
  table,
  usd,
} from '../official-source-helpers/markdown-table.mjs';

const models = [
  'gpt-6.1-terra',
  'gpt-6.1-sol',
  'gpt-6-astra',
  'gpt-6-sol',
  'gpt-6-luna',
  'gpt-5.6-sol',
  'gpt-5.6-terra',
  'gpt-5.6-luna',
];
const measuredImageCache = new Set(['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare']);
const images = [
  ...measuredImageCache,
  'gpt-image-2.5-sunburst',
  'gpt-image-2.5-flare',
  'gpt-image-2',
];
const charges = ['input', 'output', 'cache_read', 'cache_write', 'cache_write_12h'];
const columns = [
  'Model',
  ...['Short', 'Long'].flatMap((context) =>
    ['input', 'output', 'cached input', '30m write', '12h write'].map(
      (fee) => context + ' context ' + fee,
    ),
  ),
];
const imageColumns = ['Model', 'Modality', 'Input', 'Output', 'Cached input'];
const imageHeading = '\nImages\n';
const imageCacheScope =
  'Cached input rates for GPT Image 2 and GPT-Image-2.5 only apply to images generated with the Responses API.';
const textConditions = {
  cacheWriteTtlSeconds: { cache_write: 1800, cache_write_12h: 43200 },
  longCacheWriteEndpoint: 'Responses API',
  cacheWritesReplaceUncachedInput: true,
  reasoningBilledAsOutput: true,
};
const imageConditions = {
  pricedRoutes: ['/v1/images/generations', '/v1/images/edits'],
  cachedRatesApply: false,
  outputModality: 'raster',
  tokensPerPartialImage: 100,
};

function target(modelId, image) {
  return {
    quoteId: 'us-openai-' + modelId + (image ? '-direct-images-standard' : '-standard'),
    providerId: 'openai',
    endpoint: image ? 'https://api.openai.com/v1/images' : 'https://api.openai.com/v1',
    modelId,
    priceList: image
      ? 'OpenAI direct Images API / Standard / raster'
      : 'OpenAI API / Standard / global',
    currency: 'USD',
    ...(!measuredImageCache.has(modelId) && { baselineIdentity: { endpoint: null } }),
    group: image ? 'direct-images' : 'flagship-standard',
    baselineConditions: image ? directConditions(modelId) : textConditions,
  };
}

export const adapter = {
  id: 'openai-standard',
  url: 'https://developers.openai.com/api/docs/pricing.md',
  supplemental: [
    { id: 'currency', url: 'https://developers.openai.com/api/docs/guides/chatgpt-api-credits.md' },
    { id: 'cache', url: 'https://developers.openai.com/api/docs/guides/prompt-caching.md' },
    { id: 'images', url: 'https://developers.openai.com/api/docs/guides/image-generation.md' },
  ],
  targets: [
    ...models.map((modelId) => target(modelId, false)),
    ...images.map((modelId) => target(modelId, true)),
  ],
  parse,
};

function flagship(text, cacheGuide) {
  requireText(cacheGuide, 'or `"12h"` in the Responses API');
  requireText(cacheGuide, 'These counts do not overlap and sum to `cache_write_tokens`.');
  requireText(cacheGuide, 'counts billed reads and excludes tokens charged as writes');
  requireText(text, 'Prices per 1M tokens.');
  const context = [
    ...text.matchAll(
      /^Short context: ≤([1-9]\d*)K input tokens\. Long context: >\1K input tokens\.$/gm,
    ),
  ];
  if (context.length !== 1) throw Error('Missing or inconsistent OpenAI context threshold');
  const size = Number(context[0][1]) * 1000;
  const rows = table(section(text, '### Standard pricing data'), columns);
  return (modelId) => {
    const row = exactRow(rows, ([name]) => name === modelId, modelId, columns.length);
    const [low, high] = [row.slice(1, 6), row.slice(6)].map((prices) =>
      Object.fromEntries(charges.map((key, index) => [key, usd(prices[index])])),
    );
    const conditions = { ...textConditions };
    // Naoshengyun quotes the official undiscounted price. While the page still advertises a
    // promotion for this row (e.g. "GPT-5.6 Sol’s promotional pricing is available until ..."),
    // its Standard figures are the promotion and the list price is not published.
    const label = modelId
      .replace(/^gpt-/, 'GPT-')
      .replace(/-(sol|astra)$/, (_, tier) => ' ' + tier[0].toUpperCase() + tier.slice(1));
    if (text.includes(label + '’s promotional pricing'))
      throw Object.assign(
        Error('Standard price is an advertised promotion, not the list price: ' + modelId),
        { scope: 'quote' },
      );
    return {
      conditions,
      sourcePrice: { ...low, tiers: [{ tier: { type: 'input', size }, ...high }] },
      required: [...charges, ...charges.map((key) => 'tiers.0.' + key)],
    };
  };
}

function directConditions(modelId) {
  return measuredImageCache.has(modelId)
    ? { ...imageConditions, cachedRatesApply: 'measured-by-modality-only' }
    : imageConditions;
}

const imageFeeFields = {
  'text input': 'input',
  'cached text input': 'cache_read',
  'image input': 'input_image',
  'cached image input': 'cache_read_image',
  'image output': 'output',
};

function reviewedImageCacheScope(pricing, standard, guide) {
  // The two sources restrict 2/2.5 and leave direct 2.6 eligibility unspecified.
  // A new restriction or an explicit grant must be reviewed, even if the old note survives.
  const notes = standard
    .split('\n')
    .filter((line) => !line.startsWith('|'))
    .join(' ')
    .replace(
      /\[Learn more\]\(https:\/\/developers\.openai\.com\/api\/docs\/guides\/image-generation(?:\.md)?#cached-input-pricing\)\./,
      '',
    )
    .trim();
  const heading = '### Cached input pricing';
  const scope = section(guide, heading);
  const reviewedScope =
    "For GPT-Image-2 and GPT-Image-2.5, cached input pricing applies only to the image generation tool in the Responses API. It doesn't apply to direct Images API requests, including `/v1/images/edits`. " +
    "Cached image generation inputs are reflected in billing, but their cached token counts aren't included in the Responses API output. The response's `usage` can't verify these cache hits.";
  const mentionsCache = (line) => /cach(?:e|ing)/i.test(line);
  const mentionsModel = (line) => /gpt[- ]image[- ]2\.6|\b(?:sunburst|flare)\b/i.test(line);
  const outside = guide.replace(heading + scope, '').split('\n');
  if (
    notes !== imageCacheScope ||
    scope.replace(/\s+/g, ' ').trim() !== reviewedScope ||
    pricing.split('\n').some((line) => mentionsCache(line) && mentionsModel(line)) ||
    outside.some(
      (line) =>
        mentionsCache(line) &&
        (mentionsModel(line) ||
          !line.startsWith('Both GPT-Image-2.5 models use the same token rates:')),
    )
  )
    throw Error('OpenAI direct Images cache scope requires review');
  return 'measured-by-modality-only';
}

function directImages(text, imageGuide) {
  requireText(imageGuide, "It doesn't apply to direct Images API requests");
  requireText(imageGuide, 'https://api.openai.com/v1/images/generations');
  requireText(imageGuide, 'https://api.openai.com/v1/images/edits');
  const partial =
    /each partial image will incur an additional ([1-9]\d*) image output tokens\./.exec(imageGuide);
  if (!partial) throw Error('Missing OpenAI partial image charging condition');
  const blocks = text.split(imageHeading);
  if (blocks.length !== 2) throw Error('Missing or ambiguous OpenAI Images pricing section');
  const match =
    /^\s*Speed\s+Standard\s+### Grouped Pricing Table data\s*\n([\s\S]+?)\n\s*Batch\b/.exec(
      blocks[1],
    );
  if (!match) throw Error('Missing OpenAI Standard Images price table');
  requireText(match[1], imageCacheScope);
  const rows = table(match[1], imageColumns);
  return (modelId) => {
    const row = (modality) =>
      exactRow(
        rows,
        ([id, kind]) => id === modelId && kind === modality,
        modelId + ' ' + modality,
        imageColumns.length,
      );
    const [, , input, textOutput, cachedText] = row('Text');
    const [, , imageInput, output, cachedImage] = row('Image');
    if (textOutput !== '-') throw Error('Unexpected output modality for ' + modelId);
    const measured = measuredImageCache.has(modelId);
    const cachedRatesApply = measured ? reviewedImageCacheScope(text, match[1], imageGuide) : false;
    if (measured && Number(partial[1]) !== imageConditions.tokensPerPartialImage)
      throw Error('OpenAI partial image fee requires review');
    const sourcePrice = measured
      ? {
          input: usd(input),
          cache_read: usd(cachedText),
          input_image: usd(imageInput),
          cache_read_image: usd(cachedImage),
          output: usd(output),
        }
      : { input: usd(input), input_image: usd(imageInput), output: usd(output) };
    return {
      sourcePrice,
      required: Object.keys(sourcePrice),
      ...(measured && { feeFields: imageFeeFields }),
      conditions: {
        ...imageConditions,
        cachedRatesApply,
        tokensPerPartialImage: Number(partial[1]),
      },
    };
  };
}

function parse({ body, supplemental }) {
  const creditDocs = markdown(supplemental.get('currency').body);
  requireText(creditDocs, 'Monthly API credits (USD)');
  requireText(
    creditDocs,
    'These benefits cover paid API Platform usage billed to the linked organization',
  );
  const text = markdown(body);
  const results = new Map();
  for (const [group, read, id] of [
    ['flagship-standard', flagship, 'cache'],
    ['direct-images', directImages, 'images'],
  ]) {
    const targets = adapter.targets.filter((item) => item.group === group);
    try {
      const row = read(text, markdown(supplemental.get(id).body));
      for (const { quoteId, providerId, endpoint, modelId, priceList, currency } of targets) {
        try {
          results.set(quoteId, {
            identity: { providerId, endpoint, modelId, priceList, currency },
            sourceUnit: 'per_million_tokens',
            ...row(modelId),
          });
        } catch (error) {
          results.set(quoteId, { error: error.message, scope: error.scope });
        }
      }
    } catch (error) {
      for (const { quoteId } of targets) results.set(quoteId, { error: error.message });
    }
  }
  return results;
}
