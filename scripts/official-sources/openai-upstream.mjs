import {
  longContextGroup,
  standardModel,
  standardTables,
} from '../official-source-helpers/openai-context.mjs';
import {
  exactRow,
  markdown,
  modelMarkdown,
  quotePageError,
  requireText,
  section,
  table,
  usd,
} from '../official-source-helpers/markdown-table.mjs';

const providerId = 'openai';
const endpoint = 'https://api.openai.com/v1';
const priceList = 'OpenAI API / Standard / global';
const currency = 'USD';
// Table membership is independent of whether the selected quote came from upstream.
const longContextModels = new Set([
  'gpt-5.4',
  'gpt-5.4-pro',
  'gpt-5.5',
  'gpt-5.5-pro',
  'gpt-5.6',
  'gpt-6.2-astra',
  'gpt-6.2-sol',
  'gpt-6.3-astra',
]);
const shortContextModels = new Set([
  'gpt-4.1',
  'gpt-4.1-mini',
  'gpt-4o',
  'gpt-4o-mini',
  'gpt-5',
  'gpt-5-mini',
  'gpt-5-nano',
  'gpt-5-pro',
  'gpt-5.1',
  'gpt-5.2',
  'gpt-5.2-pro',
  'gpt-5.4-mini',
  'gpt-5.4-nano',
  'o3',
  'o3-pro',
]);
const healthcareModels = new Set([
  'gpt-6-luna-healthcare',
  'gpt-6.1-terra-healthcare',
  'gpt-6.3-astra-healthcare',
]);
const snapshots = ['gpt-4o-2024-05-13', 'gpt-4o-2024-08-06', 'gpt-4o-2024-11-20'];
const models = [
  ...longContextModels,
  ...shortContextModels,
  ...healthcareModels,
  'chatgpt-image-latest',
  'gpt-3.5-turbo',
  'gpt-4',
  'gpt-4-turbo',
  'gpt-4.1-nano',
  ...snapshots,
  'gpt-5.3-codex',
  'gpt-5.3-codex-spark',
  'gpt-daybreak-blue-latest',
  'gpt-daybreak-red-latest',
  'gpt-image-1.5',
  'gpt-realtime-2.1',
  'o1',
  'o1-pro',
  'o3-mini',
  'o4-mini',
  'text-embedding-3-large',
  'text-embedding-3-small',
  'text-embedding-ada-002',
];
const docs = [
  'gpt-3.5-turbo',
  'gpt-4',
  'gpt-4-turbo',
  'gpt-4.1-nano',
  'gpt-4o',
  'gpt-5.6',
  'o1',
  'o1-pro',
  'o3-mini',
  'o4-mini',
  'gpt-image-1.5',
  'chatgpt-image-latest',
];
const historicalModels = new Set([
  'gpt-3.5-turbo',
  'gpt-4',
  'gpt-4-turbo',
  'gpt-4.1-nano',
  'o1',
  'o1-pro',
  'o3-mini',
  'o4-mini',
]);
const supportId = (id) => id.replaceAll('.', '-');
const modelDocUrl = (name) => 'https://developers.openai.com/api/docs/models/' + name + '.md';
const textCharges = ['input', 'output', 'cache_read'];
const chargeKeys = [...textCharges, 'cache_write', 'cache_write_12h'];
const shortHeaders = ['Model', 'Input', 'Output', 'Cached input'];
const specializedHeaders = [
  'Category',
  'Model',
  'Input',
  'Output',
  'Cached input',
  '30m write',
  '12h write',
];
const mediaKeys = {
  Input: 'input_image',
  Output: 'output_image',
  'Cached input': 'cache_read_image',
};

const reviewedStandardModels = new Set([
  'gpt-5.6',
  'gpt-6.2-astra',
  'gpt-6.2-sol',
  'gpt-6.3-astra',
]);
function tariffGroup(modelId) {
  if (longContextModels.has(modelId)) return longContextGroup;
  if (shortContextModels.has(modelId)) return 'standard-short-context';
  if (modelId.startsWith('text-embedding-') || modelId === 'gpt-5.3-codex') return 'specialized';
  return modelId;
}

const promotion = 'upstream-promotional-discount-not-undiscounted-list-price';

export const adapter = {
  id: 'openai-upstream',
  url: 'https://developers.openai.com/api/docs/pricing.md',
  supplemental: docs.map((id) => ({
    id: supportId(id),
    url: modelDocUrl(id),
    scope: 'quote',
    modelIds: id === 'gpt-4o' ? snapshots : [id],
    ...(id === 'gpt-5.6' && { allowedFinalUrls: [modelDocUrl('gpt-5.6-sol')] }),
  })),
  targets: models.map((modelId) => ({
    quoteId: reviewedStandardModels.has(modelId)
      ? 'us-openai-' + modelId + '-global-standard'
      : 'upstream:openai:' + modelId + ':USD',
    providerId,
    endpoint,
    modelId,
    priceList,
    currency,
    group: tariffGroup(modelId),
    ...(healthcareModels.has(modelId) && { monitorExclusion: promotion }),
    ...(!reviewedStandardModels.has(modelId) && {
      baselineIdentity: {
        endpoint: null,
        priceList: 'fixed upstream primary or original CNY sheet',
      },
    }),
    ...(historicalModels.has(modelId) && {
      referenceOnlyReason: 'OpenAI shut down this exact API model; these are historical rates',
    }),
    ...(modelId === 'gpt-realtime-2.1' && {
      referenceOnlyReason: 'Native realtime pricing has no dedicated cached audio charge',
    }),
  })),
  parse,
};

function rateCells(cells, charges) {
  return Object.fromEntries(
    charges.flatMap((key, index) => (cells[index] === '-' ? [] : [[key, usd(cells[index])]])),
  );
}

function modelPage(page, modelId) {
  if (snapshots.includes(modelId)) {
    const event = new RegExp('^- `' + modelId + '` — (.+)$', 'm').exec(page);
    if (event)
      throw Error(
        'OpenAI lists this exact snapshot as ' +
          event[1] +
          '; no independent current Standard price',
      );
  }
  requireText(page, 'Model ID: `' + modelId + '`');
  const historical = historicalModels.has(modelId);
  if (historical !== /^Status: Shut down$/m.test(page))
    throw Error('OpenAI model lifecycle differs from the registered tariff: ' + modelId);
  const textKeys = { Input: 'input', Output: 'output', 'Cached input': 'cache_read' };
  const prices = {};
  for (const [heading, keys] of [
    ['### Text tokens', textKeys],
    ['### Image tokens', mediaKeys],
  ]) {
    if (heading === '### Image tokens' && !page.includes(heading)) continue;
    for (const [name, value, unit] of table(section(page, heading), ['Metric', 'Price', 'Unit'])) {
      const key = keys[name];
      if (unit !== '1M tokens' || !key || Object.hasOwn(prices, key))
        throw Error('Invalid OpenAI model token fee or unit');
      prices[key] = usd(value);
    }
  }
  return prices;
}

function realtimeRates(text, modelId) {
  const headers = ['Model', 'Modality', 'Input', 'Output', 'Cached input'];
  const marker = '\n| ' + headers.join(' | ') + ' |\n';
  const candidates = text
    .split(marker)
    .slice(1)
    .map((block) => block.split(/\n\s*\n/, 1)[0]);
  const grouped = candidates.filter((block) => block.includes('| ' + modelId + ' |'));
  if (grouped.length !== 1) throw Error('Missing or ambiguous OpenAI Realtime pricing table');
  const rows = table(marker + grouped[0], headers);
  const price = {};
  for (const [modality, keys] of [
    ['Audio', ['input_audio', 'output_audio', 'cachedAudio']],
    ['Text', textCharges],
    ['Image', ['input_image', 'output_image', 'cache_read_image']],
  ]) {
    const row = exactRow(
      rows,
      ([name, type]) => name === modelId && type === modality,
      modelId + ' ' + modality,
      headers.length,
    );
    const [, , input, output, cached] = row;
    if (modality === 'Image' && output !== '-')
      throw Error('Unexpected OpenAI Realtime image output tariff');
    Object.assign(price, rateCells([input, output, cached], keys));
  }
  const { cachedAudio, ...sourcePrice } = price;
  if (Object.keys(sourcePrice).length !== 7 || cachedAudio === undefined)
    throw Error('Incomplete OpenAI Realtime modality tariff');
  return {
    sourcePrice,
    conditions: { audioCacheRead: { amount: cachedAudio, currency, unit: 'per_million_tokens' } },
  };
}

function specializedTable(text) {
  const marker = '\n| ' + specializedHeaders.join(' | ') + ' |\n';
  const blocks = text.split(marker);
  if (blocks.length !== 2 || !/\nStandard\s+### Grouped Pricing Table data\s*$/.test(blocks[0]))
    throw Error('Missing or ambiguous OpenAI Standard specialized table');
  // Corrections can use their own Markdown headings. Only the next service
  // tier and its pricing table close the Standard notes.
  const [standard, fast] = blocks[1].split(/^Fast\s+### Grouped Pricing Table data[ \t]*$/m, 2);
  const end = standard.search(/\n(?!\|)/);
  const prices = end < 0 ? standard : standard.slice(0, end);
  return {
    rows: table(marker + prices, specializedHeaders),
    notes: fast === undefined || end < 0 ? null : standard.slice(end).trim().replace(/\s+/g, ' '),
  };
}

// A table-wide cancellation need not repeat the word "Healthcare". Require
// the complete reviewed disclosure, including text after the eligibility sentence.
const reviewedSpecializedNotes = [
  'For GPT-6.3 Astra for Law, promotional pricing is available through March 31, 2027.',
  'For GPT-6 Astra for Law, GPT-6.2 Astra for Law, GPT-6 Rosalind, and the Healthcare model configurations listed here, promotional pricing is available at least through December 31, 2026.',
  'Regional processing (data residency) endpoints are charged a 10% uplift for models released on or after March 5, 2026.',
  'For standalone FedRAMP endpoints, GPT-6 Rosalind rates are 10% above the corresponding global rates.',
].join(' ');

function healthcarePromotion(text, modelId) {
  const { rows, notes } = specializedTable(text);
  for (const context of ['short', 'long']) {
    const label = modelId + ' (' + context + ' context)';
    const row = exactRow(
      rows,
      ([category, id]) =>
        id === label &&
        /^(?:<a id="healthcare-model-configurations"><\/a>)?Healthcare model configurations$/.test(
          category,
        ),
      label,
      specializedHeaders.length,
    );
    for (const cell of row.slice(2)) usd(cell);
  }
  if (notes !== reviewedSpecializedNotes)
    throw Error(
      'OpenAI Healthcare promotion notice changed or missing. Review undiscounted Standard pricing for ' +
        modelId,
    );
  return {
    identity: { providerId, endpoint, modelId, priceList, currency },
    exclusionReason: promotion,
  };
}

function audioInputRates(text, modelId) {
  const headers = ['Model', 'Modality', 'Input', 'Cached input'];
  const marker = '\n| ' + headers.join(' | ') + ' |\n';
  const blocks = text
    .split(marker)
    .slice(1)
    .map((block) => block.split(/\n\s*\n/, 1)[0]);
  const rows = blocks.flatMap((block) => table(marker + block, headers));
  const row = exactRow(
    rows,
    ([name, modality]) => name === modelId && modality === 'Audio',
    modelId + ' audio input',
    headers.length,
  );
  return { input: usd(row[2]), cacheRead: usd(row[3]) };
}

function currentRates(text, supplemental, modelId, current) {
  const name = standardModel(modelId);
  if (longContextModels.has(modelId)) {
    const { size: threshold, row } = current.longRow(name);
    const base = rateCells(row.slice(1, 6), chargeKeys);
    const high = rateCells(row.slice(6), chargeKeys);
    const legacy = Object.fromEntries(
      Object.entries(high).filter(([key]) => key !== 'cache_write_12h'),
    );
    const sourcePrice = {
      ...base,
      context_over_200k: legacy,
      tiers: [{ tier: { size: threshold, type: 'context' }, ...high }],
    };
    if (modelId === 'gpt-6.3-astra') {
      const audio = audioInputRates(text, modelId);
      sourcePrice.input_audio = audio.input;
      requireText(
        text,
        'Above ' +
          threshold.toLocaleString('en-US') +
          ' input tokens, Long rates apply to all input and output tokens in that request.',
      );
      sourcePrice.context_over_200k.input_audio = high.input;
      sourcePrice.tiers[0].input_audio = high.input;
      if (audio.cacheRead !== sourcePrice.cache_read)
        sourcePrice.cache_read_audio = audio.cacheRead;
    }
    current.requireListPrice(name);
    return sourcePrice;
  }
  if (shortContextModels.has(modelId)) {
    const row = exactRow(
      table(current.short, shortHeaders),
      ([id]) => id === name,
      name,
      shortHeaders.length,
    );
    const sourcePrice = rateCells(row.slice(1), textCharges);
    current.requireListPrice(name);
    return sourcePrice;
  }
  if (name.startsWith('text-embedding-') || name === 'gpt-5.3-codex') {
    const { rows } = specializedTable(text);
    const [, , ...values] = exactRow(
      rows,
      ([category, id]) => id === name && (category === 'Embedding' || category === 'Codex'),
      name,
      7,
    );
    const prices = rateCells(values, chargeKeys);
    if (name.startsWith('text-embedding-')) prices.output = 0;
    return prices;
  }
  const pageId = supportId(snapshots.includes(name) ? 'gpt-4o' : name);
  if (supplemental.has(pageId)) return modelPage(modelMarkdown(supplemental, pageId), modelId);
  throw Error('Exact price row absent from OpenAI Standard public list: ' + modelId);
}

function parse({ body, supplemental }) {
  const text = markdown(body);
  requireText(text, 'Prices per 1M tokens.');
  const standard = standardTables(text);
  return new Map(
    adapter.targets.map(({ quoteId, modelId }) => {
      try {
        if (healthcareModels.has(modelId)) return [quoteId, healthcarePromotion(text, modelId)];
        const { sourcePrice, conditions } =
          modelId === 'gpt-realtime-2.1'
            ? realtimeRates(text, modelId)
            : {
                sourcePrice: currentRates(text, supplemental, modelId, standard),
                conditions: historicalModels.has(modelId)
                  ? { historical: true, status: 'shut-down' }
                  : modelId === 'gpt-6.3-astra'
                    ? { cacheWriteTtlSeconds: { cache_write: 1800, cache_write_12h: 43200 } }
                    : {},
              };
        if (modelId === 'gpt-5.6') {
          const error = quotePageError(supplemental, supportId(modelId), (alias) =>
            requireText(alias, 'The `gpt-5.6` alias routes requests to GPT-5.6 Sol.'),
          );
          if (error) return [quoteId, error];
        }
        if (
          historicalModels.has(modelId) &&
          (!Object.hasOwn(sourcePrice, 'input') || !Object.hasOwn(sourcePrice, 'output'))
        )
          throw Error('Incomplete OpenAI historical text tariff: ' + modelId);
        const required = Object.keys(sourcePrice).filter(
          (key) => !['tiers', 'context_over_200k'].includes(key),
        );
        if (sourcePrice.tiers) {
          required.push(
            ...Object.keys(sourcePrice.context_over_200k).map((key) => 'context_over_200k.' + key),
          );
          required.push(
            ...Object.keys(sourcePrice.tiers[0])
              .filter((key) => key !== 'tier')
              .map((key) => 'tiers.0.' + key),
          );
        }
        return [
          quoteId,
          {
            identity: { providerId, endpoint, modelId, priceList, currency },
            recordId: 'us-openai-' + modelId + '-global-standard',
            sourcePrice,
            required,
            conditions,
            sourceUnit: 'per_million_tokens',
          },
        ];
      } catch (error) {
        return [quoteId, { error: error.message, scope: error.scope }];
      }
    }),
  );
}
