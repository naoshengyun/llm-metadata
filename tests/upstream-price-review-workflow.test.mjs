import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { observePriceReview, priceReviewStateSha256 } from '../scripts/upstream-price-review.mjs';

const root = process.cwd();
const node = process.execPath;
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const snapshotPaths = {
  'en.json': 'dist/api/all.json',
  'zh.json': 'dist/api/i18n/zh/all.json',
  'ja.json': 'dist/api/i18n/ja/all.json',
  'native.json': 'data/native-providers.json',
};
const snapshotBytes = '{"providers":[]}\n';

function git(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
}

function put(repo, path, bytes) {
  const target = join(repo, path);
  execFileSync('mkdir', ['-p', dirname(target)]);
  writeFileSync(target, bytes);
}

function commit(repo, message) {
  git(repo, 'add', '--all');
  git(repo, 'commit', '-m', message);
  return git(repo, 'rev-parse', 'HEAD');
}

function reviewedFixture(t) {
  const work = mkdtempSync(join(tmpdir(), 'price-review-git-fixture-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const repo = join(work, 'source');
  execFileSync('mkdir', ['-p', repo]);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Fixture');
  git(repo, 'config', 'user.email', 'fixture@example.invalid');
  for (const path of Object.values(snapshotPaths)) put(repo, path, snapshotBytes);
  put(repo, '.github/workflows/build.yml', 'on: [push]\n');
  put(repo, 'README.md', 'Common text\n');
  const common = commit(repo, 'common ancestor');
  put(repo, 'upstream.txt', 'Reviewed upstream\n');
  const previousUpstream = commit(repo, 'reviewed upstream');
  const directory = 'data/upstream/' + previousUpstream.slice(0, 8);
  git(repo, 'switch', '-q', '-c', 'naoshengyun', common);
  put(repo, 'upstream.txt', 'Reviewed upstream\n');
  rmSync(join(repo, '.github/workflows/build.yml'));
  put(repo, '.github/workflows/review.yml', 'on: [pull_request]\n');
  const policy =
    '{"upstreamDirectory":"' + directory + '","asOf":"2026-11-18T00:00:00+08:00","lifecycle":{}}\n';
  put(repo, 'data/cny/unified-policy.json', policy);
  put(repo, 'data/cny/official-catalog.json', '{"official":true}\n');
  const source = {
    upstreamSha: previousUpstream,
    repository: 'https://github.com/basellm/llm-metadata',
    files: Object.fromEntries(
      Object.entries(snapshotPaths).map(([name, path]) => [
        name,
        { path, sha256: digest(snapshotBytes) },
      ]),
    ),
    snapshotAt: '2026-11-18T05:58:22Z',
  };
  put(repo, 'data/upstream/24d3f35c/source.json', JSON.stringify(source));
  for (const name of Object.keys(snapshotPaths)) put(repo, directory + '/' + name, snapshotBytes);
  put(repo, directory + '/source.json', JSON.stringify(source));
  const business = commit(repo, 'reviewed business');
  git(repo, 'switch', '-q', 'main');
  return { work, repo, previousUpstream, business, directory, policy };
}

function prepare(fixture, upstream, output) {
  return spawnSync(
    node,
    [
      'scripts/sync-upstream.mjs',
      '--reviewed',
      '--repo',
      fixture.repo,
      '--upstream',
      upstream,
      '--business',
      fixture.business,
      '--output',
      output,
    ],
    { cwd: root, encoding: 'utf8' },
  );
}

function receipt(path, observation, revision) {
  writeFileSync(
    path,
    JSON.stringify({
      schemaVersion: 1,
      revision,
      stateSha256: observation ? priceReviewStateSha256(observation) : null,
    }),
  );
}

function observe(previous, receiptPath, candidate, output, observedAt) {
  return execFileSync(
    node,
    ['scripts/observe-price-review.mjs', previous, receiptPath, candidate, output, observedAt],
    {
      cwd: root,
      env: { ...process.env, GITHUB_RUN_ID: '31', GITHUB_RUN_ATTEMPT: '1' },
      encoding: 'utf8',
    },
  );
}

function verifyBuiltLifecycle(t, status, inputs) {
  const work = mkdtempSync(join(tmpdir(), 'price-review-' + status + '-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const candidate = join(work, 'candidate');
  const args = inputs(work);
  execFileSync(node, ['scripts/build-unified-cny.mjs', candidate, ...args], {
    cwd: root,
    stdio: 'pipe',
  });
  const coverage = read(join(candidate, 'coverage.json'));
  const targets = coverage.models.filter((row) => row.status === status);
  assert.ok(targets.length > 0, 'The real builder must produce ' + status);
  const targetIds = new Set(targets.map(tuple));
  const previousModels = coverage.models.map((row) =>
    targetIds.has(tuple(row))
      ? { ...row, status: 'missing', reason: 'missing-cost', selected: false, syncable: false }
      : row,
  );
  const previous = observePriceReview(null, previousModels, {
    observedAt: '2026-12-01T01:00:00Z',
    source: {
      candidateId: '1'.repeat(64),
      sourceSha: 'a'.repeat(40),
      upstreamSha: 'b'.repeat(40),
      coverageSha256: 'c'.repeat(64),
    },
    runtime: {
      url: 'https://github.com/naoshengyun/llm-metadata/actions/runs/31',
      runId: '31',
      attempt: '1',
    },
    ledger: { revision: null, stateSha256: null },
    artifact: { name: 'cny-upstream-check-31-1' },
  });
  const previousPath = join(work, 'previous.json');
  writeFileSync(previousPath, JSON.stringify(previous) + '\n');
  const receiptPath = join(work, 'receipt.json');
  receipt(receiptPath, previous, '1'.repeat(40));
  const output = join(work, 'observation.json');
  observe(previousPath, receiptPath, candidate, output, '2026-12-01T02:00:00Z');
  const observed = read(output);
  assert.deepEqual(
    observed.changes.closed.map((gap) => gap.id),
    [...targetIds].sort(),
  );
  assert.ok(observed.changes.closed.every((gap) => gap.resolution === status));
  assert.equal(observed.summary.closed, targets.length);
}

test('real unified builder validation-held coverage closes gaps through the observation CLI', (t) => {
  verifyBuiltLifecycle(t, 'validation-held', (work) => {
    const selection = read('data/cny/proposed-selection.json');
    delete selection.selection['doubao-seedance-2-5-260628'];
    const path = join(work, 'selection.json');
    writeFileSync(path, JSON.stringify(selection));
    return ['data/cny/unified-policy.json', 'data/cny/official-catalog.json', path];
  });
});

test('real unified builder withdrawn coverage closes gaps through the observation CLI', (t) => {
  verifyBuiltLifecycle(t, 'withdrawn', (work) => {
    const key = 'kimi-k3.1-pro';
    const quoteId = 'cn-moonshot-kimi-k3.1-pro-standard';
    const policy = read('data/cny/unified-policy.json');
    policy.lifecycle[key] = [
      {
        state: 'withdrawn',
        quoteId,
        at: '2026-11-17T09:00:00+08:00',
        evidence: {
          url: 'https://platform.kimi.com/docs/pricing/chat',
          checkedAt: '2026-11-17',
          sha256: 'b'.repeat(64),
        },
      },
    ];
    const catalog = read('data/cny/official-catalog.json');
    catalog.records = catalog.records.filter((row) => row.id !== quoteId);
    const selection = read('data/cny/proposed-selection.json');
    delete selection.selection[key];
    const paths = ['policy.json', 'catalog.json', 'selection.json'].map((name) => join(work, name));
    writeFileSync(paths[0], JSON.stringify(policy));
    writeFileSync(paths[1], JSON.stringify(catalog));
    writeFileSync(paths[2], JSON.stringify(selection));
    return paths;
  });
});

function tuple(row) {
  return JSON.stringify([
    row.providerId,
    row.modelId,
    row.endpoint ?? row.upstreamPrice?.endpoint ?? 'endpoint-not-declared',
  ]);
}

test('self-contained unchanged fixture and live coverage reconcile dynamic gap sets', (t) => {
  const fixture = reviewedFixture(t);
  const prepared = prepare(fixture, fixture.previousUpstream, join(fixture.work, 'candidate'));
  assert.equal(prepared.status, 0, prepared.stderr);
  const preparation = JSON.parse(prepared.stdout);
  assert.equal(preparation.status, 'unchanged');
  assert.equal(preparation.candidate, undefined);
  assert.equal(existsSync(join(fixture.work, 'candidate')), false);

  const workflow = readFileSync('.github/workflows/naoshengyun-upstream-sync.yml', 'utf8');
  const observeStep = workflow
    .split('- name: Observe trusted missing-price coverage')[1]
    .split('- name: Validate the previous')[0];
  assert.match(observeStep, /steps\.prepare\.outcome == 'success'/);
  assert.doesNotMatch(observeStep, /candidate-ready/);
  assert.match(workflow, /producerRunId: \$\{\{ github\.run_id \}\}/);
  assert.match(workflow, /producerAttempt: \$\{\{ github\.run_attempt \}\}/);
  assert.match(workflow, /name: \$\{\{ needs\.check\.outputs\.artifact \}\}/);
  assert.match(
    workflow,
    /price-review-observation\.json" \\\n\s+"\$work\/previous\/coverage\.json"/,
  );

  const current = join(fixture.work, 'current');
  execFileSync(node, ['scripts/build-unified-cny.mjs', current], { cwd: root, stdio: 'pipe' });
  const currentCoverage = read(join(current, 'coverage.json'));
  const expectedIds = currentCoverage.models
    .filter((row) => row.status === 'missing')
    .map(tuple)
    .sort();
  const previous = join(fixture.work, 'previous-observation.json');
  const previousReceipt = join(fixture.work, 'previous-receipt.json');
  receipt(previousReceipt, null, null);
  const firstPath = join(fixture.work, 'first.json');
  observe(previous, previousReceipt, current, firstPath, '2026-12-01T01:00:00Z');
  const first = read(firstPath);
  assert.deepEqual(
    first.open.map((gap) => gap.id),
    expectedIds,
  );
  assert.deepEqual(first.summary, {
    open: expectedIds.length,
    new: expectedIds.length,
    reopened: 0,
    closed: 0,
  });
  assert.equal(first.ledger.revision, null);
  assert.equal(first.artifact.name, 'cny-upstream-check-31-1');

  const secondReceipt = join(fixture.work, 'second-receipt.json');
  receipt(secondReceipt, first, '1'.repeat(40));
  const secondPath = join(fixture.work, 'second.json');
  observe(firstPath, secondReceipt, current, secondPath, '2026-12-01T02:00:00Z');
  const second = read(secondPath);
  assert.deepEqual(
    second.open.map((gap) => gap.id),
    expectedIds,
  );
  assert.deepEqual(second.summary, { open: expectedIds.length, new: 0, reopened: 0, closed: 0 });
  assert.deepEqual(second.changes, { new: [], reopened: [], closed: [] });

  const target =
    currentCoverage.models.find(
      (row) =>
        row.status === 'missing' && row.providerId === 'alibaba-cn' && row.modelId === 'qwen4-max',
    ) ?? currentCoverage.models.find((row) => row.status === 'missing');
  if (target) {
    const resolved = join(fixture.work, 'resolved');
    execFileSync('mkdir', [resolved]);
    const manifest = read(join(current, 'manifest.json'));
    const coverage = read(join(current, 'coverage.json'));
    const resolvedRow = coverage.models.find((row) => tuple(row) === tuple(target));
    Object.assign(resolvedRow, {
      status: 'deferred',
      reason: 'approved-deferred-model',
      selected: false,
      syncable: false,
    });
    const bytes = Buffer.from(JSON.stringify(coverage) + '\n');
    Object.assign(manifest, { candidateId: '2'.repeat(64), sourceSha: 'd'.repeat(40) });
    manifest.files['coverage.json'] = { bytes: bytes.length, sha256: digest(bytes) };
    writeFileSync(join(resolved, 'manifest.json'), JSON.stringify(manifest));
    writeFileSync(join(resolved, 'coverage.json'), bytes);
    const thirdReceipt = join(fixture.work, 'third-receipt.json');
    receipt(thirdReceipt, second, '2'.repeat(40));
    const thirdPath = join(fixture.work, 'resolved.json');
    observe(secondPath, thirdReceipt, resolved, thirdPath, '2026-12-01T03:00:00Z');
    const third = read(thirdPath);
    assert.deepEqual(third.summary, {
      open: expectedIds.length - 1,
      new: 0,
      reopened: 0,
      closed: 1,
    });
    assert.deepEqual(
      third.changes.closed.map((gap) => gap.id),
      [tuple(target)],
    );

    const fourthReceipt = join(fixture.work, 'fourth-receipt.json');
    receipt(fourthReceipt, third, '3'.repeat(40));
    const fourthPath = join(fixture.work, 'settled.json');
    observe(thirdPath, fourthReceipt, resolved, fourthPath, '2026-12-01T04:00:00Z');
    assert.deepEqual(read(fourthPath).summary, {
      open: expectedIds.length - 1,
      new: 0,
      reopened: 0,
      closed: 0,
    });

    const fifthReceipt = join(fixture.work, 'fifth-receipt.json');
    receipt(fifthReceipt, read(fourthPath), '4'.repeat(40));
    const fifthPath = join(fixture.work, 'reopened.json');
    observe(fourthPath, fifthReceipt, current, fifthPath, '2026-12-01T05:00:00Z');
    const fifth = read(fifthPath);
    assert.deepEqual(fifth.summary, { open: expectedIds.length, new: 0, reopened: 1, closed: 0 });
    assert.deepEqual(
      fifth.changes.reopened.map((gap) => gap.id),
      [tuple(target)],
    );
  }

  const invalid = join(fixture.work, 'invalid');
  execFileSync('mkdir', [invalid]);
  const manifest = read(join(current, 'manifest.json'));
  const coverage = read(join(current, 'coverage.json'));
  coverage.models[0].status = 'misssing';
  const bytes = Buffer.from(JSON.stringify(coverage) + '\n');
  manifest.files['coverage.json'] = { bytes: bytes.length, sha256: digest(bytes) };
  writeFileSync(join(invalid, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(join(invalid, 'coverage.json'), bytes);
  const invalidOutput = join(fixture.work, 'invalid-observation.json');
  const invalidReceipt = join(fixture.work, 'invalid-receipt.json');
  receipt(invalidReceipt, second, '2'.repeat(40));
  const beforeFailure = digest(readFileSync(secondPath));
  const failed = spawnSync(
    node,
    [
      'scripts/observe-price-review.mjs',
      secondPath,
      invalidReceipt,
      invalid,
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
  assert.match(failed.stderr, /status/);
  assert.equal(existsSync(invalidOutput), false);
  assert.equal(digest(readFileSync(secondPath)), beforeFailure);
});

test('self-contained shallow repository prepares the same merge without external Git objects', (t) => {
  const fixture = reviewedFixture(t);
  put(fixture.repo, snapshotPaths['en.json'], '{"providers":[{"id":"changed"}]}\n');
  const upstream = commit(fixture.repo, 'new upstream');
  const shallow = join(fixture.work, 'shallow');
  execFileSync('git', [
    'clone',
    '-q',
    '--depth',
    '2',
    '--no-hardlinks',
    '--branch',
    'main',
    'file://' + fixture.repo,
    shallow,
  ]);
  git(shallow, 'fetch', '-q', '--depth', '2', 'origin', 'naoshengyun:naoshengyun');
  const prepared = prepare(
    { ...fixture, repo: shallow },
    upstream,
    join(fixture.work, 'shallow-candidate'),
  );
  assert.equal(prepared.status, 0, prepared.stderr);
  const report = JSON.parse(prepared.stdout);
  assert.equal(report.status, 'candidate-ready');
  assert.equal(report.previousUpstream, fixture.previousUpstream);
  assert.equal(git(report.output, 'show', '-s', '--format=%P', 'HEAD'), fixture.business);
  assert.equal(git(fixture.repo, 'rev-parse', 'main'), upstream);
  assert.equal(git(fixture.repo, 'rev-parse', 'naoshengyun'), fixture.business);
});
