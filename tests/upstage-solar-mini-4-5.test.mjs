import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { adapter } from '../scripts/official-sources/upstage-solar-mini-4-5.mjs';

const quoteId = 'us-upstage-solar-mini-4-5-standard';
const fixture = gunzipSync(readFileSync(new URL(
  './fixtures/official-check/upstage-solar-mini-4-5-2026-12-23.gz',
  import.meta.url,
)));

test('Solar Mini 4.5 checking reads the official list price independently of promotions', () => {
  const result = adapter.parse({ body: fixture }).get(quoteId);
  assert.deepEqual(result.sourcePrice, { input: 0.1, cache_read: 0.01, output: 0.4 });

  const { records } = JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8'));
  const quote = records.find(({ id }) => id === quoteId);
  assert.equal(quote.source.sha256, createHash('sha256').update(fixture).digest('hex'));
  assert.equal(quote.source.url, adapter.url);
});

test('Solar Mini 4.5 checking fails closed if the list price loses a charge or its identity', () => {
  const html = fixture.toString('utf8');
  for (const malformed of [
    html.replace('$0.01 cached per 1M tokens.', 'cache price unavailable.'),
    html.replace('Alias: <!-- -->solar-mini-4-5</div>', 'Alias: <!-- -->another-model</div>'),
  ]) {
    assert.throws(() => adapter.parse({ body: Buffer.from(malformed) }));
  }
});
