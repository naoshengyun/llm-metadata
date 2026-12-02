import { execFileSync } from 'node:child_process';
import { deepEqual } from 'node:assert/strict';
import { sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PRICE_REVIEW_URL } from './upstream-price-review.mjs';

const OWNER = 'naoshengyun';
const REPO = 'llm-metadata';
const REPOSITORY = OWNER + '/' + REPO;
const API_REPO = '/repos/' + REPOSITORY;
const WEB_REPO = 'https://github.com/' + REPOSITORY;
const GIT_URL = WEB_REPO + '.git';
const BASE_REF = 'refs/heads/' + OWNER;
const APP_ID = 5826118;
const APP_BOT = 'naoshengyun-cny-pr-codex[bot]';
const EVIDENCE_START = '<!-- cny-upstream-sync:start -->';
const EVIDENCE_END = '<!-- cny-upstream-sync:end -->';
const PRICE_EXCERPT_BYTES = 8_000;
const PR_BODY_BYTES = 65_536;
const JSON_FENCE = '```';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const isSha = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const isDigest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isId = (value) => Number.isSafeInteger(value) && value > 0;
const isToken = (value) => typeof value === 'string' && /^[A-Za-z0-9._~+\/-]+=*$/.test(value);

function readReport(path, name) {
  assert(path, 'Usage: node scripts/publish-upstream-sync.mjs <preparation-report.json> <validation-report.json>');
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error('Cannot read ' + name + ' report as JSON');
  }
}

function checkReports(preparation, validation) {
  assert(preparation?.status === 'candidate-ready', 'Preparation report has no ready candidate');
  const { output, candidate, upstream, business, previousUpstream, quarantinedWorkflows } = preparation;
  assert(typeof output === 'string' && isAbsolute(output), 'Preparation report needs an absolute candidate path');
  assert([candidate, upstream, business, previousUpstream].every(isSha), 'Preparation report needs full Git commit SHAs');
  assert(candidate !== business && upstream !== previousUpstream, 'Preparation report has no new upstream sync candidate');
  assert(Array.isArray(quarantinedWorkflows), 'Preparation report is missing quarantined workflows');
  assert(
    validation?.candidate === candidate && validation.upstream === upstream && validation.business === business,
    'Validation report does not match the prepared Git candidate',
  );
  const { candidateId, priceDiff, models, officialKeys } = validation;
  assert(isDigest(candidateId), 'Validation report needs a fixed CNY candidate ID');
  assert(
    [priceDiff?.added, priceDiff?.changed, priceDiff?.removed, models?.before, models?.after, officialKeys].every(isCount),
    'Validation report needs nonnegative model and price counts',
  );
  assert(validation.priceChanges === undefined || Array.isArray(validation.priceChanges), 'Invalid price changes');
  assert(validation.omittedPriceChanges === undefined || isCount(validation.omittedPriceChanges), 'Invalid omitted price changes count');
  const { priceReviewGaps } = validation;
  assert(Array.isArray(priceReviewGaps?.open) && Array.isArray(priceReviewGaps.closed), 'Invalid price review gaps');
  assert(Number.isFinite(Date.parse(priceReviewGaps.observedAt ?? '')), 'Invalid price review observation time');
  deepEqual(priceReviewGaps.source, {
    candidateId, sourceSha: candidate, upstreamSha: upstream, coverageSha256: priceReviewGaps.source?.coverageSha256,
  }, 'Price review observation does not match the checked candidate');
  assert(isDigest(priceReviewGaps.source?.coverageSha256), 'Invalid price review coverage SHA');
  for (const count of ['totalOpen', 'new', 'reopened', 'totalClosed', 'omittedOpen', 'omittedClosed']) {
    assert(isCount(priceReviewGaps[count]), 'Invalid price review count: ' + count);
  }
  assert(priceReviewGaps.open.length + priceReviewGaps.omittedOpen === priceReviewGaps.totalOpen, 'Open-gap excerpt count mismatch');
  assert(priceReviewGaps.closed.length + priceReviewGaps.omittedClosed === priceReviewGaps.totalClosed, 'Closed-gap excerpt count mismatch');
  assert(priceReviewGaps.stableUrl === PRICE_REVIEW_URL, 'Invalid stable price review URL');
  const identities = new Set();
  for (const [status, gaps] of [['open', priceReviewGaps.open], ['closed', priceReviewGaps.closed]]) {
    for (const gap of gaps) {
      const requiredText = status === 'open'
        ? ['id', 'providerId', 'modelId', 'endpoint', 'reason', 'nextStep']
        : ['id', 'providerId', 'modelId', 'endpoint', 'resolution', 'previousReason', 'closedAt'];
      for (const field of requiredText) {
        assert(typeof gap[field] === 'string' && gap[field].length > 0 && gap[field].length <= 4096, 'Invalid price review gap text');
      }
      assert(gap.id === JSON.stringify([gap.providerId, gap.modelId, gap.endpoint]), 'Price review gap identity does not match its tuple');
      if (status === 'open') {
        assert(typeof gap.newSincePrevious === 'boolean' && typeof gap.reopened === 'boolean', 'Invalid gap transition markers');
        assert(['new', 'ongoing', 'reopened'].includes(gap.transition), 'Invalid gap transition');
        assert(gap.newSincePrevious === (gap.transition === 'new') && gap.reopened === (gap.transition === 'reopened'), 'Gap transition markers disagree');
      } else {
        assert(Number.isFinite(Date.parse(gap.closedAt)), 'Invalid closed-gap timestamp');
        assert(gap.reason === null || (typeof gap.reason === 'string' && gap.reason.length <= 4096), 'Invalid closed-gap reason');
      }
      assert(!identities.has(gap.id), 'Duplicate price review gap: ' + gap.id);
      identities.add(gap.id);
    }
  }
}

export function candidateGit(execGit, cwd, path) {
  const env = {
    PATH: path,
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_TERMINAL_PROMPT: '0',
  };
  return (args, failure, extraEnv = {}) => {
    try {
      return execGit('git', args, {
        cwd, env: { ...env, ...extraEnv }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch {
      throw new Error(failure);
    }
  };
}

function changedDirectories(git, business, candidate) {
  const paths = git(
    ['diff', '--no-renames', '--name-only', '-z', business, candidate, '--'],
    'Could not read changes in the fixed Git candidate',
  ).split('\0');
  const directories = new Set(paths.filter((path) => path.includes('/')).map((path) => path.split('/', 1)[0]));
  const displayNames = [...directories]
    .filter((name) => /^[A-Za-z0-9._-]{1,80}$/.test(name))
    .sort()
    .slice(0, 30)
    .map((name) => `\`${name}\``);
  const omitted = directories.size - displayNames.length;
  if (omitted > 0) displayNames.push('另有 ' + omitted + ' 个目录');
  return displayNames.join('、') || '无';
}

function priceExcerpt(changes = [], omitted = 0) {
  function terms(side) {
    if (side == null) return side;
    const { providerId, quoteId, sourceUrl, sourcePrice, sourceCurrency, sourceUnit, cnyPrice, conditions } = side;
    return { providerId, quoteId, sourceUrl, sourcePrice, sourceCurrency, sourceUnit, cnyPrice, conditions };
  }
  const rows = [];
  let bytes = 0;
  for (const change of changes) {
    const entry = JSON.stringify({
      nativeKey: change?.nativeKey,
      type: change?.type,
      before: terms(change?.before),
      after: terms(change?.after),
    }).replace(/[<>&@\x60\u2028-\u202e\u2066-\u2069]/g, (character) => (
      '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0')
    ));
    const size = Buffer.byteLength(entry) + 4;
    if (typeof change?.nativeKey !== 'string' || bytes + size > PRICE_EXCERPT_BYTES) {
      omitted++;
      continue;
    }
    rows.push(entry);
    bytes += size;
  }
  const lines = [];
  if (rows.length) lines.push('', '### 逐模型价格差异', '', JSON_FENCE + 'json', '[', '  ' + rows.join(',\n  '), ']', JSON_FENCE);
  if (omitted) lines.push('', '另有 ' + omitted + ' 项价格差异，见运行产物中的完整价格差异。');
  return lines;
}

function markdownCell(value) {
  return String(value)
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/@/g, '&#64;')
    .replace(/[\u2028-\u202e\u2066-\u2069]/g, '�')
    .replace(/\\/g, '\\\\')
    .replace(/([`|\[\]()])/g, '\\$1');
}

function priceReviewExcerpt({ open, closed, totalOpen, omittedOpen, omittedClosed, stableUrl }) {
  const lines = ['', '### 待核报价身份', '', '[完整持久待核清单](' + stableUrl + ')；本次候选的完整观察文件见运行产物。'];
  if (totalOpen === 0) {
    lines.push('', '当前没有待核报价身份。');
  } else {
    const nextSteps = [...new Set(open.map((gap) => gap.nextStep))];
    const sharedNextStep = nextSteps.length === 1 ? nextSteps[0] : null;
    if (sharedNextStep) lines.push('官方核价下一步：' + markdownCell(sharedNextStep), '');
    lines.push(
      '| 提供方 / 型号 | 区域端点 | 原因 | 状态 |' + (sharedNextStep ? '' : ' 官方核价下一步 |'),
      '| --- | --- | --- | --- |' + (sharedNextStep ? '' : ' --- |'),
    );
    for (const gap of open) {
      lines.push(
        '| ' + markdownCell(gap.providerId) + ' / ' + markdownCell(gap.modelId) +
        ' | ' + markdownCell(gap.endpoint) + ' | ' + markdownCell(gap.reason) +
        ' | ' + (gap.reopened ? '重新出现' : gap.newSincePrevious ? '本次新增' : '持续待核') + ' |' +
        (sharedNextStep ? '' : ' ' + markdownCell(gap.nextStep) + ' |'),
      );
    }
  }
  if (omittedOpen) lines.push('', '另有 ' + omittedOpen + ' 条待核身份未在正文展开，见完整持久清单和本次观察文件。');
  if (closed.length) {
    lines.push('', '### 本次关闭的缺口', '', '| 提供方 / 型号 | 区域端点 | 关闭状态 | 原待核原因 | 当前原因 |', '| --- | --- | --- | --- | --- |');
    for (const gap of closed) {
      lines.push(
        '| ' + markdownCell(gap.providerId) + ' / ' + markdownCell(gap.modelId) +
        ' | ' + markdownCell(gap.endpoint) + ' | ' + markdownCell(gap.resolution) +
        ' | ' + markdownCell(gap.previousReason) + ' | ' + markdownCell(gap.reason ?? '—') + ' |',
      );
    }
  }
  if (omittedClosed) lines.push('', '另有 ' + omittedClosed + ' 条本次关闭记录见完整观察文件。');
  lines.push('', '延期、排除、撤价等已明确处理的身份不进入待核列表；只有从待核转为其他状态时才列入关闭表。');
  return lines;
}

function pullEvidence(preparation, validation, directories, env, projection) {
  const { upstream, previousUpstream, candidate, business, quarantinedWorkflows } = preparation;
  const { candidateId, priceDiff, models, officialKeys, priceReviewGaps } = validation;
  const lines = [
    '## 上游同步候选',
    '',
    '| 输入与证据 | 固定版本或检查结果 |',
    '| --- | --- |',
    `| 本次上游 | \`${upstream}\` |`,
    `| 上次上游 | \`${previousUpstream}\` |`,
    `| 业务基线 | \`${business}\` |`,
    ...(projection ? [`| 已核业务投影 | \`${projection}\` |`] : []),
    `| Git 候选提交 | \`${candidate}\` |`,
    `| 固定候选包 | \`${candidateId}\` |`,
    '| 变动目录 | ' + directories + ' |',
    '| 目录模型 | ' + models.before + ' → ' + models.after + ' |',
    '| 官方价目计费键 | ' + officialKeys + ' |',
    '| 价格差异 | 新增 ' + priceDiff.added + '，变更 ' + priceDiff.changed + '，移除 ' + priceDiff.removed + ' |',
    '| 待核报价缺口 | 待核 ' + priceReviewGaps.totalOpen + '，本次新增 ' + priceReviewGaps.new + '，重开 ' + priceReviewGaps.reopened + '，关闭 ' + priceReviewGaps.totalClosed + ' |',
    '| 隔离的上游工作流 | ' + quarantinedWorkflows.length + ' |',
    '',
    '自有官方报价、CNY 政策、选价、延期与撤价记录已通过保护检查。请在运行产物中核对逐键价格差异。',
    '',
    '此候选需要必需检查通过、人工审核与人工合并。固定价格产物由合并后的发布门禁处理。',
  ];
  lines.push(...priceReviewExcerpt(priceReviewGaps));
  lines.push(...priceExcerpt(validation.priceChanges, validation.omittedPriceChanges));
  if (env.GITHUB_REPOSITORY === REPOSITORY && /^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID ?? '')) {
    lines.push('', '[查看候选验证运行和产物](' + WEB_REPO + '/actions/runs/' + env.GITHUB_RUN_ID + ')');
  }
  return lines.join('\n');
}

function managedBody(evidence, refresh) {
  const lines = [EVIDENCE_START, evidence];
  if (refresh) {
    const identity = [refresh.from, refresh.to, refresh.recorded];
    if (refresh.projection) identity.push(refresh.projection);
    lines.push('<!-- cny-upstream-sync:refresh ' + identity.join(' ') + ' -->');
  }
  lines.push(EVIDENCE_END);
  return lines.join('\n');
}

function writeProjection(evidence, projection) {
  const pattern = /^\| 已核业务投影 \| \x60[a-f0-9]{40}\x60 \|\n?/m;
  if (!projection) return evidence.replace(pattern, '');
  assert(isSha(projection), 'Invalid verified pull request base projection');
  const row = '| 已核业务投影 | `' + projection + '` |';
  if (pattern.test(evidence)) return evidence.replace(pattern, row + '\n');
  const business = /^\| 业务基线 \| \x60[a-f0-9]{40}\x60 \|$/m.exec(evidence);
  assert(business, 'Managed evidence has no business identity for its projection');
  return evidence.replace(business[0], business[0] + '\n' + row);
}

function readManagedBody(body) {
  if (typeof body !== 'string') return null;
  const start = body.indexOf(EVIDENCE_START + '\n');
  const end = body.indexOf('\n' + EVIDENCE_END, start + EVIDENCE_START.length);
  if (start < 0 || end < 0 || body.lastIndexOf(EVIDENCE_START) !== start || body.lastIndexOf(EVIDENCE_END) !== end + 1) {
    return null;
  }
  const evidenceStart = start + EVIDENCE_START.length + 1;
  const evidence = body.slice(evidenceStart, end);
  const revision = /^\| Git 候选提交 \| \x60([a-f0-9]{40})\x60 \|$/m.exec(evidence)?.[1];
  const business = /^\| 业务基线 \| \x60([a-f0-9]{40})\x60 \|$/m.exec(evidence)?.[1];
  const projection = /^\| 已核业务投影 \| \x60([a-f0-9]{40})\x60 \|$/m.exec(evidence)?.[1];
  if (!revision || !business) return null;
  const marker = /\n<!-- cny-upstream-sync:refresh ([a-f0-9]{40}) ([a-f0-9]{40})(?: ([a-f0-9]{40}))?(?: ([a-f0-9]{40}))? -->$/.exec(evidence);
  return {
    revision,
    business,
    projection,
    evidence: marker ? evidence.slice(0, marker.index) : evidence,
    refresh: marker ? { from: marker[1], to: marker[2], recorded: marker[3] ?? marker[1], projection: marker[4] } : null,
    replace: (newEvidence, refresh, projection = refresh?.projection) => {
      const checked = writeProjection(newEvidence, projection);
      return body.slice(0, start) + managedBody(checked, refresh) + body.slice(end + EVIDENCE_END.length + 1);
    },
  };
}

class GitHubError extends Error {
  constructor(operation, status) {
    super('GitHub ' + operation + ' failed' + (status ? ' (HTTP ' + status + ')' : ''));
    this.status = status;
  }
}

export async function githubApi(fetchApi, operation, path, token, { method = 'GET', body, allowMissing = false } = {}) {
  let response;
  try {
    response = await fetchApi('https://api.github.com' + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new GitHubError(operation);
  }
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) throw new GitHubError(operation, response.status);
  if (response.status === 204) return null;
  try {
    const data = await response.json();
    if (data !== null) return data;
  } catch {
    // API response bodies can contain untrusted input.
  }
  throw new Error('GitHub ' + operation + ' returned an invalid response');
}

function appJwt(privateKey) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const payload = encode({ iat: now - 60, exp: now + 540, iss: String(APP_ID) });
  const input = header + '.' + payload;
  try {
    return input + '.' + sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url');
  } catch {
    throw new Error('Invalid CNY_UPSTREAM_PR_APP_PRIVATE_KEY');
  }
}

function exactPull(pull, head) {
  return pull?.head?.ref === head && pull.head.repo?.full_name === REPOSITORY
    && pull.base?.ref === OWNER && pull.base.repo?.full_name === REPOSITORY;
}

function authoredByApp(pull) {
  return pull.user?.login === APP_BOT && pull.user?.type === 'Bot';
}

function pullResult(pull, status) {
  assert(isId(pull.number) && pull.html_url === WEB_REPO + '/pull/' + pull.number, 'GitHub returned an invalid pull request identity');
  return { status, number: pull.number, url: pull.html_url };
}

function checkBodySize(body) {
  assert(Buffer.byteLength(body) <= PR_BODY_BYTES, 'Managed pull request body exceeds GitHub size limit');
}

export function pushCandidate(git, token, candidate, ref, expected = '') {
  const header = 'Authorization: Basic ' + Buffer.from('x-access-token:' + token).toString('base64');
  git([
    '-c', 'core.hooksPath=/dev/null',
    '-c', 'http.followRedirects=false',
    '-c', 'protocol.allow=never',
    '-c', 'protocol.https.allow=always',
    '-c', 'push.followTags=false',
    '-c', 'push.recurseSubmodules=no',
    'push', '--no-verify', '--force-with-lease=' + ref + ':' + expected, GIT_URL, candidate + ':' + ref,
  ], 'Could not write the managed candidate ref with the expected SHA', {
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.' + GIT_URL + '.extraheader', GIT_CONFIG_VALUE_0: header,
  });
}

export async function withAppToken(fetchApi, privateKey, useApp) {
  assert(typeof privateKey === 'string' && privateKey.length > 0, 'CNY_UPSTREAM_PR_APP_PRIVATE_KEY is missing');
  const jwt = appJwt(privateKey);
  const installation = await githubApi(fetchApi, 'find app installation', API_REPO + '/installation', jwt);
  assert(
    isId(installation?.id) && installation.app_id === APP_ID && installation.account?.login === OWNER && !installation.suspended_at,
    'GitHub App installation does not match the expected account and App',
  );
  const token = await githubApi(fetchApi, 'mint installation token', '/app/installations/' + installation.id + '/access_tokens', jwt, {
    method: 'POST', body: { repositories: [REPO], permissions: { pull_requests: 'write' } },
  });
  assert(isToken(token?.token), 'GitHub returned an invalid installation token');
  const appApi = (operation, path, options) => githubApi(fetchApi, operation, path, token.token, options);
  try {
    assert(
      token.permissions?.pull_requests === 'write' && Object.entries(token.permissions).every(
        ([name, value]) => name === 'pull_requests' || (name === 'metadata' && value === 'read'),
      ),
      'GitHub App token has unexpected permissions',
    );
    const repositories = await appApi('verify installation token scope', '/installation/repositories');
    assert(
      repositories?.total_count === 1 && repositories.repositories?.length === 1 && repositories.repositories[0]?.full_name === REPOSITORY,
      'GitHub App token is not scoped to the expected repository',
    );
    return await useApp(appApi);
  } finally {
    await appApi('revoke installation token', '/installation/token', { method: 'DELETE' });
  }
}

async function changeDraft(appApi, pull, draft, business, head) {
  const operation = draft ? 'convertPullRequestToDraft' : 'markPullRequestReadyForReview';
  const inputType = draft ? 'ConvertPullRequestToDraftInput!' : 'MarkPullRequestReadyForReviewInput!';
  const query = 'mutation($input: ' + inputType + ') { ' + operation + '(input: $input) { pullRequest { id state isDraft headRefOid baseRefOid } } }';
  const response = await appApi(operation, '/graphql', {
    method: 'POST', body: { query, variables: { input: { pullRequestId: pull.node_id } } },
  });
  const updated = response?.data?.[operation]?.pullRequest;
  assert(
    !response?.errors?.length && updated?.id === pull.node_id && updated.state === 'OPEN'
      && updated.isDraft === draft && updated.headRefOid === head
      && (updated.baseRefOid === business || updated.baseRefOid === pull.base.sha),
    'GitHub did not confirm the expected pull request draft transition',
  );
}

export async function publishUpstreamSync(preparationPath, validationPath, {
  env = process.env, fetchApi = fetch, execGit = execFileSync,
} = {}) {
  const preparation = readReport(preparationPath, 'preparation');
  const validation = readReport(validationPath, 'validation');
  checkReports(preparation, validation);
  const { output, candidate, business, upstream } = preparation;
  const git = candidateGit(execGit, output, process.env.PATH);
  const tip = git(['rev-list', '--parents', '-n', '1', 'HEAD'], 'Could not read the candidate HEAD and its parents');
  assert(tip.trim() === candidate + ' ' + business, 'Candidate HEAD must match the prepared SHA and have only the fixed business parent');

  const { GH_TOKEN: contentsToken, CNY_UPSTREAM_PR_APP_PRIVATE_KEY: privateKey } = env;
  assert(!env.GITHUB_REPOSITORY || env.GITHUB_REPOSITORY === REPOSITORY, 'Unexpected GitHub repository');
  assert(isToken(contentsToken), 'GH_TOKEN is missing or invalid');
  const head = 'codex/upstream-sync/' + upstream;
  const ref = 'refs/heads/' + head;
  const get = (operation, path, options) => githubApi(fetchApi, operation, path, contentsToken, options);

  async function readRef(name, allowMissing = false) {
    const response = await get('read branch ref', API_REPO + '/git/ref/' + name.slice('refs/'.length), { allowMissing });
    if (response === null && allowMissing) return null;
    assert(response?.ref === name && response.object?.type === 'commit' && isSha(response.object.sha), 'GitHub returned an invalid branch ref');
    return response.object.sha;
  }

  async function checkBase(message = 'Business branch moved after candidate validation') {
    assert(await readRef(BASE_REF) === business, message);
  }

  async function existingPull() {
    for (let page = 1; ; page++) {
      const query = new URLSearchParams({ state: 'all', head: OWNER + ':' + head, base: OWNER, per_page: '100', page: String(page) });
      const pulls = await get('list pull requests', API_REPO + '/pulls?' + query);
      assert(Array.isArray(pulls), 'GitHub returned an invalid pull request list');
      const existing = pulls.find((pull) => exactPull(pull, head) && authoredByApp(pull));
      if (existing) {
        assert(existing.state === 'open' || existing.state === 'closed', 'GitHub returned an invalid pull request state');
        return existing;
      }
      assert(!pulls.some((pull) => exactPull(pull, head)), 'Managed candidate ref already has a pull request from another author');
      if (pulls.length < 100) return null;
    }
  }

  function evidence(projection) {
    return pullEvidence(preparation, validation, changedDirectories(git, business, candidate), env, projection);
  }

  async function reuseResult(pull, headSha, managed = readManagedBody(pull.body)) {
    if (pull.state === 'closed') return pullResult(pull, 'closed');
    headSha ??= await readRef(ref, true);
    const freshHead = headSha === candidate && pull.head.sha === candidate
      && managed?.revision === candidate && managed?.business === business && !managed.refresh;
    return { ...pullResult(pull, 'reused'), headSha, freshHead };
  }

  async function reuseOrRefresh(prior) {
    if (prior.state === 'closed') return pullResult(prior, 'closed');
    const headSha = await readRef(ref, true);
    const managed = readManagedBody(prior.body);
    const previous = managed?.refresh;
    const recordedHead = previous
      ? [previous.from, previous.to].includes(headSha) && [previous.recorded, previous.to].includes(managed.revision)
      : headSha === managed?.revision;
    if (!headSha || headSha !== prior.head.sha || !recordedHead) return reuseResult(prior, headSha, managed);

    const resume = previous?.to === candidate;
    // A marker can remain on a ready PR before conversion to draft or after marking it ready.
    const supersede = Boolean(previous && !resume && (
      prior.draft
        || (headSha === previous.from && managed.revision === previous.recorded)
        || (headSha === previous.to && managed.revision === previous.to)
    ));
    const start = !previous && prior.draft === false && managed.business !== business && headSha !== candidate;
    if (!resume && !supersede && !start) return reuseResult(prior, headSha, managed);

    // After an interrupted push, the lease SHA and the SHA in the PR evidence may differ.
    await checkBase();
    const staleBase = isSha(prior.base.sha) && prior.base.sha !== business ? prior.base.sha : null;
    assert(
      !previous?.projection || !managed.projection || previous.projection === managed.projection,
      'Managed pull request base projections disagree',
    );
    let verifiedBase = previous?.projection ?? managed.projection ?? null;
    if (staleBase) {
      let owned = managed.business === staleBase || verifiedBase === staleBase;
      // Legacy markers have no projection. Migrate only when the old evidence or
      // the recorded old candidate's sole parent proves ownership of this projection.
      if (!owned && previous && previous.from === previous.recorded && !previous.projection && !managed.projection) {
        const lineage = git(
          ['rev-list', '--parents', '-n', '1', previous.recorded],
          'Could not prove the legacy refresh base projection',
        ).trim().split(' ');
        owned = lineage.length === 2 && lineage[0] === previous.recorded && lineage[1] === staleBase;
      }
      assert(owned, 'Pull request base projection does not match its persisted evidence');
      verifiedBase = staleBase;
    }
    if (verifiedBase) {
      git(
        ['merge-base', '--is-ancestor', verifiedBase, business],
        'Pull request base projection is not an ancestor of the checked business base',
      );
    }
    const refresh = resume
      ? { ...previous, ...(verifiedBase ? { projection: verifiedBase } : {}) }
      : { from: headSha, to: candidate, recorded: managed.revision, ...(verifiedBase ? { projection: verifiedBase } : {}) };
    const nextEvidence = evidence(verifiedBase);
    const { number } = pullResult(prior, 'reused');
    const pullPath = API_REPO + '/pulls/' + number;
    assert(typeof prior.node_id === 'string' && prior.node_id.length > 0, 'GitHub returned an invalid pull request node ID');

    function checkPull(pull, expectedHead) {
      assert(
        exactPull(pull, head) && authoredByApp(pull) && pull.number === number && pull.node_id === prior.node_id
          && pull.state === 'open' && pull.head.sha === expectedHead
          && (pull.base.sha === business || (staleBase !== null && pull.base.sha === staleBase)),
        'Managed pull request changed during refresh',
      );
    }

    async function readPull(expectedHead) {
      const pull = await get('read pull request for refresh', pullPath);
      checkPull(pull, expectedHead);
      assert(await readRef(ref) === expectedHead, 'Managed candidate ref moved during refresh');
      const section = readManagedBody(pull.body);
      assert(section, 'Managed pull request evidence changed during refresh');
      return { pull, section };
    }

    function checkRefresh(section, expected) {
      const actual = section.refresh;
      assert(actual?.from === expected.from && actual.to === expected.to && actual.recorded === expected.recorded
        && (actual.projection ?? null) === (expected.projection ?? null),
        'Managed pull request refresh marker changed');
    }

    return withAppToken(fetchApi, privateKey, async (appApi) => {
      async function patchBody(current, replacement) {
        checkBodySize(replacement);
        const patched = await appApi('update pull request evidence', pullPath, { method: 'PATCH', body: { body: replacement } });
        checkPull(patched, current.head.sha);
        assert(patched.body === replacement && patched.draft === current.draft, 'GitHub did not confirm updated pull request evidence');
      }

      let { pull, section } = await readPull(headSha);
      checkBodySize(section.replace(nextEvidence, refresh));
      if (resume) {
        checkRefresh(section, previous);
        if ((section.refresh.projection ?? null) !== (refresh.projection ?? null)) {
          await patchBody(pull, section.replace(section.evidence, refresh));
          ({ pull, section } = await readPull(headSha));
        }
        checkRefresh(section, refresh);
      } else {
        if (supersede) checkRefresh(section, previous);
        assert(pull.draft === prior.draft && section.revision === refresh.recorded
          && section.business === managed.business && (supersede || !section.refresh),
        'Managed pull request evidence changed before refresh');
        // Record intent while the old evidence is still intact so retries can identify a bot-owned draft.
        await patchBody(pull, section.replace(section.evidence, refresh));
        ({ pull, section } = await readPull(headSha));
        checkRefresh(section, refresh);
      }

      if (headSha !== candidate) {
        assert(headSha === refresh.from && section.revision === refresh.recorded, 'Managed pull request head is no longer owned by this refresh');
        if (!pull.draft) await changeDraft(appApi, pull, true, business, headSha);
        ({ pull, section } = await readPull(headSha));
        checkRefresh(section, refresh);
        assert(pull.draft && section.revision === refresh.recorded, 'Managed pull request is not a draft at its previous candidate');
        checkBodySize(section.replace(nextEvidence, refresh));
        await checkBase();
        try {
          pushCandidate(git, contentsToken, candidate, ref, refresh.from);
        } catch (error) {
          if (await readRef(ref, true) !== candidate) throw error;
        }
        ({ pull, section } = await readPull(candidate));
        checkRefresh(section, refresh);
      }

      if (pull.draft) {
        assert(section.revision === refresh.recorded || (section.revision === candidate && section.business === business),
          'Managed pull request contains unexpected evidence for this refresh');
        await patchBody(pull, section.replace(nextEvidence, refresh));
        ({ pull, section } = await readPull(candidate));
        checkRefresh(section, refresh);
        assert(pull.draft && section.revision === candidate && section.business === business,
          'Managed pull request did not retain the checked evidence on its draft');
        await checkBase();
        await changeDraft(appApi, pull, false, business, candidate);
        ({ pull, section } = await readPull(candidate));
      }
      checkRefresh(section, refresh);
      assert(pull.draft === false && section.revision === candidate && section.business === business,
        'Managed pull request is missing current evidence or has not been marked ready');
      // This last read does not make the business and candidate refs atomic. On drift,
      // leave the refresh marker and checked evidence for the next validated candidate.
      await checkBase('Business branch moved after pull request became ready; refresh evidence retained');
      await patchBody(pull, section.replace(section.evidence, undefined, verifiedBase));
      return { ...pullResult(pull, 'refreshed'), headSha: candidate, freshHead: true };
    });
  }

  const prior = await existingPull();
  if (prior) return reuseOrRefresh(prior);
  await checkBase();
  const current = await readRef(ref, true);
  assert(current === null || current === candidate, 'Managed candidate ref already points to another commit');
  const body = managedBody(evidence());
  checkBodySize(body);

  return withAppToken(fetchApi, privateKey, async (appApi) => {
    if (current === null) {
      await checkBase();
      try {
        pushCandidate(git, contentsToken, candidate, ref);
      } catch (error) {
        if (await readRef(ref, true) !== candidate) throw error;
      }
    }
    const discovered = await existingPull();
    if (discovered) return reuseResult(discovered);
    assert(await readRef(ref) === candidate, 'Managed candidate ref moved after validation');
    await checkBase();
    let created;
    try {
      created = await appApi('create pull request', API_REPO + '/pulls', {
        method: 'POST', body: { title: '上游同步 ' + upstream.slice(0, 12), head, base: OWNER, body },
      });
    } catch (error) {
      if (!(error instanceof GitHubError) || error.status !== 422) throw error;
      const raced = await existingPull();
      if (raced) return reuseResult(raced);
      throw error;
    }
    assert(
      exactPull(created, head) && authoredByApp(created) && created.state === 'open'
        && created.head.sha === candidate && created.base.sha === business,
      'Created pull request did not match the expected GitHub App and fixed candidate',
    );
    return pullResult(created, 'created');
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    assert(process.argv.length === 4, 'Usage: node scripts/publish-upstream-sync.mjs <preparation-report.json> <validation-report.json>');
    const result = await publishUpstreamSync(process.argv[2], process.argv[3]);
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : 'Upstream sync publishing failed') + '\n');
    process.exitCode = 1;
  }
}
