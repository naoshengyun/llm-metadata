import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { observePriceReview } from './upstream-price-review.mjs';

const [previousPath, candidateRoot, output, observedAt] = process.argv.slice(2);
assert.ok(
  previousPath && candidateRoot && output && observedAt,
  'Usage: observe-price-review.mjs <previous-state.json> <candidate-directory> <output.json> <observed-at>',
);
const manifest = JSON.parse(readFileSync(join(candidateRoot, 'manifest.json'), 'utf8'));
const coverageBytes = readFileSync(join(candidateRoot, 'coverage.json'));
const coverageSha256 = createHash('sha256').update(coverageBytes).digest('hex');
assert.equal(
  manifest.files?.['coverage.json']?.sha256,
  coverageSha256,
  'Coverage checksum differs from the candidate manifest',
);
assert.equal(
  manifest.files['coverage.json'].bytes,
  coverageBytes.length,
  'Coverage size differs from the candidate manifest',
);
assert.match(manifest.candidateId, /^[a-f0-9]{64}$/);
assert.match(manifest.sourceSha, /^[a-f0-9]{40}$/);
assert.match(manifest.upstreamSha, /^[a-f0-9]{40}$/);
const coverage = JSON.parse(coverageBytes);
assert.ok(Array.isArray(coverage.models), 'Candidate coverage models are required');
const previous = existsSync(previousPath) ? JSON.parse(readFileSync(previousPath, 'utf8')) : null;
const runId = process.env.GITHUB_RUN_ID ?? '1';
const attempt = process.env.GITHUB_RUN_ATTEMPT ?? '1';
const observation = observePriceReview(previous, coverage.models, {
  observedAt,
  source: {
    candidateId: manifest.candidateId,
    sourceSha: manifest.sourceSha,
    upstreamSha: manifest.upstreamSha,
    coverageSha256,
  },
  runtime: {
    url: 'https://github.com/naoshengyun/llm-metadata/actions/runs/' + runId,
    runId,
    attempt,
  },
});
writeFileSync(output, JSON.stringify(observation) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ output, summary: observation.summary }));
