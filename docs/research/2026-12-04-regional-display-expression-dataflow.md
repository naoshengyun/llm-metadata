# 区域主展示报价与表达式数据流研究（#135）

- 调查日期：2026-12-04。
- 实际源码基线：`176e0712d5b2fb906e6dbd373bd3e6e45a596eb4`，当前分支 `research/135-regional-display-dataflow`。
- 票据：[#133 决策地图](https://github.com/naoshengyun/llm-metadata/issues/133)、[#134 已批准边界](https://github.com/naoshengyun/llm-metadata/issues/134)、[#135 本研究问题](https://github.com/naoshengyun/llm-metadata/issues/135)；相关精确延期研究：[#137](https://github.com/naoshengyun/llm-metadata/issues/137)。
- 方法：只读当前基线源码、固定 JSON、测试、文档及上述 GitHub issue；未构建候选、未运行会生成候选的测试、未访问 New API 实例、未使用 Exa、未做任何 tracker 写操作。
- 产物约定：基线没有 `docs/research/` 或其它现成 research 文档目录，因此按任务指定新建本目录和这一份文件；没有创建其它仓库产物。

## 1. 执行摘要

1. **统一选价已经有明确的单键边界。** `selectPrices` 只改变 `selected`、记录状态和 `selectedQuoteId`；随后 `publicSelectedPrices` 才生成公开原生键，`ratio_config.json` 只从该集合产生。展示数据是在选价完成及连续性检查之后另行构建，注释也明确“display value 不回流计费”。见 `scripts/build-unified-cny.mjs:654-795,798-847,1074-1122`。
2. **当前非选中上游参考价的公开隐藏点在 `buildDisplayData`，不在选价器。** 只有 `record.upstreamPrice.selected` 的上游报价才进入 `pricing_view.groups`；其它上游报价仍保留在 `coverage.models[].upstreamPrice`，并会被 `catalogFiles` 放进 `cnyPrice.quotes`，但当前前端使用 `pricing_view` 时不渲染那组旧卡片。见 `scripts/pricing-view.mjs:901-925`、`scripts/build-unified-cny.mjs:902-925`、`web/src/components/model-detail.tsx:599-614`。
3. **未选中但合格的国外上游报价已经有自身 `billing_expr`。** `adaptPrice` 在选价之前完成 USD→CNY 一次归一和表达式编译；`upstreamRows` 对所有 `status === 'eligible'` 的上游行保存表达式。普通 `not-selected` 分支不会删除它；只有未提供和 deprecated 路径显式删除，deferred/unsupported 等路径在生成时就没有。见 `scripts/upstream-cny.mjs:82-120`、`scripts/build-unified-cny.mjs:261-330,658-685,772-780`。
4. **当前 `summary` 只以本 provider/model 的统一选价为主报价。** 没有本行选价时，即使存在带金额的参考资料，也只得到 `reference-only`，否则为 `unavailable`。列表缓存读取/写入单元格还用 `selectedQuoteId` 查找费率行；因此只把合格国外报价加入 `groups` 而不改摘要和单元格查找，会得到不完整甚至混合身份的页面。见 `scripts/pricing-view.mjs:526-600,901-969`、`web/src/components/pricing-view.tsx:107-126`。
5. **当前表达式展示读的是 `model.cost.publication_expr`，不是报价自己的 `billing_expr`。** `publication_expr` 仅由本 provider/model 的统一 winner 写入；`modelExpr` 原样读取它。报价组中的 `billing_expr` 当前没有前端值读取者，API 类型也没有声明该字段。见 `scripts/build-unified-cny.mjs:875-910`、`web/src/lib/newapi.tsx:103-126`、`web/src/lib/api.ts:28-54,93-140`。
6. **MiniMax-M4 的批准样例能由当前固定输入精确推出。** 国外 `minimax/MiniMax-M4` 原始 USD 输入/输出/缓存读取为 `0.8/3.1/0.05`，经既有系数 7 各归一一次为 `5.6/21.7/0.35`，自身公式为 `tier("standard", p * 5.6 + cr * 0.35 + c * 21.7)`。国内 `minimax-cn` 行虽有上游数值，但没有可证明的原始 CNY 币种，仍是 `missing-original-CNY`，不能显示推导价或公式。证据见 `data/upstream/f1101735/en.json:9677-9689,10071-10115,10282-10295,10682-10726`，规则见 `scripts/upstream-cny.mjs:88-120` 和 `src/cny/generate.ts:38-43,73-80`。
7. **现有差异产物不足以验收区域展示。** `price-diff.json` 只遍历统一导出键；`display-coverage.json` 是当前候选的原始输入到页面 reconciliation，不是前后候选差异；浏览器证据也不逐项携带批准要求的完整前后字段。需要独立的展示语义差异产物。
8. **建议的最小接缝是“展示资格判定 + 主摘要 + 自身表达式读取 + 独立对账/差异”，不改统一选价。** 保持 `selectPrices`、`catalogFiles`、历史 `adaptCatalog` 和统一 New API 导出逻辑不变；复用 `summary.quoteId` 表示区域主展示，`selectedQuoteId` 仍表示统一选价，`upstreamPrice.quoteId` 仍是原始上游身份，不新增 `displayQuoteId`。

## 2. 实际基线与 `main` 冲突

### 2.1 一手核对结果

- 当前 worktree 的 `HEAD` 与 `naoshengyun/naoshengyun` 都是 `176e0712d5b2fb906e6dbd373bd3e6e45a596eb4`。
- 远程镜像引用 `naoshengyun/main` 与 `origin/main` 均为 `d9f6cf3d1b643ac186f1be82dfcab754505a9343`；其树没有当前统一构建所需的 `scripts/`、`docs/`、`tests/` 等目录，不能作为本票源码基线。
- 本地裸 `main` 引用是较新的上游镜像 `3aa634e2c5950163ffde81170a2513795fe103c0`，也不是 `naoshengyun/naoshengyun`；本研究没有把该本地引用误当组织默认分支。
- 仓库一手运行记录明确写明：mirror `main` 固定为上述 `d9f6cf3`，默认分支是 `naoshengyun`，`main` 有锁定保护。见 `docs/ci/CNY-CI-ACTIVATION.md:17-24`。
- `graphify-out/graph.json` 在该基线不存在，未使用外部图谱。

**结论：** 用户原话“从 `naoshengyun/main` 建分支”与真实默认受保护业务分支冲突。本研究以 `176e0712` 为事实基线；研究分支因此从该真实基线建立，只承载本文，不改变任何业务规则。

### 2.2 当前固定输入

- 当前政策指向 `data/upstream/f1101735`：`data/cny/unified-policy.json:1500`。
- 该快照绑定 upstream commit `f110173507b86c44978de304f15158f4f8cb6669`、三语目录及 native 输入哈希：`data/upstream/f1101735/source.json:1-22`。
- 构建读取政策、官方目录、明确选价、固定上游和历史发布；每个上游文件都与 `source.json` 的 SHA-256 核对：`scripts/build-unified-cny.mjs:36-76`。
- 有前驱时，前驱 manifest 身份及所读文件哈希会被验证：`scripts/build-unified-cny.mjs:79-97`。

## 3. #134 的批准边界及本研究不扩大的范围

#134 的 2026-12-04 Resolution 评论是本次直接批准记录：[原评论](https://github.com/naoshengyun/llm-metadata/issues/134#issuecomment-7400443715)。与代码调查直接相关的边界如下。

| 范围 | 已批准内容 | 对实现的约束 |
|---|---|---|
| 地域身份 | 按报价 provider 和地域 API endpoint 区分，不按研发方、名称、family 或 `canonical_model_id` 推断 | 复用 `domesticProviders`、`regionalPairs`、Provider ID 和报价身份；定义在 `scripts/upstream-cny.mjs:6-26` |
| 区域主展示 | 本 provider/model 有自己的统一选价时仍用它；没有时，仅合格国外上游报价可成为区域主展示 | 国内缺源绝不显示推导价；不把国外价格填进国内页面 |
| 国外未选报价资格 | `domestic === false`、记录 `status === 'not-selected'`、`upstreamPrice.status === 'eligible'`、精确身份、同 provider/model 无当前选价、价目完整且无政策阻断 | 必须同时满足，不可只凭“有表达式”放行 |
| 原因白名单 | `domestic-price-identity-preferred`、`another-price-identity-selected` 允许；`explicit-official-price-selected` 仅在明确选价属于另一 Provider 时允许 | `native-rename-target-requires-explicit-official-selection` 禁止；未知/新增原因默认禁止 |
| 三个身份字段 | `upstreamPrice.quoteId` 是原始上游身份；`summary.quoteId` 是区域主展示；`selectedQuoteId` 是 New API 当前统一选价 | 复用现有 schema，不新增 `displayQuoteId` |
| 计费不变 | 不改 `selected`、`syncable`、`exported`、`selectedQuoteId`、`publication_expr`、原生键、统一选价和连续性 | `selection.json`、`official-selection.json`、统一 `ratio_config.json` 不变；计费差异与展示差异分开 |
| 表达式 | 页面复用当前展示报价自己的 `billing_expr`；未选国外报价须标明未纳入统一价格 API | 不按模型名借统一 ratio、不在前端重拼、不再次 USD×7；区域复制须标“区域参考表达式” |
| GLM 精确延期 | 阶段一延期 `zai/glm-5.3-flashx-legal`，防止把限时免费的上游零值变成长期公式 | 不影响 `zhipuai` 或其它 Z.AI 模型；不得在区域表达式或统一导出产生本次禁止的 `cc * 0` |
| 展示差异 | 相对真实前驱逐项给出 Provider、Model、Quote、Endpoint、原币/原价、CNY、单位/条件、区域表达式、原隐藏原因、新资格及 selected/syncable/exported | 不预设新增数量；必须绑定真实 Base、Head、Previous Candidate、Upstream、Manifest |
| 阶段二 | 国内 MiniMax-M4 官方补录、明确选价和唯一新增统一公式 | 本票及阶段一均不执行 |

GLM 批准记录给出的 endpoint、URL、核对日和响应 SHA-256 分别是 `https://api.z.ai/api/paas/v4`、`https://docs.z.ai/guides/overview/pricing.md`、`2026-12-04`、`47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f`。**这些是批准记录中的登记值，本研究没有访问外站重新核价。**

#133 明确排除阶段二、国际 M4 持续核价适配器、国内缺源自动回退、修改 ADR 0005、新增地区后缀/别名、实例写入和真实计费。本研究没有把这些事项扩成新队列。

## 4. 完整构建与前端数据流

### 4.1 统一构建调用链

```mermaid
flowchart TD
  U[固定上游 en/zh/ja/native + source.json] --> RI[readInputs 校验输入哈希]
  O[official-catalog.json] --> RI
  S[proposed-selection.json] --> RI
  P[unified-policy.json / 生命周期 / 延期 / 能力 / 重命名] --> RI

  RI --> UR[upstreamRows: adaptPrice]
  UR --> R[records: 精确 provider/model + upstreamPrice + quoteIds]
  RI --> OR[officialRows: generateCny 诊断]
  OR --> Q[quotes: 官方完整价目]
  OR --> R
  R --> SP[selectPrices: 每原生模型最多一个 winner]
  Q --> SP
  SP --> SEL[selected: 官方模型键 -> 当前完整报价]
  SEL --> PSC[publicSelectedPrices: 应用公开原生键]
  PSC --> NC[ratio_config.json / selection.json / price-diff.json]

  R --> BD[buildDisplayData]
  Q --> BD
  SEL --> BD
  BD --> V[locale-neutral pricing_view + display coverage]
  V --> CF[catalogFiles: 三语 all/providers/index]
  R --> CF
  Q --> CF
  SEL --> CF
  CF --> RN[renameNativeBillingOutputs: 仅最终公开身份]
  RN --> RC[reconcileDisplayCoverage: 从原始输入独立重推并核对]
  NC --> M[manifest.json: 绑定源码/输入/全部输出哈希]
  RC --> M
  M --> SITE[build-visual-site: 固定版本 + 当前 API]
  SITE --> WEB[Web 按当前 candidate 读取 providers/provider/index]
```

关键顺序有一手代码证据：

- `upstreamRows` → `officialRows` → `selectPrices` → `publicSelectedPrices` → 连续性检查 → `buildDisplayData`：`scripts/build-unified-cny.mjs:1107-1118`。
- 统一 `billing_expr` 仅从 `publicSelected` 产生：`scripts/build-unified-cny.mjs:1119-1148`。
- `catalogFiles` 在展示视图生成后装配三语目录，之后才做原生重命名：`scripts/build-unified-cny.mjs:1162-1170`。
- reconciliation 从原始政策、官方记录、选价、固定上游、当前 coverage/display coverage 和三语 catalogs 重新核对；失败会阻断候选：`scripts/build-unified-cny.mjs:1171-1191`。
- 历史 `adaptCatalog` 只用于旧上游快照/历史发布链，不是当前统一选价器：`scripts/upstream-snapshot.mjs:3-33`。

### 4.2 精确 provider/model 记录的字段来源

| 层 | 字段来源与调用关系 | 证据 |
|---|---|---|
| 固定上游身份 | 遍历 provider/model 对象键，并强制 `provider.id === providerId`、`model.id === modelId`；原始 `model.cost` 不直接当国内官价 | `scripts/build-unified-cny.mjs:215-223` |
| 上游适配 | `adaptPrice(provider, model)` 判定 missing/unsupported/eligible、源币种、CNY cost、表达式和单位 | `scripts/build-unified-cny.mjs:222-267`；`scripts/upstream-cny.mjs:82-120` |
| 原始上游报价 | `upstreamPrice` 包含 `quoteId/providerId/modelId/nativeKey/priceList/endpoint/sourceCurrency/sourcePrice/sourceUnit/source/status/reason/selected/syncable/cnyCost/unit/billing_expr` | `scripts/build-unified-cny.mjs:277-330` |
| 原始上游 quoteId | 固定为 `upstream:<providerId>:<modelId>:<sourceCurrency-or-unknown>`；它不是统一选中的证明 | `scripts/build-unified-cny.mjs:278-285` |
| 记录关联 | `records` 以 `[providerId, modelId]` 为键，保存 `origin/domestic/upstreamPrice/quoteIds` | `scripts/build-unified-cny.mjs:331-340` |
| 官方报价身份 | 官方 `id/provider/model/priceList/endpoint/currency/cost/source` 经 `generateCny` 诊断，再形成 coverage quote；`providerAliases` 只映射明确供应商身份 | `scripts/build-unified-cny.mjs:420-531`；别名在 `data/cny/unified-policy.json:14-17` |
| 官方记录关联 | 非 tool 官方报价按精确 `[providerId, model]` 加入 `quoteIds`；上游不存在时可形成 `official-addition` 记录 | `scripts/build-unified-cny.mjs:532-547` |
| 官方状态 | 未提供、撤价/废弃、未来生效和编译诊断分别覆盖 `status/reason`；不是统一叫“缺价” | `scripts/build-unified-cny.mjs:462-510` |
| 官方表达式 | 只有明确选中的完整官方报价才从编译结果写入自身 `billing_expr`；未选官方报价即使 ready 也不自动获得表达式 | `scripts/build-unified-cny.mjs:548-597` |
| 统一 winner | `put` 同时设置报价 `selected/syncable`、记录 `selectedQuoteId/syncable` 和 `selected[modelId]` | `scripts/build-unified-cny.mjs:787-795` |
| coverage model | 在记录上补 endpoint、nativeKey、outputKind，`selected` 与 `syncable` 都由记录的 syncable 状态生成；`coverage.quotes` 保存官方报价，上游报价在各自 model 的 `upstreamPrice` | `scripts/build-unified-cny.mjs:1123-1142` |
| 主摘要 | `summaryFor(selectedQuote, record.status, groups)` 从当前行统一选价生成 single-token/token-tiers/fixed/range；无选价时只看是否有参考费率 | `scripts/pricing-view.mjs:526-600` |
| 报价组 | 每个 quote 克隆为 display quote，生成 `displayRows/displayFeeTerms/displayExamples`；group 为 `quote:<quoteId>`，携带 priceList/endpoint/sourceUnit | `scripts/pricing-view.mjs:640-682` |
| pricing_view | 当前字段为 `providerId/modelId/status/reason/selectedQuoteId/summary/groups`；`selectedQuoteId` 和 summary 都取当前行 winner | `scripts/pricing-view.mjs:941-951` |
| display coverage model | 保存身份、nativeKey、status/reason、categories、quoteIds、selectedQuoteId、group 摘要和 `notDisplayedReason` | `scripts/pricing-view.mjs:952-970` |
| source ledger | 每条官方/参考/上游来源有 `sourceType/sourceRecordId/providerId/modelId/sourcePriceList/disposition/locations/notDisplayedReason` | `scripts/pricing-view.mjs:845-863,976-1049` |
| 三语目录 | `catalogFiles` 把同一个 locale-neutral `pricing_view` 克隆到三语模型；同时写 `cost/sourceCost/cnyPrice` | `scripts/build-unified-cny.mjs:859-947` |
| 原生重命名 | 选价和保护检查完成后才改公开 model/nativeKey；quoteId 保持原始报价身份 | `scripts/native-billing-identity.mjs:90-105,107-173` |
| 前端 API 类型 | `PriceQuote`、`DisplayPriceQuote`、`PricingSummary`、`PricingView`、`Model.cnyPrice` 分别声明；当前 `PriceQuote` 未声明 `billing_expr` | `web/src/lib/api.ts:28-54,70-140,142-186` |

### 4.3 source ledger 的精确身份细节

上游 quoteId 自己已经是 `upstream:...`，ledger 又加了一层来源类型前缀：

- 展示 quote 的 `sourceRecordId = 'upstream:' + upstreamPrice.quoteId`：`scripts/pricing-view.mjs:916-923`。
- ledger 使用同一个 ID：`scripts/pricing-view.mjs:1027-1038`。
- 因而 M4 的 ledger ID 应形如 `upstream:upstream:minimax:MiniMax-M4:USD`，不能少一层或改写成模型名键。
- 当前所有非选中上游来源在 ledger 中统一记为 `user-hidden-unselected-upstream-reference`，deprecated/not-offered 另有独立原因：`scripts/pricing-view.mjs:1039-1046`。
- 当前前端并不加载 `display-coverage.json`；它是固定候选的审计/对账产物，不是浏览器主数据源。

## 5. 字段语义与全部真实读取入口

下表把“当前事实”和“#134 目标语义”分开。测试断言不作为生产读取者重复罗列，最小测试增补另见第 12 节。

| 字段 | 当前事实语义 | 当前真实读取入口 | #134 目标 |
|---|---|---|---|
| `upstreamPrice.quoteId` | 原始上游报价身份；与 provider/model/sourceCurrency 绑定 | 明确上游 pin 查找与歧义报错：`scripts/build-unified-cny.mjs:752-765`；连续性/旧身份：`scripts/build-unified-cny.mjs:815-840,988-999`；source ledger：`scripts/pricing-view.mjs:916-923,1027-1038`；官方核价把 upstreamPrice 纳入报价集合：`scripts/check-official-cny.mjs:158-180` | 保持不变；区域展示必须仍以该精确身份找报价，不按模型短名认价 |
| `summary.quoteId` | 当前只在有本行统一 winner 的 fixed/single-token/token-tiers/range 摘要中出现，值等于 selected quote | 前端 `PricingViewSummary` 只用 `'quoteId' in summary` 区分摘要形状，并未读取其值：`web/src/components/pricing-view.tsx:33-80`；reconciliation 对整个 summary 做 canonical 比较：`scripts/pricing-view.mjs:1798-1808` | 改为区域主展示报价身份；新增前端表达式/费率查找应读取这个值。无 winner 但获区域资格的国外报价也可有值 |
| `selectedQuoteId` | 本 provider/model 是否拥有统一 winner；coverage、pricing_view、cnyPrice 三处均表达统一选价 | 单元格缓存行查找：`web/src/components/pricing-view.tsx:120-125`；旧 `OfficialQuotes` 排序：`web/src/components/official-quotes.tsx:254-285`；reconciliation：`scripts/pricing-view.mjs:1518-1524,1733-1734,1789-1797`；浏览器检查：`scripts/check-display-pricing.mjs:200-207,431-432,557-557,636-636,1211-1211` | 保持统一选价，绝不为区域展示填值；M4 国外行仍必须为 null |
| 报价 `selected` | 上游初始 false，winner 由 `put` 置 true；官方行初始表示是否有明确 key，再经有效选价形成最终状态 | 展示排序：`scripts/pricing-view.mjs:926-930`；分类：`scripts/pricing-view.mjs:709-756`；前端 qualifier/scope/缓存审计：`web/src/components/pricing-view.tsx:1100-1105,1115-1117,1146-1166`；官方核价：`scripts/check-official-cny.mjs:443-458,523-524` | 不表示区域主展示，不因区域可见而改 true |
| coverage model `selected` | 当前就是 `Boolean(row.syncable)`，不是另一套展示选择 | 主要用于覆盖/核价/审计；缺失报价账本还断言 missing 行不能 selected：`scripts/upstream-price-review.mjs:326-340` | 不变 |
| `syncable` | 报价可进入当前原生公式同步路径；上游由 winner 置 true，官方 quote 在独立预期中为 selected 且 ready | 前端 badge、状态说明和 data 属性：`web/src/components/pricing-view.tsx:873-907,1017-1025`；旧任务摘要/官方卡片：`web/src/components/official-quotes.tsx:157-160,193-218`；native task 集合：`scripts/check-unified-native.mjs:26-48`；展示对账：`scripts/pricing-view.mjs:1640-1644,1997-2011` | 区域展示合格不等于 syncable；国外 M4 仍 false |
| `exported` | `model.cnyPrice` 的 provider 级布尔值：当前 modelId 的统一 winner 是否属于这个 provider；不是单个区域报价的展示资格 | 由 `catalogFiles` 写入：`scripts/build-unified-cny.mjs:902-909`；页面 API 提示和源币种说明：`web/src/components/pricing-notice.tsx:31-84`；站点逐 provider 汇总并与 canonical ratio 对比：`scripts/check-unified-site.mjs:213-230` | 不变；国外 M4 仍 false。展示差异需从 model/coverage 联合读取，不能假设 quote 上已有 exported |
| `publication_expr` | 仅本 provider/model 统一 winner 写入 `model.cost`；未选/无 winner 行没有 | 写入：`scripts/build-unified-cny.mjs:896-901`；单模型表达式：`web/src/lib/newapi.tsx:110-126`；供应商复制：`web/src/lib/newapi.tsx:128-144` 与 `web/src/App.tsx:529-539`；旧适配器会删除非 winner 的该字段：`scripts/upstream-cny.mjs:177-185` | 不变，不把区域参考表达式写入它 |
| 报价自身 `billing_expr` | 合格上游在选价前已经编译并保存；官方只有选中的完整报价写入；reviewed reference 没有 | 统一 ratio 读取 selected 的该字段：`scripts/build-unified-cny.mjs:1120-1122`；price diff：`scripts/build-unified-cny.mjs:1003-1003,1048-1064`；官方生成：`src/cny/generate.ts:307-340`；当前 display group 虽克隆它，但前端没有读取者，reconciliation 的比较字段也未包含它 | 页面表达式统一从 `summary.quoteId` 对应的展示 quote 读取；未选国外报价也用自己的该字段并标参考状态 |
| `cnyPrice.expr` | 旧目录字段，仅当前 provider winner 的公式 | 写入：`scripts/build-unified-cny.mjs:902-909`；站点与统一 ratio 一致性检查：`scripts/check-unified-site.mjs:220-229`；当前 `modelExpr` 不读取它 | 不变，不作为区域表达式新入口 |

### 5.1 前端目录、列表、详情、复制和下载全入口

| 入口 | 实际取数/行为 | 证据 |
|---|---|---|
| 供应商列表 | `fetchProviders` 读当前 locale 的 `providers.json` | `web/src/lib/api.ts:243-253`；`web/src/App.tsx:234-259` |
| 当前供应商完整模型 | `fetchProvider` 读 `providers/<provider>.json`，按 locale/base 缓存 | `web/src/lib/api.ts:255-269`；`web/src/App.tsx:273-289` |
| 跨供应商搜索 | `fetchModelIndex` 懒读 `index.json` | `web/src/lib/api.ts:272-285`；`web/src/components/provider-sidebar.tsx` 的调用由 `web/src/App.tsx:413-449` 接入 |
| 其他端点 | 先读 index，再逐 provider 读 provider JSON；摘要和单元格也复用 `PricingViewSummary/PricingViewCell` | `web/src/components/sibling-endpoints.tsx:35-77,121-182` |
| 表格摘要与四价格列 | 有 `pricing_view` 时使用 `PricingViewSummary/PricingViewCell`，展开时用 `PricingViewQuotes` | `web/src/components/pricing-table.tsx:303-308,372-415,419-450` |
| 卡片摘要 | 有 `pricing_view` 时使用 `PricingViewSummary`；卡片本身不显示表达式 | `web/src/components/model-cards.tsx:52-61,110-143` |
| 详情摘要、报价组和表达式 | 详情概览与报价组使用 `pricing_view`；表达式仍由 `modelExpr(model.cost)` 单独产生 | `web/src/components/model-detail.tsx:329-337,415-429,599-610` |
| 表格/详情表达式复制 | 两处都渲染 `ExprBlock`，其 `CopyButton` 复制传入的 `expr.expr` | `web/src/components/pricing-table.tsx:173-186,450-450`；`web/src/components/model-detail.tsx:588-609`；`web/src/components/expr-block.tsx:17-59` |
| 供应商 ratio 复制 | `providerRatioConfig` 只收有 `publication_expr` 的模型 | `web/src/App.tsx:529-539`；`web/src/lib/newapi.tsx:128-144` |
| 当前全量配置复制/下载 | 当前 App 使用的是 `publication-settings.tsx`；直接读取/链接当前固定 `api/newapi/ratio_config.json` | `web/src/App.tsx:9,192-205,390-396`；`web/src/components/publication-settings.tsx:132-173` |
| 固定发布直接下载 | 统一候选的全部文件写入固定版本，`api/` 同时成为当前入口；发布页链接固定 ratio | `scripts/build-visual-site.mjs:110-154` |
| 休眠的自定义聚合导出 | `newapi-settings.tsx` 会从 `fetchAllProviders()` 和 `buildRatioConfig` 重算，但当前 App 没有导入这个组件 | `web/src/components/newapi-settings.tsx:280-298`；`web/src/lib/api.ts:301-312`；当前导入证据为 `web/src/App.tsx:9` |
| 单模型静态 JSON | 统一 `catalogFiles` 只生成 all/providers/index/provider 文件；没有 `api/models/<provider>/<model>.json` 加载或生成入口 | `scripts/build-unified-cny.mjs:928-947`；`docs/agents/model-onboarding.md:127-139,174` |
| 原生实例检查 | 只消费统一 ratio，不读取区域表达式；本研究未运行 | `scripts/check-unified-native.mjs:26-48,182-187,241-253` |

**导出安全结论：** 当前活跃的全量复制/下载和供应商复制都不会因为 `pricing_view` 新增区域 quote 而自动导出它。休眠组件若未来重新接入，必须另行证明只导出实际选价；阶段一不应借修改它来改变统一导出逻辑。

## 6. 隐藏位置、原因产生与消费

### 6.1 当前隐藏非选中上游参考价的真实位置

1. `buildDisplayData` 只在 `record.upstreamPrice.selected` 时把上游 quote 放进 `modelQuotes`：`scripts/pricing-view.mjs:901-925`。
2. 非选中上游不进入 `groups`，所以 `PricingViewQuotes` 没有卡片或导航；这不是 `selectPrices` 删除报价，也不是上游原始资料被抹掉。
3. source ledger 对同一来源记 `not-displayed` 和 `user-hidden-unselected-upstream-reference`：`scripts/pricing-view.mjs:1027-1047`。
4. 独立 reconciliation 也把“非本行 selected 的上游来源”预期为同一隐藏原因：`scripts/pricing-view.mjs:1699-1719`；若实现只改生产遍历而不同步改这里，候选会被 `unexpected-display-location` 阻断：`scripts/pricing-view.mjs:1852-1871`。
5. `catalogFiles` 仍把 upstreamPrice 保留到 `cnyPrice.quotes`，所以“隐藏”准确含义是当前 `pricing_view`/页面不展示，不是从公开静态 JSON 删除内部证据：`scripts/build-unified-cny.mjs:910-924`。
6. 当前测试把“所有可见上游报价都必须 selected 且与 selection 中上游集合相等”写成严格契约：`tests/pricing-view.test.mjs:244-319`、`scripts/check-display-pricing.mjs:124-143`。阶段一需要拆分统一选价集合与区域可见集合，不能简单删掉这些断言。

### 6.2 四个原因与未知原因

**关键事实：** 普通非选中分支改的是 `record.status/reason`，不是 `record.upstreamPrice.status/reason`。因此新资格判定应读取记录上的最终原因，同时另查 `upstreamPrice.status === 'eligible'`；只读 `upstreamPrice.reason` 会丢失这些原因。证据：`scripts/build-unified-cny.mjs:772-780`。

| 原因 | 真实产生位置与条件 | 当前消费 | #134 区域资格 |
|---|---|---|---|
| `domestic-price-identity-preferred` | 无明确上游 pin，domestic pool 参与选择，当前合格行不在 pool；国内身份缺 CNY 而没有 winner 时，国外合格行也会得到此原因 | `scripts/build-unified-cny.mjs:735-780`；独立预期在 `scripts/pricing-view.mjs:1368-1374` | 允许，但只能在国外 provider 自己的页面展示其自身报价；不得填补国内行或进入统一导出。M4 正是这一路径的源码推导结果 |
| `another-price-identity-selected` | 非 native-rename、且不属于“无 pin 且被 domestic pool 排除”的其它合格未选行；明确上游 pin 选另一身份时常见 | `scripts/build-unified-cny.mjs:759-780`；独立预期同上 | 允许；同 provider/model 若自己有 winner，则仍由 winner 主展示，旧上游参考不另开主报价 |
| `explicit-official-price-selected` | 有明确官方选价时，其它合格记录被置为该原因：`scripts/build-unified-cny.mjs:719-733`；`catalogFiles` 还会给旧 `cnyPrice.quotes` 中同 provider 的未选上游补这个 reason：`scripts/build-unified-cny.mjs:912-921` | 独立预期：`scripts/pricing-view.mjs:1354-1357`；浏览器还断言技术原因不应泄露到页面：`scripts/check-unified-site.mjs:405-413` | 仅当明确选价属于另一 Provider 时允许。若官方 winner 就在本 provider/model，本行 `selectedQuoteId` 非空，仍以其为主，旧上游保持隐藏 |
| `native-rename-target-requires-explicit-official-selection` | `nativeBillingRename(...).nativeKey === modelId` 时，即使仅一个合格行也不自动成为 winner，非选合格行得到该原因 | `scripts/build-unified-cny.mjs:737-763,773-780`；独立预期：`scripts/pricing-view.mjs:1221-1233,1363-1367` | 明确禁止；不能因为有自身 billing_expr 就公开。现有回归夹具通过给其它 provider 加入公开重命名目标覆盖此原因，见 `tests/deepseek-native-rename.test.mjs:178-197` |
| 未知/新增原因 | 当前因上游 `selected === false` 而统一隐藏，没有“未知原因可展示”的入口 | 当前 ledger 默认仍为 `user-hidden-unselected-upstream-reference`；现有 reconciliation 也只认可本行 selected 的上游 | 必须默认禁止，并加未知原因负向测试；不能用 `else allow` 或只判断表达式存在 |

### 6.3 公开原因文案的额外接缝

- `PricingNotice` 当前在摘要不是 unavailable 时可能把 `p.reason` 原样附到页面：`web/src/components/pricing-notice.tsx:31-84`。新区域报价一旦出现金额，原先被空摘要掩盖的技术原因可能变得可见。
- 同一组件还有独立的状态优先级缺口：它虽已有 deferred 三语专属文案，但 `genericUnavailable` 对空摘要只排除 not-offered/deprecated/subscription，deferred 仍会优先显示通用 unavailable。见 `web/src/components/pricing-notice.tsx:4-24,37-54`。要满足 #134 的明确延期提示，应通用调整 deferred 状态优先级并加目标三语断言，而非增加 GLM 特例；#137 的独立研究也得到同一结论。
- `QuoteArticle` 对 quote.reason 用本地化说明，并在 audit disclosure 保留技术原值：`web/src/components/pricing-view.tsx:1013-1016,1045-1063`；`priceExplanation` 对未知原因使用通用三语说明：`web/src/lib/pricing-explanation.ts:242-251`。
- 因此实现应让公开提示表达“区域参考、未纳入统一价格 API”，把原隐藏原因留给 ledger/展示差异/audit，而不是在卡片、列表或详情直接泄漏白名单代码。
- `no-current-price` 当前只作为 display coverage category 产生和用于浏览器抽样，没有前端直接读取：`scripts/pricing-view.mjs:709-714`、`scripts/pricing-view-check.mjs:673-679`、`scripts/check-display-pricing.mjs:593-610`。它可以继续准确表示“没有本行统一选价”，但区域摘要必须改由 `summary.quoteId` 和实际主报价决定，不能再把该 category 等同于“没有区域价”。

## 7. 未选国外报价的自身表达式与正确读取方式

### 7.1 当前是否已经有可复用表达式

**事实：有，且不需要重新编译。**

- `adaptPrice` 对合格 USD 上游先以 factor 7 归一，再调用 `buildBillingExpr`，返回 `expr/unit`：`scripts/upstream-cny.mjs:98-120`。
- 表达式编译顺序、缓存读取/写入和输出项由统一生成器产生：`src/billing/expr.ts:121-171,179-205`。
- `upstreamRows` 在任何选择之前保存 `billing_expr: status === 'eligible' ? price.expr : undefined`：`scripts/build-unified-cny.mjs:318-330`。
- 普通未选分支只改状态/原因，不删除表达式：`scripts/build-unified-cny.mjs:772-780`。
- 未提供和 deprecated 会删除：`scripts/build-unified-cny.mjs:658-665,674-683`。
- deferred、excluded、unsupported 在创建时就没有表达式；普通 withdrawn 行可能仍保留上游表达式，所以新资格必须同时要求记录 `status === 'not-selected'`，不能只查表达式：`scripts/build-unified-cny.mjs:261-329,673-685`。
- 独立 `upstreamExpectations` 也从固定原始输入再次执行 `adaptPrice` 并得到期望表达式：`scripts/pricing-view.mjs:1089-1199`。

### 7.2 当前表达式组件实际读取什么

- `modelExpr` 只接受 `model.cost.publication_expr`，并保留其 `publication_unit`：`web/src/lib/newapi.tsx:103-126`。
- 列表行和详情都先调用这个 helper：`web/src/lib/model-rows.ts:54-67`、`web/src/components/model-detail.tsx:329-337`。
- `ExprBlock` 只接收已经形成的 `ModelExpr`，并不知道 quote、provider、selected 或 exported：`web/src/components/expr-block.tsx:17-28`。
- 所以仅将未选报价加入 `groups` 不会自动出现表达式；反之，若错误地从前端 cost 重算，又会绕开固定报价表达式契约。

### 7.3 避免借价、重拼和二次乘 7 的最小方法

**建议：**

1. 构建端在区域资格通过后，把该 `upstreamPrice` 原样克隆到 `pricing_view.groups`，只补 `sourceRecordId`，不改 `selected/syncable/billing_expr`。
2. `summaryFor` 改用“区域主展示 quote”生成摘要；有本行 winner 时该 quote 仍是 winner，无 winner 时才是白名单国外报价。
3. 前端新增纯查找 helper：`summary.quoteId` → `view.groups[].quotes[]` 中精确 quote → 读取该 quote 的 `billing_expr` 和 `unit`。不要用 modelId 查 `ratio_config.json`，不要读取另一 provider 的 `publication_expr`。
4. 将得到的表达式作为不可变字符串交给 `ExprBlock`；复制也复制同一字符串。根据 `cnyPrice.exported` 和 quote 的 selected/syncable 另给三语“区域参考表达式、未纳入统一价格 API”标记，不能从 summary.quoteId 推断发布授权。
5. `PricingViewCell` 的缓存读取/写入也改用 `summary.quoteId` 找同一 quote 的 `displayRows`，避免输入/输出来自区域报价而缓存列仍取 selectedQuoteId。
6. CNY 摘要继续使用报价已有 `cnyCost`；明细 `displayRows` 继续从该报价的 `sourcePrice/sourceCurrency` 独立生成，现有 `toCnyAmount` 只做原始 USD→CNY 一次：`scripts/pricing-view.mjs:65-83,439-524`。不要对 `cnyCost` 或表达式系数再乘 7。
7. reconciliation 应新增对展示上游 quote `billing_expr` 的逐项比较。目前 `upstreamExpectations` 已有 expected expression，但 `fields` 比较清单没有它：`scripts/pricing-view.mjs:1932-2021`。这是新公式进入公开组之前必须补的独立对账。

### 7.4 多单位摘要兼容边界

当前 `multiple-units` 和 `invalid-primary-unit` 摘要没有 `quoteId`，`PricingSummary` 类型也如此：`scripts/pricing-view.mjs:537-550`、`web/src/lib/api.ts:83-91`。本次新增区域资格只针对 `outputKind === 'model'` 的合格上游，single-token/token-tiers/fixed 都有 quoteId，因此 M4 不受影响。

**最小兼容建议：** 表达式查找在摘要无 quoteId 时，仅对已有 `selectedQuoteId` 的旧选中视图保留 winner fallback；不要为未选区域报价猜 quote。是否给多单位摘要普遍补 quoteId 是额外的 schema 清理，不是完成 M4 所必需，实施时应避免顺手扩大变更。

## 8. MiniMax-M4 与 GLM 精确样例

### 8.1 国外 M4：从源码到目标展示

| 项目 | 基线事实或推导 |
|---|---|
| 报价身份 | `minimax/MiniMax-M4`，endpoint `https://api.minimax.io/anthropic/v1`；`data/upstream/f1101735/en.json:9677-9689,10071-10081` |
| 原始价 | 输入 `0.8`、输出 `3.1`、缓存读取 `0.05`，无显式 cost.currency，国外适配器按 USD；`data/upstream/f1101735/en.json:10074-10078`；`scripts/upstream-cny.mjs:98-102` |
| CNY 基础价 | **源码推导**：输入 `0.8×7=5.6`、输出 `3.1×7=21.7`、缓存读取 `0.05×7=0.35`，均每百万 Token；`src/cny/generate.ts:38-43,73-80` |
| 自身表达式 | **源码推导**：`tier("standard", p * 5.6 + cr * 0.35 + c * 21.7)`；生成项顺序见 `src/billing/expr.ts:121-171,199-200` |
| 当前统一选价 | **源码推导**：`proposed-selection.json` 的 MiniMax 明确选价只有 M3/M3.1-Flash 等，不含 M4：`data/cny/proposed-selection.json:99-110`；国内记录存在使 domestic pool 优先，国内无合格 CNY，故国外行不进入统一 ratio：`scripts/build-unified-cny.mjs:735-780` |
| 当前报价状态 | **源码推导**：记录为 `not-selected/domestic-price-identity-preferred`；上游报价自身仍为 eligible，`selected=false`、`syncable=false`，自身 billing_expr 保留 |
| 阶段一目标 | 国外页面主摘要显示自己的 CNY 价和公式，`selectedQuoteId=null`、`exported=false`，不进入 `selection.json` 或 `ratio_config.json`；公式复制标为区域参考 |

### 8.2 国内 M4：不能用上游数字冒充原始 CNY

- 国内身份是 `minimax-cn/MiniMax-M4`，endpoint `https://api.minimax.cn/anthropic/v1`，provider 标为 CNY：`data/upstream/f1101735/en.json:10282-10295`。
- 其上游 cost 数值为 `input=0.7491/output=2.9963/cache_read=0.0449`，但该 cost 没有自己的 `currency: CNY` 或 `currency_options.CNY`：`data/upstream/f1101735/en.json:10682-10689`。
- 国内适配器在缺少这些原始 CNY 证据时直接返回 `missing-original-CNY`：`scripts/upstream-cny.mjs:88-102`。
- 上游归一层的通用缺省币种/quoteId 不能反证原币合格；还应检查 `originalCurrencyEligible`：`scripts/build-unified-cny.mjs:254-289`。
- 因此阶段一国内页面仍应无区域金额、无可用表达式、无统一导出。国内官方原始 CNY `5/20/0.3` 及统一公式属于 #134 明确推迟的阶段二，本研究没有补录。

### 8.3 GLM 精确延期是区域展示的前置阻断

- 基线存在 `zai/glm-5.3-flashx-legal`，endpoint `https://api.z.ai/api/paas/v4`：`data/upstream/f1101735/en.json:25464-25476,26237-26248`。
- 国外上游 cost 为 `input=0.37/output=1.25/cache_read=0.075/cache_write=0`：`data/upstream/f1101735/en.json:26240-26245`。表达式生成器明确保留显式零价项，因为省略和零价不等价：`src/billing/expr.ts:9-12,131-147`。
- 国内 `zhipuai` 同名行也存在，endpoint 是 `https://open.bigmodel.cn/api/paas/v4`，provider 为 CNY：`data/upstream/f1101735/en.json:26773-26786`；其 cost 见 `data/upstream/f1101735/en.json:27554-27565`。
- 所以若只增加区域展示而不先落 #134 的精确延期，国外 GLM 可能带着 `cc * 0` 成为新公开参考公式，这是明确禁止的。
- `deferredModels` 当前没有 `zai` 该项目；现有列表结构见 `data/cny/unified-policy.json:120-151`。延期后 `upstreamRows` 会置 `status=deferred/reason=approved-deferred-model`，不生成 CNY cost/表达式：`scripts/build-unified-cny.mjs:223-276,323-330`。
- 新区域资格条件中的记录状态和上游 eligible 会再次阻止它公开；页面应显示三语延期提示，不能显示免费、零价或区域公式。当前 `PricingNotice` 会把空摘要的 deferred 覆盖成通用 unavailable，因此还需第 6.3 节所述的通用状态优先级修正，而不是 GLM 专用文案分支。

**证据接线的技术事实：** 现有 `upstreamTariffEvidence` 可用 `matchOnly: true` 只匹配精确 provider/model，并对目标 provider 强制 endpoint 一致；其它 provider 的同名行会跳过该证据。该结构仍强制要求 `conditions` 为对象并返回其克隆：`scripts/upstream-tariff-evidence.mjs:1-27`；现有 matchOnly 实例见 `data/cny/unified-policy.json:999-1012`。因此复用时应使用空 `conditions: {}` 保存 URL/hash/date 证据，同时负向断言没有新增收费条件或展示文案；不要把 Limited-time Free 写进 conditions，也不要为它新增 GLM 专用选择器。

## 9. 状态阻断链与最小负向测试矩阵

| 状态/情形 | 当前真实阻断链 | 新区域规则应得到什么 | 最小负向证明 |
|---|---|---|---|
| 国内缺原始 CNY | `adaptPrice` 返回 `missing/missing-original-CNY`；domestic pool 无合格项时不会自动选国外；`scripts/upstream-cny.mjs:88-102`、`scripts/build-unified-cny.mjs:735-780` | 国内行无区域价格、无表达式、无导出；国外行能否展示只影响国外自己的页面 | 以 `minimax-cn/MiniMax-M4` 精确断言 summary unavailable、groups 无上游主报价、selectedQuoteId null、exported false、无 ratio key；沿用缺价独立样本绑定测试 `tests/display-pricing-upstream.test.mjs:77-142` |
| 手工官方价目不完整 | `generateCny` 检查来源、身份、币种、required 字段和可编译性；选中不完整报价会 throw；`src/cny/generate.ts:132-205`、`scripts/build-unified-cny.mjs:548-568` | 不伪造国内区域价/公式，不自动回退统一选价；未选官方 quote 不因 ready 外观获得表达式 | 扩展现有 `tests/unified-cny.test.mjs:787-814`：除无统一 key 外，断言国内 view 无可用区域公式；国外独立展示不得被解释为 domestic fallback |
| 运营延期 | `deferredModels/deferredEvidence` 在上游归一阶段置 deferred，CNY/表达式不生成；`scripts/build-unified-cny.mjs:223-276` | 不允许区域主展示，不显示零价/免费替代；公开 notice 必须显示 deferred 专属三语文案 | 以 GLM 精确身份断言 deferred、无 billing_expr、pricing_view 无该上游公式、无统一 key；现有延期连续性测试可复用 `tests/unified-cny.test.mjs:816-885`。浏览器另按目标 `[data-price-status="deferred"]` 断言三语延期文案，而非通用 unavailable；现有通用提示断言位置见 `scripts/check-display-pricing.mjs:1002-1054` |
| 正式撤价 | lifecycle 校验有序证据，selectPrices 对所有同名身份停止选择；`scripts/build-unified-cny.mjs:126-200,673-685` | 即使普通 withdrawn 的上游表达式仍在，也因记录非 not-selected 而禁止公开为区域当前价 | 在现有 withdrawal 测试 `tests/unified-cny.test.mjs:414-453,585-667` 增加 view/ledger 无区域展示断言，区分 withdrawn 与 deprecated |
| 未提供 | service scope 拒绝显式选价，所有记录置 not-offered 并删上游表达式，目录保留状态 | `groups=[]`，无报价卡、无区域表达式、无导出 | 现有站点断言无 Official tariffs：`scripts/check-unified-site.mjs:512-520`；增加区域表达式不存在断言 |
| deprecated | lifecycle reason `model-deprecated` 映射 deprecated，删 cost/表达式，catalogFiles 特判 | `groups=[]`，隐藏当前价，保留独立废弃状态 | 现有测试 `tests/pricing-view.test.mjs:1509-1568,1627-1633` 加无区域表达式断言 |
| 原生不支持/不可表达 | `adaptPrice` 对非法/未知字段、缺 output、编译 warning 返回 unsupported；nativeCapabilityExclusions 还阻止官方或 pin 选择 | 不公开可用表达式；可以保留独立资料状态，但不能伪造公式 | 沿用 `tests/unified-cny.test.mjs:107-144,669-765` 和 `tests/pricing-view.test.mjs:872-937` 的 unsupported 样本，断言未进入区域组且没有复制公式 |
| 原生重命名目标待明确选择 | reserved target 不自动成为 winner，原因固定为 native-rename... | 白名单明确拒绝，即使 eligible 且有表达式也不能公开 | 扩展 `tests/deepseek-native-rename.test.mjs:178-197`：目标行无区域组/公式且统一键集合不变；最好再有一个国外 provider 夹具，避免 domestic 条件掩盖原因本身的阻断 |
| 同 provider 有官方当前选价 | 官方 winner 通过 `put` 成为本行 selectedQuote；旧上游 selected=false | 官方 winner 主展示，旧上游仍隐藏 | 保留 morph 现有负向样例：`tests/pricing-view.test.mjs:253-280`；另测另一 Provider 的明确选价才可按白名单放行 |
| 未知/新增原因 | 当前默认全隐藏；新代码若改成白名单必须默认 deny | 无区域主展示，ledger 保持 not-displayed | 用合成 `not-selected + eligible + domestic=false + future-unknown-reason` 证明生产遍历不显示；再篡改可见视图证明 reconciliation 报 `unexpected-display-location` 或等价明确失败 |
| 未来生效价 | pending 状态独立；若被选中会在当前 asOf 前构建失败：`scripts/build-unified-cny.mjs:462-505,548-553` | 不把未来价变成当前区域表达式 | 沿用 `tests/unified-cny.test.mjs:456-480` 与 `tests/pricing-view.test.mjs:1605-1626`，断言无区域公式 |

## 10. 现有展示覆盖/差异能力与缺口

### 10.1 现有能力

- `display-coverage.json` 对每个候选 catalog model 有一行，并检查 coverage 与 display 的身份、状态、原因、selectedQuoteId：`scripts/pricing-view.mjs:1498-1531`。
- 它检查三语 view 完全一致、group/quote 集合一致、quote 有来源身份：`scripts/pricing-view.mjs:1533-1637`。
- 它从原始官方记录和固定上游重新推导状态、summary、categories，而不是只比较两个输出：`scripts/pricing-view.mjs:1640-1808`。
- source ledger 对每条应展示来源要求恰好一个位置，对不应展示来源拒绝任何位置：`scripts/pricing-view.mjs:1811-1884`。
- 对实际展示 quote，当前逐项核对 sourcePrice/sourceCurrency/sourceUnit/conditions/status/reason/originalCurrencyEligible/nativeKey/quoteIdentity/groupIdentity/selected/syncable/outputKind/cnyPrice/evidence/display rows 等：`scripts/pricing-view.mjs:1886-2095`。
- 不一致时比较项带 expected/actual；一致时只保留 hash：`scripts/pricing-view.mjs:1062-1078`。
- 浏览器检查会按真实 JSON 比较可见 quote、每行原价/CNY/单位/条件、三语和三宽度，并实际使用复制/下载：`scripts/check-display-pricing.mjs:185-425`、`scripts/check-unified-site.mjs:260-305,596-642,660-720`。

### 10.2 与 #134 全量展示语义差异的差距

| 现有产物 | 不能承担新验收的原因 |
|---|---|
| `price-diff.json` | 键集合只取旧/新统一 ratio 的并集：`scripts/build-unified-cny.mjs:963-985`。未导出的国外 M4 永远不在键集合；展示资格、summary、group、ledger 变化不会触发记录 |
| `price-diff` before/after | 虽有 quoteId/providerId/billing_expr/sourcePrice/sourceCurrency/sourceUnit/conditions/cnyPrice，但没有完整 Endpoint、exported、原隐藏原因、新区域资格、summary 身份：`scripts/build-unified-cny.mjs:1033-1066` |
| `display-coverage.json` | 是当前候选快照及 source→display reconciliation，不包含 previous candidate 的视图；model 行也没有完整 summary/quote 内容 |
| source ledger comparisons | 非展示来源的 comparisons 为空；一致项只有 hash，不能单独还原全量前后字段；当前比较清单也没有 billing_expr 和 exported |
| 浏览器报告 | 证明页面行为，不是相对前驱的全量语义差异；只覆盖样本，不列出所有新增/移除/变化的区域报价 |
| 当前 workflow 上传 | 只上传 manifest、price-diff 和 browser evidence，没有展示语义差异：`./.github/workflows/naoshengyun-cny-review.yml:56-65` |

### 10.3 独立 reconciliation 与差异的接缝

**建议新增 `display-price-diff.json`（名称可等价，但必须独立于计费 price-diff）：**

1. 每个新增、移除或字段变化的精确 provider/model/quote 都带完整 before/after：Provider、Model、Quote、Endpoint、sourceCurrency/sourcePrice、cnyPrice、sourceUnit/conditions、自身 billing_expr、summary.quoteId、selectedQuoteId、selected/syncable/exported、旧 ledger 隐藏原因、新区域资格。
2. 前驱必须是经过 manifest 和文件哈希验证的真实 candidate。当前 `readPrevious` 只读取 policy/coverage/selection/official-selection/config：`scripts/build-unified-cny.mjs:79-97`；还需验证并读取前驱 `display-coverage.json` 与 `api/all.json`，因为前驱完整 pricing_view 只在 catalog 中。
3. 当前侧应在 `reconcileDisplayCoverage` 通过后再生成差异，输入为当前已重命名的 catalogs、coverage 和 reconciled display coverage。这样差异不会成为绕过 reconciliation 的第二展示来源。
4. 新文件加入统一 `files` 后会自动进入 manifest 哈希：`scripts/build-unified-cny.mjs:1196-1221`；`build-visual-site` 会把所有固定文件写入版本目录：`scripts/build-visual-site.mjs:129-150`。
5. PR workflow 必须实际上传该文件，供 agent 审核；只生成而不交接不满足 #134。
6. 计费 `price-diff.json` 仍需独立证明零新增、零实际改价、零替换、零撤价；不能用“展示差异很多”掩盖计费变化，也不能用“计费零变化”省略展示审核。
7. 不预设新增展示数量。当前基线会触发多少条、哪些含零价/限时免费/条件缺失，必须由真实固定候选的该差异产物得出。

## 11. 建议的最小实现接缝

以下是建议，不是已完成改动。

### 11.1 展示资格与主摘要：`scripts/pricing-view.mjs`

- 在 `buildDisplayData` 内增加纯区域资格判断，输入是当前精确 record、本行 selectedQuote 和全局 selected 身份，不修改 record 或 selected。
- 同时检查：国外、记录 not-selected、上游 eligible、精确 provider/model/endpoint/quoteId、同 provider/model 无 winner、原币/价格/单位/CNY/条件可完整展示、自身表达式存在、现行政策无阻断、原因白名单。
- `explicit-official-price-selected` 额外检查全局明确官方 winner 的 provider 与当前 record provider 不同；native rename 与未知原因直接 false。
- 通过后才把上游 quote 加入 `modelQuotes`；`selectedQuoteId` 仍由原 selectedQuote 产生，`summaryFor` 改收“区域主展示 quote”。
- source ledger 对新增展示 quote 写真实 location；其余未选上游仍保留 `user-hidden-unselected-upstream-reference` 或各自业务状态原因。
- 保留 `categories` 中 no-current-price 的统一选价含义；不要让该 category 覆盖实际区域 summary。

### 11.2 独立对账：`scripts/pricing-view.mjs` 与 `scripts/pricing-view-check.mjs`

- 保留 `selectedByModel` 专责统一选价；另推区域主展示身份，不能为复用代码而把二者合并。
- `expectedModelDisposition` 继续独立重推记录状态和原因：`scripts/pricing-view.mjs:1328-1375`。
- 在原始 `upstreamExpectations` 与 disposition 之上独立重推白名单资格；生产 buildDisplayData 的遍历结果不能作为自己的 expected。
- summary 的 expected 改用区域主展示 quote；selectedQuoteId 的 expected 仍用统一 selected quote。
- expectedSources 对合格国外上游返回可展示，否则仍返回隐藏原因；实际位置不符时沿用现有失败通道。
- 比较字段补展示报价自身 billing_expr；对上游可由独立 `adaptPrice` 得到 expected。对官方 selected quote，至少再与 coverage 中同一 quote 的表达式做 artifact 一致性检查，不能因本次只研究上游就漏掉已选报价的读取变化。
- `pricing-view-check.mjs` 的 expectedPricingSummary/Categories 同步支持“统一 selected 与区域 display 分离”，但 no-current-price 仍看统一 selected：`scripts/pricing-view-check.mjs:573-646,673-774`。

### 11.3 前端：`web/src`

- `lib/api.ts`：给展示报价类型补 `billing_expr?: string` 和表达式所需 unit 类型；保持三个 quote 身份字段原义。
- `lib/newapi.tsx`：新增从 `PricingView` 的 summary.quoteId 精确找展示 quote 的 helper；原 `modelExpr`/`providerRatioConfig` 保留给统一 publication 路径，不让区域表达式进入它们。
- `lib/model-rows.ts`、`components/model-detail.tsx`：有 pricing_view 时从主展示 quote 取表达式；旧无 pricing_view 目录仍走原 publication fallback。
- `components/pricing-view.tsx`：缓存单元格改用 summary.quoteId；报价组/摘要保持同一身份。
- `components/expr-block.tsx`：增加三语区域参考与未纳入统一 API 的标记；复制内容仍是 quote 自身公式。
- `components/pricing-notice.tsx`：避免新增区域金额后把白名单技术 reason 原样泄漏到公开页面；exported 仍只表示统一 API。另修通用 deferred 状态优先级，让空摘要仍显示已有三语延期文案，而非通用 unavailable；不能加 GLM 特例。
- `components/sibling-endpoints.tsx` 无需单独取数逻辑，但因复用 summary/cell，必须纳入浏览器回归。
- 不改 `publication-settings.tsx` 的固定全量复制/下载，不改 `providerRatioConfig`，不把区域参考公式放进正式 ratio 文件。

### 11.4 构建与差异交接

- `scripts/build-unified-cny.mjs` 只新增前驱展示文件验证、展示差异生成和文件登记；不改 `selectPrices`、`catalogFiles`、publicSelected/ratio 导出。
- 可用独立纯模块生成展示差异，避免继续膨胀计费差异函数；输入必须是已验证前驱和已 reconciliation 的当前产物。
- `.github/workflows/naoshengyun-cny-review.yml` 上传展示差异；现有 manifest、price-diff、浏览器证据仍分别保留。
- 不需要改 `src/billing/ratio-config.ts`、`src/billing/expr.ts` 或历史 `scripts/upstream-cny.mjs:adaptCatalog`。

### 11.5 GLM 政策与证据

- 只对 `zai/glm-5.3-flashx-legal` 增加 `deferredModels.zai` 精确项；可用 `upstreamTariffEvidence` 的 `matchOnly: true`、精确 endpoint 和 source URL/date/hash 绑定批准证据，并以空 `conditions: {}` 避免产生收费条件或展示文案。不给国内 `zhipuai` 或其它 Z.AI 模型加规则。
- 不删除上游原始字段，不把上游零值改写成长效收费，不增加限时免费的金额、收费条件、公式项或展示文案。
- 区域资格与统一导出都必须无该公式；通用 `PricingNotice` 应显示 deferred 专属三语提示，解除延期仍需完整价目、持续核价和审核。

## 12. 最小测试增补清单

不运行这些测试是本次“不得构建候选”的边界；以下是实施时的最小位置。

| 文件 | 最小增补/调整 |
|---|---|
| `tests/pricing-view.test.mjs` | 将 `user display scope...`（244-319）拆成“统一选中的上游仍完整”和“白名单国外区域报价可见”；保留 morph 同 provider 官方 winner 的旧上游隐藏。新增 M4 三语 view 的 summary.quoteId、groups、ledger、CNY/原价、自身 billing_expr、selected=false/syncable=false/selectedQuoteId=null。扩展 `unselected upstream meters...`（872-937）：unsupported/同 provider winner 仍隐藏，省略 M4 group、篡改 M4 自身表达式/CNY/单位/条件均被 reconciliation 拒绝。扩展 summary 测试（939-995）和只读测试（1636-1671），证明区域展示变化不改 selection/ratio 字节。加入未知原因和多个白名单原因的合成夹具 |
| `tests/unified-cny.test.mjs` | 在统一覆盖测试（43-162）或独立精确样例中断言国外/国内 M4 coverage 状态、表达式有无、exported、selectedQuoteId 和 ratio/selection 不含 M4。为 GLM 加精确 deferred、endpoint、证据、无 `cc * 0`、不影响 zhipuai/其它 Z.AI 的断言。保留现有 ambiguous、withdrawal、连续性、五个 Qwen pin、国内不完整和 unsupported 负向测试，不为新展示放宽统一选价 |
| `tests/display-pricing-upstream.test.mjs` | 保留 `selectedUpstreamDisplayEntries` 对统一 selected 集合的严格测试（48-75）。为新的区域展示 helper 加独立 fixtures：合格国外允许；wrong provider/model/sourceRecordId、缺失自身表达式、domestic、非 not-selected、非 eligible、native rename、未知原因均拒绝；显式官方选价同 provider 拒绝、不同 provider 才允许。缺原始 CNY 绑定测试（77-142）继续独立使用 coverage |
| `scripts/check-display-pricing.mjs` | `compareVisibleQuotes`（185-425）增加 summary.quoteId 对可见主 quote 的绑定，不再只用 selectedQuoteId。新增 M4 精确 browser case：卡片/表格/详情、输入/缓存读取/输出、源价/CNY、endpoint/source、公式与复制、区域参考/未导出三语提示、上下文 1,000,000、release/new badge；国内 M4 无金额/公式；GLM 无零价/公式，且按目标 `[data-price-status="deferred"]` 验证三语专属延期提示不被通用 unavailable 覆盖。结尾统一 selected 上游检查（1854-1871）应改为分别核对 selected 集合和区域集合 |
| `scripts/check-unified-site.mjs` | 保留逐 locale 的 exported→publication/canonical ratio 不变断言（190-230）。新增 M4 不进入 canonical ratio、供应商复制、全量复制/下载的负向断言；表达式复制等于自身 quote billing_expr而非任何同名 publication/ratio。利用现有 1366/375/320 和 en/zh/ja 循环（260-275,660-720），不要只测桌面英文。保留详情无技术 reason 泄漏断言（405-413） |
| `tests/deepseek-native-rename.test.mjs` | 在 native target 冲突测试（178-197）增加 pricing_view/source ledger 不公开目标行公式，统一 ratio 键集合不变；补国外 target 夹具以隔离原因白名单 |
| `tests/pricing-view.test.mjs` 的 previous-candidate 路径或统一 previous 测试 | 为展示差异增加前后候选：新增 M4、保持隐藏、表达式篡改、条件/单位/CNY/endpoint 变化、撤销展示均产生完整字段；缺前驱 display/catalog 或哈希不符必须失败。无需新建测试文件 |
| `tests/pages-release.test.mjs` / 发布包检查 | 若新文件进入固定 manifest，验证保留、读回和篡改检测覆盖它；不需要改真实发布流程或访问公网 |
| 历史适配器测试 | `tests/upstream-cny.test.mjs` 继续锁定历史 adaptCatalog 行为，不为阶段一改写历史契约 |

浏览器断言还应遵守现有要求：缺价样本从独立 coverage 选真实身份；只有真实集合为空才用明确标记的受控夹具；目标译文必须绑定目标 provider/model，而不能由页面其它区域代替通过。对应实现见 `scripts/check-display-pricing.mjs:56-143,1002-1057`。

## 13. 冲突、待复核与不得自行改规则之处

### 13.1 已有批准能够覆盖的事项

- 2026-11-24 “公开页面不展示非选中上游参考价”的旧规则见 `docs/requirements/CNY-SOURCE-REGISTRY.md:132-135` 和 `docs/requirements/CNY-PRICE-DISPLAY.md:52-62`。#134 已明确在阶段一窄化这条展示规则，并要求 ADR 0011 与文档同步；因此实现该白名单不是自行推翻旧决定。
- ADR 0005 的“国内缺源保留缺口、每个原生键一个完整价目”等统一选价规则不变：`docs/adr/0005-unified-official-cny-candidate.md:7-13`。区域独立展示不能改写成国内 fallback。
- ADR 0009 要求报价表达与协议用量兼容分离：`docs/adr/0009-separate-quotation-and-usage-compatibility.md:7-15`。本研究没有因国际 M4 适配器另案而否定报价，也没有把区域参考公式当成真实计费验收。

### 13.2 主代理/实施者必须复核的弱点

1. **新增展示全集尚未由固定候选产生。** 本研究只精确推导 M4 和 GLM 风险，没有预猜总数，也没有审核其它将被白名单新显示的零价、促销、限时免费或条件不完整记录。必须以真实展示差异逐项复审。
2. **GLM 证据结构已有可复用入口，但空条件是必要约束。** `upstreamTariffEvidence` 支持 `matchOnly` 与精确 endpoint/source 校验，但仍强制 `conditions` 对象；实施须使用空对象并验证没有新增收费条件或展示文案，不能把 Limited-time Free 写进条件。持续现场核价与固定响应 parser 回归仍是不同证据，见 #137 的独立边界。
3. **表达式独立对账目前有缺口。** expected upstream 有 billing_expr，但实际比较清单没有；新增公开表达式前必须补齐。官方 selected 表达式的原始输入独立重算/跨 artifact 核对也应明确覆盖，而不是只验证页面“有公式”。
4. **多单位摘要没有 quoteId。** 采用仅限已有 selectedQuoteId 的兼容 fallback，或单独审议 schema 清理；不能为未选区域报价猜测身份。
5. **记录原因与上游原因不是同一处。** 白名单读 `record.reason`，报价资格读 `record.upstreamPrice.status`；实施者若只检查其中一个会误放行或误伤。
6. **普通 withdrawn 与 deprecated 的上游字段处理不同。** 不可只凭 billing_expr 是否仍存在决定公开展示。
7. **前端公开 reason 与 deferred 优先级都需修正。** 必须检查列表、卡片和详情，避免技术白名单原因泄漏；原始原因应留在审计/差异。空摘要的 deferred 还必须绕过通用 unavailable 分支，显示已有三语延期文案。
8. **休眠聚合导出不是当前 App 入口。** 不应为阶段一顺手改统一导出；但若未来重新启用 `newapi-settings.tsx`，必须重新验证不会把区域 cost/表达式当成正式导出。
9. **前驱展示视图需要额外验证读取。** 只用当前 `readPrevious` 的六个文件不足以生成完整展示差异；缺前驱 `api/all.json`/`display-coverage.json` 时不能用空集合静默代替。
10. **main 冲突已按事实基线处理，但不等于实施/PR授权。** 本研究分支仅承载本文，不创建 PR；后续实施仍应按 #134 指定 `fix/regional-quote-display` 和既定 bot/review/merge 过程另开工作。

若实现发现必须改变统一选价、五个 Qwen pin、原生键、国内缺源规则、GLM 延期范围或正式导出语义，就超出 #134，需要新的明确决定；不能由本研究自行批准。

## 14. 证据索引

以下索引均相对仓库根目录，指向上述实际基线。

| 主题 | 一手位置 |
|---|---|
| 统一输入、前驱验证 | `scripts/build-unified-cny.mjs:36-97` |
| 生命周期与撤价 | `scripts/build-unified-cny.mjs:126-204` |
| 上游归一和表达式 | `scripts/upstream-cny.mjs:46-120`；`src/billing/expr.ts:121-205`；`src/cny/generate.ts:38-43,73-80` |
| 上游记录生成 | `scripts/build-unified-cny.mjs:215-343` |
| 官方诊断与 quote 生成 | `src/cny/generate.ts:123-218,256-340`；`scripts/build-unified-cny.mjs:420-603` |
| 统一选价和四个原因 | `scripts/build-unified-cny.mjs:654-795` |
| 连续性保护 | `scripts/build-unified-cny.mjs:798-847` |
| 三语 catalog、cnyPrice、publication_expr | `scripts/build-unified-cny.mjs:850-947` |
| 计费 price-diff | `scripts/build-unified-cny.mjs:950-1071` |
| 候选调用顺序、ratio、manifest | `scripts/build-unified-cny.mjs:1074-1222` |
| 主摘要与报价组 | `scripts/pricing-view.mjs:526-682` |
| 当前上游隐藏与 ledger | `scripts/pricing-view.mjs:845-1060` |
| 独立上游/官方预期 | `scripts/pricing-view.mjs:1081-1375` |
| reconciliation 身份、summary、位置、字段 | `scripts/pricing-view.mjs:1398-2144` |
| 独立显示 expected helpers | `scripts/pricing-view-check.mjs:352-511,573-774` |
| 原生重命名 | `scripts/native-billing-identity.mjs:13-38,48-88,90-173` |
| 前端 API 类型与加载 | `web/src/lib/api.ts:28-54,70-186,223-312` |
| 前端摘要和缓存列 | `web/src/components/pricing-view.tsx:33-126` |
| 报价卡、来源、状态、audit | `web/src/components/pricing-view.tsx:850-1076,1079-1263` |
| 表达式读取和供应商复制 | `web/src/lib/newapi.tsx:103-144` |
| 表达式块与复制 | `web/src/components/expr-block.tsx:17-59` |
| 表格、卡片、详情、其他端点 | `web/src/components/pricing-table.tsx:173-186,303-450`；`web/src/components/model-cards.tsx:52-167`；`web/src/components/model-detail.tsx:312-337,415-429,599-623`；`web/src/components/sibling-endpoints.tsx:35-77,121-182` |
| 当前全量复制/下载 | `web/src/components/publication-settings.tsx:132-186`；`web/src/App.tsx:9,175-205,390-396,529-539` |
| 固定站点装配 | `scripts/build-visual-site.mjs:13-29,110-170` |
| 当前 reviewed workflow | `.github/workflows/naoshengyun-cny-review.yml:19-65` |
| reviewed build 前驱/base | `scripts/build-reviewed-cny.mjs:7-62` |
| 页面通用检查 | `scripts/check-unified-site.mjs:163-230,260-305,596-720` |
| 展示浏览器检查 | `scripts/check-display-pricing.mjs:56-143,185-425,582-680,682-712,1002-1057,1854-1871` |
| 关键现有测试 | `tests/pricing-view.test.mjs:107-181,244-319,390-706,872-995,1509-1705`；`tests/unified-cny.test.mjs:43-162,414-480,565-885,887-945`；`tests/display-pricing-upstream.test.mjs:48-142`；`tests/deepseek-native-rename.test.mjs:86-197` |
| 当前固定上游身份 | `data/cny/unified-policy.json:1-26,120-230,1500-1508`；`data/upstream/f1101735/source.json:1-22` |
| M4 原始记录 | `data/upstream/f1101735/en.json:9677-9689,10071-10115,10282-10295,10682-10726` |
| GLM 原始记录 | `data/upstream/f1101735/en.json:25464-25476,26237-26279,26773-26786,27554-27589` |
| 业务术语与展示边界 | `GLOSSARY.md:9-38,45-68`；`docs/requirements/CNY-PRICE-DISPLAY.md:5-25,27-38,52-70` |
| GLM 延期证据匹配 | `scripts/upstream-tariff-evidence.mjs:1-27`；`data/cny/unified-policy.json:999-1012` |
| 前端公开状态与 deferred 优先级 | `web/src/components/pricing-notice.tsx:4-84`；`scripts/check-display-pricing.mjs:1002-1054` |
| main/default 基线 | `docs/ci/CNY-CI-ACTIVATION.md:17-24` |
| 目录验收入口与无单模型 JSON | `docs/agents/model-onboarding.md:122-139,141-174` |
