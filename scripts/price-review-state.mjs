/** Persist missing-price observations on an isolated append-only branch. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { githubApi } from './publish-upstream-sync.mjs';
import { PRICE_REVIEW_URL, validatePriceReviewObservation } from './upstream-price-review.mjs';

const repository = 'naoshengyun/llm-metadata';
const route = '/repos/' + repository;
const branch = 'cny-price-review-state';
const filename = 'price-review.json';
const ref = 'refs/heads/' + branch;
const json = (value) => JSON.stringify(value) + '\n';

function apiFor(env, fetchApi) {
  assert.equal(env.GITHUB_REPOSITORY, repository);
  assert.equal(env.GITHUB_REF, 'refs/heads/naoshengyun');
  assert.ok(
    typeof env.GH_TOKEN === 'string' && /^[A-Za-z0-9._~+\/-]+={0,2}$/.test(env.GH_TOKEN),
    'Missing or invalid GitHub contents token',
  );
  return (operation, path, options) =>
    githubApi(fetchApi, operation, route + path, env.GH_TOKEN, options);
}

export async function readPriceReviewState({ env = process.env, fetchApi = fetch } = {}) {
  const github = apiFor(env, fetchApi);
  const pointer = await github('read price review state ref', '/git/ref/heads/' + branch, {
    allowMissing: true,
  });
  if (pointer === null) return null;
  assert.equal(pointer.ref, ref);
  assert.equal(pointer.object.type, 'commit');
  const revision = pointer.object.sha;
  assert.match(revision, /^[a-f0-9]{40}$/);
  const object = await github(
    'read price review state',
    '/contents/' + filename + '?ref=' + revision,
  );
  assert.equal(object.path, filename);
  assert.equal(object.encoding, 'base64');
  const state = validatePriceReviewObservation(JSON.parse(Buffer.from(object.content, 'base64')));
  return { revision, state };
}

export async function publishPriceReviewState(
  observation,
  { env = process.env, fetchApi = fetch } = {},
) {
  validatePriceReviewObservation(observation);
  assert.equal(
    observation.source.sourceSha,
    env.GITHUB_SHA,
    'Price review observation does not match the checked business source',
  );
  assert.equal(
    observation.runtime.runId,
    env.GITHUB_RUN_ID,
    'Price review observation run ID mismatch',
  );
  assert.equal(
    observation.runtime.attempt,
    env.GITHUB_RUN_ATTEMPT ?? '1',
    'Price review observation run attempt mismatch',
  );
  assert.equal(
    observation.runtime.url,
    'https://github.com/' + repository + '/actions/runs/' + env.GITHUB_RUN_ID,
  );
  const github = apiFor(env, fetchApi);
  const current = await readPriceReviewState({ env, fetchApi });
  if (current) {
    const order = Date.parse(observation.observedAt) - Date.parse(current.state.observedAt);
    assert.ok(order >= 0, 'Price review state already records a newer observation');
    if (order === 0) {
      const sameObservation = {
        ...observation,
        runtime: { ...observation.runtime, attempt: current.state.runtime.attempt },
      };
      assert.deepEqual(
        sameObservation,
        current.state,
        'Price review state already records a different observation at this time',
      );
      return current.revision;
    }
  }
  const bytes = Buffer.from(json(observation));
  assert.ok(
    bytes.length < 1_000_000,
    'Price review state exceeds the GitHub single-file read limit',
  );
  const { sha: blob } = await github('write price review state blob', '/git/blobs', {
    method: 'POST',
    body: { content: bytes.toString('base64'), encoding: 'base64' },
  });
  assert.match(blob, /^[a-f0-9]{40}$/);
  const { sha: tree } = await github('write isolated price review state tree', '/git/trees', {
    method: 'POST',
    body: { tree: [{ path: filename, mode: '100644', type: 'blob', sha: blob }] },
  });
  assert.match(tree, /^[a-f0-9]{40}$/);
  const { sha: commit } = await github('commit price review state', '/git/commits', {
    method: 'POST',
    body: {
      message: 'Missing price observation ' + observation.observedAt,
      author: {
        name: 'github-actions[bot]',
        email: '41898282+github-actions[bot]@users.noreply.github.com',
      },
      tree,
      parents: current ? [current.revision] : [],
    },
  });
  assert.match(commit, /^[a-f0-9]{40}$/);
  const next = current
    ? await github('advance price review state ref', '/git/refs/heads/' + branch, {
        method: 'PATCH',
        body: { sha: commit, force: false },
      })
    : await github('create price review state ref', '/git/refs', {
        method: 'POST',
        body: { ref, sha: commit },
      });
  assert.equal(next.ref, ref);
  assert.equal(next.object.sha, commit);
  return commit;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [action, path] = process.argv.slice(2);
  if (action === 'read' && path) {
    const current = await readPriceReviewState();
    if (current) writeFileSync(path, json(current.state), { flag: 'wx' });
  } else if (action === 'publish' && path) {
    const observation = JSON.parse(readFileSync(path, 'utf8'));
    const commit = await publishPriceReviewState(observation);
    console.log(JSON.stringify({ commit, url: PRICE_REVIEW_URL, summary: observation.summary }));
  } else {
    throw Error('Usage: price-review-state.mjs <read|publish> <json-path>');
  }
}
