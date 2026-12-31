#!/usr/bin/env node
// Offline public-parser check against the exact official commit; never starts a gateway.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { generateCny } from '../.cache/cny-build/cny/generate.js';
import { compileTask } from '../.cache/cny-build/cny/media.js';
import { imageBillingVectors } from './newapi-image-acceptance.mjs';
const COMMIT = 'f2aa91232ed3e5878a614762ace6736a2b74257f';
const { values } = parseArgs({ options: { 'new-api': { type: 'string' }, go: { type: 'string', default: 'go' }, candidate: { type: 'string' } } });
if (!values['new-api']) throw new Error('Usage: node scripts/check-native-expressions.mjs --new-api /local/new-api [--candidate /local/candidate] [--go /exact/go]');
const directory = mkdtempSync(join(tmpdir(), 'cny-rc50-parser-'));
const archive = join(directory, 'rc50.tar');
execFileSync('git', ['-C', resolve(values['new-api']), 'archive', COMMIT, '--output', archive]);
execFileSync('tar', ['-xf', archive, '-C', directory]);
const runPath = join(directory, 'pkg/billingexpr/run.go');
const originalRun = readFileSync(runPath, 'utf8');
if ((originalRun.match(/time\.Now\(\)/g) ?? []).length !== 3)
  throw new Error('Pinned native clock shape changed');
writeFileSync(
  runPath,
  originalRun
    .replace('func timeInZone(tz string) time.Time {', 'var CnyNow = time.Now\n\nfunc timeInZone(tz string) time.Time {')
    .replaceAll('time.Now()', 'CnyNow()'),
);
const cost = { input: 3, output: 15, input_image: 5, output_image: 40, cache_read_image: 1, cache_write: 4, cache_write_1h: 6, tiers: [{ tier: { size: 200000 }, input: 6, output: 30, input_image: 10 }] };
function expression(cost, required = ['input', 'output']) {
  const result = generateCny({ upstream: {}, records: [{ id: 'fixture', provider: 'foreign', model: 'fixture', priceList: 'synthetic-parser-fixture', origin: 'foreign', currency: 'USD', source: { url: 'https://example.invalid/synthetic', checkedAt: '2026-11-16' }, required, cost }], selection: { fixture: 'fixture' } });
  if (!result.models.fixture) throw new Error(JSON.stringify(result.diagnostics));
  return result.models.fixture.billing_expr;
}
const token = expression(cost);
const fixed = expression({ per_image: 0.2 }, ['per_image']);
const task = compileTask({ plugin: 'doubao', model: 'doubao-seedance-2-0-fast-260128', tiers: [{ name: 'base', charges: [{ usageKey: 'tokens', amount: 3, unit: 'per_million_tokens', currency: 'USD' }] }] });
if (task.status !== 'ready') throw new Error(JSON.stringify(task));
const vectors = [
  ...[199999, 200000, 200001].map(len => ({ name: `threshold-${len}`, expression: token, tokens: { P: 1000, C: 50, Len: len, CC: 10, CC1h: 20, Img: 30, ImgCR: 40, ImgO: 60 }, expected: len <= 200000 ? 45500 : 72800, tier: len <= 200000 ? '0_200k' : '200k_plus' })),
  { name: 'short-cache-TTL', expression: token, tokens: { CC: 1 }, expected: 28 },
  { name: 'one-hour-cache-TTL', expression: token, tokens: { CC1h: 1 }, expected: 42 },
  { name: 'image-input', expression: token, tokens: { Img: 1 }, expected: 35 },
  { name: 'image-cache-read', expression: token, tokens: { ImgCR: 1 }, expected: 7 },
  { name: 'image-output', expression: token, tokens: { ImgO: 1 }, expected: 280 },
  // Original USD 0.2 / image converts once to CNY 1.4; three images = 4.2 CNY.
  { name: 'fixed-three-images', expression: fixed, imageCount: 3, expected: 4200000 },
  { name: 'task-per-million-tokens', expression: task.expression, usage: { tokens: 1000 }, expected: 0.021, task: true, groupRatio: 0.8, expectedQuota: 8400 },
  { name: 'token-quota-one', expression: expression({input: 3, output: 15}), tokens: {P: 1000}, expected: 21000, groupRatio: 1, expectedQuota: 10500 },
  { name: 'token-quota-point-eight', expression: expression({input: 3, output: 15}), tokens: {P: 1000}, expected: 21000, groupRatio: 0.8, expectedQuota: 8400 },
];
const weeklyCases = [
  { name: 'monday-before-0900', at: '2026-11-23T08:59:00+08:00', peak: false },
  { name: 'monday-at-0900', at: '2026-11-23T09:00:00+08:00', peak: true },
  { name: 'monday-before-1200', at: '2026-11-23T11:59:00+08:00', peak: true },
  { name: 'monday-at-1200', at: '2026-11-23T12:00:00+08:00', peak: false },
  { name: 'monday-before-1400', at: '2026-11-23T13:59:00+08:00', peak: false },
  { name: 'monday-at-1400', at: '2026-11-23T14:00:00+08:00', peak: true },
  { name: 'monday-before-1800', at: '2026-11-23T17:59:00+08:00', peak: true },
  { name: 'monday-at-1800', at: '2026-11-23T18:00:00+08:00', peak: false },
  { name: 'ordinary-saturday', at: '2026-11-21T10:00:00+08:00', peak: false },
  { name: 'holiday-weekday-ignored', at: '2026-01-01T10:00:00+08:00', peak: true },
  { name: 'adjusted-workday-sunday-ignored', at: '2025-09-28T10:00:00+08:00', peak: false },
  { name: 'equivalent-utc-window', at: '2026-11-23T01:00:00Z', peak: true },
];
let weeklyVectorCount = 0;
let candidateExpressions = {};
if (values.candidate) {
  const read = (name) => JSON.parse(readFileSync(join(resolve(values.candidate), name), 'utf8'));
  const config = read('api/newapi/ratio_config.json');
  const selection = read('selection.json');
  const coverage = read('coverage.json');
  const registry = JSON.parse(readFileSync('data/naoshengyun/model-additions.json', 'utf8'));
  for (const [provider, models] of Object.entries(registry.locales.en)) {
    for (const id of Object.keys(models)) {
      const entry = coverage.models.find((row) => row.providerId === provider && row.modelId === id);
      assert.ok(entry?.selected && entry.syncable, 'Missing selected price for local model ' + provider + '/' + id);
      assert.equal(selection[entry.nativeKey], entry.selectedQuoteId, id);
    }
  }
  candidateExpressions = config.data.billing_expr;
  const keys = Object.keys(selection).sort();
  assert.deepEqual(Object.keys(candidateExpressions).sort(), keys);
  assert.deepEqual(Object.keys(config.data.billing_mode).sort(), keys);
  const quotes = new Map();
  for (const quote of [...coverage.quotes, ...coverage.models.map((model) => model.upstreamPrice)]) {
    if (!quote?.selected || !quote.syncable) continue;
    assert.ok(!quotes.has(quote.quoteId), 'Duplicate selected quote: ' + quote.quoteId);
    quotes.set(quote.quoteId, quote);
  }
  for (const key of keys) {
    const quote = quotes.get(selection[key]);
    assert.ok(quote?.selected && quote.syncable, key + ' missing selected quote');
    assert.equal(quote.nativeKey, key, key);
    assert.equal(config.data.billing_mode[key], 'tiered_expr', key);
    assert.ok(candidateExpressions[key]?.trim(), key + ' missing expression');
    assert.equal(candidateExpressions[key], quote.billing_expr, key);
  }
  const official = JSON.parse(readFileSync('data/cny/official-catalog.json', 'utf8'));
  vectors.push(...imageBillingVectors(registry, coverage, selection, config.data, official.records));
  for (const [model, usage, tokens, expected, tier] of [
    ['claude-opus-5-6', '5m-write', { CC: 1 }, 35, 'standard'],
    ['claude-opus-5-6', '1h-write', { CC1h: 1 }, 56, 'standard'],
    ['claude-sonnet-5-6', '5m-write', { CC: 1 }, 17.5, 'standard'],
    ['claude-sonnet-5-6', '1h-write', { CC1h: 1 }, 28, 'standard'],
    ['gemini-helium', 'implicit-read', { CR: 1 }, 0.525, 'standard'],
    ['gpt-6.3-astra', 'audio-272000', { Len: 272000, AI: 1 }, 56, '0_272k'],
    ['gpt-6.3-astra', 'audio-272001', { Len: 272001, AI: 1 }, 112, '272k_plus'],
    ['gpt-6.3-astra', '12h-write-272000', { Len: 272000, CC12h: 1 }, 140, '0_272k'],
    ['gpt-6.3-astra', '12h-write-272001', { Len: 272001, CC12h: 1 }, 280, '272k_plus'],
  ]) {
    vectors.push({
      name: model + ':' + usage,
      expression: candidateExpressions[model],
      tokens,
      expected,
      tier,
    });
  }
  const models = {
    'deepseek-v4.1-flash': { off: 5.02, peak: 10.04 },
    'deepseek-v4.1-flash-1017': { off: 5.02, peak: 10.04 },
    'deepseek-v4-flash': { off: 5.02, peak: 10.04 },
    'deepseek-v4-flash-vision-exp': { off: 5.02, peak: 10.04 },
    'deepseek-v4-pro': { off: 18.15, peak: 36.3 },
    'deepseek-v4-pro-0813': { off: 18.15, peak: 36.3 },
  };
  for (const [model, rates] of Object.entries(models)) {
    const expression = config.data?.billing_expr?.[model];
    if (typeof expression !== 'string' || !expression.includes('weekday("UTC")'))
      throw new Error('Missing native weekly expression: ' + model);
    for (const item of weeklyCases) {
      vectors.push({
        name: model + ':' + item.name,
        expression,
        at: item.at,
        tokens: { P: 1, C: 1, CR: 1 },
        expected: item.peak ? rates.peak : rates.off,
        tier: item.peak ? 'peak' : 'off_peak',
      });
      weeklyVectorCount++;
    }
  }
}
mkdirSync(join(directory, 'cmd/cny-expression-check'), { recursive: true });
writeFileSync(join(directory, 'vectors.json'), JSON.stringify(vectors));
writeFileSync(join(directory, 'expressions.json'), JSON.stringify(candidateExpressions));
writeFileSync(join(directory, 'cmd/cny-expression-check/main.go'), `package main
import (
 "encoding/json"
 "fmt"
 "math"
 "os"
 "time"
 b "github.com/QuantumNous/new-api/pkg/billingexpr"
)
type vector struct {
 Name string
 Expression string
 At string
 Tokens b.TokenParams
 ImageCount *int
 Usage map[string]any
 Expected float64
 Tier string
 Task bool
 GroupRatio float64
 ExpectedQuota *int
}
func main() {
 expressions, err := os.ReadFile("expressions.json"); if err != nil { panic(err) }
 var candidates map[string]string
 if err := json.Unmarshal(expressions, &candidates); err != nil { panic(err) }
 for key, expression := range candidates {
  if _, err := b.CompileFromCache(expression); err != nil { panic(fmt.Sprintf("%s: %v", key, err)) }
 }
 data, err := os.ReadFile("vectors.json"); if err != nil { panic(err) }
 var vectors []vector; if err := json.Unmarshal(data, &vectors); err != nil { panic(err) }
 results := make([]map[string]any,0,len(vectors))
 for _, v := range vectors {
  b.CnyNow = time.Now
  if v.At != "" {
   at, err := time.Parse(time.RFC3339, v.At); if err != nil { panic(err) }
   b.CnyNow = func() time.Time { return at }
  }
  req := b.RequestInput{Usage:v.Usage,ImageCount:v.ImageCount}
  var amount float64; var trace b.TraceResult; var err error
  if v.Usage != nil || v.ImageCount != nil { amount,trace,err = b.RunExprWithRequest(v.Expression,v.Tokens,req) } else { amount,trace,err = b.RunExpr(v.Expression,v.Tokens) }
  if err != nil { panic(fmt.Sprintf("%s: %v",v.Name,err)) }
  if math.Abs(amount-v.Expected) > 0.000000001 { panic(fmt.Sprintf("%s: got %v want %v",v.Name,amount,v.Expected)) }
  if v.Tier != "" && trace.MatchedTier != v.Tier { panic(fmt.Sprintf("%s: got tier %s want %s",v.Name,trace.MatchedTier,v.Tier)) }
  result := map[string]any{"name":v.Name,"amount":amount,"matchedTier":trace.MatchedTier}
  if v.At != "" { result["at"] = v.At }
  if v.ExpectedQuota != nil {
   quota,err := b.ComputeTieredQuotaWithRequest(&b.BillingSnapshot{ExprString:v.Expression,ExprHash:b.ExprHashString(v.Expression),GroupRatio:v.GroupRatio,QuotaPerUnit:500000,ExprVersion:1,TaskUsageBilling:v.Task},v.Tokens,req)
   if err != nil || quota.ActualQuotaAfterGroup != *v.ExpectedQuota { panic(fmt.Sprintf("%s quota: %+v %v",v.Name,quota,err)) }
   result["quota"] = quota.ActualQuotaAfterGroup
  }
  results=append(results,result)
 }
 if err:=json.NewEncoder(os.Stdout).Encode(results);err!=nil{panic(err)}
}
`);
try {
  const output = execFileSync(values.go, ['run', './cmd/cny-expression-check'], { cwd: directory, encoding: 'utf8', env: { ...process.env, GOCACHE: join(tmpdir(), 'cny-go-build-cache') }, timeout: 120000 });
  process.stdout.write(JSON.stringify({ kind: 'offline-official-parser', commit: COMMIT, directory, status: 'passed', compiledModels: Object.keys(candidateExpressions).length, weeklyScheduleCases: weeklyVectorCount, results: JSON.parse(output), nativeInstance: false }) + '\n');
} catch (error) {
  process.stderr.write(JSON.stringify({ kind: 'offline-official-parser', commit: COMMIT, directory, status: 'failed-or-unavailable', nativeInstance: false, error: error.message }) + '\n');
  process.exitCode = 1;
}
