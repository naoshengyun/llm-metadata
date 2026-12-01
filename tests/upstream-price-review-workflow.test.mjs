import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const root = process.cwd();
const node = process.execPath;
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function observe(previous, candidate, output, observedAt) {
  return execFileSync(
    node,
    ['scripts/observe-price-review.mjs', previous, candidate, output, observedAt],
    {
      cwd: root,
      env: { ...process.env, GITHUB_RUN_ID: '31', GITHUB_RUN_ATTEMPT: '1' },
      encoding: 'utf8',
    },
  );
}

test('the real unchanged upstream entry persists 51 gaps and tracks business closure and reopening', (t) => {
  const work = mkdtempSync(join(tmpdir(), 'price-review-workflow-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const policy = read('data/cny/unified-policy.json');
  const upstream = read(join(policy.upstreamDirectory, 'source.json')).upstreamSha;
  const preparation = JSON.parse(
    execFileSync(
      node,
      [
        'scripts/sync-upstream.mjs',
        '--reviewed',
        '--repo',
        root,
        '--upstream',
        upstream,
        '--business',
        head,
        '--output',
        join(work, 'source'),
      ],
      { cwd: root, encoding: 'utf8' },
    ),
  );
  assert.equal(preparation.status, 'unchanged');
  assert.equal(preparation.upstream, upstream);
  assert.equal(preparation.candidate, undefined);

  const workflow = readFileSync('.github/workflows/naoshengyun-upstream-sync.yml', 'utf8');
  const observeStep = workflow
    .split('- name: Observe trusted missing-price coverage')[1]
    .split('- name: Validate the previous')[0];
  assert.match(observeStep, /steps\.prepare\.outcome == 'success'/);
  assert.doesNotMatch(observeStep, /candidate-ready/);
  assert.match(workflow, /observation:[\s\S]*needs\.check\.outputs\.observed == 'true'/);

  execFileSync(node, ['scripts/build-unified-cny.mjs', join(work, 'current')], {
    cwd: root,
    stdio: 'pipe',
  });
  const previous = join(work, 'previous-observation.json');
  const firstPath = join(work, 'first.json');
  observe(previous, join(work, 'current'), firstPath, '2026-12-01T01:00:00Z');
  const first = read(firstPath);
  assert.deepEqual(first.summary, { open: 51, new: 51, reopened: 0, closed: 0 });
  const qwen = first.open.filter(
    (gap) => gap.providerId === 'alibaba-cn' && gap.modelId === 'qwen4-max',
  );
  assert.equal(qwen.length, 1);
  assert.equal(qwen[0].endpoint, 'https://dashscope.aliyuncs.com/compatible-mode/v1');
  assert.equal(qwen[0].transition, 'new');

  const secondPath = join(work, 'second.json');
  observe(firstPath, join(work, 'current'), secondPath, '2026-12-01T02:00:00Z');
  const second = read(secondPath);
  assert.deepEqual(second.summary, { open: 51, new: 0, reopened: 0, closed: 0 });
  assert.deepEqual(second.changes, { new: [], reopened: [], closed: [] });
  assert.equal(second.open.find((gap) => gap.modelId === 'qwen4-max').since, qwen[0].since);

  const resolvedDirectory = join(work, 'resolved');
  execFileSync('mkdir', [resolvedDirectory]);
  const resolvedManifest = read(join(work, 'current/manifest.json'));
  const resolvedCoverage = read(join(work, 'current/coverage.json'));
  const resolvedQwen = resolvedCoverage.models.find(
    (row) => row.providerId === 'alibaba-cn' && row.modelId === 'qwen4-max',
  );
  Object.assign(resolvedQwen, {
    status: 'deferred',
    reason: 'approved-deferred-model',
    selected: false,
    syncable: false,
  });
  const resolvedBytes = Buffer.from(JSON.stringify(resolvedCoverage) + '\n');
  Object.assign(resolvedManifest, { candidateId: '2'.repeat(64), sourceSha: 'd'.repeat(40) });
  resolvedManifest.files['coverage.json'] = {
    bytes: resolvedBytes.length,
    sha256: digest(resolvedBytes),
  };
  writeFileSync(join(resolvedDirectory, 'manifest.json'), JSON.stringify(resolvedManifest));
  writeFileSync(join(resolvedDirectory, 'coverage.json'), resolvedBytes);
  const thirdPath = join(work, 'resolved.json');
  observe(secondPath, resolvedDirectory, thirdPath, '2026-12-01T03:00:00Z');
  const third = read(thirdPath);
  assert.deepEqual(third.summary, { open: 50, new: 0, reopened: 0, closed: 1 });
  assert.equal(third.changes.closed[0].modelId, 'qwen4-max');
  assert.equal(third.changes.closed[0].resolution, 'deferred');

  const fourthPath = join(work, 'settled.json');
  observe(thirdPath, resolvedDirectory, fourthPath, '2026-12-01T04:00:00Z');
  assert.deepEqual(read(fourthPath).summary, { open: 50, new: 0, reopened: 0, closed: 0 });

  const fifthPath = join(work, 'reopened.json');
  observe(fourthPath, join(work, 'current'), fifthPath, '2026-12-01T05:00:00Z');
  const fifth = read(fifthPath);
  assert.deepEqual(fifth.summary, { open: 51, new: 0, reopened: 1, closed: 0 });
  assert.equal(fifth.changes.reopened[0].modelId, 'qwen4-max');

  const invalidDirectory = join(work, 'invalid');
  execFileSync('mkdir', [invalidDirectory]);
  const invalidManifest = read(join(work, 'current/manifest.json'));
  const invalidCoverage = read(join(work, 'current/coverage.json'));
  delete invalidCoverage.models[0].providerId;
  const invalidBytes = Buffer.from(JSON.stringify(invalidCoverage) + '\n');
  invalidManifest.files['coverage.json'] = {
    bytes: invalidBytes.length,
    sha256: digest(invalidBytes),
  };
  writeFileSync(join(invalidDirectory, 'manifest.json'), JSON.stringify(invalidManifest));
  writeFileSync(join(invalidDirectory, 'coverage.json'), invalidBytes);
  const invalidOutput = join(work, 'invalid-observation.json');
  const beforeFailure = digest(readFileSync(fifthPath));
  const failed = spawnSync(
    node,
    [
      'scripts/observe-price-review.mjs',
      fifthPath,
      invalidDirectory,
      invalidOutput,
      '2026-12-01T06:00:00Z',
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_RUN_ID: '31', GITHUB_RUN_ATTEMPT: '1' },
    },
  );
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /providerId/);
  assert.equal(existsSync(invalidOutput), false);
  assert.equal(digest(readFileSync(fifthPath)), beforeFailure);

  const sixthPath = join(work, 'after-failure.json');
  observe(fifthPath, join(work, 'current'), sixthPath, '2026-12-01T06:00:00Z');
  assert.deepEqual(read(sixthPath).summary, { open: 51, new: 0, reopened: 0, closed: 0 });
});
