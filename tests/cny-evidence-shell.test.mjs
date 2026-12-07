import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'cny-evidence-shell-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const script = (name, content) =>
    writeFileSync(join(bin, name), '#!/bin/sh\nset -eu\n' + content + '\n', { mode: 0o755 });
  const env = { ...process.env, PATH: bin + ':' + process.env.PATH };
  delete env.CNY_ZAI_EVIDENCE_DIR;
  return { root, script, env };
}

test('the upstream isolation wrapper runs with no evidence directory under nounset', (t) => {
  const { root, script, env } = fixture(t);
  mkdirSync(join(root, 'previous'));
  for (const name of ['npm', 'node', 'cmp']) script(name, ':');
  script('jq', 'case "$2" in *.upstreamDirectory*) echo data/upstream/12345678;; *) echo 2026-12-07T08:00:00Z;; esac');
  script('docker', 'printf "%s\\n" "$@" >> "$MOCK_DOCKER_LOG"');
  const log = join(root, 'docker.log');
  execFileSync('/bin/bash', ['scripts/check-upstream-sync.sh', root], {
    env: { ...env, MOCK_DOCKER_LOG: log },
  });
  const args = readFileSync(log, 'utf8');
  assert.match(args, /--network\nnone\n/);
  assert.doesNotMatch(args, /CNY_ZAI_EVIDENCE_DIR|\/zai-evidence/);
});

test('a corrupt promoted Pages archive does not skip the verified single-deploy fallback', (t) => {
  const { root, script, env } = fixture(t);
  const receipt = join(root, 'receipt.json');
  const sourceSha = 'a'.repeat(40);
  const siteManifestSha256 = 'b'.repeat(64);
  writeFileSync(receipt, JSON.stringify({ sourceSha, siteManifestSha256, runId: '31', runAttempt: '1' }));
  // The isolated Node image runs the suite without the Ubuntu host's jq package.
  script('jq', [
    'exec "' + process.execPath + '" -e',
    "'const f = require(\"node:fs\"); console.log(JSON.parse(f.readFileSync(process.argv[2]))[process.argv[1].slice(1)])'",
    '"$2" "$3"',
  ].join(' '));

  const valid = join(root, 'valid.tar');
  writeFileSync(join(root, 'site-manifest.json'), 'verified fallback\n');
  execFileSync('tar', ['-cf', valid, '-C', root, 'site-manifest.json']);
  script('gh', [
    'printf "%s\\n" "$7" >> "$MOCK_DOWNLOADS"',
    'mkdir -p "$9"',
    'case "$7" in',
    '  github-pages-promoted-31-1) echo corrupt > "$9/site.tar";;',
    '  github-pages-31-1) cp "$MOCK_VALID_TAR" "$9/site.tar";;',
    '  *) exit 2;;',
    'esac',
  ].join('\n'));
  script('node', [
    'test "$2" = verify-local',
    'test "$4" = "$MOCK_SOURCE" && test "$5" = "$MOCK_MANIFEST"',
    'grep -qx "verified fallback" "$3/site-manifest.json"',
  ].join('\n'));
  const log = join(root, 'downloads');
  const destination = join(root, 'release');
  execFileSync('/bin/bash', ['scripts/read-verified-cny-release.sh', receipt, destination, 'review'], {
    env: {
      ...env,
      MOCK_DOWNLOADS: log,
      MOCK_VALID_TAR: valid,
      MOCK_SOURCE: sourceSha,
      MOCK_MANIFEST: siteManifestSha256,
    },
    stdio: 'pipe',
  });
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), [
    'github-pages-promoted-31-1',
    'github-pages-31-1',
  ]);
  assert.equal(readFileSync(join(destination, 'site-manifest.json'), 'utf8'), 'verified fallback\n');
});
