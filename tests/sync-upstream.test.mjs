import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';

const script = resolve('scripts/sync-upstream.mjs');
const descriptionPath = 'i18n/descriptions/zh.json';
const descriptionInitial = JSON.stringify({
  keep: 'same',
  businessDelete: 'old',
  upstreamDelete: 'old',
  upstreamChange: 'old',
  shared: 'same-old',
  conflict: 'old',
  deleteEdit: 'old',
}, null, 2) + '\n';
function git(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
}
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'cny-sync-test-'));
  const repo = join(root, 'source');
  mkdirSync(repo);
  git(repo, 'init', '-b', 'main');
  git(repo, 'config', 'user.name', 'Fixture');
  git(repo, 'config', 'user.email', 'fixture@example.invalid');
  mkdirSync(join(repo, 'data'), { recursive: true });
  writeFileSync(join(repo, 'data/upstream.json'), '{"price":1}\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-m', 'upstream base');
  const base = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'switch', '-c', 'naoshengyun');
  writeFileSync(join(repo, 'data/cny-policy.json'), '{"USD":7}\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-m', 'owned policy');
  const business = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'switch', 'main');
  writeFileSync(join(repo, 'data/upstream.json'), '{"price":2}\n');
  mkdirSync(join(repo, '.github/workflows'), { recursive: true });
  writeFileSync(join(repo, '.github/workflows/new-name.yml'), 'on: [push]\njobs: {}\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-m', 'upstream update and workflow');
  const upstream = git(repo, 'rev-parse', 'HEAD');
  return { root, repo, base, business, upstream };
}
function prepare(f) {
  return spawnSync(process.execPath, [script, '--repo', f.repo, '--upstream', f.upstream,
    '--business', f.business, '--output', join(f.root, 'candidate')], { encoding: 'utf8' });
}

test('prepares a merge candidate without changing mirror or business and quarantines new upstream workflows', () => {
  const f = fixture();
  const result = prepare(f);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.status, 'candidate-ready');
  assert.equal(git(f.repo, 'rev-parse', 'main'), f.upstream);
  assert.equal(git(f.repo, 'rev-parse', 'naoshengyun'), f.business);
  assert.equal(readFileSync(join(f.root, 'candidate/data/cny-policy.json'), 'utf8'), '{"USD":7}\n');
  assert.equal(readFileSync(join(f.root, 'candidate/data/upstream.json'), 'utf8'), '{"price":2}\n');
  assert.deepEqual(report.quarantinedWorkflows, ['new-name.yml']);
  assert.equal(git(join(f.root, 'candidate'), 'merge-base', '--is-ancestor', f.upstream, 'HEAD'), '');
});

test('merge conflict leaves source branch refs and policy untouched and reports no publication', () => {
  const f = fixture();
  writeFileSync(join(f.repo, 'data/cny-policy.json'), '{"USD":8}\n');
  git(f.repo, 'add', '.');
  git(f.repo, 'commit', '-m', 'conflicting upstream policy');
  f.upstream = git(f.repo, 'rev-parse', 'HEAD');
  const result = prepare(f);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.status, 'failed');
  assert.equal(report.stage, 'merge');
  assert.equal(report.published, false);
  assert.equal(git(f.repo, 'rev-parse', 'main'), f.upstream);
  assert.equal(git(f.repo, 'rev-parse', 'naoshengyun'), f.business);
});

test('rejects a clean merge that changes an explicitly protected quote path', () => {
  const f = fixture();
  const result = spawnSync(process.execPath, [script, '--repo', f.repo, '--upstream', f.upstream,
    '--business', f.business, '--output', join(f.root, 'candidate'), '--protect', 'data/upstream.json'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.stage, 'protected-data');
  assert.match(report.error, /Protected paths changed/);
  assert.equal(report.published, false);
});

test('refuses candidate output inside the source repository', () => {
  const f = fixture();
  const result = spawnSync(process.execPath, [script, '--repo', f.repo, '--upstream', f.upstream,
    '--business', f.business, '--output', join(f.repo, 'nested-candidate')], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(JSON.parse(result.stdout).error, /outside the source repository/);
});

test('rejects linked workflow sources and destinations without moving external files', () => {
  for (const linkedPath of ['.github/workflows', '.github/upstream-workflows', '.github', '.github/workflows/new-name.yml', '.github/upstream-workflows/new-name.yml', 'cny-sync-report.json']) {
    const f = fixture();
    const external = join(f.root, 'external');
    mkdirSync(external);
    writeFileSync(join(external, 'sentinel.yml'), 'external sentinel\n');
    rmSync(join(f.repo, linkedPath), {recursive:true, force:true});
    mkdirSync(dirname(join(f.repo,linkedPath)),{recursive:true});
    symlinkSync(linkedPath.endsWith('.yml') || linkedPath.endsWith('.json') ? join(external,'sentinel.yml') : external, join(f.repo, linkedPath));
    git(f.repo, 'add', '.');
    git(f.repo, 'commit', '-m', 'malicious linked workflow path');
    f.upstream=git(f.repo, 'rev-parse', 'HEAD');
    const result=prepare(f);
    assert.equal(result.status, 1, linkedPath);
    assert.equal(JSON.parse(result.stdout).status, 'failed');
    assert.equal(readFileSync(join(external,'sentinel.yml'),'utf8'), 'external sentinel\n');
    assert.deepEqual(JSON.parse(result.stdout).published, false);
  }
});

const snapshotPaths = {
  'en.json': 'dist/api/all.json',
  'zh.json': 'dist/api/i18n/zh/all.json',
  'ja.json': 'dist/api/i18n/ja/all.json',
  'native.json': 'data/native-providers.json',
};
const snapshotBytes = '{"providers":[]}\n';
const policyPath = 'data/cny/unified-policy.json';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function put(repo, path, bytes) {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), bytes);
}

function commit(repo, message) {
  git(repo, 'add', '--all');
  git(repo, 'commit', '-m', message);
  return git(repo, 'rev-parse', 'HEAD');
}

function reviewedFixture(t, initialDescription = descriptionInitial) {
  const root = mkdtempSync(join(tmpdir(), 'cny-reviewed-sync-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'source');
  mkdirSync(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Fixture');
  git(repo, 'config', 'user.email', 'fixture@example.invalid');
  for (const path of Object.values(snapshotPaths)) put(repo, path, snapshotBytes);
  put(repo, '.github/workflows/build.yml', 'on: [push]\n');
  put(repo, 'README.md', 'Common text\n');
  put(repo, descriptionPath, initialDescription);
  const common = commit(repo, 'common upstream and business ancestor');
  put(repo, 'upstream.txt', 'Already reflected in the business tree\n');
  const previousUpstream = commit(repo, 'reviewed upstream version');
  const directory = `data/upstream/${previousUpstream.slice(0, 8)}`;
  git(repo, 'switch', '-q', '-c', 'naoshengyun', common);
  put(repo, 'upstream.txt', 'Already reflected in the business tree\n');
  rmSync(join(repo, '.github/workflows/build.yml'));
  put(repo, '.github/workflows/review.yml', 'on: [pull_request]\n');
  const policy = `{"upstreamDirectory": ${JSON.stringify(directory)}, "asOf": "2026-11-18T00:00:00+08:00", "lifecycle": {}}\n`;
  put(repo, policyPath, policy);
  put(repo, 'data/cny/official-catalog.json', '{"official":true}\n');
  const source = {
    upstreamSha: previousUpstream,
    repository: 'https://github.com/basellm/llm-metadata',
    files: Object.fromEntries(Object.entries(snapshotPaths).map(([file, path]) => [file, { path, sha256: sha256(snapshotBytes) }])),
    snapshotAt: '2026-11-18T05:58:22Z',
  };
  put(repo, 'data/upstream/24d3f35c/source.json', JSON.stringify(source));
  for (const name of Object.keys(snapshotPaths)) put(repo, `${directory}/${name}`, snapshotBytes);
  put(repo, `${directory}/source.json`, JSON.stringify(source));
  const business = commit(repo, 'business policy and controlled workflow');
  git(repo, 'switch', '-q', 'main');
  return { root, repo, common, previousUpstream, directory, business, policy };
}

function prepareReviewed(f, upstream, output = join(f.root, 'candidate'), env = process.env) {
  const result = spawnSync(process.execPath, [script, '--reviewed', '--repo', f.repo,
    '--upstream', upstream, '--business', f.business, '--output', output], { encoding: 'utf8', env });
  return { ...result, report: JSON.parse(result.stdout) };
}

test('reviewed sync reports the already pinned upstream without cloning a candidate', t => {
  const f = reviewedFixture(t);
  const { status, report } = prepareReviewed(f, f.previousUpstream);
  assert.equal(status, 0, JSON.stringify(report));
  assert.equal(report.status, 'unchanged');
  assert.equal(report.upstream, f.previousUpstream);
  assert.equal(report.previousUpstream, f.previousUpstream);
  assert.equal(report.business, f.business);
  assert.equal(existsSync(join(f.root, 'candidate')), false);
});

test('reviewed sync pins upstream bytes while preserving controlled workflows and business ancestry', t => {
  const f = reviewedFixture(t);
  const changedBytes = '{"providers":[{"id":"changed"}]}\n';
  put(f.repo, snapshotPaths['en.json'], changedBytes);
  put(f.repo, '.github/workflows/build.yml', 'on: [push, schedule]\n');
  put(f.repo, '.github/workflows/review.yml', 'on: [push]\n');
  put(f.repo, 'README.md', 'New upstream text\n');
  const upstream = commit(f.repo, 'changed upstream catalog, docs and workflow names');
  const { status, report } = prepareReviewed(f, upstream);
  assert.equal(status, 0, JSON.stringify(report));
  assert.equal(report.status, 'candidate-ready');
  assert.equal(report.upstream, upstream);
  assert.equal(report.previousUpstream, f.previousUpstream);
  assert.equal(report.business, f.business);
  assert.equal(git(report.output, 'rev-parse', 'HEAD'), report.candidate);
  assert.equal(git(report.output, 'show', '-s', '--format=%P', 'HEAD'), f.business);
  assert.equal(git(report.output, 'rev-parse', 'HEAD:.github/workflows'),
    git(f.repo, 'rev-parse', `${f.business}:.github/workflows`));
  assert.deepEqual(report.quarantinedWorkflows, ['build.yml', 'review.yml']);
  assert.equal(readFileSync(join(report.output, '.github/upstream-workflows/build.yml'), 'utf8'), 'on: [push, schedule]\n');
  assert.equal(readFileSync(join(report.output, '.github/upstream-workflows/review.yml'), 'utf8'), 'on: [push]\n');
  const newDirectory = `data/upstream/${upstream.slice(0, 8)}`;
  assert.equal(readFileSync(join(report.output, policyPath), 'utf8'), f.policy.replace(f.directory, newDirectory));
  assert.equal(readFileSync(join(report.output, 'data/cny/official-catalog.json'), 'utf8'), '{"official":true}\n');
  assert.equal(readFileSync(join(report.output, 'README.md'), 'utf8'), 'New upstream text\n');
  const source = JSON.parse(readFileSync(join(report.output, newDirectory, 'source.json'), 'utf8'));
  assert.equal(source.upstreamSha, upstream);
  assert.equal(source.repository, 'https://github.com/basellm/llm-metadata');
  for (const [name, path] of Object.entries(snapshotPaths)) {
    const expected = name === 'en.json' ? changedBytes : snapshotBytes;
    assert.equal(readFileSync(join(report.output, newDirectory, name), 'utf8'), expected);
    assert.deepEqual(source.files[name], { path, sha256: sha256(expected) });
    assert.equal(readFileSync(join(report.output, f.directory, name), 'utf8'), snapshotBytes);
  }
  assert.equal(git(f.repo, 'rev-parse', 'main'), upstream);
  assert.equal(git(f.repo, 'rev-parse', 'naoshengyun'), f.business);
  assert.equal(git(report.output, 'status', '--porcelain'), '');
  const rerun = prepareReviewed(f, upstream, join(f.root, 'rerun'));
  assert.equal(rerun.status, 0, JSON.stringify(rerun.report));
  assert.equal(rerun.report.candidate, report.candidate);
});

test('reviewed sync reports conflicts against the pinned tree and removes the failed checkout', t => {
  const f = reviewedFixture(t);
  git(f.repo, 'switch', '-q', 'naoshengyun');
  put(f.repo, 'README.md', 'Owned text\n');
  f.business = commit(f.repo, 'edit README on the business branch');
  git(f.repo, 'switch', '-q', 'main');
  put(f.repo, 'README.md', 'New upstream text\n');
  const upstream = commit(f.repo, 'edit the same README line upstream');
  const { status, report } = prepareReviewed(f, upstream, join(f.root, 'candidate'), {
    ...process.env, LC_ALL: 'zh_CN.UTF-8', LANG: 'zh_CN.UTF-8', LANGUAGE: 'zh_CN',
  });
  assert.equal(status, 1, JSON.stringify(report));
  assert.equal(report.stage, 'merge');
  assert.match(report.error, /Upstream merge conflicts:.*README\.md/);
  assert.equal(report.published, false);
  assert.equal(existsSync(join(f.root, 'candidate')), false);
  assert.equal(git(f.repo, 'rev-parse', 'naoshengyun'), f.business);
});

test('reviewed sync semantically merges only one-sided or identical description changes', t => {
  const f = reviewedFixture(t);
  git(f.repo, 'switch', '-q', 'naoshengyun');
  put(f.repo, descriptionPath, JSON.stringify({
    keep: 'same',
    upstreamDelete: 'old',
    upstreamChange: 'old',
    shared: 'same on both sides',
    conflict: 'old',
    deleteEdit: 'old',
    businessNew: 'business addition',
  }, null, 2) + '\n');
  f.business = commit(f.repo, 'delete stale business descriptions');
  git(f.repo, 'switch', '-q', 'main');
  put(f.repo, descriptionPath, JSON.stringify({
    keep: 'same',
    businessDelete: 'old',
    upstreamChange: 'upstream edit',
    shared: 'same on both sides',
    conflict: 'old',
    deleteEdit: 'old',
    upstreamNew: 'upstream addition',
  }, null, 2) + '\n');
  const upstream = commit(f.repo, 'add and remove upstream descriptions');
  const { status, report } = prepareReviewed(f, upstream);
  assert.equal(status, 0, JSON.stringify(report));
  assert.deepEqual(report.semanticMerges, [descriptionPath]);
  const merged = JSON.parse(readFileSync(join(report.output, descriptionPath), 'utf8'));
  assert.deepEqual(merged, {
    keep: 'same',
    upstreamChange: 'upstream edit',
    shared: 'same on both sides',
    conflict: 'old',
    deleteEdit: 'old',
    businessNew: 'business addition',
    upstreamNew: 'upstream addition',
  });
  assert.equal(git(f.repo, 'rev-parse', 'naoshengyun'), f.business);
  assert.equal(git(f.repo, 'rev-parse', 'main'), upstream);
});

test('reviewed JSON merge fails closed for divergent edits and delete/edit collisions', t => {
  for (const mode of ['divergent', 'delete-edit']) {
    const f = reviewedFixture(t);
    const businessValue = JSON.parse(descriptionInitial);
    const upstreamValue = JSON.parse(descriptionInitial);
    if (mode === 'divergent') {
      businessValue.conflict = 'business edit';
      upstreamValue.conflict = 'upstream edit';
    } else {
      delete businessValue.deleteEdit;
      upstreamValue.deleteEdit = 'upstream edit after business deletion';
    }
    git(f.repo, 'switch', '-q', 'naoshengyun');
    put(f.repo, descriptionPath, JSON.stringify(businessValue));
    f.business = commit(f.repo, `business ${mode}`);
    git(f.repo, 'switch', '-q', 'main');
    put(f.repo, descriptionPath, JSON.stringify(upstreamValue));
    const upstream = commit(f.repo, `upstream ${mode}`);
    const { status, report } = prepareReviewed(f, upstream);
    assert.equal(status, 1, JSON.stringify(report));
    assert.equal(report.stage, 'merge');
    assert.ok(report.error.includes(descriptionPath), mode);
    assert.match(report.error, mode === 'divergent' ? /conflict/ : /deleteEdit/, mode);
    assert.equal(existsSync(join(f.root, 'candidate')), false);
    assert.equal(git(f.repo, 'rev-parse', 'naoshengyun'), f.business);
  }
});

test('reviewed JSON merge preserves string, object and nested __proto__ own properties', t => {
  const base = JSON.parse(`{
    "__proto__": "base string",
    "constructor": "safe own key",
    "nested": {"__proto__": {"left": "old left", "right": "old right"}},
    "businessDelete": "old",
    "upstreamChange": "old"
  }`);
  const f = reviewedFixture(t, JSON.stringify(base, null, 2) + '\n');
  const business = structuredClone(base);
  business['__proto__'] = 'business string';
  business.nested['__proto__'].left = 'business left';
  delete business.businessDelete;
  const upstream = structuredClone(base);
  upstream.nested['__proto__'].right = 'upstream right';
  upstream.upstreamChange = 'upstream edit';
  git(f.repo, 'switch', '-q', 'naoshengyun');
  put(f.repo, descriptionPath, JSON.stringify(business));
  f.business = commit(f.repo, 'business edits to dangerous JSON keys');
  git(f.repo, 'switch', '-q', 'main');
  put(f.repo, descriptionPath, JSON.stringify(upstream));
  const upstreamRevision = commit(f.repo, 'upstream edits to nested dangerous JSON keys');
  const { status, report } = prepareReviewed(f, upstreamRevision);
  assert.equal(status, 0, JSON.stringify(report));
  const merged = JSON.parse(readFileSync(join(report.output, descriptionPath), 'utf8'));
  assert.ok(Object.hasOwn(merged, '__proto__'));
  assert.equal(merged['__proto__'], 'business string');
  assert.equal(merged.constructor, 'safe own key');
  assert.ok(Object.hasOwn(merged.nested, '__proto__'));
  assert.deepEqual(merged.nested['__proto__'], {
    left: 'business left',
    right: 'upstream right',
  });
  assert.ok(!Object.hasOwn(merged, 'businessDelete'));
  assert.equal(merged.upstreamChange, 'upstream edit');
});

test('reviewed JSON merge fails closed on divergent edits below dangerous keys', t => {
  const base = JSON.parse('{"__proto__":{"nested":{"value":"old"}}}');
  const f = reviewedFixture(t, JSON.stringify(base, null, 2) + '\n');
  const business = structuredClone(base);
  const upstream = structuredClone(base);
  business['__proto__'].nested.value = 'business edit';
  upstream['__proto__'].nested.value = 'upstream edit';
  git(f.repo, 'switch', '-q', 'naoshengyun');
  put(f.repo, descriptionPath, JSON.stringify(business));
  f.business = commit(f.repo, 'business dangerous-key conflict');
  git(f.repo, 'switch', '-q', 'main');
  put(f.repo, descriptionPath, JSON.stringify(upstream));
  const upstreamRevision = commit(f.repo, 'upstream dangerous-key conflict');
  const { status, report } = prepareReviewed(f, upstreamRevision);
  assert.equal(status, 1, JSON.stringify(report));
  assert.equal(report.stage, 'merge');
  assert.ok(report.error.includes('__proto__/nested/value'), report.error);
  assert.equal(existsSync(join(f.root, 'candidate')), false);
});

test('reviewed sync refuses upstream edits to owned policy and Git checkout configuration', t => {
  const f = reviewedFixture(t);
  put(f.repo, 'data/cny/official-catalog.json', '{"official":false}\n');
  let upstream = commit(f.repo, 'upstream tries to add owned official quotes');
  let result = prepareReviewed(f, upstream);
  assert.equal(result.status, 1);
  assert.equal(result.report.stage, 'protected-data');
  assert.match(result.report.error, /Protected paths changed: data\/cny\/official-catalog\.json/);
  rmSync(join(f.repo, 'data/cny/official-catalog.json'));
  put(f.repo, 'dist/.gitattributes', '*.json filter=example\n');
  upstream = commit(f.repo, 'upstream tries to configure a checkout filter');
  result = prepareReviewed(f, upstream);
  assert.equal(result.status, 1);
  assert.equal(result.report.stage, 'protected-data');
  assert.match(result.report.error, /Unsupported \.gitattributes payload.*dist\/\.gitattributes/);
  assert.equal(existsSync(join(f.root, 'candidate')), false);
});

test('reviewed sync accepts whitelisted .gitattributes payloads but strips them from the candidate', t => {
  const f = reviewedFixture(t);
  // Matches the basellm/llm-metadata@2939a1e423 payload whitelisted in
  // scripts/reviewed-upstream-sync.mjs (`* text=auto eol=lf\n`).
  put(f.repo, '.gitattributes', '* text=auto eol=lf\n');
  const upstream = commit(f.repo, 'upstream adds a whitelisted .gitattributes');
  const result = prepareReviewed(f, upstream);
  assert.equal(result.status, 0, result.report.error);
  assert.equal(result.report.status, 'candidate-ready');
  const candidateRepo = join(f.root, 'candidate');
  // The candidate must NOT carry the `.gitattributes` path; upstream's attribute
  // configuration is projected back to the previously reviewed state.
  const listing = git(candidateRepo, 'ls-tree', '-r', '--name-only', 'HEAD');
  assert.ok(!listing.split('\n').some(path => path.toLowerCase().split('/').includes('.gitattributes')),
    `.gitattributes leaked into candidate: ${listing}`);
});

test('reviewed sync mirrors non-workflow .github/ files instead of merging them into the business tree', t => {
  const f = reviewedFixture(t);
  put(f.repo, '.github/dependabot.yml', 'version: 2\nupdates: []\n');
  put(f.repo, '.github/CODEOWNERS', '* @upstream\n');
  put(f.repo, '.github/ISSUE_TEMPLATE/bug.md', '---\nname: bug\n---\n');
  const upstream = commit(f.repo, 'upstream adds dependabot, CODEOWNERS and an issue template');
  const { status, report } = prepareReviewed(f, upstream);
  assert.equal(status, 0, report.error);
  assert.equal(report.status, 'candidate-ready');
  assert.deepEqual(report.mirroredGithubFiles.sort(), ['CODEOWNERS', 'ISSUE_TEMPLATE/bug.md', 'dependabot.yml']);
  // None of these files may appear at their original location in the candidate.
  for (const original of ['.github/dependabot.yml', '.github/CODEOWNERS', '.github/ISSUE_TEMPLATE/bug.md'])
    assert.equal(existsSync(join(report.output, original)), false, `${original} leaked into business tree`);
  // They are mirrored under .github/upstream-mirror/ preserving the relative path.
  assert.equal(readFileSync(join(report.output, '.github/upstream-mirror/dependabot.yml'), 'utf8'), 'version: 2\nupdates: []\n');
  assert.equal(readFileSync(join(report.output, '.github/upstream-mirror/CODEOWNERS'), 'utf8'), '* @upstream\n');
  assert.equal(readFileSync(join(report.output, '.github/upstream-mirror/ISSUE_TEMPLATE/bug.md'), 'utf8'), '---\nname: bug\n---\n');
});

test('reviewed sync refuses upstream writes into our quarantine areas', t => {
  for (const path of ['.github/upstream-workflows/sneaky.yml', '.github/upstream-mirror/sneaky.yml', 'docs/upstream-mirror/sneaky.md']) {
    const f = reviewedFixture(t);
    put(f.repo, path, 'on: [push]\n');
    const upstream = commit(f.repo, `upstream tries to write into ${path}`);
    const result = prepareReviewed(f, upstream);
    assert.equal(result.status, 1, `expected refusal for ${path}`);
    assert.equal(result.report.stage, 'protected-data');
    assert.match(result.report.error, /Upstream attempts to write into quarantine area/);
    assert.equal(existsSync(join(f.root, 'candidate')), false);
  }
});

test('reviewed sync keeps our AGENTS.md and mirrors the upstream version under docs/upstream-mirror/', t => {
  const f = reviewedFixture(t);
  // Business side carries its own AGENTS.md (added on the naoshengyun branch).
  git(f.repo, 'switch', '-q', 'naoshengyun');
  put(f.repo, 'AGENTS.md', '# Our fork agent rules\n');
  f.business = commit(f.repo, 'business adds its own AGENTS.md');
  git(f.repo, 'switch', '-q', 'main');
  // Upstream independently adds a different AGENTS.md plus a CLAUDE.md.
  put(f.repo, 'AGENTS.md', '# Basellm agent rules\n');
  put(f.repo, 'CLAUDE.md', '# Basellm Claude notes\n');
  const upstream = commit(f.repo, 'upstream adds agent workflow docs');
  const { status, report } = prepareReviewed(f, upstream);
  assert.equal(status, 0, report.error);
  assert.equal(report.status, 'candidate-ready');
  assert.deepEqual(report.mirroredAgentConfigs.sort(), ['AGENTS.md', 'CLAUDE.md']);
  // Business copy of AGENTS.md is preserved verbatim.
  assert.equal(readFileSync(join(report.output, 'AGENTS.md'), 'utf8'), '# Our fork agent rules\n');
  // Upstream versions are mirrored under docs/upstream-mirror/.
  assert.equal(readFileSync(join(report.output, 'docs/upstream-mirror/AGENTS.md'), 'utf8'), '# Basellm agent rules\n');
  assert.equal(readFileSync(join(report.output, 'docs/upstream-mirror/CLAUDE.md'), 'utf8'), '# Basellm Claude notes\n');
  // Upstream-only agent config does not appear at the root.
  assert.equal(existsSync(join(report.output, 'CLAUDE.md')), false);
});

test('reviewed sync rejects malformed snapshot inputs and commits outside the pinned lineage', t => {
  const f = reviewedFixture(t);
  let result = prepareReviewed(f, f.common);
  assert.equal(result.status, 1);
  assert.match(result.report.error, /does not descend from reviewed pin/);
  put(f.repo, snapshotPaths['zh.json'], 'broken JSON\n');
  const upstream = commit(f.repo, 'invalid catalog bytes');
  result = prepareReviewed(f, upstream);
  assert.equal(result.status, 1);
  assert.equal(result.report.stage, 'snapshot');
  assert.match(result.report.error, /Expected JSON object in dist\/api\/i18n\/zh\/all\.json/);
  assert.equal(existsSync(join(f.root, 'candidate')), false);
});
