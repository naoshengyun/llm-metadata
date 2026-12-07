import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
  return downloadArtifact(producer.runId, artifact, (directory) => {
    const report = JSON.parse(readFileSync(join(directory, 'result', 'official-check.json')));
    assert.equal(report.publishedVersion.sourceSha, parent);
    const pricing = report.responses['zai-international-standard'];
    const changes = report.changes.filter(({ evidence }) => evidence?.file === pricing?.file);
    if (!changes.length) return { ...producer, artifact, bytes: null, checks: [] };
    assert.equal(pricing.file, 'responses/zai-international-standard.body');
    assert.equal(pricing.status, 200);
    return {
      ...producer,
      artifact,
      bytes: readFileSync(join(directory, 'result', pricing.file)),
      checks: changes,
    };
  });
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
  return downloadArtifact(review.runId, artifact, (directory) =>
    digests.map((digest) => ({
      digest,
      bytes: readFileSync(join(directory, digest + '.md')),
      runId: String(review.runId),
      attempt: String(review.runAttempt),
      artifact,
    })),
  );
}
