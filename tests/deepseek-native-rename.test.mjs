import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const OFFICIAL = 'deepseek-flash';
const PUBLIC = 'deepseek-v4.1-flash';
const OTHER = ['deepseek-v4-flash', 'deepseek-v4-flash-vision-exp', 'deepseek-v4-pro'];
const VERSIONED = ['deepseek-v4.1-flash-1017', 'deepseek-v4-pro-0813'];
const basePolicy = JSON.parse(readFileSync('data/cny/unified-policy.json', 'utf8'));

function build(t, edit = () => {}, previous) {
  const directory = mkdtempSync(join(tmpdir(), 'deepseek-native-rename-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const policy = structuredClone(basePolicy);
  edit(policy);
  const policyPath = join(directory, 'policy.json');
  writeFileSync(policyPath, JSON.stringify(policy));
  const output = join(directory, 'candidate');
  execFileSync(process.execPath, [
    'scripts/build-unified-cny.mjs', output, policyPath,
    'data/cny/official-catalog.json', 'data/cny/proposed-selection.json',
    policy.upstreamDirectory, ...(previous ? [previous] : []),
  ]);
  const read = (name) => JSON.parse(readFileSync(join(output, name), 'utf8'));
  read.directory = output;
  return read;
}

function renameDeclaration(policy) {
  return policy.nativeBillingIdentityRenames[0];
}

function renamedBaseline(t) {
  const before = build(t, (policy) => delete policy.nativeBillingIdentityRenames);
  return { before, after: build(t, () => {}, before.directory) };
}

function adjustedUpstream(t) {
  const directory = mkdtempSync(join(tmpdir(), 'deepseek-adjusted-upstream-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const upstream = join(directory, 'upstream');
  cpSync(basePolicy.upstreamDirectory, upstream, { recursive: true });
  for (const locale of ['en', 'zh', 'ja']) {
    const name = locale + '.json';
    const path = join(upstream, name);
    const providers = JSON.parse(readFileSync(path, 'utf8'));
    const cost = providers.deepseek.models[OFFICIAL].cost.currency_options.CNY;
    cost.input += 0.25;
    cost.schedule.windows[0].input += 0.5;
    const bytes = JSON.stringify(providers);
    writeFileSync(path, bytes);
    const sourcePath = join(upstream, 'source.json');
    const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
    source.files[name].sha256 = createHash('sha256').update(bytes).digest('hex');
    writeFileSync(sourcePath, JSON.stringify(source));
  }
  return upstream;
}

function upstreamWithNativeTarget(t, providerId) {
  const directory = mkdtempSync(join(tmpdir(), 'deepseek-native-target-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const upstream = join(directory, 'upstream');
  cpSync(basePolicy.upstreamDirectory, upstream, { recursive: true });
  for (const locale of ['en', 'zh', 'ja']) {
    const name = locale + '.json';
    const path = join(upstream, name);
    const providers = JSON.parse(readFileSync(path, 'utf8'));
    providers[providerId].models[PUBLIC] = {
      ...structuredClone(providers.deepseek.models[OFFICIAL]),
      id: PUBLIC,
    };
    const bytes = JSON.stringify(providers);
    writeFileSync(path, bytes);
    const sourcePath = join(upstream, 'source.json');
    const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
    source.files[name].sha256 = createHash('sha256').update(bytes).digest('hex');
    writeFileSync(sourcePath, JSON.stringify(source));
  }
  return upstream;
}

test('only the approved DeepSeek native key changes and a later candidate stays continuous', (t) => {
  const before = build(t, (policy) => delete policy.nativeBillingIdentityRenames);
  const after = build(t, () => {}, before.directory);
  const oldConfig = before('api/newapi/ratio_config.json').data;
  const newConfig = after('api/newapi/ratio_config.json').data;
  const expectedKeys = Object.keys(oldConfig.billing_expr)
    .map((key) => key === OFFICIAL ? PUBLIC : key)
    .sort();
  assert.deepEqual(Object.keys(newConfig.billing_expr).sort(), expectedKeys);
  assert.deepEqual(Object.keys(newConfig.billing_mode).sort(), expectedKeys);
  assert.ok(!Object.hasOwn(newConfig.billing_expr, OFFICIAL));
  assert.ok(!Object.hasOwn(newConfig.billing_mode, OFFICIAL));
  assert.equal(newConfig.billing_expr[PUBLIC], oldConfig.billing_expr[OFFICIAL]);
  assert.equal(newConfig.billing_mode[PUBLIC], oldConfig.billing_mode[OFFICIAL]);
  for (const key of Object.keys(oldConfig.billing_expr)) {
    if (key === OFFICIAL) continue;
    assert.equal(newConfig.billing_expr[key], oldConfig.billing_expr[key], key);
    assert.equal(newConfig.billing_mode[key], oldConfig.billing_mode[key], key);
  }
  for (const model of OTHER) {
    assert.equal(newConfig.billing_expr[model], oldConfig.billing_expr[model], model);
    assert.equal(newConfig.billing_mode[model], oldConfig.billing_mode[model], model);
  }
  const diff = after('price-diff.json');
  assert.deepEqual(
    diff.changes.map(({ nativeKey, type }) => ({ nativeKey, type })),
    [
      { nativeKey: OFFICIAL, type: 'removed' },
      { nativeKey: PUBLIC, type: 'added' },
    ],
  );
  assert.ok(diff.changes.every(({ reason }) => reason === 'user-approved-native-model-rename'));
  const [removed, added] = diff.changes;
  assert.equal(added.after.billing_expr, removed.before.billing_expr);
  assert.equal(added.after.billing_mode, removed.before.billing_mode);
  assert.deepEqual(added.after.sourcePrice, removed.before.sourcePrice);
  assert.deepEqual(added.after.conditions, removed.before.conditions);
  assert.equal(added.after.quoteId, removed.before.quoteId);
  assert.equal(after('selection.json')[PUBLIC], before('selection.json')[OFFICIAL]);
  assert.ok(!Object.hasOwn(after('selection.json'), OFFICIAL));

  const beforeRow = before('coverage.json').models.find(
    (row) => row.providerId === 'deepseek' && row.modelId === OFFICIAL,
  );
  const afterRow = after('coverage.json').models.find(
    (row) => row.providerId === 'deepseek' && row.modelId === PUBLIC,
  );
  assert.equal(beforeRow.nativeKey, OFFICIAL);
  assert.equal(afterRow.nativeKey, PUBLIC);
  assert.equal(afterRow.officialModelId, OFFICIAL);
  assert.equal(afterRow.upstreamPrice.nativeKey, PUBLIC);
  assert.equal(afterRow.upstreamPrice.modelId, OFFICIAL);
  assert.equal(afterRow.upstreamPrice.endpoint, 'https://api.deepseek.com');
  assert.equal(afterRow.upstreamPrice.billing_expr, beforeRow.upstreamPrice.billing_expr);
  assert.deepEqual(afterRow.upstreamPrice.sourcePrice, beforeRow.upstreamPrice.sourcePrice);
  assert.deepEqual(afterRow.upstreamPrice.conditions, beforeRow.upstreamPrice.conditions);
  const displayRow = after('display-coverage.json').models.find(
    (row) => row.providerId === 'deepseek' && row.modelId === PUBLIC,
  );
  assert.equal(displayRow.nativeKey, PUBLIC);

  for (const locale of ['en', 'zh', 'ja']) {
    const prefix = 'api/' + (locale === 'en' ? '' : 'i18n/' + locale + '/');
    const catalog = after(prefix + 'all.json');
    assert.ok(!catalog.deepseek.models[OFFICIAL]);
    const model = catalog.deepseek.models[PUBLIC];
    assert.equal(model.id, PUBLIC);
    assert.equal(model.name, before(prefix + 'all.json').deepseek.models[OFFICIAL].name);
    assert.deepEqual(model.legacyIds, [OFFICIAL]);
    assert.equal(model.pricing_view.modelId, PUBLIC);
    assert.equal(model.pricing_view.officialModelId, OFFICIAL);
    assert.equal(model.pricing_view.nativeKey, PUBLIC);
    assert.equal(model.cost.publication_expr, oldConfig.billing_expr[OFFICIAL]);
    assert.ok(model.cnyPrice.quotes.every((quote) => quote.nativeKey === PUBLIC));
    const provider = after(prefix + 'providers/deepseek.json');
    assert.ok(!provider.models[OFFICIAL]);
    assert.equal(provider.models[PUBLIC].id, PUBLIC);
    const index = after(prefix + 'index.json').models;
    assert.ok(index.some((row) => row.providerId === 'deepseek' && row.id === PUBLIC));
    assert.ok(!index.some((row) => row.providerId === 'deepseek' && row.id === OFFICIAL));
  }

  const rebuilt = build(t, () => {}, after.directory);
  assert.deepEqual(rebuilt('api/newapi/ratio_config.json'), after('api/newapi/ratio_config.json'));
  assert.equal(rebuilt('price-diff.json').changes.length, 0);
  assert.throws(
    () => build(t, (policy) => delete policy.nativeBillingIdentityRenames, after.directory),
    /rename|identity/i,
    'a reviewed public identity cannot be silently renamed back',
  );
});

test('native rename target conflicts are scoped to the renamed provider', (t) => {
  const unrelated = upstreamWithNativeTarget(t, 'tencent-tokenhub');
  const candidate = build(t, (policy) => { policy.upstreamDirectory = unrelated; });
  assert.ok(candidate('api/all.json')['tencent-tokenhub'].models[PUBLIC]);
  assert.equal(candidate('api/all.json').deepseek.models[PUBLIC].officialModelId, OFFICIAL);
  const unrelatedRow = candidate('coverage.json').models.find(
    (row) => row.providerId === 'tencent-tokenhub' && row.modelId === PUBLIC,
  );
  assert.equal(unrelatedRow.status, 'not-selected');
  assert.equal(unrelatedRow.reason, 'native-rename-target-requires-explicit-official-selection');
  assert.deepEqual(
    candidate('api/all.json')['tencent-tokenhub'].models[PUBLIC].pricing_view.groups,
    [],
  );
  assert.equal(
    candidate('api/all.json')['tencent-tokenhub'].models[PUBLIC].pricing_view.summary.kind,
    'unavailable',
  );
  // Foreign provider carrying the reserved native rename target is also blocked from regional display.
  const foreignUnrelated = upstreamWithNativeTarget(t, 'openai');
  const foreignCandidate = build(t, (policy) => { policy.upstreamDirectory = foreignUnrelated; });
  const foreignRow = foreignCandidate('coverage.json').models.find(
    (row) => row.providerId === 'openai' && row.modelId === PUBLIC,
  );
  assert.equal(foreignRow.status, 'not-selected');
  assert.equal(foreignRow.reason, 'native-rename-target-requires-explicit-official-selection');
  assert.deepEqual(foreignCandidate('api/all.json').openai.models[PUBLIC].pricing_view.groups, []);
  assert.equal(
    foreignCandidate('api/all.json').openai.models[PUBLIC].pricing_view.summary.kind,
    'unavailable',
  );
  assert.deepEqual(
    Object.keys(candidate('api/newapi/ratio_config.json').data.billing_expr).sort(),
    Object.keys(build(t)('api/newapi/ratio_config.json').data.billing_expr).sort(),
  );

  const collision = upstreamWithNativeTarget(t, 'deepseek');
  assert.throws(
    () => build(t, (policy) => { policy.upstreamDirectory = collision; }),
    /Native rename target already exists: en\/deepseek/,
  );
});

test('a later formal withdrawal keeps its lifecycle reason and evidence after the rename', (t) => {
  const { after } = renamedBaseline(t);
  const previousAsOf = after('policy.json').asOf;
  const withdrawnAt = new Date(Date.parse(previousAsOf) + 1000).toISOString();
  assert.ok(Date.parse(withdrawnAt) > Date.parse(previousAsOf));
  const evidence = {
    url: 'https://api-docs.deepseek.com/probe-withdrawal',
    checkedAt: withdrawnAt.slice(0, 10),
    sha256: 'a'.repeat(64),
  };
  const withdrawn = build(t, (policy) => {
    policy.asOf = withdrawnAt;
    policy.lifecycle[OFFICIAL] = [{
      state: 'withdrawn',
      at: policy.asOf,
      quoteId: after('selection.json')[PUBLIC],
      evidence,
    }];
  }, after.directory);
  const config = withdrawn('api/newapi/ratio_config.json').data;
  assert.deepEqual(
    Object.keys(config.billing_expr).sort(),
    Object.keys(after('api/newapi/ratio_config.json').data.billing_expr)
      .filter((key) => key !== PUBLIC)
      .sort(),
  );
  assert.ok(!Object.hasOwn(config.billing_expr, OFFICIAL));
  assert.ok(!Object.hasOwn(config.billing_expr, PUBLIC));
  const changes = withdrawn('price-diff.json').changes;
  assert.equal(changes.length, 1);
  assert.equal(changes[0].nativeKey, PUBLIC);
  assert.equal(changes[0].type, 'removed');
  assert.equal(changes[0].after, null);
  assert.equal(changes[0].reason, 'formal-withdrawal');
  assert.deepEqual(changes[0].evidence, evidence);
});

test('a later price adjustment is not mislabeled as the earlier identity rename', (t) => {
  const { after } = renamedBaseline(t);
  const upstream = adjustedUpstream(t);
  const adjusted = build(t, (policy) => {
    policy.upstreamDirectory = upstream;
    const sourcePrice = policy.nativeCapabilityExclusions[OFFICIAL].sourcePrice;
    sourcePrice.input += 0.25;
    sourcePrice.schedule.windows[0].input += 0.5;
  }, after.directory);
  const changes = adjusted('price-diff.json').changes;
  assert.equal(changes.length, 1);
  assert.equal(changes[0].nativeKey, PUBLIC);
  assert.equal(changes[0].type, 'changed');
  assert.equal(changes[0].reason, 'candidate-selection');
  assert.equal(changes[0].evidence, undefined);
  assert.notEqual(
    changes[0].after.billing_expr,
    after('api/newapi/ratio_config.json').data.billing_expr[PUBLIC],
  );
  assert.equal(changes[0].after.sourcePrice.input, 1.25);
  assert.equal(changes[0].after.sourcePrice.schedule.windows[0].input, 2.5);
  assert.equal(changes[0].after.sourceUrl, 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/');
});

test('the native rename is exact and cannot widen weekly or endpoint authorization', (t) => {
  assert.deepEqual(
    Object.keys(basePolicy.weeklyScheduleExceptions).sort(),
    [OFFICIAL, ...OTHER, ...VERSIONED].sort(),
  );
  assert.equal(renameDeclaration(basePolicy).officialModelId, OFFICIAL);
  assert.equal(renameDeclaration(basePolicy).nativeKey, PUBLIC);
  for (const [name, mutate] of [
    ['wrong provider', (policy) => { renameDeclaration(policy).providerId = 'other'; }],
    ['wrong endpoint', (policy) => { renameDeclaration(policy).endpoint = 'https://example.invalid'; }],
    ['wrong official model', (policy) => { renameDeclaration(policy).officialModelId = OTHER[0]; }],
    ['fifth identity', (policy) => {
      policy.nativeBillingIdentityRenames.push({
        ...structuredClone(renameDeclaration(policy)),
        officialModelId: OTHER[0],
        nativeKey: 'unapproved-fifth-model',
      });
    }],
    ['weekly exception under public name', (policy) => {
      policy.weeklyScheduleExceptions[PUBLIC] = structuredClone(policy.weeklyScheduleExceptions[OFFICIAL]);
    }],
  ]) {
    assert.throws(() => build(t, mutate), /rename|identity|authorized|exception/i, name);
  }
  const upstream = JSON.parse(readFileSync(join(basePolicy.upstreamDirectory, 'en.json'), 'utf8'));
  assert.ok(upstream.deepseek.models[OFFICIAL]);
  assert.ok(!upstream.deepseek.models[PUBLIC]);
});
