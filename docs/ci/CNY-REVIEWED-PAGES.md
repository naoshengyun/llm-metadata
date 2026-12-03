# 审核后发布 CNY 页面和价格源

`naoshengyun` 是业务分支。PR 的 `CNY reviewed build` 检查运行 GitHub 生成的模拟合并提交，测试自有价目、币种、显式选择和完整收费条件，构建页面与原生 JSON，再用真实 Chrome 检查桌面、移动端、复制下载和固定文件。检查上传文件校验和、浏览器证据及报价语义差异。PR 检查仅持有只读内容权限。上游同步须保留业务工作流隔离，继承的工作流仍放在 `.github/upstream-workflows/`，自动维护分支使用仅限所需数据/API 的凭据。活动工作流及规则定义的改动必须作为明确的审核变更提交。

## 配置和读回

首次启用前，在真实业务 PR 上确认检查名称及 GitHub Actions App ID。由仓库管理员应用 [分支规则配置](../../.github/cny-branch-rules.json) 并读回。若同名规则集已存在，读取其 ID 并对该规则集使用 PUT，避免重复创建。保留 GitHub Pages 的 Actions 发布方式及 `github-pages` 环境仅允许 `naoshengyun` 部署。保留精确 action SHA 白名单和关闭自动合并的仓库配置。自动化凭据不得进入分支规则的绕过名单。

```sh
repo=naoshengyun/llm-metadata
gh api "repos/$repo/commits/<simulated-merge-sha>/check-runs" \
  --jq '.check_runs[] | [.name, .conclusion, .app.id]'
gh api --method POST "repos/$repo/rulesets" --input .github/cny-branch-rules.json
gh api "repos/$repo/rulesets/<ruleset-id>" > /tmp/cny-ruleset.json
node scripts/check-cny-rules.mjs /tmp/cny-ruleset.json
gh api "repos/$repo/rules/branches/naoshengyun" > /tmp/cny-active-rules.json
node scripts/check-cny-rules.mjs /tmp/cny-active-rules.json
gh api "repos/$repo/environments/github-pages/deployment-branch-policies"
gh api "repos/$repo" --jq '{allow_auto_merge, allow_merge_commit}'
```

启用后，新 PR 必须通过最新基线的 `CNY reviewed build`，再由 agent 核对来源、原币、价格条件、元数据、选择和差异。当前规则不要求固定数量的人类批准，新提交也不会自动取消旧批准；但 agent 必须审核最新提交。合并操作由 User 执行，策略使用 GitHub 的 merge commit。部署工作流核对实际规则、唯一且精确的已合并 PR、`merged_by.type == "User"`、合并提交的第二个父提交与 PR 最终 head 一致，以及该 head 上匹配代码树的成功检查。

### 核对发布工作流的 Action 允许列表

GitHub 在创建作业前校验整份工作流，包括仅在发布失败后运行的恢复作业。变更发布工作流的 `uses:` 时，用 bash 对比待审核工作流与仓库允许列表。输出为空且仓库仍为 `selected`、`sha_pinning_required: true` 时，本项通过。

```bash
set -euo pipefail
repo=naoshengyun/llm-metadata
gh api "repos/$repo/actions/permissions" --jq '{allowed_actions, sha_pinning_required}'
allowed="$(gh api "repos/$repo/actions/permissions/selected-actions" --jq '.patterns_allowed[]')"
required="$(sed -nE 's/^[[:space:]]*(-[[:space:]]+)?uses:[[:space:]]+([^[:space:]#]+).*/\2/p' .github/workflows/naoshengyun-pages.yml)"
LC_ALL=C comm -23 <(LC_ALL=C sort -u <<< "$required") <(LC_ALL=C sort -u <<< "$allowed")
```

校验作业需要允许 `actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093`，用它下载当次运行的构建证据。上一已验证发布的包用 `gh run download` 读取，因此不再需要额外的 Action。2026-11-19，仓库缺少这个精确条目，合并 PR #53 后的发布在创建作业前失败。补齐该条目后，GitHub 仍拒绝重试这次运行。公网继续提供上一版。遇到同类不可重试的启动失败时，修复并读回仓库配置，再通过下一次受保护的合并触发发布，并按下节验收新合并提交。[失败运行](https://github.com/naoshengyun/llm-metadata/actions/runs/44448259707)

## 发布结果

业务分支 push 会触发一次发布，用同一提交构建 Pages 包，流程为：构建并封版 → 部署一次 → 公网校验 → 写入 `cny-pages/verified`。规则见 [ADR 0010](../adr/0010-single-deploy-incremental-pages-verification.md)，它取代了 [ADR 0006](../adr/0006-two-phase-cny-pages-completion.md) 的两阶段发布。工作流串行执行。从合并开始计时，正常发布应在 5 分钟内完成；到 10 分钟仍未完成，就记为"发布未确认/超时"。

**构建。** 先核对实际规则、唯一且精确的已合并 PR 及 `merged_by.type == "User"`，再用 `scripts/check-reviewed-build.mjs` 确认合并前的 `CNY reviewed build` 已在该 PR 最终 head 上执行成功：回归测试、构建和浏览器检查都实际运行，且被测的模拟合并提交与本次合并提交的代码树相同。找不到这份证据时，发布直接阻断，不再重跑 `test:cny` 和 Playwright。

确认后，构建只读取已提交且校验过的价格和上游资料，并保留锁定依赖、`--check-base`、价格连续性和封版检查。最近一次已验证发布的完整包优先从它所在运行的 artifact 读取；拿不到时，再从 Pages 读取并按记录的哈希核对。封版后，`verify-package` 在本地逐个核对部署包里的每个文件，包括保留的历史版本，并拒绝清单之外的文件。版本保留范围见 [ADR 0008](../adr/0008-pages-retain-recent-releases.md)。

**部署。** 只有固定的部署步骤持有 Pages/OIDC 权限。部署前会再次核对业务分支、公网上的上一已验证指针和截止时间；部署前就已超时的，不部署也不恢复。新发布的 `current.json` 和 `site-manifest.json` 不再写 `complete`，也不生成 `completion-receipt.json`。

**公网校验。** `verify-release` 先等公网切到本次发布，然后读回所有可变入口（`versions/` 之外的文件）和新增或有变化的文件。最近一次已验证发布里路径、长度和哈希都相同的固定版本文件不再读回。校验开始和结束时都核对 `site-manifest.json` 和 `current.json`。读取的并发数有上限，遇到 429/503 时共同暂停并遵守 `Retry-After`，所有尝试共用同一个截止时间。重试只补读未通过的文件。

校验成功后，才在源码提交上写入绑定站点清单哈希和 run/attempt 的 `cny-pages/verified`，验证回执作为 artifact 保留 90 天；后续发布只以它作为前驱。失败或超时会写入失败状态和诊断，部署已经发生的则进入恢复。

```sh
gh run view <run-id> --repo naoshengyun/llm-metadata \
  --json headSha,event,conclusion,jobs,url
node scripts/cny-pages-release.mjs verify-release \
  https://naoshengyun.github.io/llm-metadata/ <merged-source-sha> <site-manifest-sha256> <run-id> <attempt> \
  <last-verified-site-manifest.json> <last-verified-site-manifest-sha256>
```

**恢复。** 只接受两种公网指针：上一已验证发布的指针，或本次失败发布的指针；遇到未知或更新的指针时拒绝覆写。恢复包要先通过本地校验，恢复部署后再对恢复站点做全量公网读回，恢复耗时单独记录。整个部署和恢复过程不是原子的，失败时会如实报告。读取旧站点时，仍兼容 `complete:false`、缺少 `complete`，以及带完成收据的 `complete:true`。

**覆盖的减少。** 历史固定版本的 URL 不再在每次发布时逐个文件读回。它们在首次发布时已经读回，此后只由部署前的本地校验确认字节。在公网暂时不可达或 CDN 切换期间，只报告已知事实；确认实际公开的版本之前，不要把部署 API 返回成功当作公网读回成功。发布完成不代表覆盖完整、价格已应用到实例或可售验收。

## 隔离复验

```sh
npm ci --ignore-scripts
npm --prefix web ci --ignore-scripts
npm run test:cny
work="$(mktemp -d)"
node scripts/build-reviewed-cny.mjs "$work"
node scripts/check-unified-site.mjs "$work/site" "$playwright_module" "$work/browser"
```

如需验证固定版本留存，在构建前用 `scripts/cny-pages-release.mjs snapshot <HTTPS 或本机 HTTP 站点> "$work/prior" <前一已发布源码 SHA> backup <前一站点清单哈希>` 读取前一已验证站点，构建后依次运行 `seal "$work/site" "$work/prior"` 和 `verify-package`。在本机用 HTTP 提供该站点，再用 `verify-release` 和 `$work/prior/site-manifest.json` 核对增量读回。`tests/pages-release.test.mjs` 通过本机 HTTP 演练以下场景：成功发布、增量范围、跨部署读取、断点续读、截止时间、过期/并发、失败恢复、未知指针、固定文件保护和旧完成状态兼容。`tests/reviewed-build.test.mjs` 覆盖 PR 检查复用证据。独立的本地演练只产生隔离产物；实际 PR 检查、规则拒绝、合并和公网结果，分别以 GitHub 和 HTTP 的响应为准。
