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
      const body = status !== 200 ? 'unavailable' : id.includes('--') ? fixture(pages[id]) : text;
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
