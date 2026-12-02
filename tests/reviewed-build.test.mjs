import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REQUIRED_STEPS, findReviewedBuild } from '../scripts/check-reviewed-build.mjs';

const repository = 'naoshengyun/llm-metadata';
const head = 'a'.repeat(40);
const merge = 'b'.repeat(40);
const base = 'c'.repeat(40);
const tested = 'd'.repeat(40);
const tree = 'e'.repeat(40);

const pull = { number: 117, merge_commit_sha: merge, head: { sha: head, ref: 'feature' } };

function run(overrides = {}) {
  return {
    id: 46858436468,
    path: '.github/workflows/naoshengyun-cny-review.yml',
    event: 'pull_request',
    head_sha: head,
    head_branch: 'feature',
    head_repository: { full_name: repository },
    run_attempt: 2,
    ...overrides,
  };
}

const steps = (conclusion = 'success') => REQUIRED_STEPS.map((name) => ({ name, conclusion }));

function job(overrides = {}) {
  return {
    id: 9,
    name: 'CNY reviewed build',
    conclusion: 'success',
    head_sha: head,
    html_url: 'https://github.com/x/job/9',
    steps: steps(),
    ...overrides,
  };
}

function fixture({
  runs = [run()],
  jobs = { 1: [job({ conclusion: 'failure' })], 2: [job()] },
  artifacts,
  revs = {},
}) {
  const fetched = [];
  const names = artifacts ?? [{ name: `cny-review-${tested}-2` }];
  const api = async (path) => {
    if (path.includes('/workflows/naoshengyun-cny-review.yml/runs?')) {
      assert.match(path, new RegExp(`head_sha=${head}`));
      return { workflow_runs: runs };
    }
    const attempt = /\/attempts\/([0-9]+)\/jobs/.exec(path);
    if (attempt) return { jobs: jobs[attempt[1]] ?? [] };
    if (path.endsWith('/artifacts?per_page=100')) return { artifacts: names };
    throw new Error('unexpected ' + path);
  };
  const values = {
    [merge + '^2']: head,
    [merge + '^{tree}']: tree,
    [tested + '^2']: head,
    [tested + '^1']: base,
    [tested + '^{tree}']: tree,
    ...revs,
  };
  const git = {
    revParse: (rev) => {
      assert.ok(rev in values, 'unexpected rev ' + rev);
      return values[rev];
    },
    fetch: (sha) => fetched.push(sha),
    isAncestor: (ancestor, descendant) => ancestor === base && descendant === merge + '^1',
  };
  return { api, git, fetched };
}

test('the review build of the merged head is reused when it tested the published tree', async () => {
  const { api, git, fetched } = fixture({});
  const evidence = await findReviewedBuild({ api, git, repository, pull, merge });
  assert.deepEqual(evidence, {
    pullRequest: 117,
    headSha: head,
    mergeSha: merge,
    tree,
    testedSha: tested,
    testedBaseSha: base,
    runId: 46858436468,
    runAttempt: 2,
    jobId: 9,
    jobUrl: 'https://github.com/x/job/9',
  });
  // The simulated merge is fetched by SHA; its own SHA need not equal the merge commit.
  assert.deepEqual(fetched, [tested]);
});

test('a different code tree blocks reuse even when every check passed', async () => {
  const { api, git } = fixture({ revs: { [tested + '^{tree}']: 'f'.repeat(40) } });
  await assert.rejects(
    findReviewedBuild({ api, git, repository, pull, merge }),
    /differs from published tree/,
  );
});

test('a skipped or failed regression step does not count as an executed check', async () => {
  for (const conclusion of ['skipped', 'failure']) {
    const jobSteps = steps();
    jobSteps[1] = { ...jobSteps[1], conclusion };
    const { api, git } = fixture({ jobs: { 2: [job({ steps: jobSteps })], 1: [] } });
    await assert.rejects(
      findReviewedBuild({ api, git, repository, pull, merge }),
      /steps not run successfully: Run price and publication regressions/,
      conclusion,
    );
  }
});

test('runs for another branch, repository, workflow or head are ignored', async () => {
  for (const other of [
    { head_branch: 'other' },
    { head_repository: { full_name: 'someone/fork' } },
    { path: '.github/workflows/other.yml' },
    { head_sha: 'f'.repeat(40) },
    { event: 'push' },
  ]) {
    const { api, git } = fixture({ runs: [run(other)] });
    await assert.rejects(
      findReviewedBuild({ api, git, repository, pull, merge }),
      /no review run found/,
    );
  }
});

test('a simulated merge of another head or off the business branch is rejected', async () => {
  for (const revs of [{ [tested + '^2']: 'f'.repeat(40) }, { [tested + '^1']: 'f'.repeat(40) }]) {
    const { api, git } = fixture({ revs });
    await assert.rejects(
      findReviewedBuild({ api, git, repository, pull, merge }),
      /does not merge this head into the business branch/,
    );
  }
});

test('missing evidence, a failed latest attempt, or a mismatched merge blocks publication', async () => {
  const missing = fixture({ artifacts: [{ name: `cny-review-${tested}-1` }] });
  await assert.rejects(
    findReviewedBuild({ api: missing.api, git: missing.git, repository, pull, merge }),
    /expected one review evidence artifact, found 0/,
  );
  const failed = fixture({
    jobs: { 2: [job({ conclusion: 'failure' })], 1: [job({ conclusion: 'cancelled' })] },
  });
  await assert.rejects(
    findReviewedBuild({ api: failed.api, git: failed.git, repository, pull, merge }),
    /attempt 2: CNY reviewed build failure; .*attempt 1: CNY reviewed build cancelled/,
  );
  const wrongMerge = fixture({ revs: { [merge + '^2']: 'f'.repeat(40) } });
  await assert.rejects(
    findReviewedBuild({ api: wrongMerge.api, git: wrongMerge.git, repository, pull, merge }),
    /does not merge the PR head/,
  );
  await assert.rejects(
    findReviewedBuild({
      ...fixture({}),
      repository,
      pull: { ...pull, merge_commit_sha: head },
      merge,
    }),
    /not merged as this commit/,
  );
});
