import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';

const sourceId = 'bailian-cny-qwen4-max';
const quoteId = 'dashscope--qwen4-max--cn-beijing-online-original-explicit';
const fixtureDir = 'tests/fixtures/official-check/acceptance-2026-11-19';
const original = gunzipSync(readFileSync(join(fixtureDir, sourceId + '.gz'))).toString('utf8');
assert.equal(
  createHash('sha256').update(original).digest('hex'),
  'f9ab98219a8bb55faa5765e9675fd0907d1ab881d6fe6ab56d90652dc946e696',
);

function editCard(edit) {
  const document = JSON.parse(original);
  const item = document.data.DataV2.data.data.list[0].items[0];
  assert.equal(item.model, 'qwen4-max');
  edit(item);
  return JSON.stringify(document);
}

function changeRate(type, price) {
  return editCard((item) => {
    const row = item.prices.find((entry) => entry.type === type);
    assert.ok(row, type);
    row.price = price;
  });
}

test('qwen4-max daily checker reads the exact Beijing card and reviews only real standard changes', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'bailian-qwen4-max-check-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const baseline = join(directory, 'candidate');
  execFileSync(process.execPath, ['scripts/build-unified-cny.mjs', baseline]);
  const attemptedAt = '2026-12-02T10:00:00Z';

  async function run({ card = original, omit, cache, region } = {}) {
    const requests = [];
    const report = await checkOfficialPrices({
      baseline,
      attemptedAt,
      getResponse: async (request) => {
        requests.push(request);
        if (omit === request.id) throw Error('Required evidence unavailable: ' + request.id);
        if (request.id === sourceId) assert.equal(request.method, 'POST');
        else assert.equal(request.method ?? 'GET', 'GET');
        let body = gunzipSync(readFileSync(join(fixtureDir, request.id + '.gz')));
        if (request.id === sourceId) body = Buffer.from(card);
        if (request.id === sourceId + '--cache' && cache) body = Buffer.from(cache);
        if (request.id === sourceId + '--region' && region) body = Buffer.from(region);
        return { url: request.url, body, obtainedAt: attemptedAt, status: 200 };
      },
    });
    return {
      requests,
      report,
      row: report.results.find((result) => result.id === quoteId),
      changes: report.changes.filter((change) => change.id === quoteId),
    };
  }

  const unchanged = await run();
  assert.equal(unchanged.row.selected, true);
  assert.equal(unchanged.row.status, 'unchanged');
  assert.equal(unchanged.row.latestAttemptedAt, attemptedAt);
  assert.equal(unchanged.row.latestSuccessfulAt, attemptedAt);
  assert.equal(unchanged.changes.length, 0);
  assert.equal(
    unchanged.requests.filter((request) => request.id.startsWith(sourceId)).length,
    3,
  );
  assert.deepEqual(unchanged.row.observed.sourcePrice, {
    input: 10,
    output: 30,
    cache_read: 0.5,
    cache_write: 12.5,
    cache_write_1h: 20,
  });

  await t.test('only the standard one-hour creation rate changes the review candidate', async () => {
    const changed = await run({
      card: changeRate('input_token_cache_creation_1h', '21'),
    });
    assert.equal(changed.row.status, 'changed');
    assert.deepEqual(Object.keys(changed.row.difference), ['amounts']);
    assert.equal(changed.row.difference.amounts.before.cache_write_1h, 20);
    assert.equal(changed.row.difference.amounts.after.cache_write_1h, 21);
    assert.equal(changed.changes.length, 1);
    assert.equal(changed.changes[0].candidate.record.cost.cache_write_1h, 21);
    assert.equal(changed.changes[0].candidate.record.cost.cache_write, 12.5);
    assert.equal(changed.changes[0].candidate.record.cost.input, 10);
    assert.equal(changed.changes[0].candidate.record.cost.output, 30);
  });

  await t.test('Batch and promotional rows stay outside the standard tariff', async () => {
    const batch = await run({
      card: editCard((item) => {
        item.prices.find((entry) => entry.type === 'input_token_batch').price = '6';
        item.prices.find((entry) => entry.type === 'input_token_batch_chat').discount = 0.4;
      }),
    });
    assert.equal(batch.row.status, 'unchanged');
    assert.equal(batch.changes.length, 0);
    assert.equal(batch.row.observed.sourcePrice.cache_write_1h, 20);
  });

  await t.test('missing required evidence or malformed exact identities fail without a candidate', async () => {
    const missingCache = await run({ omit: sourceId + '--cache' });
    assert.equal(missingCache.row.status, 'failed');
    assert.equal(missingCache.changes.length, 0);

    const missingRate = await run({
      card: editCard((item) => {
        item.prices = item.prices.filter(
          (entry) => entry.type !== 'input_token_cache_creation_1h',
        );
      }),
    });
    assert.equal(missingRate.row.status, 'failed');
    assert.equal(missingRate.changes.length, 0);

    const duplicateRate = await run({
      card: editCard((item) => {
        const row = item.prices.find((entry) => entry.type === 'input_token_cache_creation_1h');
        item.prices.push(structuredClone(row));
      }),
    });
    assert.equal(duplicateRate.row.status, 'failed');
    assert.equal(duplicateRate.changes.length, 0);

    const wrongRegion = await run({
      card: editCard((item) => {
        item.serviceSites = ['ap-southeast-1'];
      }),
    });
    assert.equal(wrongRegion.row.status, 'failed');
    assert.equal(wrongRegion.changes.length, 0);

    const unknownCharge = await run({
      card: editCard((item) => {
        item.prices.push({
          priceUnit: '每百万tokens',
          price: '99',
          ntmItemCode: 'sfm_inference_public_cn',
          timeBand: 'standard',
          ntmAmountType: 'input_token_unknown',
          type: 'input_token_unknown',
        });
      }),
    });
    assert.equal(unknownCharge.row.status, 'failed');
    assert.equal(unknownCharge.changes.length, 0);
  });
});
