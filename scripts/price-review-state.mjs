/** Persist missing-price observations on an isolated append-only branch. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { githubApi } from './publish-upstream-sync.mjs';
import {
  observePriceReview,
  PRICE_REVIEW_URL,
  validatePriceReviewObservation,
} from './upstream-price-review.mjs';

const repository = 'naoshengyun/llm-metadata';
const route = '/repos/' + repository;
const branch = 'cny-price-review-state';
const filename = 'price-review.json';
const ref = 'refs/heads/' + branch;
const businessRef = 'refs/heads/naoshengyun';
const json = (value) => JSON.stringify(value) + '\n';

function apiFor(env, fetchApi) {
  assert.equal(env.GITHUB_REPOSITORY, repository);
  assert.equal(env.GITHUB_REF, businessRef);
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
  const bytes = Buffer.from(object.content, 'base64');
  const state = validatePriceReviewObservation(JSON.parse(bytes));
  const stateSha256 = createHash('sha256').update(bytes).digest('hex');
  return { revision, state, stateSha256 };
}

function producerIdentity(observation, env) {
  const runId = env.PRICE_REVIEW_PRODUCER_RUN_ID ?? env.GITHUB_RUN_ID;
  const attempt = env.PRICE_REVIEW_PRODUCER_ATTEMPT ?? env.GITHUB_RUN_ATTEMPT ?? '1';
  const expectedArtifact = 'cny-upstream-check-' + runId + '-' + attempt;
  const artifact = env.PRICE_REVIEW_ARTIFACT_NAME ?? expectedArtifact;
  assert.equal(
    observation.source.sourceSha,
    env.GITHUB_SHA,
    'Observation source does not match the workflow source',
  );
  assert.equal(
    observation.runtime.runId,
    runId,
    'Price review observation producer run ID mismatch',
  );
  assert.equal(
    observation.runtime.attempt,
    attempt,
    'Price review observation producer attempt mismatch',
  );
  assert.equal(
    observation.runtime.url,
    'https://github.com/' + repository + '/actions/runs/' + runId,
  );
  assert.equal(
    artifact,
    expectedArtifact,
    'Price review artifact identity does not match the producer',
  );
  assert.equal(
    observation.artifact.name,
    expectedArtifact,
    'Observation was not downloaded from the exact producer artifact',
  );
}

async function checkBusinessSource(github, sourceSha) {
  const business = await github('read current trusted business ref', '/git/ref/heads/naoshengyun');
  assert.equal(business.ref, businessRef);
  assert.equal(business.object.type, 'commit');
  assert.equal(
    business.object.sha,
    sourceSha,
    'Trusted business source advanced; reject the stale observation',
  );
}

function sameObservation(observation, current) {
  const comparable = {
    ...observation,
    runtime: { ...observation.runtime, attempt: current.runtime.attempt },
    artifact: { ...current.artifact },
  };
  try {
    assert.deepEqual(comparable, current);
    return true;
  } catch {
    return false;
  }
}

export async function publishPriceReviewState(
  observation,
  { env = process.env, fetchApi = fetch, currentModels } = {},
) {
  validatePriceReviewObservation(observation);
  assert.ok(
    Array.isArray(currentModels),
    'Current complete coverage models are required for publication',
  );
  producerIdentity(observation, env);
  const github = apiFor(env, fetchApi);
  await checkBusinessSource(github, observation.source.sourceSha);
  const current = await readPriceReviewState({ env, fetchApi });

  // A rerun of an already published observation is read-only, even when the consumer attempt differs.
  if (current && sameObservation(observation, current.state)) return current.revision;

  const expectedRevision = current?.revision ?? null;
  assert.equal(
    observation.ledger.revision,
    expectedRevision,
    'Price review predecessor changed; recompute from the new trusted baseline',
  );
  if (current) {
    assert.equal(
      observation.ledger.stateSha256,
      current.stateSha256,
      'Price review predecessor state bytes changed; recompute required',
    );
  } else {
    assert.equal(
      observation.ledger.stateSha256,
      null,
      'Bootstrap observation must have a null predecessor SHA',
    );
  }

  if (current) {
    assert.ok(
      Date.parse(observation.observedAt) > Date.parse(current.state.observedAt),
      'Price review state already records a newer or conflicting observation',
    );
  }
  const expected = observePriceReview(current?.state ?? null, currentModels, {
    observedAt: observation.observedAt,
    source: observation.source,
    runtime: observation.runtime,
    ledger: observation.ledger,
    artifact: observation.artifact,
  });
  assert.deepEqual(
    expected,
    observation,
    'Observation transitions do not match the predecessor and current full coverage',
  );
  await checkBusinessSource(github, observation.source.sourceSha);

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
      parents: current ? [expectedRevision] : [],
    },
  });
  assert.match(commit, /^[a-f0-9]{40}$/);

  const expectedPointer = await github(
    'verify exact price review predecessor',
    '/git/ref/heads/' + branch,
    {
      allowMissing: true,
    },
  );
  assert.equal(
    expectedPointer?.object.sha ?? null,
    expectedRevision,
    'Price review predecessor changed during publication; retry from the new baseline',
  );
  // This is only the last business-ref read before mutation. Business and state refs
  // have no cross-ref transaction; a later business advance does not roll back a
  // successful state write, and the state readback below makes no freshness claim.
  await checkBusinessSource(github, observation.source.sourceSha);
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
  const receipt = await readPriceReviewState({ env, fetchApi });
  assert.equal(receipt?.revision, commit, 'Price review state readback revision mismatch');
  assert.deepEqual(receipt.state, observation, 'Price review state readback content mismatch');
  return commit;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [action, first, second] = process.argv.slice(2);
  if (action === 'read' && first && second) {
    const current = await readPriceReviewState();
    if (current) writeFileSync(first, json(current.state), { flag: 'wx' });
    writeFileSync(
      second,
      json({
        schemaVersion: 1,
        revision: current?.revision ?? null,
        stateSha256: current?.stateSha256 ?? null,
      }),
      { flag: 'wx' },
    );
  } else if (action === 'publish' && first && second) {
    const observation = JSON.parse(readFileSync(first, 'utf8'));
    const coverageBytes = readFileSync(second);
    assert.equal(
      createHash('sha256').update(coverageBytes).digest('hex'),
      observation.source.coverageSha256,
      'Current coverage bytes do not match the observation',
    );
    const coverage = JSON.parse(coverageBytes);
    assert.ok(Array.isArray(coverage.models), 'Current coverage models are required');
    const commit = await publishPriceReviewState(observation, { currentModels: coverage.models });
    console.log(JSON.stringify({ commit, url: PRICE_REVIEW_URL, summary: observation.summary }));
  } else {
    throw Error(
      'Usage: price-review-state.mjs read <state.json> <receipt.json> | publish <observation.json> <coverage.json>',
    );
  }
}
