import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { checkOfficialPrices } from '../scripts/check-official-cny.mjs';
import { adapter as qwenAdapter } from '../scripts/official-sources/alibaba-qwen4-max.mjs';

const sourceId = 'bailian-cny-qwen4-max';
const quoteId = 'dashscope--qwen4-max--cn-beijing-online-original-explicit';
const fixtureDir = 'tests/fixtures/official-check/acceptance-2026-11-19';
const original = gunzipSync(readFileSync(join(fixtureDir, sourceId + '.gz'))).toString('utf8');
assert.equal(
  createHash('sha256').update(original).digest('hex'),
  'f9ab98219a8bb55faa5765e9675fd0907d1ab881d6fe6ab56d90652dc946e696',
);

const originalCache = gunzipSync(readFileSync(join(fixtureDir, sourceId + '--cache.gz'))).toString(
  'utf8',
);

const originalRegion = gunzipSync(
  readFileSync(join(fixtureDir, sourceId + '--region.gz')),
).toString('utf8');

function editCard(edit) {
  const document = JSON.parse(original);
  const item = document.data.DataV2.data.data.list[0].items[0];
  assert.equal(item.model, 'qwen4-max');
  edit(item, document);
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

  async function run({ card = original, omit, cache, region, previous, attempt = attemptedAt } = {}) {
    const requests = [];
    const report = await checkOfficialPrices({
      baseline,
      attemptedAt: attempt,
      previous,
      getResponse: async (request) => {
        requests.push(request);
        if (omit === request.id) throw Error('Required evidence unavailable: ' + request.id);
        if (request.id === sourceId) assert.equal(request.method, 'POST');
        else assert.equal(request.method ?? 'GET', 'GET');
        let body = gunzipSync(readFileSync(join(fixtureDir, request.id + '.gz')));
        if (request.id === sourceId) body = Buffer.from(card);
        if (request.id === sourceId + '--cache' && cache) body = Buffer.from(cache);
        if (request.id === sourceId + '--region' && region) body = Buffer.from(region);
        return { url: request.url, body, obtainedAt: attempt, status: 200 };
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
    assert.match(changed.changes[0].candidate.record.description, /12\.5\/21/);
    assert.doesNotMatch(changed.changes[0].candidate.record.description, /12\.5\/20/);
  });

  await t.test('an unsuccessful inner console envelope cannot reuse price rows', async () => {
    const failed = await run({
      previous: unchanged.report,
      attempt: '2026-12-02T11:00:00Z',
      card: editCard((item, document) => {
        const inner = document.data.DataV2.data;
        inner.success = false;
        inner.codeEnum = 'ERROR';
        inner.code = '500';
        item.prices.find((entry) => entry.type === 'input_token_cache_creation_1h').price = '21';
      }),
    });
    assert.equal(failed.row.status, 'failed');
    assert.match(failed.row.reason, /inner.*not successful/i);
    assert.equal(failed.row.latestAttemptedAt, '2026-12-02T11:00:00Z');
    assert.equal(failed.row.latestSuccessfulAt, unchanged.report.attemptedAt);
    assert.equal(failed.changes.length, 0);

    const contradictory = await run({
      previous: unchanged.report,
      attempt: '2026-12-02T11:00:00Z',
      card: editCard((item, document) => {
        const inner = document.data.DataV2.data;
        inner.codeEnum = 'ERROR';
        inner.message = 'dashscope-model.ERROR';
        item.prices.find((entry) => entry.type === 'input_token_cache_creation_1h').price = '21';
      }),
    });
    assert.equal(contradictory.row.status, 'failed');
    assert.match(contradictory.row.reason, /contradictory|inconsistent/i);
    assert.equal(contradictory.row.latestAttemptedAt, '2026-12-02T11:00:00Z');
    assert.equal(contradictory.row.latestSuccessfulAt, unchanged.report.attemptedAt);
    assert.equal(contradictory.changes.length, 0);
  });

  await t.test('formal cache limits are parsed independently of code examples', async () => {
    const minimum2048 = originalCache.replaceAll('1,024', '2,048');
    assert.notEqual(minimum2048, originalCache);
    assert.ok(minimum2048.includes('缓存前缀最少为 2,048 Token。不足 2,048 Token'));
    assert.ok(minimum2048.includes('缓存前缀最少为 1024 Token'));

    const changed = await run({ cache: minimum2048 });
    assert.equal(changed.row.status, 'changed');
    assert.equal(changed.row.observed.conditions.cacheMinimumInputTokens, 2048);
    assert.equal(changed.row.difference.amounts, undefined);
    assert.equal(
      changed.row.difference.chargingConditions.before.declared.cacheMinimumInputTokens,
      1024,
    );
    assert.equal(
      changed.row.difference.chargingConditions.after.declared.cacheMinimumInputTokens,
      2048,
    );
    assert.equal(changed.changes.length, 1);
    assert.equal(changed.changes[0].candidate.record.conditions.cacheMinimumInputTokens, 2048);

    const withRate = await run({
      cache: minimum2048,
      card: changeRate('input_token_cache_creation_1h', '21'),
    });
    assert.equal(withRate.row.status, 'changed');
    assert.deepEqual(Object.keys(withRate.row.difference).sort(), [
      'amounts',
      'chargingConditions',
    ]);
    assert.equal(withRate.changes.length, 1);
    assert.equal(withRate.changes[0].candidate.record.cost.cache_write_1h, 21);
    assert.equal(withRate.changes[0].candidate.record.conditions.cacheMinimumInputTokens, 2048);
    assert.match(withRate.changes[0].candidate.record.description, /12\.5\/21/);
    assert.match(withRate.changes[0].candidate.record.description, /minimum cache prefix is 2048/);
    assert.doesNotMatch(withRate.changes[0].candidate.record.description, /12\.5\/20|1024 tokens/);

    const catalog = JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8'));
    catalog.records = catalog.records.map((record) =>
      record.id === quoteId ? withRate.changes[0].candidate.record : record,
    );
    const candidateCatalog = join(directory, 'changed-catalog.json');
    writeFileSync(candidateCatalog, JSON.stringify(catalog));
    const candidate = join(directory, 'changed-candidate');
    execFileSync(process.execPath, [
      'scripts/build-unified-cny.mjs',
      candidate,
      'data/cny/unified-policy.json',
      candidateCatalog,
      'data/cny/proposed-selection.json',
    ]);
    const native = JSON.parse(
      readFileSync(join(candidate, 'api/newapi/ratio_config.json'), 'utf8'),
    ).data;
    assert.equal(
      native.billing_expr['qwen4-max'],
      'tier("standard", p * 10 + cr * 0.5 + cc * 12.5 + cc1h * 21 + c * 30)',
    );
    const baselineNative = JSON.parse(
      readFileSync(join(baseline, 'api/newapi/ratio_config.json'), 'utf8'),
    ).data;
    assert.equal(
      Object.keys(native.billing_expr).length,
      Object.keys(baselineNative.billing_expr).length,
    );
    for (const [key, expression] of Object.entries(baselineNative.billing_expr))
      if (key !== 'qwen4-max') assert.equal(native.billing_expr[key], expression, key);
    const english = JSON.parse(readFileSync(join(candidate, 'api/all.json'), 'utf8'));
    const selected = english['alibaba-cn'].models['qwen4-max'].pricing_view.groups
      .flatMap((group) => group.quotes)
      .find((quote) => quote.selected);
    assert.equal(selected.sourcePrice.cache_write_1h, 21);
    assert.equal(selected.originalQuote.conditions.cacheMinimumInputTokens, 2048);
    assert.match(selected.originalQuote.description, /12\.5\/21/);
    assert.match(selected.originalQuote.description, /minimum cache prefix is 2048/);
  });

  await t.test('missing or conflicting formal cache limits fail despite examples', async () => {
    const rule =
      '缓存前缀最少为 1,024 Token。不足 1,024 Token 时不创建缓存，请求正常返回，按 TTL 统计的创建明细不返回。';
    assert.ok(originalCache.includes(rule));
    const missing = await run({ cache: originalCache.replaceAll(rule, '') });
    assert.equal(missing.row.status, 'failed');
    assert.match(missing.row.reason, /minimum.*(missing|ambiguous)/i);
    assert.equal(missing.changes.length, 0);

    const conflicting = await run({
      cache: originalCache.replaceAll(
        '不足 1,024 Token 时不创建缓存',
        '不足 2,048 Token 时不创建缓存',
      ),
    });
    assert.equal(conflicting.row.status, 'failed');
    assert.match(conflicting.row.reason, /minimum.*(missing|ambiguous|conflict)/i);
    assert.equal(conflicting.changes.length, 0);

    const scriptOnlyConflict = await run({
      cache: originalCache.replace(
        '不足 1,024 Token 时不创建缓存',
        '不足 2,048 Token 时不创建缓存',
      ),
    });
    assert.equal(scriptOnlyConflict.row.status, 'unchanged');
    assert.equal(scriptOnlyConflict.changes.length, 0);
  });

  await t.test('visible Basic Usage and usage-limit minimums must both exist and agree', async () => {
    const basicRule = '缓存前缀至少为 1,024 Token。';
    const usageRule =
      '缓存前缀最少为 1,024 Token。不足 1,024 Token 时不创建缓存，请求正常返回，按 TTL 统计的创建明细不返回。';
    assert.ok(originalCache.includes(basicRule) && originalCache.includes(usageRule));
    const withRate = changeRate('input_token_cache_creation_1h', '21');
    const removeRendered = (source, statement) => {
      const index = source.lastIndexOf(statement);
      assert.ok(index >= 0);
      return source.slice(0, index) + source.slice(index + statement.length);
    };
    const cases = [
      ['Basic Usage only changes', originalCache.replaceAll(basicRule, '缓存前缀至少为 2,048 Token。')],
      ['usage limits only change', originalCache.replaceAll(usageRule, usageRule.replaceAll('1,024', '2,048'))],
      ['rendered Basic Usage is removed', removeRendered(originalCache, basicRule)],
      ['rendered usage limits are removed', removeRendered(originalCache, usageRule)],
      ['only script mirrors remain', removeRendered(removeRendered(originalCache, basicRule), usageRule)],
    ];
    for (const [name, cache] of cases) {
      const failed = await run({
        cache,
        card: withRate,
        previous: unchanged.report,
        attempt: '2026-12-02T11:00:00Z',
      });
      assert.equal(failed.row.status, 'failed', name);
      assert.match(failed.row.reason, /visible|section|consistent|conflicting/i, name);
      assert.equal(failed.row.latestAttemptedAt, '2026-12-02T11:00:00Z', name);
      assert.equal(failed.row.latestSuccessfulAt, unchanged.report.attemptedAt, name);
      assert.equal(failed.changes.length, 0, name);
    }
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
    const missingBatch = await run({
      card: editCard((item) => {
        item.prices = item.prices.filter((entry) => entry.type !== 'input_token_batch_chat');
        item.prices.find((entry) => entry.type === 'input_token_cache_creation_1h').price = '21';
      }),
    });
    assert.equal(missingBatch.row.status, 'changed');
    assert.equal(missingBatch.row.observed.sourcePrice.cache_write_1h, 21);
    assert.equal(missingBatch.changes.length, 1);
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

  await t.test(
    'shared HTTP redirects preserve standards and supplemental GET semantics',
    async () => {
      const originalFetch = globalThis.fetch;
      t.after(() => {
        globalThis.fetch = originalFetch;
      });
      const finalUrl = 'https://bailian-cs.console.aliyun.com/registered-result';
      const transportTime = '2020-01-01T00:00:00Z';

      async function replay(source, redirectStatus) {
        const calls = [];
        globalThis.fetch = async (url, options = {}) => {
          calls.push({ url: String(url), ...options });
          if (String(url) === source.url) {
            if (redirectStatus && calls.length === 1)
              return new Response(null, {
                status: redirectStatus,
                headers: { location: finalUrl },
              });
            return new Response(original, { status: 200 });
          }
          if (String(url) === finalUrl) return new Response(original, { status: 200 });
          if (String(url) === qwenAdapter.supplemental[0].url)
            return new Response(originalCache, { status: 200 });
          if (String(url) === qwenAdapter.supplemental[1].url)
            return new Response(originalRegion, { status: 200 });
          throw Error('Unexpected official URL: ' + url);
        };
        const report = await checkOfficialPrices({
          baseline,
          attemptedAt: transportTime,
          adapters: [source],
        });
        return { calls, row: report.results.find((result) => result.id === quoteId) };
      }

      for (const status of [301, 302, 303, 307, 308]) {
        const source = { ...qwenAdapter, allowedFinalUrls: [finalUrl] };
        const { calls, row } = await replay(source, status);
        assert.equal(row.status, 'unchanged', String(status) + ': ' + row.reason);
        assert.equal(calls[0].method, 'POST');
        assert.equal(calls[0].body, qwenAdapter.body);
        const redirected = calls[1];
        if ([301, 302, 303].includes(status)) {
          assert.equal(redirected.method, 'GET', String(status));
          assert.equal(redirected.body, undefined, String(status));
          assert.equal(redirected.headers, undefined, String(status));
        } else {
          assert.equal(redirected.method, 'POST', String(status));
          assert.equal(redirected.body, qwenAdapter.body, String(status));
          assert.equal(
            redirected.headers['content-type'],
            'application/x-www-form-urlencoded',
            String(status),
          );
        }
        for (const supplemental of calls.slice(2)) {
          assert.equal(supplemental.method, 'GET');
          assert.equal(supplemental.body, undefined);
          assert.equal(supplemental.headers, undefined);
        }
      }

      const legacy = await replay({ ...qwenAdapter, method: 'GET', body: undefined });
      assert.equal(legacy.row.status, 'unchanged');
      assert.equal(legacy.calls[0].method, 'GET');
      assert.equal(legacy.calls[0].body, undefined);
      assert.equal(legacy.calls[0].headers, undefined);

      for (const supplemental of [
        { ...qwenAdapter.supplemental[0], method: 'POST', body: 'unreviewed' },
        { ...qwenAdapter.supplemental[0], method: 'PUT' },
        { ...qwenAdapter.supplemental[0], body: 'unexpected' },
      ]) {
        await assert.rejects(
          checkOfficialPrices({
            baseline,
            attemptedAt: transportTime,
            adapters: [{ ...qwenAdapter, supplemental: [supplemental] }],
            getResponse: async () => {
              throw Error('Invalid supplemental must not be fetched');
            },
          }),
          /supplemental.*GET/i,
        );
      }
    },
  );
});
