import assert from 'node:assert/strict';
import test from 'node:test';
import { createRemoteReader, retryDelay } from '../scripts/cny-pages-remote.mjs';

const NOW = Date.parse('2026-11-30T08:38:28Z');

test('Retry-After is honored as a minimum and missing hints back off exponentially', () => {
  for (const value of [null, '', 'invalid', '-1', '0']) {
    assert.equal(retryDelay(value, 1, NOW).waitMs, 1000, String(value));
    assert.equal(retryDelay(value, 2, NOW).waitMs, 2000, String(value));
    assert.equal(retryDelay(value, 3, NOW).waitMs, 4000, String(value));
    assert.equal(retryDelay(value, 6, NOW).waitMs, 16_000, String(value));
  }
  assert.equal(retryDelay('1', 1, NOW).waitMs, 1000);
  assert.equal(retryDelay('5', 1, NOW).waitMs, 5000);
  assert.equal(retryDelay('120', 1, NOW).waitMs, 30_000);
  assert.equal(retryDelay(new Date(NOW + 7250).toUTCString(), 1, NOW).waitMs, 7000);
  assert.equal(retryDelay(new Date(NOW - 5000).toUTCString(), 2, NOW).waitMs, 2000);
});

function response(status, retryAfter = null, body = 'ok') {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => (name.toLowerCase() === 'retry-after' ? retryAfter : null) },
    body: { cancel: async () => {} },
    arrayBuffer: async () => Buffer.from(body),
  };
}

function controlled({ statuses, budgetMs = 10_000 }) {
  let now = 0;
  const calls = [];
  const waits = [];
  const diagnostics = [];
  const read = createRemoteReader({
    now: () => now,
    // Overlapping sleeps end at their own deadline, as concurrent timers do.
    sleep: async (ms) => {
      waits.push(ms);
      const start = now;
      await Promise.resolve();
      now = Math.max(now, start + ms);
    },
    fetch: async (url) => {
      calls.push({ path: new URL(url).pathname, at: now });
      const next =
        typeof statuses === 'function'
          ? statuses(new URL(url).pathname, calls.length)
          : statuses(calls.length);
      return next;
    },
    report: (entry) => diagnostics.push(entry),
    budgetMs,
    requestTimeoutMs: 1000,
  });
  return { read, calls, waits, diagnostics, now: () => now };
}

test('429 recovery waits with backoff and records only safe retry diagnostics', async () => {
  const fixture = controlled({
    statuses: (_path, call) =>
      call === 1
        ? response(429, '0')
        : call === 2
          ? response(429, '')
          : response(200, null, 'verified'),
  });
  const bytes = await fixture.read('https://example.invalid/', 'current.json');
  assert.equal(bytes.toString(), 'verified');
  assert.deepEqual(
    fixture.calls.map((call) => call.at),
    [0, 1000, 3000],
  );
  assert.deepEqual(fixture.waits, [1000, 2000]);
  assert.deepEqual(
    fixture.diagnostics
      .filter((entry) => entry.waitMs !== undefined)
      .map((entry) => ({
        path: entry.path,
        status: entry.status,
        attempt: entry.attempt,
        waitMs: entry.waitMs,
        retryAfter: entry.retryAfter,
      })),
    [
      { path: 'current.json', status: 429, attempt: 1, waitMs: 1000, retryAfter: '0' },
      { path: 'current.json', status: 429, attempt: 2, waitMs: 2000, retryAfter: null },
    ],
  );
  assert.ok(!JSON.stringify(fixture.diagnostics).includes('authorization'));
});

test('concurrent 429s share one pause instead of compounding the backoff', async () => {
  const seen = new Map();
  const fixture = controlled({
    statuses: (path) => {
      const count = (seen.get(path) ?? 0) + 1;
      seen.set(path, count);
      return count === 1 ? response(429, '0') : response(200, null, path);
    },
  });
  const [a, b, c] = await Promise.all(
    ['a.json', 'b.json', 'c.json'].map((path) => fixture.read('https://example.invalid/', path)),
  );
  assert.deepEqual([a, b, c].map(String), ['/a.json', '/b.json', '/c.json']);
  const retries = fixture.calls.filter((call) => call.at > 0);
  // All three waited for the same single pause, which a lone throttle would also have used.
  assert.deepEqual(
    retries.map((call) => call.at),
    [1000, 1000, 1000],
  );
});

test('a throttle pauses reads that had not yet been throttled', async () => {
  let throttled = false;
  const fixture = controlled({
    statuses: (path) => {
      if (path === '/a.json' && !throttled) {
        throttled = true;
        return response(429, '3');
      }
      return response(200, null, path);
    },
  });
  await fixture.read('https://example.invalid/', 'a.json');
  await fixture.read('https://example.invalid/', 'b.json');
  assert.deepEqual(
    fixture.calls.map((call) => [call.path, call.at]),
    [['/a.json', 0], ['/a.json', 3000], ['/b.json', 3000]],
  );
});

test('429 exhaustion and the shared time budget remain bounded with a controlled clock', async () => {
  const exhausted = controlled({ statuses: () => response(429, '0'), budgetMs: 60_000 });
  await assert.rejects(
    exhausted.read('https://example.invalid/', 'current.json'),
    (error) => {
      assert.equal(error.status, 429);
      assert.match(error.message, /HTTP 429 for current\.json/);
      return true;
    },
  );
  assert.equal(exhausted.calls.length, 6);
  assert.deepEqual(exhausted.waits, [1000, 2000, 4000, 8000, 16_000]);

  const budget = controlled({ statuses: () => response(503), budgetMs: 750 });
  await assert.rejects(
    budget.read('https://example.invalid/', 'current.json'),
    /budget exhausted.*current\.json/,
  );
  assert.equal(budget.calls.length, 1);
  assert.deepEqual(budget.waits, [750]);
});
