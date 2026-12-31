import { exactRow, section, table } from './markdown-table.mjs';

export const longContextGroup = 'flagship-standard';
export const longHeaders = [
  'Model',
  ...['Short', 'Long'].flatMap((context) =>
    ['input', 'output', 'cached input', '30m write', '12h write'].map(
      (fee) => context + ' context ' + fee,
    ),
  ),
];

// This text-only note describes the length threshold, not cache eligibility.
export const contextNote =
  /^For models and service tiers with \*\*Long\*\* rates, use \*\*Short\*\* for requests with up to ([1-9]\d{0,2}(?:,\d{3})*|[1-9]\d*) input tokens, including cached input\. Above \1 input tokens, Long rates apply to all input and output tokens in that request\.$/;

function contextThreshold(text) {
  const thresholds = [];
  for (const line of text.split('\n')) {
    const legacy =
      /^Short context: ≤([1-9]\d*)K input tokens\. Long context: >\1K input tokens\.$/.exec(line);
    const current = contextNote.exec(line);
    if (legacy) thresholds.push(Number(legacy[1]) * 1000);
    if (current) thresholds.push(Number(current[1].replaceAll(',', '')));
  }
  if (thresholds.length !== 1 || !Number.isSafeInteger(thresholds[0]))
    throw Error('Missing or inconsistent OpenAI context threshold');
  return thresholds[0];
}

export const standardModel = (id) => (id === 'gpt-5.6' ? 'gpt-5.6-sol' : id);

// Keep the qualifier attached to its own model in a list of mixed offers.
const modelMention =
  /\b((?:gpt-\d+(?:\.\d+)?[a-z]?|o\d+)(?:[ -](?:astra|sol|terra|luna|mini|nano|pro))?)(?![\w-])(?: ((?:for )?health[\s-]*care|for law)\b)?/g;

// Notices can follow the last speed tier (as in November) or appear in
// footnotes. Keep offers in separate paragraphs and service tiers distinct.
function promotionNotices(text) {
  return text
    .replace(/^\|.*$/gm, '')
    .toLowerCase()
    .replace(/[‐‑–—]/g, '-')
    .replace(/[*_`]/g, '')
    .split(/\n\s*\n/)
    .flatMap((paragraph) =>
      paragraph
        .replace(/\s+/g, ' ')
        .trim()
        .split(/(?<=[.!?]) /),
    )
    .filter((note) =>
      /\b(?:promo(?:tion(?:al|s)?)?|discounted (?:pricing|prices|rates))\b/.test(note),
    );
}

function promotedStandardModels(text, standard) {
  const local = new Set(promotionNotices(standard));
  const promoted = new Set();
  for (const note of promotionNotices(text)) {
    if (
      /\b(?:ultrafast|fast|batch|flex|background requests)\b/.test(note) &&
      !/\bstandard\b/.test(note)
    )
      continue;
    const mentions = [...note.matchAll(modelMention)];
    if (
      !mentions.length &&
      (local.has(note) || /\bstandard\b/.test(note)) &&
      !/health[\s-]*care/.test(note)
    )
      promoted.add('*');
    for (const [, name, specialty] of mentions) {
      if (!specialty) promoted.add(standardModel(name.replace(' ', '-')));
    }
  }
  return promoted;
}

export function standardTables(text) {
  const standard = section(text, '### Standard pricing data');
  const [long, short] = standard.split(/\n(?=\| Model \| Input \| Output \| Cached input \|)/);
  const promoted = promotedStandardModels(text, standard);
  // Read the tiered table on demand so a conflict cannot block the separate flat rates.
  let tiered;
  return {
    short,
    requireListPrice(modelId) {
      if (promoted.has('*') || promoted.has(standardModel(modelId)))
        throw Object.assign(
          Error('Standard price is an advertised promotion, not the list price: ' + modelId),
          { scope: 'quote' },
        );
    },
    longRow(modelId) {
      tiered ??= longContextTable(text, long);
      const row = exactRow(tiered.rows, ([name]) => name === modelId, modelId, longHeaders.length);
      return { size: tiered.size, row };
    },
  };
}

// Both adapters use this tariff. Verify every explicit label before looking up any model.
function longContextTable(text, long) {
  const size = contextThreshold(text);
  const rows = table(long, longHeaders).map(([name, ...prices]) => {
    const label = /^(.+) \(<([1-9]\d*)K context length\)$/.exec(name);
    if (!label && !/context length/i.test(name)) return [name, ...prices];
    if (!label || Number(label[2]) * 1000 !== size)
      throw Error('Inconsistent OpenAI Standard context threshold for ' + name);
    return [label[1], ...prices];
  });
  return { size, rows };
}
