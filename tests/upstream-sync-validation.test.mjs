import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { hash } from '../.cache/cny-build/cny/generate.js';
import { observePriceReview, priceReviewStateSha256 } from '../scripts/upstream-price-review.mjs';

test('upstream validation binds the generated site, checks actual pricing, and rejects a repriced official key', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'cny-upstream-validation-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const business = 'a'.repeat(40);
  const candidate = 'b'.repeat(40);
  const previousUpstream = 'c'.repeat(40);
  const upstream = 'd'.repeat(40);
  const api = 'api/newapi/ratio_config.json';
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const encode = (value) => JSON.stringify(value) + '\n';
  function write(path, value) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, encode(value));
  }
  function config(official, upstreamPrice) {
    return {
      success: true,
      message: '',
      data: {
        billing_mode: { local: 'tiered_expr', remote: 'tiered_expr' },
        billing_expr: { local: official, remote: upstreamPrice },
      },
    };
  }
  function make(dir, sourceSha, upstreamSha, config, models) {
    write(dir + '/' + api, config);
    const endpoint = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
    const coverageModels = Array.from({ length: models }, (_, n) => ({
      providerId: 'fixture', modelId: 'model-' + n, status: 'selected',
      endpoint: 'https://fixture.example.com/v1', selected: true, syncable: true,
    }));
    coverageModels[0] = {
      providerId: 'alibaba-cn', modelId: 'qwen4-max', status: 'missing',
      reason: 'missing-original-CNY', endpoint, selected: false, syncable: false,
      upstreamPrice: { endpoint },
    };
    coverageModels[1] = {
      providerId: 'openai', modelId: 'resolved-gap',
      status: sourceSha === business ? 'missing' : 'selected',
      reason: sourceSha === business ? 'missing-original-CNY' : null,
      endpoint: 'https://api.openai.com/v1', selected: sourceSha !== business, syncable: sourceSha !== business,
    };
    coverageModels[2] = {
      providerId: 'openai', modelId: 'deferred-control', status: 'deferred',
      reason: 'approved-deferred-model', endpoint: 'https://api.openai.com/v1',
    };
    coverageModels[3] = {
      providerId: 'sarvam', modelId: 'excluded-control', status: 'excluded',
      reason: 'source-currency-correction', endpoint: 'https://api.sarvam.ai/v1',
    };
    const payload = {
      sourceSha,
      upstreamSha,
      codeSha256: 'e'.repeat(64),
      stats: { apiModels: 2, models },
      files: {
        [api]: { bytes: Buffer.byteLength(encode(config)), sha256: digest(encode(config)) },
        'coverage.json': {
          bytes: Buffer.byteLength(encode({ models: coverageModels })),
          sha256: digest(encode({ models: coverageModels })),
        },
      },
    };
    const manifest = { ...payload, candidateId: hash(payload) };
    write(dir + '/manifest.json', manifest);
    write(dir + '/coverage.json', { models: coverageModels });
    write(dir + '/official-selection.json', { local: 'official' });
    write(dir + '/selection.json', { local: 'official', remote: 'upstream' });
    write(dir + '/policy.json', {
      upstreamDirectory: 'data/upstream/' + upstreamSha.slice(0, 8),
      lifecycle: {},
      upstreamSelection: {},
    });
    return manifest;
  }
  write('preparation.json', {
    status: 'candidate-ready',
    business,
    candidate,
    upstream,
    previousUpstream,
  });
  const before = make('before', business, previousUpstream, config('p * 12', 'p * 2'), 7);
  let afterId;
  function publish(official) {
    const afterConfig = config(official, 'p * 3');
    const after = make('after', candidate, upstream, afterConfig, 8);
    afterId = after.candidateId;
    const fixed = 'versions/' + afterId + '/';
    write('after/price-diff.json', {
      baseline: { candidateId: before.candidateId },
      changes: [{ nativeKey: 'remote', type: 'changed' }],
    });
    write('site/current.json', {
      schemaVersion: 3,
      sourceSha: candidate,
      releaseId: afterId,
      fixedBase: fixed,
      modelSource: fixed + api,
      modelSourceSha256: digest(encode(afterConfig)),
      manifestSha256: digest(encode(after)),
    });
    write('site/' + fixed + 'manifest.json', after);
    write('site/' + api, afterConfig);
    write('site/' + fixed + api, afterConfig);
    const observationContext = (manifest, observedAt, directory, previous = null) => ({
      observedAt,
      source: {
        candidateId: manifest.candidateId,
        sourceSha: manifest.sourceSha,
        upstreamSha: manifest.upstreamSha,
        coverageSha256: digest(readFileSync(join(root, directory + '/coverage.json'))),
      },
      runtime: { url: 'https://github.com/naoshengyun/llm-metadata/actions/runs/31', runId: '31', attempt: '1' },
      ledger: previous
        ? { revision: '0'.repeat(40), stateSha256: priceReviewStateSha256(previous) }
        : { revision: null, stateSha256: null },
      artifact: { name: 'cny-upstream-check-31-1' },
    });
    const beforeCoverage = JSON.parse(readFileSync(join(root, 'before/coverage.json'), 'utf8'));
    const afterCoverage = JSON.parse(readFileSync(join(root, 'after/coverage.json'), 'utf8'));
    const previousObservation = observePriceReview(null, beforeCoverage.models, observationContext(before, '2026-12-01T01:00:00Z', 'before'));
    write('before/price-review-previous.json', previousObservation);
    write('after/price-review-observation.json', observePriceReview(previousObservation, afterCoverage.models, observationContext(after, '2026-12-01T02:00:00Z', 'after', previousObservation)));
    return spawnSync(
      process.execPath,
      [
        'scripts/report-upstream-sync.mjs',
        ...['preparation.json', 'before', 'after', 'site', 'after/price-review-observation.json', 'before/price-review-previous.json'].map((part) => join(root, part)),
      ],
      { encoding: 'utf8' },
    );
  }
  const successful = publish('p * 12');
  assert.equal(successful.status, 0, successful.stderr);
  assert.deepEqual(JSON.parse(successful.stdout), {
    candidate,
    upstream,
    business,
    candidateId: afterId,
    priceDiff: { added: 0, changed: 1, removed: 0 },
    models: { before: 7, after: 8 },
    officialKeys: 1,
    priceChanges: [{ nativeKey: 'remote', type: 'changed' }],
    omittedPriceChanges: 0,
    priceReviewGaps: {
      observedAt: '2026-12-01T02:00:00Z',
      source: {
        candidateId: afterId, sourceSha: candidate, upstreamSha: upstream,
        coverageSha256: digest(readFileSync(join(root, 'after/coverage.json'))),
      },
      open: [{
        id: JSON.stringify(['alibaba-cn', 'qwen4-max', 'https://dashscope.aliyuncs.com/compatible-mode/v1']),
        providerId: 'alibaba-cn', modelId: 'qwen4-max',
        endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        reason: 'missing-original-CNY',
        nextStep: '核对服务区域官方原始 CNY 价目、缓存计量/费率与区域端点能力，形成可审官方报价和 New API 计费表达式；证据齐备并经评审前不进入可发布价格。',
        newSincePrevious: false, reopened: false, transition: 'ongoing',
      }],
      closed: [{
        id: JSON.stringify(['openai', 'resolved-gap', 'https://api.openai.com/v1']),
        providerId: 'openai', modelId: 'resolved-gap', endpoint: 'https://api.openai.com/v1',
        previousReason: 'missing-original-CNY', resolution: 'selected', reason: null,
        closedAt: '2026-12-01T02:00:00Z',
      }],
      totalOpen: 1, new: 0, reopened: 0, totalClosed: 1,
      omittedOpen: 0, omittedClosed: 0,
      stableUrl: 'https://github.com/naoshengyun/llm-metadata/blob/cny-price-review-state/price-review.json',
    },
  });
  const overwritten = publish('p * 99');
  assert.equal(overwritten.status, 1);
  assert.match(overwritten.stderr, /Selected official price changed: local/);
});
