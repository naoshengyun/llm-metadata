import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';
import { adapter as claude56 } from '../scripts/official-sources/anthropic-global-5-6.mjs';
import { adapter as claude } from '../scripts/official-sources/anthropic-global.mjs';
import { adapter as upstream } from '../scripts/official-sources/openai-upstream.mjs';
import { adapter as standard } from '../scripts/official-sources/openai-standard.mjs';

const dir = mkdtempSync(join(tmpdir(), 'shared-tariff-'));
const baseline = join(dir, 'candidate');
after(() => rmSync(dir, { recursive: true, force: true }));
before(() => execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', baseline]));
const fixture = (name) =>
  gunzipSync(
    readFileSync(new URL('./fixtures/official-check/' + name + '.gz', import.meta.url)),
  ).toString();
const pricing = fixture('osm-2026-12-30');
const anthropic = fixture('anthropic-global-2026-12-30');
const pages = {
  'anthropic-global--ids': 'anthids-2026-11-18',
  'anthropic-global--opus-4-5': 'anth-opus45-2026-11-18',
  'anthropic-global-5-6-opus-5-6--opus-5-6': 'anthropic-opus56-2026-12-30',
  'anthropic-global-5-6-sonnet-5-6--sonnet-5-6': 'anthropic-sonnet56-2026-12-30',
  'openai-standard--currency': 'openai-currency-2026-11-18',
  'openai-standard--cache': 'oic-2026-11-18',
  'openai-standard--images': 'ois-2026-12-30',
};
for (const { id, url } of upstream.supplemental)
  pages['openai-upstream--' + id] = 'o-model-' + url.split('/').at(-1).slice(0, -3) + '-2026-11-18';

const healthcare = [
  'gpt-6-luna-healthcare',
  'gpt-6.1-terra-healthcare',
  'gpt-6.3-astra-healthcare',
];
const terra = 'gpt-6.1-terra';
const fable = 'claude-fable-5-2';
const aliasPage = 'openai-upstream--gpt-5-6';
const revisedTerra = pricing.replace('| gpt-6.1-terra | $1.00 |', '| gpt-6.1-terra | $1.10 |');
const openai = [upstream, standard];
const longIds = openai
  .flatMap((source) => source.targets)
  .filter((t) => t.group === 'flagship-standard')
  .map((t) => t.modelId)
  .sort();
const quotes = new Map(
  [...openai, claude, ...claude56].flatMap((s) =>
    s.targets.map(({ modelId, quoteId }) => [modelId, quoteId]),
  ),
);
const row = (report, model) => report.results.find((r) => r.id === quotes.get(model));
const changes = (report) => report.changes.map(({ nativeKey }) => nativeKey).sort();

// Use the complete registrations. Both readers of the same tariff see identical bytes.
function check({
  adapters = openai,
  text = pricing,
  failures = {},
  replacements = {},
  previous,
  requested = [],
} = {}) {
  const attemptedAt = previous ? '2026-12-31T06:00:00Z' : '2026-12-31T05:00:00Z';
  return checkOfficialPrices({
    baseline,
    adapters,
    previous,
    attemptedAt,
    getResponse: async ({ id, url }) => {
      requested.push(id);
      const status = failures[id] ?? 200;
      if (status === 'offline') throw Error('fixture offline');
      const body =
        status !== 200
          ? 'unavailable'
          : (replacements[id] ?? (id.includes('--') ? fixture(pages[id]) : text));
      return { url, body: Buffer.from(body), status, obtainedAt: attemptedAt };
    },
  });
}

test('OpenAI checks each Standard row threshold against the note before proposing long rates', async () => {
  const control = await check();
  assert.equal(longIds.length, 16);
  for (const id of longIds) assert.equal(row(control, id).status, 'unchanged', id);
  const revised = pricing.replaceAll('272,000 input tokens', '512,000 input tokens');
  assert.notEqual(revised, pricing);
  for (const text of [
    revised,
    pricing.replace('(<272K context length)', '(<512K context length)'),
  ]) {
    const result = await check({
      text: text.replace('| gpt-5.4-mini | $0.75', '| gpt-5.4-mini | $0.80'),
      previous: control,
    });
    for (const id of longIds) {
      const quote = row(result, id);
      assert.equal(quote.status, 'failed', id);
      assert.equal(quote.latestSuccessfulAt, control.attemptedAt, id);
    }
    assert.deepEqual(changes(result), ['gpt-5.4-mini']);
  }
  const standalone = await check({
    adapters: [standard],
    text: revisedTerra.replaceAll('272,000', '512,000'),
  });
  assert.equal(row(standalone, terra).status, 'failed');
  assert.deepEqual(changes(standalone), []);
});

test('a consistent OpenAI threshold change remains reviewable', async () => {
  const text = pricing
    .replaceAll('272,000 input tokens', '512,000 input tokens')
    .replaceAll('(<272K context length)', '(<512K context length)');
  const result = await check({ text });
  assert.deepEqual(changes(result), longIds);
  for (const change of result.changes) assert.match(change.candidate.expression, /^len <= 512000 /);
});

test('Claude still checks the common tariff if both independent 5.6 pages are unavailable', async () => {
  const adapters = [claude, ...claude56];
  const text = anthropic.replace(
    '| Claude Fable 5.2 | $8 / MTok',
    '| Claude Fable 5.2 | $9 / MTok',
  );
  for (const status of [503, 'offline']) {
    const failures = Object.fromEntries(
      claude56.map((s) => [s.id + '--' + s.supplemental[0].id, status]),
    );
    const valid = await check({ adapters, text, failures });
    assert.deepEqual(changes(valid), [fable]);
    for (const model of ['claude-opus-5-6', 'claude-sonnet-5-6']) {
      assert.equal(row(valid, model).status, 'failed');
      assert.match(row(valid, model).reason, status === 503 ? /503/ : /offline/);
    }
    for (const broken of [
      text.replace(/^\| Claude Opus 5\.6 \|.*\n/m, ''),
      text.replace('| Claude Sonnet 5.6 | $2 / MTok', '| Claude Sonnet 5.6 | broken'),
    ]) {
      assert.notEqual(broken, text);
      const invalid = await check({ adapters, text: broken, failures, previous: valid });
      assert.deepEqual(changes(invalid), []);
      assert.equal(row(invalid, fable).status, 'failed');
      assert.equal(row(invalid, fable).latestSuccessfulAt, valid.attemptedAt);
    }
  }
});

test('Healthcare exclusion requires a single affirmative promotion covering these models', async () => {
  const control = await check();
  for (const text of [
    pricing.replace(
      'and the Healthcare model configurations listed here',
      'but not the Healthcare model configurations listed here',
    ),
    pricing.replace(
      'Regional processing (data residency) endpoints',
      'Healthcare models are no longer eligible. $&',
    ),
    pricing.replace(
      'above the corresponding global rates.',
      '$&\n\nHealthcare promotions have ended.',
    ),
    pricing.replace(
      'at least through December 31, 2026.',
      '$& All promotional offers in this table have been canceled.',
    ),
    pricing.replace(
      '\n\nFor GPT-6.3 Astra for Law, promotional',
      '\nAll offers in this table are withdrawn.\n\nFor GPT-6.3 Astra for Law, promotional',
    ),
    pricing.replace(
      'above the corresponding global rates.',
      '$&\n\n### Healthcare correction\n\nHealthcare model configurations are not eligible for promotional pricing.',
    ),
  ]) {
    assert.notEqual(text, pricing);
    const result = await check({ text, previous: control });
    for (const model of healthcare) {
      assert.equal(row(control, model).status, 'excluded');
      const quote = row(result, model);
      assert.equal(quote.status, 'failed', model);
      assert.match(quote.reason, /Healthcare.*review/i);
      assert.equal(quote.latestSuccessfulAt, control.attemptedAt);
      assert.equal(quote.latestAttemptedAt, result.attemptedAt);
      assert.equal(quote.observed, undefined);
    }
    assert.equal(row(result, terra).status, 'unchanged');
    assert.deepEqual(changes(result), []);
  }
});

test('Healthcare checks end at the next service tier, not at an arbitrary heading', async () => {
  const text = pricing.replace(
    /(\nFast\s+### Grouped Pricing Table data\n)/,
    '$1\nHealthcare offers have ended for Fast only.\n',
  );
  assert.notEqual(text, pricing);
  const control = await check({ text });
  for (const model of healthcare) assert.equal(row(control, model).status, 'excluded');
});

const astra = 'gpt-6.3-astra';
const alias = 'gpt-5.6';
const sol = 'gpt-5.6-sol';
const revisedAstra = pricing.replace(
  '| gpt-6.3-astra | $8.00 | $40.00',
  '| gpt-6.3-astra | $8.00 | $35.00',
);
const addNotice = (text, notice) => text.replace('### Standard pricing data', '$&\n\n' + notice);

test('OpenAI withholds the promoted Standard row for both Sol and its alias', async () => {
  const previous = await check();
  const november = fixture('osm-2026-11-18');
  const promoRow = november.match(/^\| gpt-5\.6-sol \|.*$/m)[0];
  const text = revisedTerra.replace(/^\| gpt-5\.6-sol \|.*$/m, () => promoRow);
  const unflagged = await check({ text });
  assert.deepEqual(changes(unflagged), [alias, sol, terra]);
  const price = row(unflagged, alias).observed.sourcePrice;
  assert.equal(price.cache_write_12h, 10);
  assert.equal(price.tiers[0].cache_write_12h, 20);
  for (const notice of [
    'GPT-5.6 Sol’s promotional pricing is available until December 31, 2026.',
    "GPT-5.6 Sol's promotional pricing is available until December 31, 2026.",
    'Promotional pricing for gpt-5.6-sol is available through December 31, 2026.',
    'For GPT‑5.6 Sol, promotional pricing is available through December 31, 2026.',
    'Promotional pricing applies to GPT-5.6 Sol and GPT-6.3 Astra for Law.',
  ]) {
    const result = await check({ text: addNotice(text, notice), previous });
    for (const id of [alias, sol]) {
      const item = row(result, id);
      assert.equal(item.status, 'failed', id);
      assert.match(item.reason, /advertised promotion/);
      assert.equal(item.latestSuccessfulAt, previous.attemptedAt);
      assert.equal(item.observed, undefined);
    }
    assert.deepEqual(changes(result), [terra]);
  }
  const damaged = text.replace('| gpt-5.6-sol | $4.00', '| gpt-5.6-sol | broken');
  const invalid = await check({
    text: addNotice(damaged, 'GPT-5.6 Sol’s promotional pricing is available.'),
  });
  assert.deepEqual(changes(invalid), []);
  assert.match(row(invalid, alias).reason, /Invalid USD/);
  const footnote = await check({
    text: text + '\n\nGPT-5.6 Sol’s promotional pricing is available until December 31, 2026.',
  });
  assert.deepEqual(changes(footnote), [terra]);
});

test('OpenAI Standard distinguishes Astra and short-context promotions from other offers', async () => {
  const previous = await check();
  const text = revisedAstra.replace('| gpt-5.4-mini | $0.75', '| gpt-5.4-mini | $0.50');
  const control = await check({ text });
  assert.deepEqual(changes(control), ['gpt-5.4-mini', astra]);
  const independent = await check({
    text: addNotice(
      text,
      'Ultrafast promotional pricing applies to GPT-6.3 Astra. GPT-6.3 Astra for Law has promotional pricing.',
    ),
  });
  assert.deepEqual(changes(independent), changes(control));
  const result = await check({
    text: addNotice(
      text,
      'GPT-6.3 Astra’s promotional pricing is available until December 31, 2026. GPT-5.4 Mini’s promotional pricing is available this month.',
    ),
    previous,
  });
  assert.deepEqual(changes(result), []);
  for (const id of [astra, 'gpt-5.4-mini']) {
    assert.equal(row(result, id).status, 'failed');
    assert.equal(row(result, id).latestSuccessfulAt, previous.attemptedAt);
  }
  for (const id of ['gpt-5.4', 'gpt-6.2-astra', terra])
    assert.equal(row(result, id).status, 'unchanged', id);
  for (const id of healthcare) assert.equal(row(result, id).status, 'excluded', id);
});

test('a table-wide Standard promotion cannot be used as a new text list price', async () => {
  const text = revisedAstra.replace('| gpt-5.4-mini | $0.75', '| gpt-5.4-mini | $0.50');
  const result = await check({ text: addNotice(text, 'All rates in this table are promotional.') });
  assert.deepEqual(changes(result), []);
  for (const model of [...longIds, 'gpt-5.4-mini'])
    assert.match(row(result, model).reason, /advertised promotion/, model);
  for (const model of healthcare) assert.equal(row(result, model).status, 'excluded');
  assert.equal(row(result, 'gpt-image-2').status, 'unchanged');
});

test('unused OpenAI model pages are never requested for the current candidate', async () => {
  const requested = [];
  const result = await check({
    text: revisedTerra,
    requested,
    failures: { 'openai-upstream--gpt-3-5-turbo': 404 },
  });
  assert.deepEqual(
    requested.filter((id) => id.startsWith('openai-upstream--')),
    [aliasPage],
  );
  assert.equal(row(result, 'gpt-3.5-turbo').status, 'deprecated');
  assert.deepEqual(changes(result), [terra]);
  for (const id of healthcare) assert.equal(row(result, id).status, 'excluded', id);
});

test('an unavailable GPT-5.6 alias page isolates its quote while preserving primary checks', async () => {
  const failures = { [aliasPage]: 404 };
  const valid = await check({ text: revisedTerra, failures });
  assert.equal(row(valid, 'gpt-5.6').status, 'failed');
  assert.match(row(valid, 'gpt-5.6').reason, /404/);
  assert.deepEqual(changes(valid), [terra]);
  for (const id of healthcare) assert.equal(row(valid, id).status, 'excluded');
  for (const text of [
    revisedTerra.replace(
      '| gpt-5.4 (<272K context length) | $2.50',
      '| gpt-5.4 (<272K context length) | broken',
    ),
    revisedTerra.replace('| gpt-5.6-sol | $5.00', '| gpt-5.6-sol | broken'),
  ]) {
    assert.notEqual(text, revisedTerra);
    const invalid = await check({ text, failures });
    assert.deepEqual(changes(invalid), []);
    assert.equal(row(invalid, terra).status, 'failed');
    if (text.includes('gpt-5.6-sol | broken'))
      assert.match(row(invalid, 'gpt-5.6').reason, /Invalid USD/);
  }
});

function newFailures(result, control) {
  const ok = new Set(
    control.results.filter((r) => r.selected && r.status !== 'failed').map((r) => r.id),
  );
  return result.results
    .filter((r) => ok.has(r.id) && r.status === 'failed')
    .map((r) => r.nativeKey)
    .sort();
}

test('Opus 4.5 identity evidence only blocks its two IDs and cannot hide a broken main row', async () => {
  const adapters = [claude, ...claude56];
  const page = 'anthropic-global--opus-4-5';
  const text = anthropic
    .replace('| Claude Sonnet 5.6 | $2 / MTok', '| Claude Sonnet 5.6 | $3 / MTok')
    .replace('| Claude Fable 5.2 | $8 / MTok', '| Claude Fable 5.2 | $9 / MTok');
  const previous = await check({ adapters, text });
  const expected = [fable, 'claude-sonnet-5-6'];
  assert.deepEqual(changes(previous), expected);
  const fableRecord = previous.changes.find((x) => x.nativeKey === fable).candidate.record;
  assert.deepEqual(
    fableRecord.source.supplemental.map((x) => x.url),
    [claude.supplemental.find((x) => x.id === 'ids').url],
  );
  for (const fault of [
    { failures: { [page]: 503 } },
    { failures: { [page]: 'offline' } },
    { replacements: { [page]: 'Invalid model ID.' } },
  ]) {
    const result = await check({ adapters, text, previous, ...fault });
    assert.deepEqual(newFailures(result, previous), [
      'claude-opus-4-5',
      'claude-opus-4-5-20251101',
    ]);
    assert.deepEqual(changes(result), expected);
    assert.equal(row(result, 'claude-opus-4-5').latestSuccessfulAt, previous.attemptedAt);
    const damaged = text.replace(/^\| Claude Opus 4\.5 \|.*\n/m, '');
    assert.notEqual(damaged, text);
    const invalid = await check({ adapters, text: damaged, ...fault });
    assert.deepEqual(changes(invalid), []);
    assert.match(row(invalid, 'claude-opus-4-5').reason, /row missing/);
  }
  const withoutIds = await check({ adapters, text, failures: { 'anthropic-global--ids': 503 } });
  assert.deepEqual(changes(withoutIds), ['claude-sonnet-5-6']);
  assert.equal(row(withoutIds, fable).status, 'failed');
});

test('an unavailable OpenAI guide blocks only the registered dependents, even with a valid HTTP response', async () => {
  const models = (group) =>
    standard.targets
      .filter((t) => !group || t.group === group)
      .map((t) => t.modelId)
      .sort();
  const text = revisedTerra.replace(
    '| gpt-6.3-astra | $8.00 | $40.00',
    '| gpt-6.3-astra | $8.00 | $41.00',
  );
  const previous = await check({ text });
  assert.deepEqual(changes(previous), [terra, astra]);
  const records = new Map(previous.changes.map((x) => [x.nativeKey, x.candidate.record]));
  assert.equal(records.get(astra).source.supplemental, undefined);
  assert.deepEqual(
    records.get(terra).source.supplemental.map((x) => x.url),
    standard.supplemental.filter((x) => x.id !== 'images').map((x) => x.url),
  );
  for (const [id, affected, expected] of [
    ['images', models('direct-images'), [terra, astra]],
    ['cache', models('flagship-standard'), [astra]],
    ['currency', models(), [astra]],
  ]) {
    const page = 'openai-standard--' + id;
    for (const fault of [
      { failures: { [page]: 503 } },
      { failures: { [page]: 'offline' } },
      { replacements: { [page]: 'Incomplete pricing guide.' } },
    ]) {
      const result = await check({ text, previous, ...fault });
      assert.deepEqual(newFailures(result, previous), affected, page);
      assert.deepEqual(changes(result), expected, page);
      for (const model of affected)
        assert.equal(row(result, model).latestSuccessfulAt, previous.attemptedAt);
      for (const model of healthcare) assert.equal(row(result, model).status, 'excluded');
      const damaged = text.replace('| gpt-6.1-terra | $1.10', '| gpt-6.1-terra | broken');
      const invalid = await check({ text: damaged, ...fault });
      assert.deepEqual(changes(invalid), []);
      assert.match(row(invalid, terra).reason, /Invalid USD/);
    }
  }
});
