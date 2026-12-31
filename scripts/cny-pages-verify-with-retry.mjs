#!/usr/bin/env node
/** Retry public verification within one deadline, resuming reads, with durable per-attempt diagnostics. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  appendFileSync,
  createWriteStream,
  mkdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { finished } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';

const DEFAULT_ATTEMPTS = 3;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 480_000;
// Throttling already pauses inside an attempt; the gap between attempts only absorbs a stalled run.
const DEFAULT_SLEEP_MS = 5000;
const DEFAULT_KILL_GRACE_MS = 5000;
// Starting an attempt with less time than this cannot finish; report the deadline instead.
const MIN_ATTEMPT_MS = 5000;
const DEFAULT_CONVERGENCE_BUDGET_MS = 120_000;

function options(argv) {
  const positional = [];
  const values = {
    attempts: DEFAULT_ATTEMPTS,
    timeout: DEFAULT_ATTEMPT_TIMEOUT_MS,
    sleep: DEFAULT_SLEEP_MS,
    killGrace: DEFAULT_KILL_GRACE_MS,
    deadline: 0,
    log: '',
  };
  for (const argument of argv) {
    if (!argument.startsWith('--')) positional.push(argument);
    else if (argument.startsWith('--attempts=')) values.attempts = Number(argument.slice(11));
    else if (argument.startsWith('--attempt-timeout-ms=')) values.timeout = Number(argument.slice(21));
    else if (argument.startsWith('--sleep-ms=')) values.sleep = Number(argument.slice(11));
    else if (argument.startsWith('--kill-grace-ms=')) values.killGrace = Number(argument.slice(16));
    else if (argument.startsWith('--deadline=')) values.deadline = Number(argument.slice(11));
    else if (argument.startsWith('--log=')) values.log = argument.slice(6);
    else throw new Error('Unknown option: ' + argument);
  }
  const [command, ...commandArgs] = positional;
  assert.ok(['verify', 'verify-release'].includes(command), 'Public verify command required');
  assert.ok(Number.isSafeInteger(values.attempts) && values.attempts >= 1 && values.attempts <= 20, 'Invalid attempts');
  assert.ok(Number.isSafeInteger(values.timeout) && values.timeout >= 1 && values.timeout <= 600_000, 'Invalid attempt timeout');
  assert.ok(Number.isSafeInteger(values.sleep) && values.sleep >= 0 && values.sleep <= 300_000, 'Invalid retry sleep');
  assert.ok(Number.isSafeInteger(values.killGrace) && values.killGrace >= 1 && values.killGrace <= 30_000, 'Invalid kill grace');
  assert.ok(Number.isSafeInteger(values.deadline) && values.deadline >= 0, 'Invalid deadline');
  assert.ok(values.log, 'A diagnostic log directory is required');
  return { command, commandArgs, ...values };
}

function diagnostic(stderr, progress) {
  let last = '';
  for (const line of stderr.split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry.kind === 'cny-pages-verify-progress') progress = entry;
      if (entry.kind === 'cny-pages-convergence')
        last = `${entry.status}: ${entry.actualSiteManifestSha256} -> ${entry.expectedSiteManifestSha256}`;
      if (entry.kind === 'cny-pages-verify-error')
        last = entry.path ? `${entry.path}: ${entry.error}` : entry.error;
      continue;
    } catch {}
    if (!last && /AssertionError|TimeoutError|HTTP [0-9]+|hash|byte length/.test(line)) last = line.trim();
  }
  return {
    progress: progress ?? { completed: 0, total: 0, lastPath: null },
    lastDiagnostic: last || progress?.lastPath || 'No verifier diagnostic emitted',
  };
}

let activeAttempt;
let interruptedBy;
const sleepController = new AbortController();

async function attempt(command, commandArgs, timeout, killGrace, number, log, env) {
  const startedAt = new Date();
  const record = {
    kind: 'cny-pages-verify-attempt',
    attempt: number,
    command,
    status: 'running',
    childPid: null,
    startedAt: startedAt.toISOString(),
    durationMs: 0,
    exitCode: null,
    signal: null,
    timedOut: false,
    interruptedBy: null,
    escalated: false,
    progress: { completed: 0, total: 0, lastPath: null },
    lastDiagnostic: 'Verification started',
  };
  const snapshot = join(log, `attempt-${number}.json`);
  const persist = () => {
    const temporary = snapshot + '.tmp';
    writeFileSync(temporary, JSON.stringify(record) + '\n');
    renameSync(temporary, snapshot);
  };
  const stdoutFile = createWriteStream(join(log, `attempt-${number}.stdout.log`));
  const stderrFile = createWriteStream(join(log, `attempt-${number}.stderr.log`));
  persist();
  const child = spawn(
    process.execPath,
    [resolve('scripts/cny-pages-release.mjs'), command, ...commandArgs],
    { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } },
  );
  record.childPid = child.pid ?? null;
  persist();
  let stdout = '';
  let stderr = '';
  let progress;
  let closing = false;
  let terminating = false;
  let terminationDiagnostic = '';
  let killTimer;
  const updateDiagnostics = () => {
    const details = diagnostic(stderr, progress);
    progress = details.progress;
    record.progress = progress;
    record.lastDiagnostic = terminationDiagnostic || details.lastDiagnostic;
    record.durationMs = Date.now() - startedAt.getTime();
    persist();
  };
  const writeStderr = (text) => {
    stderr += text;
    stderrFile.write(text);
    process.stderr.write(text);
    updateDiagnostics();
  };
  const escalate = () => {
    if (closing || record.escalated) return;
    record.escalated = true;
    terminationDiagnostic += '; child did not exit after SIGTERM; sending SIGKILL';
    writeStderr(JSON.stringify({ kind: 'cny-pages-verify-error', error: terminationDiagnostic }) + '\n');
    child.kill('SIGKILL');
  };
  const terminate = (signal, timedOut) => {
    if (closing || terminating) return;
    terminating = true;
    record.timedOut = timedOut;
    if (!timedOut) record.interruptedBy = signal;
    terminationDiagnostic = timedOut
      ? `Verification attempt exceeded ${timeout}ms`
      : `Verification attempt interrupted by ${signal}`;
    writeStderr(JSON.stringify({ kind: 'cny-pages-verify-error', error: terminationDiagnostic }) + '\n');
    child.kill('SIGTERM');
    killTimer = setTimeout(escalate, killGrace);
  };
  activeAttempt = { interrupt: (signal) => terminate(signal, false), escalate };
  const timer = setTimeout(() => terminate('SIGTERM', true), timeout);
  child.stdout.on('data', (bytes) => {
    stdout += bytes;
    stdoutFile.write(bytes);
  });
  child.stderr.on('data', (bytes) => writeStderr(bytes.toString()));
  child.on('error', (error) => writeStderr(error.stack + '\n'));
  const closed = new Promise((resolveClose) => {
    child.on('close', (exitCode, signal) => {
      closing = true;
      clearTimeout(timer);
      clearTimeout(killTimer);
      resolveClose([exitCode, signal]);
    });
  });
  const [exitCode, signal] = await closed;
  if (activeAttempt?.interrupt) activeAttempt = undefined;
  updateDiagnostics();
  record.status = 'finished';
  record.durationMs = Date.now() - startedAt.getTime();
  record.exitCode = exitCode;
  record.signal = signal;
  stdoutFile.end();
  stderrFile.end();
  await Promise.all([finished(stdoutFile), finished(stderrFile)]);
  appendFileSync(join(log, 'attempts.ndjson'), JSON.stringify(record) + '\n');
  persist();
  console.error(JSON.stringify(record));
  return { exitCode, stdout };
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    if (interruptedBy) {
      activeAttempt?.escalate();
      return;
    }
    interruptedBy = signal;
    sleepController.abort();
    activeAttempt?.interrupt(signal);
  });
}

const { command, commandArgs, attempts, timeout, sleep, killGrace, deadline, log } = options(
  process.argv.slice(2),
);
mkdirSync(log, { recursive: true });
const deadlineAt = deadline || Number.POSITIVE_INFINITY;
// Every attempt of a release check shares one read-back progress file, so retries only fill gaps.
const args =
  command === 'verify-release' ? [...commandArgs, join(resolve(log), 'progress.ndjson')] : commandArgs;
const budget = (name, fallback, limit) =>
  String(Math.max(1, Math.min(Number(process.env[name] ?? fallback), limit)));
let result = 'failed';
let attempted = 0;
for (let number = 1; number <= attempts && !interruptedBy; number += 1) {
  const left = deadlineAt - Date.now();
  if (left < MIN_ATTEMPT_MS) {
    result = 'timeout';
    break;
  }
  const attemptTimeout = Math.min(timeout, left);
  attempted = number;
  const run = await attempt(command, args, attemptTimeout, killGrace, number, log, {
    CNY_PAGES_VERIFY_BUDGET_MS: budget('CNY_PAGES_VERIFY_BUDGET_MS', 480_000, attemptTimeout),
    CNY_PAGES_CONVERGENCE_BUDGET_MS: budget(
      'CNY_PAGES_CONVERGENCE_BUDGET_MS',
      DEFAULT_CONVERGENCE_BUDGET_MS,
      Math.min(attemptTimeout, 180_000),
    ),
  });
  if (interruptedBy) break;
  if (run.exitCode === 0) {
    const receipt = JSON.parse(run.stdout);
    process.stdout.write(JSON.stringify(receipt) + '\n');
    result = 'verified';
    break;
  }
  if (Date.now() >= deadlineAt) {
    result = 'timeout';
    break;
  }
  if (number < attempts && !interruptedBy) {
    try {
      await delay(Math.max(0, Math.min(sleep, deadlineAt - Date.now())), undefined, {
        signal: sleepController.signal,
      });
    } catch (error) {
      if (!interruptedBy) throw error;
    }
  }
}
if (interruptedBy) result = 'interrupted';
writeFileSync(
  join(log, 'outcome.json'),
  JSON.stringify({
    kind: 'cny-pages-verify-outcome',
    command,
    result,
    attempts: attempted,
    deadline: Number.isFinite(deadlineAt) ? new Date(deadlineAt).toISOString() : null,
    finishedAt: new Date().toISOString(),
  }) + '\n',
);
for (const signal of ['SIGTERM', 'SIGINT']) process.removeAllListeners(signal);
if (interruptedBy) process.kill(process.pid, interruptedBy);
else if (result === 'timeout') {
  console.error(`Verification deadline reached after ${attempted} attempts; see ${join(log, 'attempts.ndjson')}`);
  process.exitCode = 1;
} else if (result !== 'verified') {
  console.error(`Verification failed after ${attempted} attempts; see ${join(log, 'attempts.ndjson')}`);
  process.exitCode = 1;
}
