import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function useSnapshotWithKnownDeepSeekModels(testContext, policy, snapshot) {
  const older = 'data/upstream/' + snapshot;
  const latest = JSON.parse(
    readFileSync('data/cny/unified-policy.json', 'utf8'),
  ).upstreamDirectory;
  policy.upstreamDirectory = older;
  const oldEnglish = JSON.parse(readFileSync(join(older, 'en.json'), 'utf8'));
  const missing = Object.keys(policy.weeklyScheduleExceptions ?? {}).filter(
    (modelId) => !oldEnglish.deepseek?.models?.[modelId],
  );
  if (!missing.length) return;

  const directory = mkdtempSync(join(tmpdir(), 'deepseek-weekly-snapshot-'));
  testContext.after(() => rmSync(directory, { recursive: true, force: true }));
  const expanded = join(directory, 'upstream');
  cpSync(older, expanded, { recursive: true });
  for (const locale of ['en', 'zh', 'ja']) {
    const name = locale + '.json';
    const path = join(expanded, name);
    const providers = JSON.parse(readFileSync(path, 'utf8'));
    const current = JSON.parse(readFileSync(join(latest, name), 'utf8'));
    for (const modelId of missing)
      providers.deepseek.models[modelId] = structuredClone(current.deepseek.models[modelId]);
    const bytes = JSON.stringify(providers);
    writeFileSync(path, bytes);
    const sourcePath = join(expanded, 'source.json');
    const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
    source.files[name].sha256 = createHash('sha256').update(bytes).digest('hex');
    writeFileSync(sourcePath, JSON.stringify(source));
  }
  policy.upstreamDirectory = expanded;
}
