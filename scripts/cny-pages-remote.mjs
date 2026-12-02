/** Bounded, diagnostic public snapshot reads shared by snapshot and verification commands. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const MIN_RETRY_DELAY_MS = 500;
const FALLBACK_RETRY_DELAY_MS = 1000;
const MAX_FALLBACK_RETRY_DELAY_MS = 16_000;
const MAX_RETRY_DELAY_MS = 30_000;
const MAX_ATTEMPTS = 6;
const DEFAULT_BUDGET_MS = 480_000;
const HTTP_DATE =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/;

export const validPath = (path) =>
  /^(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+$/.test(path) &&
  !path.split('/').some((part) => part === '.' || part === '..');

// Wait at least what Retry-After asks for, and back off exponentially when it gives no useful hint.
export function retryDelay(value, streak, now) {
  const raw = typeof value === 'string' ? value.trim() : '';
  let requested;
  let retryAfter = null;
  if (/^\d+$/.test(raw)) {
    const seconds = Number(raw);
    if (Number.isSafeInteger(seconds)) {
      requested = seconds * 1000;
      retryAfter = raw;
    }
  } else if (HTTP_DATE.test(raw)) {
    const date = Date.parse(raw);
    if (Number.isFinite(date)) {
      requested = Math.max(0, date - now);
      retryAfter = raw;
    }
  }
  const fallback = Math.min(
    MAX_FALLBACK_RETRY_DELAY_MS,
    FALLBACK_RETRY_DELAY_MS * 2 ** Math.max(0, streak - 1),
  );
  const hinted = requested !== undefined && Number.isFinite(requested) ? requested : 0;
  return {
    waitMs: Math.min(MAX_RETRY_DELAY_MS, Math.max(MIN_RETRY_DELAY_MS, hinted, fallback)),
    retryAfter,
  };
}

function setting(value, fallback, maximum, label) {
  const parsed = Number(value ?? fallback);
  assert.ok(Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= maximum, label);
  return parsed;
}

export function createRemoteReader(options = {}) {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? delay;
  const fetchImpl = options.fetch ?? fetch;
  const report = options.report ?? ((entry) => console.error(JSON.stringify(entry)));
  const requestTimeoutMs = setting(
    options.requestTimeoutMs ?? process.env.CNY_PAGES_REQUEST_TIMEOUT_MS,
    30_000,
    30_000,
    'Invalid Pages request timeout',
  );
  // Eight minutes also bounds each existing wrapper attempt and fits the 25-minute review job.
  const budgetMs = setting(
    options.budgetMs ?? process.env.CNY_PAGES_VERIFY_BUDGET_MS,
    DEFAULT_BUDGET_MS,
    600_000,
    'Invalid Pages verification budget',
  );
  const deadline = now() + budgetMs;
  // One pause shared by every request: a throttled response holds back all reads, not just its own.
  let pauseUntil = 0;
  let streak = 0;

  return async function remote(origin, path, options = {}) {
    assert.ok(validPath(path), 'Invalid site path: ' + path);
    const url = new URL(path, origin);
    assert.ok(url.protocol === 'https:' || url.hostname === '127.0.0.1', 'Use HTTPS for Pages');
    const remainingMs = () =>
      Math.min(deadline - now(), (options.deadline ?? Number.POSITIVE_INFINITY) - now());
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      assert.ok(remainingMs() > 0, `Pages verification budget exhausted for ${path}`);
      if (now() < pauseUntil) {
        await sleep(Math.max(0, Math.min(pauseUntil - now(), remainingMs())));
        assert.ok(remainingMs() > 0, `Pages verification budget exhausted for ${path}`);
      }
      const remaining = remainingMs();
      url.searchParams.set('cny-release-check', randomUUID());
      let response;
      try {
        response = await fetchImpl(url, {
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(Math.min(requestTimeoutMs, remaining)),
        });
      } catch (error) {
        report({ kind: 'cny-pages-verify-error', path, attempt, error: error.message });
        throw error;
      }
      if ([429, 503].includes(response.status) && attempt < MAX_ATTEMPTS) {
        await response.body?.cancel();
        const at = now();
        // Throttles that arrive during an active pause join it instead of compounding the backoff.
        if (at >= pauseUntil) streak += 1;
        const retry = retryDelay(response.headers.get('retry-after'), streak, at);
        pauseUntil = Math.max(pauseUntil, at + retry.waitMs);
        const waitMs = Math.max(0, Math.min(pauseUntil - at, remainingMs()));
        report({
          kind: 'cny-pages-verify-error',
          path,
          status: response.status,
          attempt,
          retryAfter: retry.retryAfter,
          requestedWaitMs: retry.waitMs,
          waitMs,
          error: `HTTP ${response.status}; retrying in ${waitMs}ms`,
        });
        continue;
      }
      if (response.ok) streak = 0;
      if (!response.ok)
        report({
          kind: 'cny-pages-verify-error',
          path,
          status: response.status,
          attempt,
          error: `HTTP ${response.status}`,
        });
      if (!response.ok) {
        const error = Object.assign(new Error(`HTTP ${response.status} for ${path}`), {
          status: response.status,
        });
        throw error;
      }
      try {
        return Buffer.from(await response.arrayBuffer());
      } catch (error) {
        report({ kind: 'cny-pages-verify-error', path, attempt, error: error.message });
        throw error;
      }
    }
  };
}

export const remote = createRemoteReader();
