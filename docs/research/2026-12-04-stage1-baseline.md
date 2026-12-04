# 阶段一固定基线、前驱候选与 Pages 当前发布

- 追踪：[`naoshengyun/llm-metadata#136`](https://github.com/naoshengyun/llm-metadata/issues/136)；背景为 [#133](https://github.com/naoshengyun/llm-metadata/issues/133) 与 [#134](https://github.com/naoshengyun/llm-metadata/issues/134)。
- 研究日期：2026-12-04。调查过程只读业务源码、公开证据和脚本，不实施、不生成候选、不发布、不修改地图或保护分支；票据要求的提交、push 和 resolution comment 由主会话在研究完成后单独执行。
- 工作树：`/Users/kohr/brainx_ai/llm-metadata/.claude/worktrees/agent-ae07a5bc4fb6d9d48`。按票据先执行 `git fetch naoshengyun main`，再从 `naoshengyun/main` 新建 `research/136-stage1-baseline`；远端没有同名研究分支。实际创建提交为 `d9f6cf3d1b643ac186f1be82dfcab754505a9343`，创建时间 2026-12-04T03:49:42Z。该字面 `main` 起点没有业务分支上的 `docs/`、`GLOSSARY.md` 等文件；规则与文档从主检出只读，实现结论另以 Base 树内 blob 或固定提交 URL 核对。
- 最后一轮分支与 Pages 刷新：2026-12-04T04:15:05Z—04:15:08Z。下列值是该时点的基线，不是永久有效的硬编码。

## 结论摘要

1. **业务 Base 没有前进。** 截至业务分支 HEAD 最后一次读取（2026-12-04T04:15:05Z），仓库默认且受保护的业务分支是 `naoshengyun`，其 HEAD 仍为登记的 `176e0712d5b2fb906e6dbd373bd3e6e45a596eb4`，也是当前 Pages 的 `sourceSha`。
2. **字面 `main` 不是当前业务基线。** `main` 仍是 `d9f6cf3d1b643ac186f1be82dfcab754505a9343`。登记 Base 不是字面 `main` 的祖先；关系恰好相反。实施必须明确使用 `naoshengyun@176e0712…`，不能只写容易歧义的“main”。
3. **Previous Candidate 与 Upstream 均无需换值。** 当前固定候选仍为 `e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f`，固定上游仍为 `f110173507b86c44978de304f15158f4f8cb6669`。
4. **必须区分两种 manifest 哈希。** 登记的 `f4ef3a1c…` 是固定候选 `versions/e0b0…/manifest.json` 的 SHA-256，即 `current.json.manifestSha256`；当前整站 `site-manifest.json` 的 SHA-256 及 `cny-pages/verified.description` 均为 `267116767d…`。
   - 若 #136 的“Previous Site Manifest”实际意指**固定候选 manifest**，`f4ef3a1c…` 可保留，但应明确改标为 `previousCandidateManifestSha256`。
   - 若该字段将用于 `snapshot … backup <expectedHash>`、`verify-local`、`verify-release` 的上一整站清单、恢复或 `cny-pages/verified` 对照，则**必须重新绑定为 `267116767d…`**，不能传 `f4ef3a1c…`。
5. 这不是 Base、发布版本或上游的前进，而是**字段语义纠偏**。阶段一新候选相对 `e0b0…` 构建时，应读回 `inputs["previous/manifest.json"] = f4ef3a1c…`；不要照抄 `e0b0…` 自己 manifest 中的 `0c44bd5a…`，后者属于更早前驱。

## 1. 可直接采用的基线绑定表

| 用途 | 2026-12-04 最终核实值 | 对登记值的处理 |
|---|---|---|
| 默认/受保护业务分支 | `naoshengyun` | 明确写分支名 |
| 阶段一 Base | `176e0712d5b2fb906e6dbd373bd3e6e45a596eb4` | 沿用 |
| Latest Head（业务 `naoshengyun`） | `176e0712d5b2fb906e6dbd373bd3e6e45a596eb4` | 04:15:05Z 远端复核；与 Base 相同，无需换 SHA |
| 字面镜像 `main` HEAD | `d9f6cf3d1b643ac186f1be82dfcab754505a9343` | 仅记录，不作阶段一 Base |
| Previous Candidate / `releaseId` | `e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f` | 沿用 |
| 前一固定候选目录 | `versions/e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f/` | 由当前 `fixedBase` 得出 |
| 前一固定候选 manifest SHA-256 | `f4ef3a1cd213dacacb59c63558755a0b7f6c9cc261f8e93245aab63e2189966c` | 保留并正名；不是整站哈希 |
| Previous Site Manifest / 整站 `site-manifest.json` SHA-256 | `267116767d65d341f605fb2fb7d8d8cddaf726327ed65b48a31186a619d649fe` | 用于整站/verified 参数时，以本值替代误放的 `f4ef…` |
| 当前 `current.json` 响应 SHA-256 | `eade9cfb87bbfd6ec0fc4a384f2c369d6bf81c72bf93ab46c52be502be275267` | 可用于核对本次固定指针 |
| Upstream | `f110173507b86c44978de304f15158f4f8cb6669` | 沿用 |
| 固定上游目录 | `data/upstream/f1101735` | 由 Base 政策读取 |
| 已验证发布运行 | `47250707305`，attempt `1` | 与 Base 和整站哈希共同绑定 |

执行实施或审核前仍须重新读取分支和 Pages；若任一值变化，按本文证据链重新绑定，不机械沿用此表。

## 2. Issue、规则与文档读取

仅读取 issue 正文和评论（#136 无评论）；研究写入前没有发布评论：

| 对象 | 实际读取 UTC | 结果 |
|---|---|---|
| [#136](https://github.com/naoshengyun/llm-metadata/issues/136) | 2026-12-04T03:53:01Z | open；登记四个待核值及本研究范围 |
| [#134](https://github.com/naoshengyun/llm-metadata/issues/134) | 2026-12-04T03:53:41Z | closed；追溯既有批准，不授权自行合并、发布或实例写入 |
| [#133](https://github.com/naoshengyun/llm-metadata/issues/133) | 2026-12-04T03:53:44Z | open；阶段一不改变 ADR 0005、原生模型键或五个 Qwen pin |

2026-12-04T03:52:05Z 批次阅读了主检出的 `AGENTS.md`、`docs/agents/issue-tracker.md`、`docs/agents/domain.md`、`GLOSSARY.md`、`docs/domain/README.md`、`docs/requirements/CNY-SOURCE-REGISTRY.md`；03:52:37Z 批次阅读 ADR 0005、0008、0010、`docs/ci/CNY-REVIEWED-PAGES.md` 和决策历史。另读了 `CNY-CI-ACTIVATION.md`、`CNY-UPSTREAM-SYNC.md`、`CNY-PAGES-LIVE.md`。

与本次基线直接相关的规则：

- [ADR 0005](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/adr/0005-unified-official-cny-candidate.md)：固定 manifest 绑定源码、上游、政策、选择和输出；再审时传入上一已审核固定候选。
- [ADR 0008](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/adr/0008-pages-retain-recent-releases.md)：版本链沿固定 manifest 的 `inputs["previous/manifest.json"]` 向前追；保留最近 7 版。
- [ADR 0010](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/adr/0010-single-deploy-incremental-pages-verification.md)：完成只认公网校验成功并写入 `cny-pages/verified`；后续发布只以该状态对应发布为前驱。
- [`docs/ci/CNY-REVIEWED-PAGES.md`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/ci/CNY-REVIEWED-PAGES.md)：正式 Pages origin 为 `https://naoshengyun.github.io/llm-metadata/`，业务分支为 `naoshengyun`。

主检出的 `CNY-REVIEWED-PAGES.md` 与 Base 在审批措辞上有后续差异；本研究不把那些措辞倒算到 Base。`scripts/build-reviewed-cny.mjs`、`build-unified-cny.mjs`、`build-visual-site.mjs`、`cny-pages-release.mjs`、两个工作流及 ADR 0005/0008/0010 已与 Base 逐文件只读比较，所引用脚本内容一致。

## 3. Base、真实分支 HEAD 与祖先关系

### 3.1 默认业务分支与字面 main

仓库 API 在 2026-12-04T03:53:49Z 返回 `defaultBranchRef.name=naoshengyun`。独立 HTTP 读回：

| URL | 读取 UTC | HTTP | 关键字段 |
|---|---:|---:|---|
| https://api.github.com/repos/naoshengyun/llm-metadata/branches/naoshengyun | 2026-12-04T04:00:36Z | 200 | `protected=true`，`commit.sha=176e0712d5b2fb906e6dbd373bd3e6e45a596eb4` |
| https://api.github.com/repos/naoshengyun/llm-metadata/branches/main | 2026-12-04T04:00:32Z | 200 | `protected=true`，`commit.sha=d9f6cf3d1b643ac186f1be82dfcab754505a9343` |
| https://api.github.com/repos/basellm/llm-metadata/branches/main | 2026-12-04T04:00:41Z | 200 | `commit.sha=f110173507b86c44978de304f15158f4f8cb6669` |

最后于 04:06:38Z 以 `git ls-remote` 再读同一组 ref，三个 HEAD 均未变化。

本地对象库在 04:00:20Z 执行：

```sh
git merge-base --is-ancestor \
  176e0712d5b2fb906e6dbd373bd3e6e45a596eb4 \
  d9f6cf3d1b643ac186f1be82dfcab754505a9343
# exit 1：Base 不是字面 main 的祖先
```

04:00:21Z 反向检查 exit 0，即 `d9f6cf3d1…` 是 Base 的祖先；同一时刻读回 Base commit 为：

- parents：`98838b42e75078094e807aa97198ea5a51217393`、`ac48a85e4fa42cb1908db7c27df990f55451f6fc`
- tree：`20e0ab052080a760e244e8b2f2d11fcc1f904098`
- subject：`Merge pull request #132 from naoshengyun/codex/upstream-sync/f110173507b86c44978de304f15158f4f8cb6669`

远程 Compare API 也独立确认：

- URL：https://api.github.com/repos/naoshengyun/llm-metadata/compare/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4...main
- 读取：2026-12-04T03:52:57Z，HTTP 200；主线程于 03:57:42Z 再读完整 SHA 形式。
- `status=behind`、`ahead_by=0`、`behind_by=355`、`merge_base_commit.sha=d9f6cf3d1…`。

因此，“Base 是受保护主线的祖先”只有将主线明确为 `naoshengyun` 才成立；此时 Base 与该 HEAD 完全相同。对字面 `main` 则明确不成立。

### 3.2 与上一业务头的相关变化

PR132 于 2026-12-04T03:57:40Z 读回：

- URL：https://github.com/naoshengyun/llm-metadata/pull/132
- base=`naoshengyun`，head=`ac48a85e4fa42cb1908db7c27df990f55451f6fc`
- merge commit=`176e0712d5b2fb906e6dbd373bd3e6e45a596eb4`
- merged at=`2026-12-04T02:19:39Z`，merged by=`lgsimle`。

04:07:31Z 对第一父提交 `98838b42…` 到 Base 的只读 diff 分类：

- `.github/`、`scripts/`、`src/`、`web/src/` 没有变化；`data/cny/` 只有 `unified-policy.json` 变化。
- 政策仅将 `upstreamDirectory` 从 `data/upstream/3aa634e2` 改为 `data/upstream/f1101735`。
- 新增固定 `source.json`、英文、中文、日文和 native 五个输入文件。
- `dist/` 有 263 个静态镜像文件变化；它们不是本研究的前驱发布证据。

上一固定来源为 `3aa634e2c5950163ffde81170a2513795fe103c0`，`snapshotAt=2026-12-02T20:09:22Z`；新固定来源为 `f110173507…`，`snapshotAt=2026-12-03T23:49:50Z`。依据分别是 `98838b42…:data/upstream/3aa634e2/source.json` 和 `176e0712…:data/upstream/f1101735/source.json`。

## 4. Pages 与固定候选证据

### 4.1 当前指针

最终未缓存读回（响应 `Age=0`）：

- URL：https://naoshengyun.github.io/llm-metadata/current.json?cny-stage1-final=1796357201442579000
- 读取：2026-12-04T04:06:41.442582Z；HTTP 200；651 字节。
- 响应 SHA-256：`eade9cfb87bbfd6ec0fc4a384f2c369d6bf81c72bf93ab46c52be502be275267`。
- 主会话于 2026-12-04T04:15:06Z 再以 `Cache-Control: no-cache` 和独立查询参数读取同一 URL，HTTP 200，SHA-256 仍为 `eade9cfb…`。

```json
{
  "schemaVersion": 3,
  "releaseId": "e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f",
  "manifestSha256": "f4ef3a1cd213dacacb59c63558755a0b7f6c9cc261f8e93245aab63e2189966c",
  "fixedBase": "versions/e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f/",
  "modelSourceSha256": "37f40b5327ca634b4780e9fcc798efd4f9e41c2a76e01a3dbe08e78512a98fe6",
  "sourceSha": "176e0712d5b2fb906e6dbd373bd3e6e45a596eb4",
  "previousRelease": "f5292c20ac6880488631fdee369444ae0640267b6ff2975f040c8b2befc6b811"
}
```

固定 New API 文件另于 2026-12-04T03:58:14.012443Z 从 `https://naoshengyun.github.io/llm-metadata/versions/e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f/api/newapi/ratio_config.json` 读取，HTTP 200、35,685 字节，SHA-256 同为 `37f40b5327…`。

### 4.2 固定候选 manifest

- URL：https://naoshengyun.github.io/llm-metadata/versions/e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f/manifest.json
- 主线程读取：2026-12-04T04:01:05.259066Z；HTTP 200；20,705 字节。
- 实际 SHA-256：`f4ef3a1cd213dacacb59c63558755a0b7f6c9cc261f8e93245aab63e2189966c`。
- `candidateId=e0b0de…`、`sourceSha=176e0712…`、`upstreamSha=f1101735…`，均与当前指针对应字段一致。
- `codeSha256=8f44f78c7d792692b6e4420c681879db56182452aa8dc957058b312dc42efa08`。
- `inputs["upstream/source.json"]=6bf27b41a4e6045cd0cbc7ab3e545a8eb5f97ed0c5cbf0d395b4e0d37b7db613`。
- `inputs["unified-policy"]=28ba935abcd0d3b26aca2a3425f523d0b30f235b12d5fe447b7d9a38ea701f40`，与 Base 政策实际字节哈希相同。
- 四个 `inputs["upstream/…"]` 哈希均与第 6 节直接上游读取相同。
- `inputs["previous/manifest.json"]=0c44bd5a8ed903008f7c850ac7364b743ceeafeb7cebd38725c242d7c65dea0e`；这是 `e0b0…` 自己的前驱，不是下一阶段应照抄的值。

前一链环也已闭合：`current.previousRelease=f5292c20…` 的固定 manifest 于 04:04:24.314742Z 从 `https://naoshengyun.github.io/llm-metadata/versions/f5292c20ac6880488631fdee369444ae0640267b6ff2975f040c8b2befc6b811/manifest.json` 读取，HTTP 200，实际 SHA-256 正是 `0c44bd5a…`；其 `sourceSha=98838b42…`、`upstreamSha=3aa634e2…`。这证明 Base 发布相对上一业务头及旧上游连续。

### 4.3 整站 manifest：与固定候选 manifest 分开

最终未缓存读回（响应 `Age=0`）：

- URL：https://naoshengyun.github.io/llm-metadata/site-manifest.json?cny-stage1-final=1796357202363536000
- 读取：2026-12-04T04:06:42.363539Z；HTTP 200；219,895 字节。
- 实际 SHA-256：`267116767d65d341f605fb2fb7d8d8cddaf726327ed65b48a31186a619d649fe`。
- 顶层 `sourceSha=176e0712…`、`releaseId=e0b0de…`、`manifestSha256=f4ef3a1c…`、`upstreamSha=f1101735…`。
- `files` 共 1,027 项；其中 `current.json` 条目为 651 字节、SHA-256 `eade9cfb…`，与实际指针相同。

所以，`f4ef3a1c…` 和 `267116767d…` 都真实有效，但分别属于固定候选和整站。后续调用必须按参数语义选用，不能因二者不同就误判出现了新发布，也不能把前者当后者使用。

## 5. `cny-pages/verified` 与 Actions 回执

`cny-pages/verified` 是 Base commit 上的 GitHub status context，不是 Pages 文件路径。2026-12-04T03:54:19Z 实际请求 `https://naoshengyun.github.io/llm-metadata/cny-pages/verified` 返回 HTTP 404；该结果不代表验证缺失，验证证据必须取下列 GitHub status 和 Actions 回执。

### 5.1 Commit status

- URL：https://api.github.com/repos/naoshengyun/llm-metadata/commits/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/statuses
- 独立读取：2026-12-04T04:00:58Z，HTTP 200；主线程 04:01:36Z 再读。
- 唯一匹配项：id `60625101497`，`state=success`，creator=`github-actions[bot]`。
- `description=267116767d65d341f605fb2fb7d8d8cddaf726327ed65b48a31186a619d649fe`。
- `target_url=https://github.com/naoshengyun/llm-metadata/actions/runs/47250707305/attempts/1`。
- `created_at=updated_at=2026-12-04T02:21:48Z`。
- 主会话于 2026-12-04T04:15:08Z 再读 commit status，仍为同一 success、同一 `267116767d…` 和同一 run/attempt。

### 5.2 Run、jobs 与验证 artifact

- Run API：https://api.github.com/repos/naoshengyun/llm-metadata/actions/runs/47250707305；03:55:56Z HTTP 200，主线程 04:02:21Z 再读。
- `event=push`、`head_branch=naoshengyun`、`head_sha=176e0712…`、`run_attempt=1`、`run_number=67`、`status=completed`、`conclusion=success`。
- Jobs API：https://api.github.com/repos/naoshengyun/llm-metadata/actions/runs/47250707305/jobs?per_page=100；03:57:05Z HTTP 200，主线程 04:02:24Z 再读。
- `build`、`deploy`、`verify` 均 success，`restore` 为 skipped。`Verify every mutable entry and every new or changed file` 与 `Record the verified public release on the exact source commit` 两步均实际成功。
- Artifact 元数据于 04:02:30Z 读取；`cny-pages-verified-47250707305-1` 的 id 为 `15801590153`，未过期，ZIP SHA-256 为 `047fc71857a53a348b55cfa192fce6d7c95e6d1c276fc90b18186f0f91aa11a3`。

主线程于 04:04:43Z 以 `gh api …/actions/artifacts/15801590153/zip` 只在内存中读取该 ZIP，未落盘；其中 `verified-release.json` 为：

```json
{
  "sourceSha": "176e0712d5b2fb906e6dbd373bd3e6e45a596eb4",
  "releaseId": "e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f",
  "siteManifestSha256": "267116767d65d341f605fb2fb7d8d8cddaf726327ed65b48a31186a619d649fe",
  "pointerSha256": "eade9cfb87bbfd6ec0fc4a384f2c369d6bf81c72bf93ab46c52be502be275267",
  "runId": "47250707305",
  "runAttempt": "1",
  "previousSiteManifestSha256": "531c8a90eb11cd6805e090d45ba7db38e61dac3e10de73539e1d3607818686cb",
  "readback": { "inventory": 1027, "required": 289, "read": 289, "resumed": 0, "exempt": 738 }
}
```

此回执把 Base、candidate、整站 manifest、current pointer 和 run/attempt 全部闭合。`previousSiteManifestSha256=531c8a90…` 是该次 Base 发布自己的更早前驱，不能拿来替代当前阶段一的 `267116767d…`。

另从同一 run 下载了 [cny-pages-evidence artifact](https://api.github.com/repos/naoshengyun/llm-metadata/actions/artifacts/15801700154)，只读解析 `publication-receipt.json`、`reviewed-build.json` 和 `package-check.json`：封版回执同时记录 source `176e0712…`、release `e0b0de…`、固定 Manifest `f4ef3a1c…`、整站 Manifest `267116767d…`、pointer `eade9cfb…`；`reviewed-build.json` 绑定 PR132、head `ac48a85e…`、merge `176e0712…`、模拟合并 `ab4521e6…`、tree `20e0ab05…`、run `47248886065` / attempt `1`；`package-check.json` 记录 `files=1028`。artifact 内的固定 Manifest 和整站 Manifest 与 Pages 下载字节逐一 `cmp` 相等。

## 6. 固定上游身份与逐文件哈希

固定来源文件：

- URL：https://raw.githubusercontent.com/naoshengyun/llm-metadata/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/upstream/f1101735/source.json
- 读取：2026-12-04T03:59:10.082153Z；HTTP 200。
- SHA-256：`6bf27b41a4e6045cd0cbc7ab3e545a8eb5f97ed0c5cbf0d395b4e0d37b7db613`，与当前固定候选 `inputs["upstream/source.json"]` 一致。
- 字段：`repository=https://github.com/basellm/llm-metadata`、`upstreamSha=f110173507…`、`snapshotAt=2026-12-03T23:49:50Z`。

上游 commit API 于 03:56:56Z 返回同一 SHA、tree `835dbf0963e23ee1680900efc98c8546c452f7ca`、提交时间 `2026-12-03T23:49:50Z`：https://github.com/basellm/llm-metadata/commit/f110173507b86c44978de304f15158f4f8cb6669 。

主线程直接读取上游固定提交的四个 Raw URL；未使用本地 `dist`：

| 输入与 URL | 主线程读取 UTC | HTTP | 响应 SHA-256 |
|---|---:|---:|---|
| `en.json` — https://raw.githubusercontent.com/basellm/llm-metadata/f110173507b86c44978de304f15158f4f8cb6669/dist/api/all.json | 2026-12-04T03:58:12.334662Z | 200 | `dfca5cef67b064e545142314e4780641ace012f34d91666e54e19fca3dfc4c7e` |
| `zh.json` — https://raw.githubusercontent.com/basellm/llm-metadata/f110173507b86c44978de304f15158f4f8cb6669/dist/api/i18n/zh/all.json | 2026-12-04T03:58:15.279746Z | 200 | `a6881aeaad638f457b9fa3bf4c82ef9de30b75a6a3cb2e602b7a2d83caca9345` |
| `ja.json` — https://raw.githubusercontent.com/basellm/llm-metadata/f110173507b86c44978de304f15158f4f8cb6669/dist/api/i18n/ja/all.json | 2026-12-04T03:58:21.308509Z | 200 | `b7ea57f6cc149e7c01f77d25c7c272a40ef0dcfa82e9f62edbe1a6c1bc4fd196` |
| `native.json` — https://raw.githubusercontent.com/basellm/llm-metadata/f110173507b86c44978de304f15158f4f8cb6669/data/native-providers.json | 2026-12-04T03:58:26.458285Z | 200 | `86c9a45ef71ed9e0eea73a1032bc70a5a6e64ca9e08a346162a8563fa7f0ebff` |

同一四个哈希也由 `git show 176e0712…:data/upstream/f1101735/<file>` 的实际字节重算确认，并同时出现在 `source.json` 和当前候选 manifest 中。独立子任务在 03:59:48Z—04:00:11Z 再次从相同上游 URL 得到相同结果。

## 7. Reviewed build 的有效前驱参数

实现来源：

- Base 固定文件：https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-reviewed-cny.mjs
- 主检出只读副本：`/Users/kohr/brainx_ai/llm-metadata/scripts/build-reviewed-cny.mjs`，已比较与 Base 相同。
- 独立 Raw 读取：https://raw.githubusercontent.com/naoshengyun/llm-metadata/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-reviewed-cny.mjs ，2026-12-04T03:56:38.205786Z，HTTP 200。
- PR 工作流 Raw 读取：https://raw.githubusercontent.com/naoshengyun/llm-metadata/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/.github/workflows/naoshengyun-cny-review.yml ，2026-12-04T03:58:41.321110Z，HTTP 200。

PR 工作流实际顺序（此处只记录，不执行）：

```sh
node scripts/cny-pages-release.mjs snapshot \
  https://naoshengyun.github.io/llm-metadata/ \
  "$RUNNER_TEMP/prior" "" retain

node scripts/build-reviewed-cny.mjs "$RUNNER_TEMP" --check-base
```

`build-reviewed-cny.mjs` 的准确参数来源：

| 内部值 | 来源 |
|---|---|
| `work` | `resolve(output)`；工作流中为 `$RUNNER_TEMP` |
| `priorPointer` | `$RUNNER_TEMP/prior/current.json` |
| `prior` | 读取上述 JSON；没有文件时才为 `null` |
| `previous` | 仅当 `prior.schemaVersion === 3` 时，`resolve(work, "prior", prior.fixedBase)`；否则为 `null` |
| 当前 `upstreamDirectory` | 从当前 `data/cny/unified-policy.json` 读取，不接受手填 Upstream SHA |
| 当前候选 | `$RUNNER_TEMP/candidate` |
| 当前站点 | `$RUNNER_TEMP/site` |

当前基线下，`previous` 应解析为：

```text
$RUNNER_TEMP/prior/versions/e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f/
```

当前证据对应的实际参数展开如下（只记录，不在本研究执行）：

```sh
node scripts/build-unified-cny.mjs \
  "$RUNNER_TEMP/candidate" \
  data/cny/unified-policy.json \
  data/cny/official-catalog.json \
  data/cny/proposed-selection.json \
  data/upstream/f1101735 \
  "$RUNNER_TEMP/prior/versions/e0b0de251d3ab959ada0e30f4a3858228425ddc7180f7181f8cf8b7bff08b61f/"
```

`build-unified-cny.mjs` 的 CLI 顺序在 Base 文件 1244—1261 行明确为：

```text
<exclusive-output> [policy [official-catalog [selection [upstream-directory [previous-candidate]]]]]
```

`readPrevious`（Base 文件 79—97 行）会验证前一候选 manifest 的自身身份，并逐项核对参与比较的 `policy.json`、`coverage.json`、`selection.json`、`official-selection.json`、`api/newapi/ratio_config.json` 哈希；这些读取同时形成新 manifest 的 `previous/...` 输入哈希。`cny-pages-release.mjs` 的 `snapshot`（Base 文件 99—196 行）另核对 public pointer、整站清单内条目、固定 manifest 哈希和 model source 哈希。

**PR 的 `snapshot … "" retain` 没有传预期 source 或整站哈希；它依赖公开指针的内部一致性和文件哈希。正式发布更强：先从祖先进程的 `cny-pages/verified` success 状态取得 source/site hash，再从对应运行 artifact 或 Pages backup 读取并验证。**两者不能混为同一种前驱认证。

## 8. 受保护分支领先 Pages 时的 `--check-base`

### 8.1 准确触发条件

`--check-base` 是 `build-reviewed-cny.mjs` 唯一允许的第二参数；它**不接受手工 Base SHA 或 Previous Candidate SHA**。Base 由以下命令确定：

```sh
git rev-parse HEAD^1
```

只有以下条件同时成立才执行额外 Base 重建：

1. 第二参数确为 `--check-base`；
2. `HEAD^1:data/cny/unified-policy.json` 存在；
3. `prior.current.json.sourceSha !== HEAD^1`。

代码注释明确说明，此分支用于 suspended/failed deployment 后受保护分支领先 Pages 的情况。若 `prior.sourceSha === HEAD^1`，跳过额外 Base 重建，但仍正常构建当前候选。

本研究最终时点 `prior.sourceSha=176e0712…`，若新 PR 模拟合并的第一父提交仍为同一 Base，则该额外分支应跳过。`HEAD^1` 之所以正确，是因为 PR 工作流已先断言当前 `HEAD` 是由 `base.sha` 与 PR `head.sha` 组成的模拟合并；Pages 工作流则在真实 merge commit 上运行。不要把普通非合并本地提交的 `HEAD^1` 误当受保护业务基线。

### 8.2 触发后的实际调用

脚本会按以下顺序执行；本研究只读代码，没有运行这些会写工作区/候选的命令：

1. 将 `HEAD^1` detached 到 `$RUNNER_TEMP/base-source`。
2. 在该 Base worktree 安装锁定依赖。
3. 从 **Base 树**读取 policy、official catalog、selection 和其 `upstreamDirectory`，同时仍传公网 `previous`，生成 `$RUNNER_TEMP/base-candidate`：

   ```sh
   npm run cny:unified:build -- \
     "$RUNNER_TEMP/base-candidate" \
     data/cny/unified-policy.json \
     data/cny/official-catalog.json \
     data/cny/proposed-selection.json \
     <Base政策中的upstreamDirectory> \
     "$RUNNER_TEMP/prior/<current.fixedBase>"
   ```

4. 回到当前合并树，以当前 policy/catalog/selection/upstream 和刚生成的 `base-candidate` 为 previous，执行 `scripts/build-unified-cny.mjs`，输出 `$RUNNER_TEMP/base-validation`。
5. 删除临时 Base worktree。
6. **最终当前候选仍单独以公网 `previous` 构建到 `$RUNNER_TEMP/candidate`；不是以 `base-candidate` 为 previous。**随后才由 `build-visual-site.mjs` 生成 `$RUNNER_TEMP/site`。

因此，`base-candidate`/`base-validation` 是领先时的保护检查，不应被误当作替换公网前驱的新 Previous Candidate。

### 8.3 正式发布的前驱来源

Base 的 `.github/workflows/naoshengyun-pages.yml` 于 04:06:36Z 再读，关键步骤为：

- 从当前 merge 的 first-parent 祖先中查找唯一符合要求的 `cny-pages/verified` success：creator 必须是 `github-actions[bot]`，description 必须是 64 位哈希，target 必须是 Actions run/attempt；当前发布 commit 自身被排除。
- 将找到的 source 和 description 分别设为 `PRIOR_SHA`、`PRIOR_SITE_HASH`。
- 优先下载该前驱 run 的 Pages artifact 并执行 `verify-local <prior> <PRIOR_SHA> <PRIOR_SITE_HASH>`；拿不到时才执行：

  ```sh
  node scripts/cny-pages-release.mjs snapshot \
    "$PAGES_ORIGIN" "$RUNNER_TEMP/prior" \
    "$PRIOR_SHA" backup "$PRIOR_SITE_HASH"
  ```

- 然后同样执行 `node scripts/build-reviewed-cny.mjs "$RUNNER_TEMP" --check-base`。

所以，在当前基线下，用于上述**整站 backup/verify-local** 的 hash 是 `267116767d…`；用于新候选 `inputs["previous/manifest.json"]` 的固定候选 manifest hash 才是 `f4ef3a1c…`。

## 9. 实施会话采用清单

1. 从 `naoshengyun@176e0712d5b2fb906e6dbd373bd3e6e45a596eb4` 建实施基线，不从字面 `main@d9f6cf3d1…` 推导业务代码。
2. 在每次实际 reviewed build 前重新 snapshot，不把本研究的 `e0b0…` 永久硬编码进工作流。
3. 若复核时基线仍未变，预期前一候选目录为 `prior/versions/e0b0…/`，其 manifest 字节 SHA-256 为 `f4ef3a1c…`；新候选应将该值记入 `inputs["previous/manifest.json"]`。
4. 凡参数名或语义是 `siteManifestSha256`、上一整站清单、`backup`/`verify-local`/恢复，使用 `267116767d…`；凡语义是 `current.manifestSha256` 或固定候选 manifest，使用 `f4ef3a1c…`。
5. 若分支或 Pages 已前进，重新建立 source/release/candidate-manifest/site-manifest/run/attempt 的完整绑定，不只替换某一个 SHA。
6. 本研究没有生成候选，因此不对未来阶段一候选 ID、差异数量或页面结果作预设。

## 10. 未核实项与边界

- 没有逐项审计字面 `main` 与 Base 之间 355 个提交；只确认祖先关系，并详细分类上一业务头 `98838b42…` 到 Base 的 PR132 相关变化。
- 没有下载或展开完整 Pages 部署 artifact，也没有重跑测试、reviewed build 或浏览器验收；读取了 run/job 回执、封版证据和已验证结果 artifact。当前发布成功是既有事实，不是本研究重新执行的验收。
- 主会话按 `src/cny/generate.ts` 的 canonical + SHA-256 算法重算了固定 `candidateId`，结果与 `e0b0de…` 相等（2026-12-04T04:08:24Z）；同时完成 current、固定 Manifest、整站 Manifest 与 verified 回执的交叉断言。
- 最终 `current.json` 与 `site-manifest.json` 唯一查询参数读取均 HTTP 200、`Age=0`，所以最终结论不依赖早先 CDN 缓存观察。
- 本研究未使用 Exa，未把本地未发布 `dist` 当前内容用作前驱证据，未修改地图/保护分支，未创建 PR，未生成或发布候选。主会话按票据执行了 fetch 和创建研究分支；后续提交、push 与 #136 resolution comment 是研究交付步骤，不是业务发布。
