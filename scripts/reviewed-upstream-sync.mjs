import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';

const fullSha = /^[a-f0-9]{40}$/;
const policyPath = 'data/cny/unified-policy.json';
const originPath = 'data/upstream/24d3f35c/source.json';
const snapshotPaths = {
  'en.json': 'dist/api/all.json',
  'zh.json': 'dist/api/i18n/zh/all.json',
  'ja.json': 'dist/api/i18n/ja/all.json',
  'native.json': 'data/native-providers.json',
};
const activeWorkflows = '.github/workflows/';
const quarantine = '.github/upstream-workflows/';
// Non-workflow files upstream drops under `.github/` (dependabot.yml, CODEOWNERS,
// ISSUE_TEMPLATE/, etc.) are mirrored here instead of being merged into our own
// `.github/`. They remain reviewable in the candidate but never take effect.
const githubMirror = '.github/upstream-mirror/';
const githubRoot = '.github/';
// Root-level agent workflow configs (AGENTS.md, CLAUDE.md, .cursorrules, …) are
// by nature fork-specific: our copy tells agents how to work on the naoshengyun
// fork (Exa quota, issue tracker, CNY rules), and upstream's copy tells agents
// how to work on basellm. Merging them is never the right answer — the business
// side always wins, and upstream's version is mirrored under `docs/upstream-mirror/`
// so we can still see what changed.
const upstreamDocsMirror = 'docs/upstream-mirror/';
const mirroredAgentConfigFiles = new Set([
  'AGENTS.md', 'CLAUDE.md', '.cursorrules', '.windsurfrules', '.aider.conf.yml',
]);
const protectedRoots = ['data/cny', 'data/upstream', 'data/naoshengyun', 'scripts', 'src/cny', 'tests', '.github'];
// `.gitattributes` may appear in the upstream tree, but only when its bytes match an
// explicitly reviewed payload. Anything outside this set forces a fresh review and
// blocks the sync, so upstream can never push filter=/merge=/export-subst or other
// behaviour-changing attributes downstream without approval.
const allowedGitattributesSha256 = new Set([
  // basellm/llm-metadata@2939a1e423 — "* text=auto eol=lf\n"
  'd60f352d0db1404c70afb4bb8b2ca3fd1c610572aa40720e8a0b7baa7885418c',
]);
const gitEnv = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_COUNT: '0',
  GIT_ATTR_NOSYSTEM: '1',
  GIT_NO_REPLACE_OBJECTS: '1',
  GIT_NO_LAZY_FETCH: '1',
};
delete gitEnv.GIT_CONFIG_PARAMETERS;

function gitBytes(repo, args, input, env = gitEnv) {
  return execFileSync('git', ['-C', repo, '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...args], {
    env,
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function git(repo, ...args) {
  return gitBytes(repo, args).toString('utf8').trim();
}

function fileEntry(repo, revision, path) {
  const entry = git(repo, 'ls-tree', revision, '--', path);
  const match = /^(100644|100755) blob ([a-f0-9]{40})\t/.exec(entry);
  if (!match) throw new Error(`Expected regular file at ${revision}:${path}`);
  return match[2];
}

function readFile(repo, revision, path) {
  return gitBytes(repo, ['cat-file', 'blob', fileEntry(repo, revision, path)]);
}

function readJson(bytes, path) {
  try {
    const value = JSON.parse(bytes.toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // Invalid payloads are reported with their repository path.
  }
  throw new Error(`Expected JSON object in ${path}`);
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function readReviewedSnapshot(repo, business) {
  const policyBytes = readFile(repo, business, policyPath);
  const { upstreamDirectory } = readJson(policyBytes, policyPath);
  if (typeof upstreamDirectory !== 'string' || !/^data\/upstream\/[a-f0-9]{8}$/.test(upstreamDirectory))
    throw new Error(`Invalid upstreamDirectory in ${policyPath}`);
  const origin = readJson(readFile(repo, business, originPath), originPath);
  const sourcePath = `${upstreamDirectory}/source.json`;
  const source = readJson(readFile(repo, business, sourcePath), sourcePath);
  if (origin.repository !== 'https://github.com/basellm/llm-metadata' || source.repository !== origin.repository)
    throw new Error(`Invalid repository in ${sourcePath}`);
  const previousUpstream = source.upstreamSha;
  if (typeof previousUpstream !== 'string' || !fullSha.test(previousUpstream) ||
      !upstreamDirectory.endsWith(previousUpstream.slice(0, 8)) || git(repo, 'cat-file', '-t', previousUpstream) !== 'commit')
    throw new Error(`Invalid upstreamSha in ${sourcePath}`);
  if (Object.keys(source.files ?? {}).length !== Object.keys(snapshotPaths).length)
    throw new Error(`Invalid snapshot file list in ${sourcePath}`);
  for (const [name, path] of Object.entries(snapshotPaths)) {
    const snapshotPath = `${upstreamDirectory}/${name}`;
    const localBlob = fileEntry(repo, business, snapshotPath);
    if (source.files[name]?.path !== path || localBlob !== fileEntry(repo, previousUpstream, path) ||
        source.files[name].sha256 !== sha256(gitBytes(repo, ['cat-file', 'blob', localBlob])))
      throw new Error(`Reviewed snapshot does not match its upstream source: ${snapshotPath}`);
  }
  return { policyBytes, upstreamDirectory, source, previousUpstream };
}

function treeEntries(repo, tree) {
  const listing = new TextDecoder('utf-8', { fatal: true }).decode(gitBytes(repo, ['ls-tree', '-rz', '--full-tree', tree]));
  return new Map(listing.split('\0').filter(Boolean).map(line => {
    const separator = line.indexOf('\t');
    const [mode, , oid] = line.slice(0, separator).split(' ');
    return [line.slice(separator + 1), { mode, oid }];
  }));
}

function changedPaths(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].filter(path => {
    const oldEntry = before.get(path);
    const newEntry = after.get(path);
    return oldEntry?.mode !== newEntry?.mode || oldEntry?.oid !== newEntry?.oid;
  }).sort();
}

function intersects(path, root) {
  const file = path.toLowerCase();
  const prefix = root.toLowerCase();
  return file === prefix || file.startsWith(`${prefix}/`) || prefix.startsWith(`${file}/`);
}

function validateTree(entries) {
  for (const [path, entry] of entries) {
    if (!['100644', '100755'].includes(entry.mode))
      throw new Error(`Unsupported Git entry in reviewed sync: ${path}`);
  }
}

function isGitattributesPath(path) {
  return path.toLowerCase().split('/').includes('.gitattributes');
}

// Paths under `.github/` that are neither workflows nor our own quarantine areas
// are routed to `githubMirror` instead of being merged into the business tree.
function isGithubNonWorkflowPath(path) {
  return path.startsWith(githubRoot) &&
    !path.startsWith(activeWorkflows) &&
    !path.startsWith(quarantine) &&
    !path.startsWith(githubMirror);
}

function isMirroredAgentConfig(path) {
  return mirroredAgentConfigFiles.has(path);
}

// `.gitattributes` content is whitelisted by sha256 so that upstream can never push
// filter=/merge=/export-subst or other behaviour-changing attributes downstream
// without explicit review. Unknown payloads block the sync.
function validateGitattributes(repo, entries) {
  for (const [path, entry] of entries) {
    if (!isGitattributesPath(path)) continue;
    const digest = sha256(gitBytes(repo, ['cat-file', 'blob', entry.oid]));
    if (!allowedGitattributesSha256.has(digest))
      throw new Error(`Unsupported .gitattributes payload in reviewed sync: ${path} (sha256=${digest})`);
  }
}

function protectChanges(paths, roots) {
  const protectedChanges = paths.filter(path => roots.some(root => intersects(path, root)));
  if (protectedChanges.length) throw new Error(`Protected paths changed: ${protectedChanges.join(', ')}`);
}

function writeTree(repo, base, changes) {
  git(repo, 'read-tree', base);
  const deletions = [];
  const additions = [];
  for (const [path, entry] of changes) {
    if (entry) additions.push(`${entry.mode} ${entry.oid}\t${path}\0`);
    else deletions.push(`0 ${'0'.repeat(40)}\t${path}\0`);
  }
  gitBytes(repo, ['update-index', '-z', '--index-info'], [...deletions, ...additions].join(''));
  return git(repo, 'write-tree');
}

function commitTree(repo, tree, parent, date, message) {
  return gitBytes(repo, ['commit-tree', tree, '-p', parent, '-m', message], undefined, {
    ...gitEnv,
    GIT_AUTHOR_NAME: 'CNY upstream sync',
    GIT_AUTHOR_EMAIL: 'cny-sync@example.invalid',
    GIT_COMMITTER_NAME: 'CNY upstream sync',
    GIT_COMMITTER_EMAIL: 'cny-sync@example.invalid',
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_DATE: date,
  }).toString('utf8').trim();
}

function sameJson(left, right) {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((value, index) => sameJson(value, right[index]));
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return sameJson(leftKeys, rightKeys) && leftKeys.every(key => sameJson(left[key], right[key]));
}

const absent = Symbol('absent');

function mergeJsonValue(base, business, upstream, file, key) {
  if (sameJson(business, upstream)) return business;
  if (sameJson(business, base)) return upstream;
  if (sameJson(upstream, base)) return business;
  if (base === absent || business === absent || upstream === absent)
    throw new Error(`JSON delete/edit or divergent addition conflict in ${file}: ${key}`);
  if ([base, business, upstream].some(value => Array.isArray(value) || !value || typeof value !== 'object'))
    throw new Error(`Divergent JSON key in ${file}: ${key}`);
  const result = Object.create(null);
  const keys = [...new Set([...Object.keys(base), ...Object.keys(business), ...Object.keys(upstream)])];
  for (const child of keys) {
    const value = mergeJsonValue(
      Object.hasOwn(base, child) ? base[child] : absent,
      Object.hasOwn(business, child) ? business[child] : absent,
      Object.hasOwn(upstream, child) ? upstream[child] : absent,
      file,
      `${key}/${child}`,
    );
    if (value !== absent) result[child] = value;
  }
  return result;
}

function semanticJsonChanges(repo, previousTree, businessTree, upstreamTree) {
  const businessChanges = new Set(changedPaths(previousTree, businessTree));
  const upstreamChanges = changedPaths(previousTree, upstreamTree);
  const changes = [];
  for (const path of upstreamChanges.filter(path =>
    businessChanges.has(path) &&
    (/^i18n\/descriptions\/(?:en|zh|ja)\.json$/.test(path) ||
      path === 'package.json' || path === 'package-lock.json'))) {
    const entries = [previousTree, businessTree, upstreamTree].map(tree => tree.get(path));
    if (entries.some(entry => !entry))
      throw new Error(`JSON semantic merge requires all three file versions: ${path}`);
    if (new Set(entries.map(entry => entry.oid)).size === 1) continue;
    const [base, business, upstream] = entries.map(entry =>
      readJson(gitBytes(repo, ['cat-file', 'blob', entry.oid]), path));
    const merged = mergeJsonValue(base, business, upstream, path, '');
    changes.push([path, newBlob(repo, `${JSON.stringify(merged, null, 2)}\n`)]);
  }
  return changes;
}

function simulateMerge(repo, upstream, business, previousUpstream, upstreamWorkflows, upstreamGitattributes, upstreamNonWorkflowGithub, upstreamAgentConfigs, previousTree, date) {
  const semanticChanges = semanticJsonChanges(
    repo,
    previousTree,
    treeEntries(repo, business),
    treeEntries(repo, upstream),
  );
  // Only independently resolved JSON keys are made identical on both synthetic sides.
  const businessTree = writeTree(repo, business, semanticChanges);
  // Projects the upstream workflow changes out of the merge. Upstream workflow
  // changes have a separate review path, including modify/delete collisions.
  // `.gitattributes` paths are also projected back to the previously reviewed state
  // so that upstream can never introduce or modify Git attribute configuration in
  // the business tree; whitelisted payloads are accepted but not propagated.
  // Non-workflow `.github/` files (dependabot.yml, CODEOWNERS, ISSUE_TEMPLATE/, …)
  // are projected back too — they are mirrored under `githubMirror` for review
  // instead of being merged into our own `.github/`.
  // Root-level agent configs (AGENTS.md, CLAUDE.md, …) are projected back so the
  // business side always wins; upstream's version is mirrored under
  // `upstreamDocsMirror` for human comparison.
  const projected = [...upstreamWorkflows, ...upstreamGitattributes, ...upstreamNonWorkflowGithub, ...upstreamAgentConfigs];
  const normalizedUpstream = writeTree(repo, upstream, projected.map(path => [path, previousTree.get(path)]));
  const upstreamTree = writeTree(repo, normalizedUpstream, semanticChanges);
  // The pinned catalog can precede or follow the business Git merge base.
  // Give merge-tree the pinned base without importing upstream into candidate ancestry.
  const ourSide = commitTree(repo, businessTree, previousUpstream, date, 'Business side of reviewed sync');
  const theirSide = commitTree(repo, upstreamTree, previousUpstream, date, 'Upstream side of reviewed sync');
  try {
    // Conflict diagnostics below are parsed in English; do not inherit the host locale.
    return {
      tree: gitBytes(repo, ['merge-tree', '--write-tree', ourSide, theirSide], undefined, {
        ...gitEnv, LC_ALL: 'C', LANGUAGE: 'C',
      }).toString('utf8').split('\n')[0],
      semanticMerges: semanticChanges.map(([path]) => path),
    };
  } catch (error) {
    if (error.status !== 1) throw error;
    const conflicts = error.stdout.toString('utf8').split('\n').filter(line => line.startsWith('CONFLICT'));
    throw new Error(`Upstream merge conflicts: ${conflicts.join('; ')}`);
  }
}

function updatedPolicy(bytes, previousDirectory, directory) {
  const text = bytes.toString('utf8');
  const properties = [...text.matchAll(/("upstreamDirectory"\s*:\s*)("(?:[^"\\]|\\.)*")/g)];
  const [property] = properties;
  if (properties.length !== 1 || JSON.parse(property[2]) !== previousDirectory)
    throw new Error(`Could not update exactly one upstreamDirectory in ${policyPath}`);
  return text.slice(0, property.index) + property[1] + JSON.stringify(directory) + text.slice(property.index + property[0].length);
}

function newBlob(repo, bytes, mode = '100644') {
  return { mode, oid: gitBytes(repo, ['hash-object', '-w', '--stdin'], bytes).toString('utf8').trim() };
}

function snapshotEntries(repo, upstream, snapshot, mergedTree, snapshotAt) {
  const directory = `data/upstream/${upstream.slice(0, 8)}`;
  if ([...mergedTree.keys()].some(path => intersects(path, directory)))
    throw new Error(`Upstream snapshot directory already exists: ${directory}`);
  const changes = [];
  const files = {};
  for (const [name, path] of Object.entries(snapshotPaths)) {
    const oid = fileEntry(repo, upstream, path);
    const bytes = gitBytes(repo, ['cat-file', 'blob', oid]);
    readJson(bytes, path);
    files[name] = { path, sha256: sha256(bytes) };
    changes.push([`${directory}/${name}`, { mode: '100644', oid }]);
  }
  const source = { upstreamSha: upstream, repository: snapshot.source.repository, files, snapshotAt };
  changes.push([`${directory}/source.json`, newBlob(repo, `${JSON.stringify(source, null, 2)}\n`)]);
  const policy = updatedPolicy(snapshot.policyBytes, snapshot.upstreamDirectory, directory);
  changes.push([policyPath, newBlob(repo, policy, mergedTree.get(policyPath).mode)]);
  return changes;
}

export function prepareReviewedSync({ repo, upstream, business, output, protect }, report) {
  Object.assign(report, { upstream, business, output, stage: 'source' });
  for (const [label, value] of Object.entries({ upstream, business })) {
    if (!fullSha.test(value) || git(repo, 'cat-file', '-t', value) !== 'commit')
      throw new Error(`--${label} must be a full Git commit SHA`);
  }
  const snapshot = readReviewedSnapshot(repo, business);
  const { previousUpstream } = snapshot;
  report.previousUpstream = previousUpstream;
  if (upstream === previousUpstream) {
    report.status = 'unchanged';
    return;
  }
  try {
    git(repo, 'merge-base', '--is-ancestor', previousUpstream, upstream);
  } catch (error) {
    if (error.status !== 1) throw error;
    throw new Error(`Upstream ${upstream} does not descend from reviewed pin ${previousUpstream}`);
  }

  report.stage = 'protected-data';
  if (protect.some(path => path.startsWith(':') || path.split('/').some(part => ['', '.', '..'].includes(part))))
    throw new Error('Protected paths must be plain relative repository paths');
  const roots = [...new Set([...protectedRoots, ...protect])];
  const previousTree = treeEntries(repo, previousUpstream);
  const upstreamTree = treeEntries(repo, upstream);
  const businessTree = treeEntries(repo, business);
  for (const tree of [previousTree, upstreamTree, businessTree]) validateTree(tree);
  // Only the upstream side needs the payload whitelist; business/merged trees keep
  // whatever attributes we already reviewed or wrote ourselves.
  validateGitattributes(repo, upstreamTree);
  const upstreamChanges = changedPaths(previousTree, upstreamTree);
  const upstreamWorkflows = upstreamChanges.filter(path => path.startsWith(activeWorkflows));
  // Whitelisted `.gitattributes` paths are projected out of the merge below; the
  // business tree keeps its own attribute configuration regardless of upstream.
  const upstreamGitattributes = [...upstreamTree.keys()].filter(isGitattributesPath);
  // Upstream must not write into our quarantine areas directly — that would let
  // them tamper with pending review artefacts.
  const quarantineCollision = upstreamChanges.filter(path =>
    path.startsWith(quarantine) || path.startsWith(githubMirror) || path.startsWith(upstreamDocsMirror));
  if (quarantineCollision.length)
    throw new Error(`Upstream attempts to write into quarantine area: ${quarantineCollision.join(', ')}`);
  // Non-workflow `.github/` files are mirrored under `githubMirror` for review
  // instead of being merged into our own `.github/`.
  const upstreamNonWorkflowGithub = upstreamChanges.filter(isGithubNonWorkflowPath);
  // Root-level agent configs (AGENTS.md, CLAUDE.md, …) are mirrored under
  // `upstreamDocsMirror`; the business side always wins the merge for these.
  const upstreamAgentConfigs = upstreamChanges.filter(isMirroredAgentConfig);
  protectChanges(upstreamChanges.filter(path =>
    !path.startsWith(activeWorkflows) && !isGitattributesPath(path) && !isGithubNonWorkflowPath(path)), roots);

  const date = new Date(git(repo, 'show', '-s', '--format=%cI', upstream)).toISOString().replace('.000Z', 'Z');
  report.stage = 'clone';
  mkdirSync(output);
  try {
    gitBytes(repo, ['clone', '--no-hardlinks', '--no-checkout', '--template=', '--', repo, output]);
    report.stage = 'merge';
    const merge = simulateMerge(output, upstream, business, previousUpstream, upstreamWorkflows, upstreamGitattributes, upstreamNonWorkflowGithub, upstreamAgentConfigs, previousTree, date);
    const merged = merge.tree;
    report.semanticMerges = merge.semanticMerges;
    const mergedTree = treeEntries(output, merged);
    report.stage = 'protected-data';
    validateTree(mergedTree);
    validateGitattributes(output, mergedTree);
    protectChanges(changedPaths(businessTree, mergedTree), roots);

    report.stage = 'snapshot';
    const changes = snapshotEntries(output, upstream, snapshot, mergedTree, date);
    const quarantinedWorkflows = [];
    const mirroredGithubFiles = [];
    const mirroredAgentConfigs = [];
    const occupied = new Set(mergedTree.keys());
    for (const path of upstreamWorkflows) {
      const entry = upstreamTree.get(path);
      if (!entry) continue;
      const name = path.slice(activeWorkflows.length);
      const target = `${quarantine}${name}`;
      if ([...occupied].some(path => path !== target && intersects(path, target)))
        throw new Error(`Workflow quarantine path conflicts with existing data: ${target}`);
      changes.push([target, { mode: '100644', oid: entry.oid }]);
      occupied.add(target);
      quarantinedWorkflows.push(name);
    }
    for (const path of upstreamNonWorkflowGithub) {
      const entry = upstreamTree.get(path);
      if (!entry) continue;
      const target = `${githubMirror}${path.slice(githubRoot.length)}`;
      if ([...occupied].some(p => p !== target && intersects(p, target)))
        throw new Error(`GitHub mirror path conflicts with existing data: ${target}`);
      changes.push([target, { mode: entry.mode, oid: entry.oid }]);
      occupied.add(target);
      mirroredGithubFiles.push(path.slice(githubRoot.length));
    }
    for (const path of upstreamAgentConfigs) {
      const entry = upstreamTree.get(path);
      if (!entry) continue;
      const target = `${upstreamDocsMirror}${path}`;
      if ([...occupied].some(p => p !== target && intersects(p, target)))
        throw new Error(`Upstream doc mirror path conflicts with existing data: ${target}`);
      changes.push([target, { mode: entry.mode, oid: entry.oid }]);
      occupied.add(target);
      mirroredAgentConfigs.push(path);
    }
    const tree = writeTree(output, merged, changes);
    const candidate = commitTree(output, tree, business, date, `Review upstream ${upstream}`);
    git(output, '-c', 'core.protectHFS=true', '-c', 'core.protectNTFS=true', 'switch', '--discard-changes', '-c', 'naoshengyun-sync-candidate', candidate);
    Object.assign(report, { status: 'candidate-ready', stage: 'review', candidate, mergeCommit: candidate, quarantinedWorkflows, mirroredGithubFiles, mirroredAgentConfigs });
  } catch (error) {
    rmSync(output, { recursive: true, force: true });
    throw error;
  }
}
