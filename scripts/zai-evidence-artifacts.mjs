import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  adapter,
  verifyZaiResponseSet,
} from './official-sources/zai-international-standard.mjs';
import { findReviewedBuild, gitCommands } from './check-reviewed-build.mjs';

const positiveId = /^[1-9]\d*$/;
const sha40 = /^[0-9a-f]{40}$/;
const officialWorkflow = '.github/workflows/naoshengyun-official-price-check.yml';

export function officialProposalEvidence(message) {
  const matches = [
    ...message.matchAll(/^CNY official evidence run: ([1-9]\d*)\/attempts\/([1-9]\d*)$/gm),
  ];
  if (!matches.length) return null;
  assert.equal(matches.length, 1, 'Ambiguous official proposal evidence run');
  return { runId: matches[0][1], attempt: matches[0][2] };
}

const api = (path) => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8' }));
const git = (args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const repository = 'naoshengyun/llm-metadata';

function download(runId, name, consume) {
  assert.match(String(runId), positiveId);
  const directory = mkdtempSync(join(tmpdir(), 'cny-receipt-'));
  try {
    execFileSync('gh', [
      'run',
      'download',
      String(runId),
      '--repo',
      repository,
      '--name',
      name,
      '--dir',
      directory,
    ]);
    return consume(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function readZaiCheckEvidence(reportPath, base) {
  const report = JSON.parse(readFileSync(reportPath));
  if (base) assert.equal(report.publishedVersion.sourceSha, base);
  const pricing = report.responses[adapter.id];
  const checks = report.changes.filter(({ evidence }) => evidence?.file === pricing?.file);
  if (!checks.length) return { bytes: null, checks: [], source: null };

  const response = (id, url) => {
    const evidence = report.responses[id];
    assert.equal(evidence?.file, 'responses/' + id + '.body');
    assert.equal(evidence.requestedUrl, url);
    assert.ok(Date.parse(evidence.obtainedAt) >= Date.parse(report.attemptedAt));
    return { body: readFileSync(join(dirname(reportPath), evidence.file)), evidence };
  };
  const primary = response(adapter.id, adapter.url);
  const supplemental = new Map(
    adapter.supplemental.map(({ id, url }) => [id, response(adapter.id + '--' + id, url)]),
  );
  const source = verifyZaiResponseSet(primary, supplemental);
  for (const check of checks) {
    assert.ok(isDeepStrictEqual(check.evidence, pricing), 'Z.AI report response mismatch');
    assert.ok(isDeepStrictEqual(check.candidate?.record?.source, source), 'Z.AI report date mismatch');
  }
  return { bytes: primary.body, checks, source };
}

export async function readProposalPriceEvidence(head, options = {}) {
  const apiRead = options.api ?? api;
  const gitRead = options.git ?? git;
  const downloadArtifact = options.download ?? download;
  if (!head) return null;
  assert.match(head, sha40);
  const producer = officialProposalEvidence(gitRead(['show', '-s', '--format=%B', head]));
  if (!producer) return null;
  const parent = gitRead(['rev-parse', head + '^']);
  const address =
    '/repos/' + repository + '/actions/runs/' + producer.runId + '/attempts/' + producer.attempt;
  const run = await apiRead(address);
  assert.equal(run.path, officialWorkflow);
  assert.ok(['schedule', 'workflow_dispatch'].includes(run.event));
  assert.equal(run.head_branch, 'naoshengyun');
  assert.equal(run.head_sha, parent);
  assert.equal(run.head_repository?.full_name, repository);
  assert.equal(run.run_attempt, Number(producer.attempt));
  const { jobs } = await apiRead(address + '/jobs?per_page=100');
  assert.ok(
    jobs.some(
      (job) =>
        job.name === 'check' &&
        job.conclusion === 'success' &&
        job.steps.some(
          (step) =>
            step.name === 'Check official prices against the current verified release' &&
            step.conclusion === 'success',
        ) &&
        job.steps.some(
          (step) =>
            step.name === 'Archive official response bytes for this attempt' &&
            step.conclusion === 'success',
        ),
    ),
    'Official proposal evidence did not come from a successful price check',
  );
  const artifact = 'cny-official-check-' + producer.runId + '-' + producer.attempt;
  return downloadArtifact(producer.runId, artifact, (directory) => ({
    ...producer,
    artifact,
    ...readZaiCheckEvidence(join(directory, 'result', 'official-check.json'), parent),
  }));
}

export async function readMergedReviewEvidence(base, digests, options = {}) {
  const apiRead = options.api ?? api;
  const downloadArtifact = options.download ?? download;
  if (!digests.length) return [];
  assert.match(base, sha40);
  const pulls = await apiRead('/repos/' + repository + '/commits/' + base + '/pulls');
  const matches = pulls.filter(
    (pull) => pull.merge_commit_sha === base && pull.merged_at && pull.base?.ref === 'naoshengyun',
  );
  assert.equal(matches.length, 1, 'Business base has no unique merged review');
  const review = await findReviewedBuild({
    api: apiRead,
    git: options.reviewGit ?? gitCommands(),
    repository,
    pull: matches[0],
    merge: base,
  });
  const artifact = 'cny-zai-evidence-' + review.testedSha + '-' + review.runAttempt;
  return downloadArtifact(review.runId, artifact, (directory) => {
    const ledger = JSON.parse(readFileSync(join(directory, 'evidence.json')));
    return digests.map((digest) => ({
      digest,
      bytes: readFileSync(join(directory, digest + '.md')),
      sources: ledger.find(({ sha256 }) => sha256 === digest)?.sources ?? [],
      runId: String(review.runId),
      attempt: String(review.runAttempt),
      artifact,
    }));
  });
}
