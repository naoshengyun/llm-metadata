import assert from 'node:assert/strict';

const NEXT_STEP =
  '核对官方原始 CNY 原价、缓存计量/费率与区域端点能力，形成可审官方报价和 New API 计费表达式；证据齐备并经评审前不进入可发布价格。';

function indexCoverage(models) {
  const indexed = new Map();
  for (const row of models) {
    if (
      typeof row?.providerId !== 'string' ||
      typeof row.modelId !== 'string' ||
      typeof row.status !== 'string'
    ) {
      continue;
    }
    const endpoint = row.endpoint ?? row.upstreamPrice?.endpoint ?? 'endpoint-not-declared';
    assert.equal(typeof endpoint, 'string', 'Invalid price review endpoint');
    const identity = {
      providerId: row.providerId,
      modelId: row.modelId,
      endpoint,
    };
    const id = JSON.stringify([identity.providerId, identity.modelId, identity.endpoint]);
    assert.ok(!indexed.has(id), 'Duplicate price review identity: ' + id);
    indexed.set(id, { id, identity, row });
  }
  return indexed;
}

const displayId = ({ providerId, modelId, endpoint }) =>
  providerId + '/' + modelId + ' @ ' + endpoint;

/** Track every current publishable-price gap against the reviewed predecessor. */
export function priceReviewGaps(previousModels, currentModels) {
  assert.ok(
    Array.isArray(previousModels) && Array.isArray(currentModels),
    'Coverage model lists are required',
  );
  const before = indexCoverage(previousModels);
  const after = indexCoverage(currentModels);
  const open = [];
  const closed = [];

  for (const { id, identity, row } of after.values()) {
    if (row.status === 'missing') {
      assert.ok(
        row.selected !== true && row.syncable !== true,
        'Selected price cannot remain a missing-price gap',
      );
      open.push({
        status: 'open',
        id: displayId(identity),
        ...identity,
        reason: row.reason ?? 'missing-publishable-price',
        nextStep: NEXT_STEP,
        newSincePrevious: before.get(id)?.row.status !== 'missing',
      });
      continue;
    }
    const previous = before.get(id);
    if (previous?.row.status === 'missing') {
      closed.push({
        status: 'closed',
        id: displayId(identity),
        ...identity,
        resolution: row.status,
        reason: row.reason ?? null,
        previousReason: previous.row.reason ?? 'missing-publishable-price',
      });
    }
  }

  for (const { identity, row } of before.values()) {
    if (
      row.status !== 'missing' ||
      after.has(JSON.stringify([identity.providerId, identity.modelId, identity.endpoint]))
    ) {
      continue;
    }
    closed.push({
      status: 'closed',
      id: displayId(identity),
      ...identity,
      resolution: 'catalog-removed',
      reason: 'catalog-removed',
      previousReason: row.reason ?? 'missing-publishable-price',
    });
  }

  const byIdentity = (left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  open.sort(byIdentity);
  closed.sort(byIdentity);
  return { open, closed };
}
