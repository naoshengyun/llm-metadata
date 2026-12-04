# 2026-12-04 `zai/glm-5.3-flashx-legal` 精确延期研究

- 议题：[ #137：研究精确延期的现有挂点与隔离边界](https://github.com/naoshengyun/llm-metadata/issues/137)；批准边界：[ #134](https://github.com/naoshengyun/llm-metadata/issues/134)。
- 范围：只读调查、官方响应核验和最小实施建议；不解除延期、不实现区域展示、不生成候选、不做阶段二。
- 研究日期：2026-12-04。未使用 Exa；未运行 `npm run test:cny`、统一候选构建或 `cny:official:check`。下文的构建结果均标为“源码推导”，不是本次实跑产物。

## 结论摘要

1. **最小方案不需要 GLM 专用选择器。** 在现有 `deferredModels` 中新增仅含精确 `glm-5.3-flashx-legal` 的 `zai` 数组，即可让统一构建和独立展示对账都把该 provider/model 置为 `deferred`，不产生派生 CNY 价或 `billing_expr`，也不会进入统一导出。再用现有 `upstreamTariffEvidence` 绑定精确 endpoint 和批准的官方响应证据；`matchOnly: true` 是避免国内同名行被误匹配的关键。
2. **当前零值确实能生成被禁止的项。** 固定上游的 `zai` 记录含 `cache_write: 0`；国外 USD 适配会乘 7，表达式编译器对“存在且为零”的 `cache_write` 仍输出 `cc * 0`。静态推导为 `tier("standard", p * 2.59 + cr * 0.525 + cc * 0 + c * 8.75)`。延期不是删除原始零值，而是阻止它成为当前价目、区域表达式或统一配置。
3. **官方登记哈希仍有效。** 2026-12-04 实际 GET 最终 URL 仍为 `https://docs.z.ai/guides/overview/pricing.md`，HTTP 200，响应 3075 字节，实际 SHA-256 为 `47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f`，与 #137/#134 登记值完全一致。
4. **176e 没有这份当前响应的固定副本。** 已有 `zai-2026-11-18.gz` 解压 SHA-256 是 `4ee3a3e9eab6eab9d8a06309fe6984d82db7351586786bb8422deee1f16f78bf`（3018 字节）。与当前响应逐行比较，唯一差异是 Latest Models 新增 GLM-5.4 行；目标 Legal 行不变。后续应新增 2026-12-04 固定响应，不能覆盖旧证据或把旧哈希写成当前哈希。
5. **两个现有边界不能隐瞒。** 延期行会被官方核价主流程跳过，不能把延期说成持续现场核价覆盖；而当前空摘要的 `PricingNotice` 会把 `deferred` 先归为通用“暂无价格”，若验收要求明确的三语延期提示，需要修通用状态分支并加目标浏览器断言，而不是加 GLM 特例。
6. **基线有集成约束。** 用户指定的 `naoshengyun/main` 是纯上游镜像，没有本议题所需的业务代码；代码事实固定于实际默认且受保护的业务分支 `naoshengyun` 的 176e 提交。后续实现必须落到该业务线的后续审查基线，不能把本研究分支误当实施基线。

## 1. 不可变范围与基线

| 项目 | 固定事实 |
| --- | --- |
| 研究起点 | `research/137-glm-deferral` 创建时为 `d9f6cf3d1b643ac186f1be82dfcab754505a9343`，全程保持该分支；研究提交由 #137 resolution 记录。 |
| 指定 main 基线 | `naoshengyun/main` = `d9f6cf3d1b643ac186f1be82dfcab754505a9343`。树中没有 `docs/`、`scripts/`、`tests/`、`data/cny/`，也没有目标模型。 |
| 实际业务基线 | GitHub 默认分支为 `naoshengyun`；2026-12-04 分支 API 读回 `protected=true`、HEAD `176e0712d5b2fb906e6dbd373bd3e6e45a596eb4`。`d9f6cf3d1…` 是该提交的祖先。 |
| 业务代码证据 | 全部固定于 [`176e0712d5b2fb906e6dbd373bd3e6e45a596eb4`](https://github.com/naoshengyun/llm-metadata/tree/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4)，用 `git show` / `git grep` 读取，没有切换工作树。 |
| 当前固定上游 | 政策指针为 [`data/cny/unified-policy.json:L1500`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/cny/unified-policy.json#L1500) 的 `data/upstream/f1101735`；上游提交为 `f110173507b86c44978de304f15158f4f8cb6669`，快照时间 `2026-12-03T23:49:50Z`，英文文件 SHA-256 为 `dfca5cef67b064e545142314e4780641ace012f34d91666e54e19fca3dfc4c7e`，见 [`source.json:L1-L22`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/upstream/f1101735/source.json#L1-L22)。 |
| 目标报价身份 | provider `zai`；model `glm-5.3-flashx-legal`；endpoint `https://api.z.ai/api/paas/v4`；官方来源 `https://docs.z.ai/guides/overview/pricing.md`；核对日 `2026-12-04`。 |
| 研究笔记位置 | 176e 树已有 `tickets/price-research-domestic-a.md`、`price-research-domestic-b.md`、`price-research-tools.md`、`price-research-west.md`，没有 `docs/research` 或 `docs/planning/price-source-research` 目录；因此本文件沿用 `tickets/price-research-*.md`。 |

由于本研究分支的 main 基线没有上述源码，本文所有源码链接均使用完整固定提交 URL，不使用在当前研究会失效的相对链接。基线差异是交接约束，不是新的业务规则，也不授权改变 ADR 0005。

## 2. 现有 schema、精确匹配键与证据字段

### 2.1 `deferredModels`：provider + model，本身没有 endpoint

当前形状是 `{ [providerId]: string[] }`，已有各供应商延期数组见 [`data/cny/unified-policy.json:L120-L151`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/cny/unified-policy.json#L120-L151)。两条读取路径完全使用同一判断：

```js
policy.deferredModels[providerId]?.includes(modelId)
```

见统一构建 [`scripts/build-unified-cny.mjs:L215-L227`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-unified-cny.mjs#L215-L227) 和展示独立推导 [`scripts/pricing-view.mjs:L1089-L1102`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/pricing-view.mjs#L1089-L1102)。匹配不读取 `canonical_model_id`、family、模型短名或 endpoint；因此 `zai` 数组中的 Legal ID 不会直接命中 `zhipuai` 同名行。

命中后，行状态为 `deferred`、原因是 `approved-deferred-model`；派生 `cnyCost` 不填，`billing_expr` 只在 `status === 'eligible'` 时保留。原始 `sourcePrice` 和 `upstreamReportedCost` 仍生成，见 [`build-unified-cny.mjs:L254-L330`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-unified-cny.mjs#L254-L330)。

### 2.2 `deferredEvidence` 不是本次的 URL/哈希容器

其现有形状为 `{ [providerId]: { criterion, models[] } }`，例如 `source-currency`、`ordinary-list-price`、`cache-applicability`、`cache-usage`，见 [`unified-policy.json:L152-L205`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/cny/unified-policy.json#L152-L205)。命中也会产生 `deferred`，但原因是 `approved-deferred-evidence:complete-tariff-requires-<criterion>`。它没有官方 URL、响应 SHA 或核对日字段。本议题已明确使用 `deferredModels`，不应为 Legal 新造 criterion 或改写这套含义。

### 2.3 `upstreamTariffEvidence`：现有精确端点证据挂点

该表按 `modelId` 索引，每条现有记录包含：

- `providerId`、可选 `matchOnly`、精确 `endpoint`；
- `source.url`、64 位小写十六进制 `source.sha256`、`source.checkedAt`（`YYYY-MM-DD`），以及可选的补充来源；
- 非数组对象 `conditions`。

通用读取器在 provider 不同且 `matchOnly: true` 时返回 `null`；目标 provider 的 endpoint 漂移则直接失败。它逐项校验 URL/SHA/日期，并将证据克隆到 `upstreamPrice.tariffEvidence`，见 [`scripts/upstream-tariff-evidence.mjs:L1-L27`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/upstream-tariff-evidence.mjs#L1-L27) 与 [`build-unified-cny.mjs:L228-L317`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-unified-cny.mjs#L228-L317)。已有精确延期实例 `qwen3-vl-30b-a3b` 同时使用 `deferredModels` 和带 `matchOnly` 的证据，见 [`unified-policy.json:L999-L1013`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/cny/unified-policy.json#L999-L1013)。

**建议的证据记录（提案，不是本次写入）：**

```json
{
  "providerId": "zai",
  "matchOnly": true,
  "endpoint": "https://api.z.ai/api/paas/v4",
  "source": {
    "url": "https://docs.z.ai/guides/overview/pricing.md",
    "sha256": "47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f",
    "checkedAt": "2026-12-04"
  },
  "conditions": {}
}
```

这里 `conditions: {}` 是当前读取器接受的最小对象，只用于延期期间的证据挂载，**不是完整价目，也不能作为解除延期的依据**。`Limited-time Free` 原文只留在固定官方响应和适配器测试中；不要写成 `cacheStorage` / `cacheWrite` 收费条件、金额或展示文案。现行规则明确“不记录金额、不保留收费条件、不进入公式、页面不展示”，见 [`CNY-SOURCE-REGISTRY.md:L207-L221`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/requirements/CNY-SOURCE-REGISTRY.md#L207-L221)。

`upstreamPrice.source` 不能替代上述证据：它当前保存上游 `provider.doc`、`upstreamSha`、`snapshotAt`，`checkedAt` 为 null，`sha256` 是对归一化金额结构的内部哈希，不是官方响应字节哈希。因此批准的 `.md` URL、实际响应 SHA 和核对日应由 `tariffEvidence` 与固定响应共同承载。

`fixedEvidence` 也不适合本次目标：它按官方目录 quote ID 绑定 `recordSha256` / `responseSha256`，而 176e 的 `official-catalog.json` 没有 Legal 记录；不应为了延期伪造一条合格官方价目。

### 2.4 官方适配器与固定响应的审计字段

Z.AI 适配器固定 `providerId='zai'`、endpoint、`priceList='Z.AI international API'`、USD 和 `quoteId='upstream:zai:<model>:USD'`，见 [`zai-international.mjs:L10-L51`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/official-sources/zai-international.mjs#L10-L51)。官方核价注册还核对 provider/endpoint/model/priceList/currency 与固定候选身份，见 [`check-official-cny.mjs:L197-L253`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/check-official-cny.mjs#L197-L253)。

现场核价对实际 body 字节计算 SHA，并记录 `requestedUrl`、`finalUrl`、`status`、`obtainedAt`、`sha256` 和 `file='responses/<adapter-id>.body'`；CLI 以独占写保存原始 body 和 `official-check.json`，见 [`check-official-cny.mjs:L637-L713`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/check-official-cny.mjs#L637-L713) 与 [`check-official-cny.mjs:L760-L813`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/check-official-cny.mjs#L760-L813)。仓库测试的固定历史响应则以 Gzip 存在 `tests/fixtures/official-check/`。

## 3. 固定上游原始记录与 `cc * 0` 路径

### 3.1 精确身份与原始字段

176e 的活动上游 `f1101735` 中，目标 model 只在 `zai` 与国内 `zhipuai` 两个 provider 出现；二者虽共享 canonical ID，却有不同 endpoint 和原始金额：

| provider / model | endpoint | 固定上游原始 `cost` | 当前适配结论 |
| --- | --- | --- | --- |
| `zai/glm-5.3-flashx-legal` | `https://api.z.ai/api/paas/v4` | `input=0.37`、`cache_read=0.075`、`cache_write=0`、`output=1.25`；无显式币种 | 国外按既有 USD 缺省约定处理，可编译含零写入项的表达式。 |
| `zhipuai/glm-5.3-flashx-legal` | `https://open.bigmodel.cn/api/paas/v4` | `input=0.29943`、`cache_read=0.08534`、`cache_write=0`、`output=1.04801`；无显式币种 | 国内缺原始 CNY，`missing` / `missing-original-CNY`；不得把数字反推成合格美元或 CNY 报价。 |

证据分别为 [`zai endpoint:L25464-L25475` 与 `cost:L26237-L26245`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/upstream/f1101735/en.json#L25464-L25475)、[目标成本行](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/upstream/f1101735/en.json#L26237-L26245)，以及 [`zhipuai endpoint:L26773-L26785`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/upstream/f1101735/en.json#L26773-L26785)、[国内目标成本行](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/upstream/f1101735/en.json#L27554-L27562)。国内供应商集合包含 `zhipuai`，国外缺省 USD 乘 7 与国内缺原币拒绝位于 [`scripts/upstream-cny.mjs:L6-L19`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/upstream-cny.mjs#L6-L19) 和 [`upstream-cny.mjs:L82-L120`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/upstream-cny.mjs#L82-L120)。

176e 的 `proposed-selection.json` 没有 Legal 选择，`official-catalog.json` 也没有 Legal 自有官方记录；只有相邻型号 `glm-5.3-flashx` 的国内选择，见 [`proposed-selection.json:L101`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/cny/proposed-selection.json#L101) 和 [`official-catalog.json:L8196-L8198`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/data/cny/official-catalog.json#L8196-L8198)。本议题不应给 Legal 新增选择。

### 3.2 零值为何进入表达式

`adaptPrice` 将国外原始 USD 转成 CNY 后调用 `buildBillingExpr`。编译器明确区分“字段缺失”和“显式 0”：缺失家族不引用变量，存在零值则保留项；原因注释还说明 New API 只有引用变量时才从 `p/c` 剔除相应 token，见 [`src/billing/expr.ts:L1-L15`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/src/billing/expr.ts#L1-L15)。具体 `cache_write` 分支不判断金额是否大于零，见 [`expr.ts:L121-L147`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/src/billing/expr.ts#L121-L147)；无阶梯时档位名是 `standard`，见 [`expr.ts:L179-L205`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/src/billing/expr.ts#L179-L205)。

因此未延期时，按源码可推导 Legal 的 `upstreamPrice`：

```text
quoteId      = upstream:zai:glm-5.3-flashx-legal:USD
sourcePrice  = { input: 0.37, cache_read: 0.075, cache_write: 0, output: 1.25 }
cnyCost      = { input: 2.59, cache_read: 0.525, cache_write: 0, output: 8.75, currency: CNY }
billing_expr = tier("standard", p * 2.59 + cr * 0.525 + cc * 0 + c * 8.75)
```

这不是本次生成的候选表达式，而是对固定源码与固定输入的确定性推导。

### 3.3 统一选择、coverage 与区域展示不是同一个状态

当前 `selectPrices` 只从 `status='eligible'` 中选 winner；命中延期后不会调用 `put`，所以不会设置 `selected=true`、`syncable=true` 或 `selectedQuoteId`。统一 `ratio_config.json` 又只从实际 `publicSelected` 生成，见 [`build-unified-cny.mjs:L654-L795`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-unified-cny.mjs#L654-L795) 和 [`build-unified-cny.mjs:L1115-L1160`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-unified-cny.mjs#L1115-L1160)。

未延期时，Legal 还有国内同名 `missing-original-CNY` 行，国内 pool 优先，故当前统一选择不会选出国外 Legal；但普通 `not-selected` 回退只改状态/原因，不删除 `upstreamPrice.billing_expr`。所以“未导出”不等于“coverage 中没有含 `cc * 0` 的派生表达式”。这是本次精确延期要消除的实际挂点。

现有 176e 展示构建只把 `record.upstreamPrice.selected` 的上游报价加入 `modelQuotes`，未选中的国外参考价仍隐藏；没有选中 quote 时 summary 为 `unavailable` 或 `reference-only`，见 [`scripts/pricing-view.mjs:L526-L535`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/pricing-view.mjs#L526-L535) 与 [`pricing-view.mjs:L901-L970`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/pricing-view.mjs#L901-L970)。因此 176e 的现有公开区域页本应没有 Legal 报价卡；#134 要求后续开放合格未选中国外报价时，必须继续以 `eligible` 等通用资格拦截延期行，不能绕过状态直接读原始零值。

上游 source ledger 仍逐 provider/model 记录未展示原因，见 [`pricing-view.mjs:L1027-L1046`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/pricing-view.mjs#L1027-L1046)；独立 reconciliation 会从原始输入重算延期状态，并逐项比对 coverage、view 的 provider/model/status/reason/selectedQuoteId，见 [`pricing-view.mjs:L1398-L1428`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/pricing-view.mjs#L1398-L1428) 与 [`pricing-view.mjs:L1498-L1551`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/pricing-view.mjs#L1498-L1551)。

### 3.4 加入通用延期后的源码推导

| 字段/出口 | 加入 `deferredModels.zai` 后的 Legal 结果 |
| --- | --- |
| coverage 模型行 | `status='deferred'`、`reason='approved-deferred-model'`、`selected=false`、`syncable=false`。 |
| `upstreamPrice.sourcePrice` | 保留四个原始字段，包括 `cache_write: 0`。 |
| `upstreamPrice.upstreamReportedCost` | 保留完整原始 `model.cost`，包括零值。 |
| `upstreamPrice.cnyCost` / `billing_expr` | 均为 `undefined`；不会生成目标的 `cc * 0`。 |
| `selection.json` / `ratio_config.json` | 继续没有 Legal 原生键；不得新增地区后缀或别名绕路。 |
| 三语目录 | `sourceCost` 保留原始成本；`cnyPrice.status='deferred'`、`exported=false`、`selectedQuoteId=null`；没有 winner 时不写 `publication_expr`。序列化路径见 [`catalogFiles:L875-L925`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-unified-cny.mjs#L875-L925)。 |
| 当前 `pricing_view` | `status='deferred'`、无报价组、summary `unavailable`；缺省金额是 `—`，不是免费。 |
| 官方证据 | 若采用第 2.3 节提案，`tariffEvidence` 保存精确 URL/响应 SHA/日期；原始上游字节仍由固定快照和 SHA 绑定。 |

金额组件也保持缺值与零值之分：`PricingViewCell` 对 null 输出 `—`，对数值 0 会格式化 `¥0`，见 [`web/src/components/pricing-view.tsx:L107-L126`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/web/src/components/pricing-view.tsx#L107-L126)；旧摘要路径同样如此，见 [`web/src/lib/pricing.ts:L444-L449`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/web/src/lib/pricing.ts#L444-L449)。展示契约要求缺值 `—`、只有明确官方零价才显示 0，且缺价不得显示为免费，见 [`CNY-PRICE-DISPLAY.md:L11-L25`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/requirements/CNY-PRICE-DISPLAY.md#L11-L25) 与 [`CNY-PRICE-DISPLAY.md:L52-L62`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/requirements/CNY-PRICE-DISPLAY.md#L52-L62)。

**展示提示的现有细微冲突：** `PricingNotice` 虽有三语 `deferred` 文案，但空摘要时 `genericUnavailable` 对 `deferred` 仍成立，会优先显示通用 unavailable，并隐藏 reason，见 [`pricing-notice.tsx:L31-L43`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/web/src/components/pricing-notice.tsx#L31-L43) 与 [`pricing-notice.tsx:L72-L84`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/web/src/components/pricing-notice.tsx#L72-L84)。若阶段一验收要求看到“核价已获准延期”，建议让通用逻辑优先采用明确的 deferred 状态（例如把 deferred 加入通用 unavailable 的排除集合），并以精确 provider/model 做三语浏览器断言；这不是 GLM 专用选择器。

### 3.5 不修改历史 `adaptCatalog` 的边界

`deferredModels` 不由历史 `adaptCatalog` 读取；后者仍有自己的旧选价逻辑，见 [`upstream-cny.mjs:L122-L205`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/upstream-cny.mjs#L122-L205)。176e 的统一候选实际走 `upstreamRows`，而不是用该历史函数生成当前选择，见 [`build-unified-cny.mjs:L1102-L1118`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/build-unified-cny.mjs#L1102-L1118)。因此本议题应验证统一构建、pricing view 和站点产物；不要为了 Legal 修改历史 `adaptCatalog`，也不要把旧固定 b755 快照当作当前 f110 的目标输出证据。

## 4. 官方现场核验与固定响应比较

### 4.1 2026-12-04 实际响应

使用 `curl -L` 将响应保存到仓库外的新空临时目录，仅做字节计数、SHA-256 和文本比较，没有执行响应内容：

| 项目 | 实际结果 |
| --- | --- |
| 请求 / 最终 URL | `https://docs.z.ai/guides/overview/pricing.md` / 相同 |
| HTTP / Content-Type | `200` / `text/markdown; charset=utf-8` |
| 实际响应字节数 | `3075` |
| 实际 SHA-256 | `47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f` |
| 与 #137/#134 登记哈希比较 | **完全一致** |
| 本次临时文件 | `/tmp/zai-pricing-137-20261204.DztwB3/pricing.md`；未写入仓库，不是持久仓库证据。 |

官方页面声明 “All prices are in USD.”，目标位于 `### Text Models`、`Prices per 1M tokens.` 的表中。原文行如下（保留 Markdown 中的美元转义）：

```md
| Model | Input | Cached Input | Cached Input Storage | Output |
| GLM-5.3-FlashX-Legal | \$0.37 | \$0.075 | Limited-time Free | \$1.25 |
```

关键原文是 **`Limited-time Free`**，适用列是 **Cached Input Storage**，不是永久缓存写入价。官方页面本身没有在该行声明 endpoint；endpoint 来自批准输入、固定上游和适配器的精确身份绑定。

### 4.2 176e 固定旧响应与当前响应的差异

176e 已有固定响应：

- `tests/fixtures/official-check/zai-2026-11-18.gz`；解压后 3018 字节，实际 SHA-256 `4ee3a3e9eab6eab9d8a06309fe6984d82db7351586786bb8422deee1f16f78bf`。
- acceptance 账本在 [`responses.json:L921-L927`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/fixtures/official-check/acceptance-2026-11-19/responses.json#L921-L927) 记录相同旧哈希、HTTP 200 和 fixture 名；closeout 账本也在 [`responses.json:L901-L907`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/fixtures/official-check/closeout-2026-11-19/responses.json#L901-L907) 保留同一证据。
- 当前响应与旧 fixture 的 `diff -u` 只有 Latest Models 新增：`| GLM-5.4 | \$1.4 | \$0.26 | Limited-time Free | \$4.4 |`。Legal 的金额、列名和 Limited-time Free 字样逐字未变。
- 对 176e 全树检索，登记的当前哈希 `47d99134…e3972c6f` 尚未出现。因此旧 fixture 可证明历史，不可冒充 2026-12-04 当前响应；本研究也没有把当前临时文件伪装成已归档 fixture。

### 4.3 适配器的现有免费/延期语义

适配器当前 `models` 列表有 18 个 ID，**不包括 Legal，也不包括 GLM-5.4**；见 [`zai-international.mjs:L14-L36`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/official-sources/zai-international.mjs#L14-L36)。只有整行 Input/Cached Input/Storage/Output 都是 `Free` 时才返回全零报价；若金额正常而 storage 是 `Limited-time Free`，则返回带 “limited-time free storage; no applicable cache-write rate” 的错误，其他 storage 也失败，见 [`zai-international.mjs:L73-L107`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/official-sources/zai-international.mjs#L73-L107)。现有测试只明确断言 `glm-5.3` 的限时免费错误和全 Free 行的区别，见 [`foreign-official-check.test.mjs:L298-L310`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/foreign-official-check.test.mjs#L298-L310)。

建议仅为本议题把 Legal 加入这个通用 Z.AI 适配器的 target 列表，使固定响应测试能直接解析目标并断言失败；不要顺带注册 GLM-5.4 或改变其价格。新增 `zai-2026-12-04.gz` 固定当前响应，旧 `zai-2026-11-18.gz` 与两份账本保持不变。

**持续核价限制：** `deferred` 在官方核价的 `skipped` 集合中；入口先写回延期状态，不进入 adapter 抓取和解析，见 [`check-official-cny.mjs:L25-L32`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/check-official-cny.mjs#L25-L32) 与 [`check-official-cny.mjs:L565-L605`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/check-official-cny.mjs#L565-L605)。所以即使注册 Legal target，延期期间的常规官方检查也不能证明该目标每天被解析。延期期间靠固定响应的直接适配器测试保存回归证据；解除延期前仍须另审完整价目与持续核价安排，不得声称现有 skip 已提供持续现场保障。

## 5. 精确影响隔离矩阵

| 身份/控制项 | 延期是否命中 | 必须保持的事实与断言 |
| --- | --- | --- |
| `zai` + `glm-5.3-flashx-legal` + `https://api.z.ai/api/paas/v4` | **是** | 唯一新增延期目标；deferred、无派生 CNY/表达式、无选择/导出；原始四字段及官方证据仍可审计。 |
| `zhipuai` + 同 model + `https://open.bigmodel.cn/api/paas/v4` | **否** | provider 不同，`deferredModels.zai` 不命中；`matchOnly:true` 让证据读取直接跳过。继续保持 `missing-original-CNY` 和原始 `0.29943/0.08534/0/1.04801`，不得借国外价补全。 |
| 其他 `zai` 型号（例如 `glm-5.3-flashx`、`glm-5.3`） | **否** | `includes` 是精确字符串匹配；现有选择、覆盖状态、金额和表达式逐项不变。不能用全仓“禁止 `cc * 0`”代替目标断言，其他合法 Free/既有记录不属于本议题。 |
| `zai/glm-5.4` | **否** | 当前官方响应新增该行只解释响应哈希变化；本议题不注册、不改价、不改选择。 |
| 相同 `canonical_model_id=zhipuai/glm-5.3-flashx-legal` | 不作为匹配键 | 延期不看 canonical ID；活动上游只有上述 `zai` 与 `zhipuai` 两条目标 provider/model 记录，二者必须分别断言。 |
| `zai-coding-plan` | 否 | 活动上游没有 Legal 目标行，且订阅 provider 本来由统一范围排除；不要借本议题改变订阅范围。 |
| `upstreamSelection` / `proposed-selection.json` | 不新增 | 对延期身份增加 upstream 显式选择应因没有 eligible winner 而失败；不得增加 GLM 专用 selector 例外。 |
| ADR 0005 / ADR 0009 | 不修改 | ADR 0005 已保留精确延期与原始上游审计；ADR 0009 的协议兼容分离不把真实缺价或延期门禁取消，见 [`ADR 0005:L9-L13`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/adr/0005-unified-official-cny-candidate.md#L9-L13) 与 [`ADR 0009:L9-L13`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/docs/adr/0009-separate-quotation-and-usage-compatibility.md#L9-L13)。 |

## 6. 应新增或更新的正向/负向测试

以下均为后续实施建议，本次未运行。

| 类型 | 建议位置与操作 | 核心断言 |
| --- | --- | --- |
| 正向：精确延期 | 在 [`tests/unified-cny.test.mjs`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/unified-cny.test.mjs) 新增 Legal 测试，使用 `fixture(t, true)` 取得当前政策和 f110 上游；helper 位于 [`L349-L380`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/unified-cny.test.mjs#L349-L380)。 | 按 provider/model 找 `coverage.models`（目标在 `upstreamPrice`，不是 `coverage.quotes`）；断言 deferred/reason、false 的 selected/syncable、无 `billing_expr`、无 CNY cost、无 selection/ratio 键。 |
| 正向：原始字段不丢失 | 同上，并检查三语 `all.json`。 | `sourcePrice` 与 `upstreamReportedCost` 均精确含 `0.37/0.075/0/1.25`；三语 `sourceCost.cache_write===0`，但无 `publication_expr`，`cnyPrice.exported===false`。若字段被删，测试必须失败，不能靠删除断言适配实现。 |
| 正向：官方证据 | 同上加入第 2.3 节证据记录。 | `tariffEvidence` 精确等于批准的 `.md` URL、`47d99134…` 和 `2026-12-04`；内部 `upstreamPrice.source.sha256` 不被误当官方响应哈希。 |
| 正向：三语无报价卡 | 将 `zai/glm-5.3-flashx-legal` 加入 [`tests/pricing-view.test.mjs:L107-L180`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/pricing-view.test.mjs#L107-L180) 的延期样本，或写独立测试。 | 三语 `pricing_view.status='deferred'`、`selectedQuoteId=null`、summary unavailable、groups 为空、无 displayRows；若复用 `held` map，同步调整其固定数量，不能遗漏目标。 |
| 正向：浏览器提示 | 扩展 [`scripts/check-display-pricing.mjs:L945-L961`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/scripts/check-display-pricing.mjs#L945-L961) 的无报价卡检查，并按 1366/375/320 与英中日检查目标详情。 | 目标容器内无报价 article、无 `¥0`、无 Free/免费/無料；有且仅有目标的 deferred notice。若要求具体延期文案，先完成第 3.4 节的通用 notice 修正，再断言三语对应文本。 |
| 正向：固定响应 | 新增 `zai-2026-12-04.gz`，在 [`tests/foreign-official-check.test.mjs:L101-L117`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/foreign-official-check.test.mjs#L101-L117) 复用 gunzip 方式，并直接调用 Z.AI adapter 的 `parse`。 | 解压字节 SHA 为登记哈希；Legal target 被精确找到，但返回 limited-time-free 错误而非全零 `sourcePrice`；现有全 Free 控制行仍可区分。 |
| 负向：开始收费 | 将固定响应 Legal 行的 `Limited-time Free` 改成明确美元金额，再直接解析。 | 返回 `No verified Z.AI cache-write or storage terms for glm-5.3-flashx-legal`；没有 candidate、没有把新收费静默转成 0。另测删除目标行、破坏金额/表头等 malformed 响应均失败。 |
| 负向：endpoint 漂移 | 在统一测试的临时上游副本中只改 `zai.api`。 | 精确证据存在时必须抛 `Upstream tariff evidence identity changed: glm-5.3-flashx-legal`，沿用现有 qwen 漂移测试模式 [`unified-cny.test.mjs:L816-L885`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/unified-cny.test.mjs#L816-L885)。 |
| 负向：国内/其他型号误命中 | 同一测试分别读取 `zhipuai` Legal 和其他 `zai` 型号；对变更前后 coverage、selection 和 ratio 做逐键比较。 | 国内 Legal 仍 missing-original-CNY，原值不变；所有非目标行与表达式不变。不要把 canonical ID 相同当作应延期理由。 |
| 负向：选择器绕过 | 在临时政策中给 Legal 加 `upstreamSelection['glm-5.3-flashx-legal']='upstream:zai:glm-5.3-flashx-legal:USD'`。 | 构建失败（`Explicit upstream price is no longer eligible`）；不得为让该测试通过而增加 GLM 特例或把 deferred 改回 eligible。 |
| 负向：延期不等于现场核价 | 用仅含延期目标的 adapter/候选调用 `checkOfficialPrices`，按 `quoteId` 而非 `sourceId` 查目标。 | 状态为 deferred，不产生 observed/candidate，也不能把结果计入现场解析成功。固定响应的 parser 测试另行证明 Limited-time Free 字样。 |
| 全量回归 | 实施时运行 `npm run test:cny`，在新目录构建 reviewed candidate，再按授权执行官方检查。 | `selection.json`、`official-selection.json`、New API 配置除获批准范围外不变；`price-diff.json` 证明零新增、零实际改价、零替换、零撤价；coverage/display 差异只有 Legal 延期及经审查的展示语义。 |

现有收费字段保护测试还可复用：删除已选 quote 的 required fee/condition 会失败，只有 limited-time-free 条件可按已批准规则退出，见 [`unified-cny.test.mjs:L481-L527`](https://github.com/naoshengyun/llm-metadata/blob/176e0712d5b2fb906e6dbd373bd3e6e45a596eb4/tests/unified-cny.test.mjs#L481-L527)。Legal 当前不是已选官方 quote，因此仍需上面的“原始字段不丢失”专门断言，不能假称既有测试已经覆盖它。

## 7. 最小实施顺序（提案）

1. **从真实业务基线开始。** 以 `naoshengyun` 的 176e 后续审查 head 为基线，不在纯镜像 main 上补业务代码；绑定真实 previous candidate、upstream 和 manifest。
2. **只加通用精确延期与证据。** 在 `deferredModels.zai` 加 Legal；在 `upstreamTariffEvidence` 加第 2.3 节的 provider/endpoint/source/matchOnly 记录。不要改 `selectPrices`、`catalogFiles`、历史 `adaptCatalog`、统一导出、ADR 0005，不要新增官方选择。
3. **保存新证据而不覆盖历史。** 新增 2026-12-04 Z.AI Gzip 固定响应，保留 2026-11-18 fixture 和账本；只把 Legal 加入通用适配器 target 以便固定响应测试，不顺带纳入 GLM-5.4。
4. **先补正负测试和通用提示。** 覆盖第 6 节的延期、原始字段、零值不展示、开始收费失败、endpoint 漂移、国内及其他 Z.AI 隔离、选择器绕过；若验收要求明确延期文案，修通用 deferred notice 优先级。
5. **再按仓库门禁验证。** 运行 `npm run test:cny`；用尚不存在的新目录执行 reviewed/unified build；现场核价时也用新输出目录。逐项审查 coverage、price-diff、三语目录、区域表达式和 `api/newapi/ratio_config.json`，确认目标没有任何 `cc * 0`，且没有无关模型变化。
6. **解除延期另行审核。** 只有官方提供完整合规的长期价目、适用缓存收费条件、可表达公式和持续核价保障后，才另案审查解除；本研究不执行该步骤，也不进入 #134 的阶段二。

## 8. 事实与提案边界汇总

- **已观察/核验：** 固定提交与分支保护、活动上游原始字段、源码匹配与输出路径、适配器及测试现状、官方实时 URL/status/字节数/SHA、旧 fixture 哈希和单行差异。
- **源码推导但未实跑：** Legal 未延期时的含 `cc * 0` 表达式、加入 deferredModels 后 coverage/catalog/display/export 的精确字段结果。
- **提案：** `deferredModels.zai` 新增目标、`upstreamTariffEvidence` 的证据记录、新增 2026-12-04 fixture、Legal adapter target、通用 deferred notice 修正和测试清单。
- **无法从 176e 证明：** 当前登记响应已有仓库内固定副本（实际没有）；延期目标已被每日现场解析（实际被 skip）；本议题的候选、测试、浏览器或公网发布已经通过（本次均未执行）。
