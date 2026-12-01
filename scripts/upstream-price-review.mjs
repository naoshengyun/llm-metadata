import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const PRICE_REVIEW_URL =
  'https://github.com/naoshengyun/llm-metadata/blob/cny-price-review-state/price-review.json';
const OPEN_EXCERPT_BYTES = 6_000;
const CLOSED_EXCERPT_BYTES = 2_500;
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const RUN_ID = /^[1-9]\d*$/;
const TRANSITIONS = new Set(['new', 'ongoing', 'reopened']);
const COVERAGE_STATUSES = new Set([
  'selected',
  'missing',
  'deferred',
  'excluded',
  'unsupported',
  'not-selected',
  'not-offered',
  'deprecated',
  'withdrawn',
  'validation-held',
]);
const CLOSURE_RESOLUTIONS = new Set([...COVERAGE_STATUSES, 'catalog-removed']);
CLOSURE_RESOLUTIONS.delete('missing');

const byId = (left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
const observationBytes = (value) => JSON.stringify(value) + '\n';
export const priceReviewStateSha256 = (value) =>
  createHash('sha256').update(observationBytes(value)).digest('hex');
const validText = (value) => typeof value === 'string' && value.length > 0 && value.length <= 4096;
const validTime = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));

function identityParts(identity) {
  return [identity.providerId, identity.modelId, identity.endpoint];
}

function canonicalId(identity) {
  return JSON.stringify(identityParts(identity));
}

function checkIdentity(identity) {
  assert.ok(
    identity && typeof identity === 'object' && !Array.isArray(identity),
    'Invalid price review identity',
  );
  for (const field of ['providerId', 'modelId', 'endpoint']) {
    assert.ok(validText(identity[field]), 'Invalid price review ' + field);
  }
  return {
    providerId: identity.providerId,
    modelId: identity.modelId,
    endpoint: identity.endpoint,
  };
}

function rowIdentity(row) {
  assert.ok(row && typeof row === 'object' && !Array.isArray(row), 'Invalid coverage model row');
  assert.ok(validText(row.providerId), 'Invalid coverage providerId');
  assert.ok(validText(row.modelId), 'Invalid coverage modelId');
  assert.ok(COVERAGE_STATUSES.has(row.status), 'Invalid coverage status: ' + row.status);
  const endpoint = row.endpoint ?? row.upstreamPrice?.endpoint ?? 'endpoint-not-declared';
  assert.ok(validText(endpoint), 'Invalid coverage endpoint');
  return checkIdentity({ providerId: row.providerId, modelId: row.modelId, endpoint });
}

function coverageIndex(models) {
  assert.ok(Array.isArray(models), 'Coverage model list is required');
  const indexed = new Map();
  for (const row of models) {
    const identity = rowIdentity(row);
    const id = canonicalId(identity);
    assert.ok(!indexed.has(id), 'Duplicate price review identity: ' + id);
    indexed.set(id, { id, identity, row });
  }
  return indexed;
}

function nextStep(row) {
  const reason = row.reason ?? 'missing-publishable-price';
  const currency = row.upstreamPrice?.sourceCurrency;
  if (reason === 'missing-original-CNY') {
    return '核对服务区域官方原始 CNY 价目、缓存计量/费率与区域端点能力，形成可审官方报价和 New API 计费表达式；证据齐备并经评审前不进入可发布价格。';
  }
  if (reason === 'missing-cost') {
    const source = validText(currency) ? '官方原始 ' + currency : '服务区域官方原始币种';
    return (
      '核对' +
      source +
      '完整价目、计费单位、实际计量与 New API 可表达性；未提供缓存收费证据的非缓存模型不附加强求缓存费率，证据齐备并经评审前不发布。'
    );
  }
  return '核对服务区域官方原始币种价目、收费条件和 New API 可表达性，形成可审报价；证据齐备并经评审前不进入可发布价格。';
}

function openGap(identity, row, transition, observedAt, since) {
  return {
    id: canonicalId(identity),
    ...identity,
    reason: row.reason ?? 'missing-publishable-price',
    nextStep: nextStep(row),
    since,
    transition,
    newSincePrevious: transition === 'new',
    reopened: transition === 'reopened',
  };
}

function closedGap(previous, row, observedAt) {
  return {
    id: previous.id,
    providerId: previous.providerId,
    modelId: previous.modelId,
    endpoint: previous.endpoint,
    previousReason: previous.reason,
    resolution: row?.status ?? 'catalog-removed',
    reason: row ? (row.reason ?? null) : 'catalog-removed',
    since: previous.since,
    closedAt: observedAt,
  };
}

function checkSource(source) {
  assert.ok(source && typeof source === 'object', 'Invalid price review source');
  assert.match(source.candidateId ?? '', DIGEST, 'Invalid price review candidate ID');
  assert.match(source.sourceSha ?? '', SHA, 'Invalid price review source SHA');
  assert.match(source.upstreamSha ?? '', SHA, 'Invalid price review upstream SHA');
  assert.match(source.coverageSha256 ?? '', DIGEST, 'Invalid price review coverage SHA');
  return source;
}

function checkRuntime(runtime) {
  assert.ok(runtime && typeof runtime === 'object', 'Invalid price review runtime');
  assert.ok(
    validText(runtime.url) &&
      runtime.url.startsWith('https://github.com/naoshengyun/llm-metadata/actions/runs/'),
    'Invalid price review runtime URL',
  );
  assert.match(runtime.runId ?? '', RUN_ID, 'Invalid price review run ID');
  assert.match(runtime.attempt ?? '', RUN_ID, 'Invalid price review run attempt');
  return runtime;
}

function checkLedger(ledger, previous = undefined) {
  assert.ok(ledger && typeof ledger === 'object', 'Invalid price review ledger predecessor');
  if (ledger.revision === null) {
    assert.equal(ledger.stateSha256, null, 'Bootstrap ledger must have a null state SHA');
  } else {
    assert.match(ledger.revision ?? '', SHA, 'Invalid ledger predecessor revision');
    assert.match(ledger.stateSha256 ?? '', DIGEST, 'Invalid ledger predecessor state SHA');
  }
  if (previous !== undefined) {
    if (previous === null) {
      assert.equal(ledger.revision, null, 'Bootstrap observation must not claim a predecessor');
      assert.equal(
        ledger.stateSha256,
        null,
        'Bootstrap observation must not claim predecessor bytes',
      );
    } else {
      assert.equal(
        ledger.stateSha256,
        priceReviewStateSha256(previous),
        'Ledger predecessor bytes differ from the supplied observation',
      );
    }
  }
  return ledger;
}

function checkArtifact(artifact, runtime) {
  assert.ok(artifact && typeof artifact === 'object', 'Invalid price review artifact identity');
  const expected = 'cny-upstream-check-' + runtime.runId + '-' + runtime.attempt;
  assert.equal(
    artifact.name,
    expected,
    'Price review artifact does not match its producing run and attempt',
  );
  return artifact;
}

function checkOpenGap(gap, observedAt) {
  const identity = checkIdentity(gap);
  assert.equal(gap.id, canonicalId(identity), 'Price review open identity mismatch');
  assert.ok(validText(gap.reason) && validText(gap.nextStep), 'Invalid open-gap guidance');
  assert.ok(
    validTime(gap.since) && validTime(gap.observedAt ?? gap.since),
    'Invalid open-gap timestamp',
  );
  assert.ok(
    Date.parse(gap.since) <= Date.parse(observedAt),
    'Open-gap since is after the observation time',
  );
  assert.ok(TRANSITIONS.has(gap.transition), 'Invalid open-gap transition');
  assert.equal(gap.newSincePrevious, gap.transition === 'new', 'Invalid new-gap marker');
  assert.equal(gap.reopened, gap.transition === 'reopened', 'Invalid reopened-gap marker');
  return gap;
}

function checkClosedGap(gap, observedAt) {
  const identity = checkIdentity(gap);
  assert.equal(gap.id, canonicalId(identity), 'Price review closed identity mismatch');
  assert.ok(validText(gap.previousReason), 'Invalid closed-gap previous reason');
  assert.ok(CLOSURE_RESOLUTIONS.has(gap.resolution), 'Invalid closed-gap resolution');
  assert.ok(gap.reason === null || validText(gap.reason), 'Invalid closed-gap reason');
  assert.ok(validTime(gap.since) && validTime(gap.closedAt), 'Invalid closed-gap timestamp');
  assert.ok(
    Date.parse(gap.since) <= Date.parse(gap.closedAt),
    'Closed-gap closedAt precedes its opening time',
  );
  assert.ok(
    Date.parse(gap.closedAt) <= Date.parse(observedAt),
    'Closed-gap closedAt is after the observation time',
  );
  return gap;
}

export function validatePriceReviewObservation(observation) {
  assert.ok(observation && typeof observation === 'object', 'Price review observation is required');
  assert.equal(observation.schemaVersion, 2, 'Unsupported price review observation schema');
  assert.ok(validTime(observation.observedAt), 'Invalid price review observation time');
  checkSource(observation.source);
  checkRuntime(observation.runtime);
  checkLedger(observation.ledger);
  checkArtifact(observation.artifact, observation.runtime);
  assert.ok(
    Array.isArray(observation.open) && Array.isArray(observation.closed),
    'Invalid price review identity lists',
  );
  const identities = new Set();
  for (const gap of observation.open) {
    checkOpenGap(gap, observation.observedAt);
    if (gap.transition !== 'ongoing') {
      assert.equal(
        gap.since,
        observation.observedAt,
        'New or reopened gap has an invalid opening time',
      );
    }
    assert.ok(!identities.has(gap.id), 'Duplicate price review identity: ' + gap.id);
    identities.add(gap.id);
  }
  for (const gap of observation.closed) {
    checkClosedGap(gap, observation.observedAt);
    assert.ok(!identities.has(gap.id), 'Duplicate price review identity: ' + gap.id);
    identities.add(gap.id);
  }
  assert.ok(
    observation.changes && typeof observation.changes === 'object',
    'Invalid price review changes',
  );
  for (const name of ['new', 'reopened', 'closed'])
    assert.ok(Array.isArray(observation.changes[name]), 'Invalid price review change list');
  for (const gap of observation.changes.new) checkOpenGap(gap, observation.observedAt);
  for (const gap of observation.changes.reopened) checkOpenGap(gap, observation.observedAt);
  for (const gap of observation.changes.closed) checkClosedGap(gap, observation.observedAt);
  const reconcile = (name, actualRows, expectedRows) => {
    const expectedById = new Map(expectedRows.map((gap) => [gap.id, gap]));
    assert.equal(
      actualRows.length,
      expectedRows.length,
      'Price review ' + name + ' has omitted or extra events',
    );
    for (const gap of actualRows) {
      const expected = expectedById.get(gap.id);
      assert.ok(expected, 'Price review ' + name + ' contains a duplicate or unexpected identity');
      assert.deepEqual(
        gap,
        expected,
        'Price review ' + name + ' row differs from its canonical transition',
      );
      expectedById.delete(gap.id);
    }
    assert.equal(expectedById.size, 0, 'Price review ' + name + ' has omitted or extra events');
  };
  reconcile(
    'changes.new',
    observation.changes.new,
    observation.open.filter((gap) => gap.transition === 'new'),
  );
  reconcile(
    'changes.reopened',
    observation.changes.reopened,
    observation.open.filter((gap) => gap.transition === 'reopened'),
  );
  reconcile(
    'changes.closed',
    observation.changes.closed,
    observation.closed.filter((gap) => gap.closedAt === observation.observedAt),
  );
  const expected = {
    open: observation.open.length,
    new: observation.changes.new.length,
    reopened: observation.changes.reopened.length,
    closed: observation.changes.closed.length,
  };
  assert.deepEqual(
    observation.summary,
    expected,
    'Price review summary does not match its transitions',
  );
  return observation;
}

/** Compute a persistent observation solely from the last successful observation and current trusted coverage. */
export function observePriceReview(previous, currentModels, context) {
  if (previous) validatePriceReviewObservation(previous);
  assert.ok(context && validTime(context.observedAt), 'Invalid current observation time');
  checkSource(context.source);
  checkRuntime(context.runtime);
  checkLedger(context.ledger, previous);
  checkArtifact(context.artifact, context.runtime);
  if (previous) {
    assert.ok(
      Date.parse(context.observedAt) >= Date.parse(previous.observedAt),
      'Current observation is older than the persisted observation',
    );
  }
  const current = coverageIndex(currentModels);
  const previousOpen = new Map((previous?.open ?? []).map((gap) => [gap.id, gap]));
  const previousClosed = new Map((previous?.closed ?? []).map((gap) => [gap.id, gap]));
  const reopenedIds = new Set();
  const open = [];
  const newlyClosed = [];

  for (const { id, identity, row } of current.values()) {
    if (row.status !== 'missing') continue;
    assert.ok(
      row.selected !== true && row.syncable !== true,
      'Selected price cannot remain a missing-price gap',
    );
    const priorOpen = previousOpen.get(id);
    const priorClosed = previousClosed.get(id);
    const transition = priorOpen ? 'ongoing' : priorClosed ? 'reopened' : 'new';
    if (priorClosed) reopenedIds.add(id);
    open.push(
      openGap(
        identity,
        row,
        transition,
        context.observedAt,
        priorOpen?.since ?? context.observedAt,
      ),
    );
  }

  for (const previousGap of previousOpen.values()) {
    const currentRow = current.get(previousGap.id)?.row;
    if (currentRow?.status === 'missing') continue;
    newlyClosed.push(closedGap(previousGap, currentRow, context.observedAt));
  }

  const closed = [
    ...(previous?.closed ?? []).filter((gap) => !reopenedIds.has(gap.id)),
    ...newlyClosed,
  ];
  open.sort(byId);
  closed.sort(byId);
  newlyClosed.sort(byId);
  const added = open.filter((gap) => gap.transition === 'new');
  const reopened = open.filter((gap) => gap.transition === 'reopened');
  return validatePriceReviewObservation({
    schemaVersion: 2,
    observedAt: context.observedAt,
    source: structuredClone(context.source),
    runtime: structuredClone(context.runtime),
    ledger: structuredClone(context.ledger),
    artifact: structuredClone(context.artifact),
    open,
    closed,
    changes: { new: added, reopened, closed: newlyClosed },
    summary: {
      open: open.length,
      new: added.length,
      reopened: reopened.length,
      closed: newlyClosed.length,
    },
  });
}

function boundedRows(rows, budget, project) {
  const included = [];
  let bytes = 0;
  for (const row of rows) {
    const entry = project(row);
    const size = Buffer.byteLength(JSON.stringify(entry)) + 4;
    if (bytes + size > budget) continue;
    included.push(entry);
    bytes += size;
  }
  return { included, omitted: rows.length - included.length };
}

/** A bounded PR/Actions-output projection; the complete observation remains in its persisted file. */
export function priceReviewSummary(observation) {
  validatePriceReviewObservation(observation);
  const open = boundedRows(observation.open, OPEN_EXCERPT_BYTES, (gap) => ({
    id: gap.id,
    providerId: gap.providerId,
    modelId: gap.modelId,
    endpoint: gap.endpoint,
    reason: gap.reason,
    nextStep: gap.nextStep,
    newSincePrevious: gap.newSincePrevious,
    reopened: gap.reopened,
    transition: gap.transition,
  }));
  const closed = boundedRows(observation.changes.closed, CLOSED_EXCERPT_BYTES, (gap) => ({
    id: gap.id,
    providerId: gap.providerId,
    modelId: gap.modelId,
    endpoint: gap.endpoint,
    previousReason: gap.previousReason,
    resolution: gap.resolution,
    reason: gap.reason,
    closedAt: gap.closedAt,
  }));
  return {
    observedAt: observation.observedAt,
    source: structuredClone(observation.source),
    open: open.included,
    closed: closed.included,
    totalOpen: observation.summary.open,
    new: observation.summary.new,
    reopened: observation.summary.reopened,
    totalClosed: observation.summary.closed,
    omittedOpen: open.omitted,
    omittedClosed: closed.omitted,
    stableUrl: PRICE_REVIEW_URL,
  };
}
