# 新增模型维护与验收手册

本文是国外、国内模型进入脑生云目录和 CNY 价格源的操作入口。价格政策与业务范围仍以 [CNY 来源登记](../requirements/CNY-SOURCE-REGISTRY.md) 为准；页面语义见 [报价展示契约](../requirements/CNY-PRICE-DISPLAY.md)。本文不授权实例写入、实际计费或可售上线。

## 先分清两条输入

新增模型必须分别验收，不能用其中一条代替另一条：

| 输入 | 主要内容 | 常规来源 |
| --- | --- | --- |
| 模型元数据 | 显示名称、模型 ID、发布日期、上下文、最大输出、模态、能力和三语描述 | `basellm/llm-metadata` 固定上游快照 |
| 官方报价 | 供应商、地域端点、精确模型 ID、原币原价、收费单位、条件、当前选价和 New API 表达式 | 国外通常使用已审上游报价；国内使用自有官方价目 |

目录中存在模型，不等于报价合格；报价已选中，也不等于元数据完整。不要直接编辑 `dist/` 或公网生成文件来补字段。

## GLM-5.4 复盘

2026-12-03 的 PR #128 已加入智谱官方未打折原价、明确选价、核价适配器、固定响应和三语价格摘要，但当时固定的上游 `e9e32eaa` 尚未包含 `zhipuai/glm-5.4`。价格因此能够生成，名称、发布日期、上下文和模态却没有完整的上游来源。

随后通过上游同步 PR #130 固定 `3aa634e2`，才补齐 `GLM-5.4`、`release_date`、1M 上下文、128K 最大输出和多模态字段。2026-12-04 又直接用 Playwright 验收公网页面，确认名称、“新”角标、日期排序、上下文、价格和移动端显示。

本次固化三条规则：

1. **元数据门禁先于报价完成。** 只加 `official-catalog.json` 不能替代上游目录检查；`modelReleaseDates` 也只能补日期，不能补齐名称、上下文和模态。
2. **通用 CI 与目标模型验收都要做。** 全套测试通过，只能证明已有断言通过，不能证明新模型的名称和字段已出现在实际页面。
3. **合并、部署和发布完成是三个不同状态。** 最终必须有 Pages 公网读回、`cny-pages/verified`，以及针对新模型的真实浏览器验收。
4. **每个拟计费的新增模型都要通过 New API 专检。** 先列出本次目标供应商、模型、端点和原生计费键，再查选价、公式和导出。若只遍历已经导出的键，漏掉整个模型也会通过。仅元数据、仅参考价和待核价的条目必须单独列明，不能作为计费已完成验收。

## 所有模型的共同入口

### 1. 固定精确身份和业务范围

先记录报价供应商、地域/端点、精确模型 ID 和原生计费模型名。同名模型在不同供应商、地区、服务档或缓存模式下是不同报价身份，不能凭短名相互套价。

同时检查 `unified-policy.json` 中的未提供、已废弃、延期、订阅和撤价规则。官方有价格不代表脑生云已经提供该模型。

### 2. 先确认上游元数据

上游同步每天北京时间 09:17 运行；发现上游已经新增而本地未收录时，手动触发同一入口：

```sh
gh workflow run naoshengyun-upstream-sync.yml \
  --repo naoshengyun/llm-metadata --ref naoshengyun
gh run list --repo naoshengyun/llm-metadata \
  --workflow naoshengyun-upstream-sync.yml --limit 5
```

- `unchanged`：当前固定上游没有变化。若上游页面已有模型而这里仍是 `unchanged`，先核对 basellm 的实际提交和固定文件，不要转去手改价格产物。
- `candidate-ready`：检查运行产物和候选 PR，确认新的 `data/upstream/<sha>/` 与 `unified-policy.json` 指针属于同一个上游提交。
- 如果 basellm 本身也没有该模型，先补上游元数据并等待同步。确属自有目录新增时，必须单独审核元数据来源，不能接受构建器用模型 ID 代替名称、其余字段为空的结果。

在候选分支上逐语言检查目标模型：

```sh
provider=<provider-id>
model=<model-id>
upstream="$(jq -er .upstreamDirectory data/cny/unified-policy.json)"
for locale in en zh ja; do
  jq -e --arg p "$provider" --arg m "$model" \
    '.[$p].models[$m] | {id, name, release_date, limit, modalities, description}' \
    "$upstream/$locale.json"
done
```

至少核对显示名称、ID、发布日期、`limit.context`、`limit.output`、输入/输出模态和三语描述。新模型缺发布日期时不会显示“新”角标，也不能可靠地按发布日期排前。

### 上游暂缺的 Google 和 OpenAI 图片模型

构建时只为 `data/naoshengyun/model-additions.json` 的 `v2Images` 中逐项登记的直连 ID 补元数据。构建读取 `data/naoshengyun/models-dev-v2/` 下的固定快照，不在线拉取，也不导入 v2 价格。上游已有同供应商、同 ID 的记录时，保留该语言的上游记录。上游收录后，先核对三语字段再移除对应补录项。

更新时按登记的 URL 保存供应商 JSON 和官方模型文档原文，分别以 gzip 存入上述目录和 `tests/fixtures/image-models/`。用解压后的原文计算 SHA-256，更新核对日期、摘要和翻译，并在 `tests/models-dev-v2-images.test.mjs` 核对 ID、模态、限制和报价状态。GPT Image 2.6 的 v2 上限为 0，官方模型页未列出具体上限，页面省略该字段。新增报价仍须独立审核。

## 国外模型：上游同步与报价审核

国外模型的常规路径是 **basellm 上游目录及原始报价 → 上游候选 PR → agent 审核 → 合并发布**。

1. 运行上游同步，审核其 App/bot PR，不为普通国外新增另行手抄一份价格。
2. 在 PR 的 `price-diff.json` 和覆盖清单中确认目标报价确为 `eligible`、`selected`、`syncable`，金额、单位、模态和收费条件完整。
3. 原始 USD 只在统一构建中按批准系数 **乘 7 一次**得到 CNY 基础价；不得对已经换算的成品再次乘 7，也不得把分组倍率混入官方原价。
4. 只有一个合格上游报价时才可自动选中。多个合格身份产生歧义时，先核实身份，再用 `unified-policy.json` 的 `upstreamSelection` 固定选择；不要把上游报价 ID 写进只用于自有官方报价的 `proposed-selection.json`。
5. 缺价、来源币种不明、收费条件不完整或上游报价不可信时，不猜金额、不用零补齐。查看 `cny-price-review-state/price-review.json` 的待核观察；需要自有官方报价时，走下方“国内及自有官方价目”的证据、适配器和明确选价流程。
6. 每日官方核价仍会复核已注册适配器的已选国外报价。语义变价由 App/bot 开 PR，来源链接或响应哈希单独变化不等于金额变化。

## 国内及自有官方价目：先元数据，后官方报价

国内模型也使用同一上游同步获得名称、日期、上下文、模态和三语目录，不是只维护一份 CNY 价格 JSON。

若本次上游尚未包含模型，先审核并合并元数据同步 PR，再以最新业务分支作为报价 PR 基线。若元数据已经存在，可以直接进行以下报价步骤。

### 1. 取得官方证据

- 打开厂商官方价格页，记录精确模型 ID、未打折原价、币种、计费单位、模态、服务档、阶梯、TTL 和其他适用条件。
- 促销价只作参考；未来价记录带时区的生效时间，并经单独审核选择。
- 保存实际响应字节，计算 SHA-256；`checkedAt` 填实际核对日 `YYYY-MM-DD`，不能写未来日期。

### 2. 维护结构化价目和明确选价

- 在 `data/cny/official-catalog.json` 添加完整记录，保留既有字段结构和报价身份。
- 在 `data/cny/proposed-selection.json` 为新增自有官方报价添加明确选择。
- 原始 CNY 保持原值；自有官方 USD 报价同样只在统一构建中归一一次。
- 限时免费的缓存存储/写入不记录金额、收费条件或展示文案，也不进入公式。适配器仍需识别免费字样；以后开始收费时应核价失败并重新审核。

### 3. 注册持续核价与三语摘要

- 在对应 `scripts/official-sources/` 适配器注册目标，使每日核价覆盖新型号。
- 添加固定官方响应，以及正常、 malformed、开始收费、缺字段等异常测试。
- 在 `web/src/lib/pricing-description.ts` 为每个新 description 添加经过审核的英文、简体中文和日文摘要。

新增型号的首次接入仍需人工或 agent 核实官方身份并注册适配器；之后的每日读取、差异比较和候选 PR 是自动化的，不能把“每日自动核价”误解为“新型号无需审核即可自动定价”。

## 本地验证：固定候选、导出和目标字段

在仓库根目录执行：

```sh
npm ci --ignore-scripts
npm --prefix web ci --ignore-scripts
npm run test:cny
work="$(mktemp -d)"
node scripts/build-reviewed-cny.mjs "$work"
```

需要对真实官方来源做现场核价时，使用同一个候选和不存在的输出目录：

```sh
npm run cny:official:check -- "$work/candidate" "$work/official-check"
```

逐项检查：

- `coverage.json`：目标 provider/model 身份、状态和原因正确；应进入同步的报价确为选中且可同步。
- `price-diff.json`：区分真正新增、金额/条件变化、仅来源链接变化和删除，没有无关价格变化。
- 申请展示未选的本侧官价时，按 [ADR 0011](../adr/0011-separate-regional-display-and-unified-selection.md) 在 `regionalDisplayPolicy.officialPrimaries` 逐项指定。核对端点、价目、收费条件和原始证据。双模式验证显式公式可复制，隐式仅折叠展示官价、条件和来源。另查正式配置未混入展示价。
- `display-price-diff.json`：相对已验证前驱逐项核对新增、移除或变化的区域展示报价（含 `summary.quoteId`、区域表达式及未纳入 API 提示），发现未批准的限时免费、零价冲突、字段遗漏或促销折后价须立即阻断审核，不得自行扩大延期或静默删字段。
- `api/newapi/ratio_config.json`：目标原生计费键的表达式与已选原价、单位和条件一致；未选区域报价不得进入正式导出。
- 三语 `all.json` 与 `index.json`：名称、发布日期、上下文、最大输出、模态、描述、价格和 `publication_expr` 完整且一致。

可用 `jq` 直接查看目标，而不是只检查全局统计：

```sh
jq -e --arg p "$provider" --arg m "$model" \
  '.[$p].models[$m] | {id, name, release_date, limit, modalities, cost, cnyPrice}' \
  "$work/site/api/all.json"
jq -e --arg m "$model" '.data.billing_expr[$m]' \
  "$work/site/api/newapi/ratio_config.json"
```

第二条的键是实际原生计费模型名；存在已审核别名时使用映射后的键。

### New API 公式验收

对每个目标核对以下三层证据。

1. 在同一候选的 `coverage.json` 核对供应商、完整 ID、端点、服务档、币种及单位。正式报价必须唯一选中且可同步。核对 `selection.json`、三语主报价、`cost.publication_expr`、`cnyPrice.expr` 和 New API 的 `billing_mode`、`billing_expr`。按目标键实际读取并复制页面公式，与导出逐字符比对。缺少整条记录、空公式、串用其它报价或只存在参考价均未通过。
2. `CNY reviewed build` 使用固定版 New API rc.50 编译全部导出，保存 `native-expressions.json`。本地补录项必须有正式选价。每个 `v2Images` 型号还需在 `scripts/newapi-image-acceptance.mjs` 明确计量变量和混合用量算例，并从本次候选对应的 `official-catalog.json` 独立读取唯一的官方美元原价。逐项以单个 Token 验证费率，用混合用量验证扣费及分组倍率。预期值依据官方原价独立计算，禁止从待验公式生成。变价时同步复核算例和展示明细。GPT Image 2.6 的五项单价必须与费用明细一致，三语列表须分别标明文本和图片缓存价格。缓存适用范围变化或 Nano Banana 3 输入模态拆价时，暂停自动采价并复核。新增其他计费模型也要按类型补全对应的原生算例。
3. 用临时隔离实例验证 HTTP 拉取、预览、写入和读回。按目标验收时传入完整原生键，报告的 `scope` 为 `targeted`。不传键会校验全量并执行任务插件检查。两种结果分别记录，不能用专项通过覆盖全量失败。均不使用生产实例或供应商请求。

本地复现时，`NEW_API_REPO` 指向包含固定提交 `f2aa91232ed3e5878a614762ace6736a2b74257f` 的 New API 仓库。实例检查使用脚本锁定的 Docker 镜像。

```sh
node scripts/check-native-expressions.mjs --new-api "$NEW_API_REPO" \
  --candidate "$work/candidate" > "$work/native-expressions.json"
node scripts/check-unified-native.mjs "$work/site" "$work/native-images" \
  gemini-nano-banana-3 gpt-image-2.6-flare gpt-image-2.6-sunburst
```

Google 文本和思考输出使用 `c`，图片输出使用 `img_o`。输入视频与普通输入同价，搜索工具费独立。GPT Image 2.6 仅验收直连 Images API 标准位图生成和编辑，图片输出使用总输出 `c`，预览图只计一次。缓存命中需有可分辨的文本与图片用量，不能推定命中比例。公式不覆盖 SVG 编写模型、Responses 或 Batch。验证真实请求时另查协议是否正确提供这些用量，详见 [ADR 0009](../adr/0009-separate-quotation-and-usage-compatibility.md)。

## 浏览器验证：通用回归加目标模型专检

### 候选站点的通用回归

`CNY reviewed build` 已运行 `check-unified-site.mjs`，覆盖 1366、375、320 宽度、三语、复制下载和固定 JSON。需要本地复现时，在本机 Chrome 可用的情况下执行：

```sh
npm --prefix "$work/browser-driver" install \
  --ignore-scripts --no-audit --no-fund playwright@1.56.1
node scripts/check-unified-site.mjs \
  "$work/site" \
  "$work/browser-driver/node_modules/playwright/index.mjs" \
  "$work/browser-evidence"
```

### 每个新增模型都必须做的专检

用 Playwright 新开无缓存浏览器上下文，打开候选或公网详情：

```text
https://naoshengyun.github.io/llm-metadata/#p=<provider-id>&m=<model-id>
```

同时打开供应商列表 `#p=<provider-id>` 和一个同供应商、同类型已有模型，核对：

- 卡片、详情标题和浏览器标题使用上游显示名称，不把模型 ID 误当名称。
- 发布日期正确；`release_date` 距当前不超过 30 天时显示“新”角标。
- 默认按发布日期倒序排列；若目标是该供应商最新模型，应位于第一张卡片。
- 列表上下文/最大输出与详情精确值一致。详情有递增动画，移动端还要先滚动到可见区域，等待动画结束后再读最终值。
- 输入、输出、缓存和其他费用的币种、单位、条件与公式一致；缺价不能显示成免费。
- 输入/输出模态、能力、详情卡、三语摘要、模型 ID 复制和导出正确。
- 桌面与移动端无横向溢出，浏览器无目标资源 404 或未捕获异常。

页面读取的是 `all.json`、`providers.json` 和 `index.json` 等目录文件。当前 Pages 不生成 `api/models/<provider>/<model>.json` 单模型文件，该 URL 的 404 不能单独证明页面取数失败。

## PR、合并和公网发布

1. 手工维护分支使用 `add/<model>-official-price`；上游和每日核价候选沿用各自自动分支。
2. 上游同步和每日核价候选由各自的 App/bot 发起 PR；手工维护的改动可由 User 或 agent 发起。文档改动也走 PR，不直接推业务分支。
3. agent 审核实际来源、目标元数据、固定候选、价格差异和浏览器证据，确认 `CNY reviewed build` 成功。当前规则不强制人类批准数量，但 agent 审核和必需检查不能省略。
4. 使用 **merge commit** 由 User 合并，不使用 squash，不直接推送 `naoshengyun`。
5. 合并后 Pages 只部署一次。确认 Actions 成功、公网 `current.json` 指向本次源码/release，并存在绑定同一源码和 run/attempt 的 `cny-pages/verified`。
6. 最后按上节对**公网**目标模型做一次 Playwright 专检。部署 API 成功、PR 已合并或静态 HTML 中没有模型名，都不能代替这一步。

正常发布目标为合并后 5 分钟内；10 分钟仍未完成应记为“发布未确认/超时”并按发布手册处理，不能跳过校验。详见 [每日上游同步](../ci/CNY-UPSTREAM-SYNC.md)、[官方核价](../requirements/CNY-OFFICIAL-CHECK.md) 和 [审核后发布](../ci/CNY-REVIEWED-PAGES.md)。

## 完成汇报模板

汇报时至少列出：

- 上游提交及 `data/upstream/<sha>/`，目标 provider/model；
- 官方来源、实际核对日、响应 SHA-256、未打折原价和当前选价；
- 本地测试、固定候选、价格差异、逐模型 New API 键与公式、分项和混合算例、隔离读回范围与未通过项；
- PR 编号、审核结果、`CNY reviewed build`、合并提交；
- Pages run、`current.json` 和 `cny-pages/verified`；
- 目标模型桌面/移动端浏览器结果及截图；
- 明确写出“仅价格源发布完成”，除非另有实例写入与真实计费证据。
