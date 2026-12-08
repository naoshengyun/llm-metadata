/** Prove that the merged PR's required review build tested the same code tree being published. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const REVIEW_WORKFLOW = '.github/workflows/naoshengyun-cny-review.yml';
export const REVIEW_JOB = 'CNY reviewed build';
// The review job must have actually run these steps, not skipped them.
export const REQUIRED_STEPS = [
  'Require the simulated merge of the PR into the business branch',
  'Run price and publication regressions',
  'Build the simulated merge and fixed candidate',
  'Test the built page and the fixed HTTP JSON',
];
const sha40 = /^[0-9a-f]{40}$/;

function evidenceName(name, attempt) {
  const match = /^cny-review-([0-9a-f]{40})-([1-9][0-9]*)$/.exec(name);
  return match && Number(match[2]) === attempt ? match[1] : null;
}

/**
 * Find a successful review attempt for the merged head whose simulated merge has the published tree.
 * `api` reads GitHub REST paths; `git` exposes fetch/revParse/isAncestor on the published checkout.
 */
export async function findReviewedBuild({ api, git, repository, pull, merge }) {
  assert.ok(Number.isSafeInteger(pull.number) && pull.number > 0, 'Merged PR number');
  const head = pull.head?.sha;
  assert.match(head ?? '', sha40, 'Merged PR head');
  assert.match(merge, sha40, 'Merge commit');
  assert.equal(pull.merge_commit_sha, merge, 'The PR was not merged as this commit');
  assert.equal(git.revParse(merge + '^2'), head, 'The merge commit does not merge the PR head');
  const mergeTree = git.revParse(merge + '^{tree}');
  const query = new URLSearchParams({ event: 'pull_request', head_sha: head, per_page: '100' });
  const { workflow_runs: runs = [] } = await api(
    `/repos/${repository}/actions/workflows/naoshengyun-cny-review.yml/runs?${query}`,
  );
  const rejected = [];
  const candidates = runs
    .filter(
      (run) =>
        run.path === REVIEW_WORKFLOW &&
        run.event === 'pull_request' &&
        run.head_sha === head &&
        run.head_branch === pull.head.ref &&
        run.head_repository?.full_name === repository,
    )
    .sort((a, b) => b.id - a.id);
  for (const run of candidates) {
    const { artifacts = [] } = await api(
      `/repos/${repository}/actions/runs/${run.id}/artifacts?per_page=100`,
    );
    for (let attempt = run.run_attempt; attempt >= 1; attempt -= 1) {
      const label = `run ${run.id} attempt ${attempt}`;
      const { jobs = [] } = await api(
        `/repos/${repository}/actions/runs/${run.id}/attempts/${attempt}/jobs?per_page=100`,
      );
      const job = jobs.find((entry) => entry.name === REVIEW_JOB);
      if (!job || job.conclusion !== 'success' || job.head_sha !== head) {
        rejected.push(`${label}: ${REVIEW_JOB} ${job ? job.conclusion : 'absent'}`);
        continue;
      }
      const missing = REQUIRED_STEPS.filter(
        (name) => !job.steps?.some((step) => step.name === name && step.conclusion === 'success'),
      );
      if (missing.length) {
        rejected.push(`${label}: steps not run successfully: ${missing.join(', ')}`);
        continue;
      }
      const tested = [
        ...new Set(artifacts.map(({ name }) => evidenceName(name, attempt)).filter(Boolean)),
      ];
      if (tested.length !== 1) {
        rejected.push(`${label}: expected one review evidence artifact, found ${tested.length}`);
        continue;
      }
      const [testedSha] = tested;
      git.fetch(testedSha);
      const testedHead = git.revParse(testedSha + '^2');
      const testedBase = git.revParse(testedSha + '^1');
      const testedTree = git.revParse(testedSha + '^{tree}');
      if (testedHead !== head || !git.isAncestor(testedBase, merge + '^1')) {
        rejected.push(
          `${label}: simulated merge ${testedSha} does not merge this head into the business branch`,
        );
        continue;
      }
      if (testedTree !== mergeTree) {
        rejected.push(
          `${label}: tested tree ${testedTree} differs from published tree ${mergeTree}`,
        );
        continue;
      }
      return {
        pullRequest: pull.number,
        headSha: head,
        mergeSha: merge,
        tree: mergeTree,
        testedSha,
        testedBaseSha: testedBase,
        runId: run.id,
        runAttempt: attempt,
        jobId: job.id,
        jobUrl: job.html_url,
      };
    }
  }
  throw new Error(
    `No successful ${REVIEW_JOB} tested the published tree of PR #${pull.number} head ${head}` +
      (rejected.length ? ': ' + rejected.join('; ') : ': no review run found for this head'),
  );
}

export function gitCommands(cwd = process.cwd()) {
  const run = (args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  return {
    revParse: (rev) => run(['rev-parse', '--verify', rev]),
    fetch: (sha) => {
      try {
        run(['cat-file', '-e', sha + '^{commit}']);
      } catch {
        run(['fetch', '--no-tags', '--quiet', 'origin', sha]);
      }
    },
    isAncestor: (ancestor, descendant) => {
      try {
        execFileSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], { cwd });
        return true;
      } catch {
        return false;
      }
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [repository, pullPath, merge] = process.argv.slice(2);
  assert.ok(
    repository && pullPath && merge,
    'Usage: check-reviewed-build.mjs <owner/repo> <merged-pr.json> <merge-sha>',
  );
  const token = process.env.GH_TOKEN;
  assert.ok(token, 'GH_TOKEN is required');
  const { readFileSync } = await import('node:fs');
  const api = async (path) => {
    const response = await fetch('https://api.github.com' + path, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
    assert.ok(response.ok, `GitHub ${path} returned HTTP ${response.status}`);
    return response.json();
  };
  const evidence = await findReviewedBuild({
    api,
    git: gitCommands(),
    repository,
    pull: JSON.parse(readFileSync(pullPath)),
    merge,
  });
  console.log(JSON.stringify(evidence));
}
