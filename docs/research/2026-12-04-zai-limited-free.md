# Z.AI 国际付费模型零值与限时免费

> 2026-12-04 更新。第二轮补证与当前结论见文末。下方第一轮记录保留当时的核验范围。

## 研究基线与边界

核对日 2026-12-04；业务 HEAD `4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717`，已验证发布 `f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052`，上游 `f110173507b86c44978de304f15158f4f8cb6669`。实际下载 [Pages 发布包](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15827064283)，ZIP SHA-256 `2ad3e3fd9a4c1b04413bd8b438bfb0f44ab4c0f47e70b7c0fd1c200b955fc0f2`；逐文件校验 site manifest 1029/1029、candidate manifest 120/120；candidate manifest SHA-256 `69e5ab81af1fc07f5b5841f255abb4df0ac803ff360b3f4d82569d2ba6927f6c`，site manifest `7ea02efee8f39d268abd24e0c5088b9d8566d5c25bcea3806d1aeffb4c4cf2f8`。另读回 [verified-release.json](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15828811718)，source/release/site hash 一致、run 47310505213 attempt 1、required/read 均 290，commit status success。公网 current.json 直接访问在当前执行环境失败，故使用这一已验证历史固定包，不声称重新现场验收。厂商现行网页来自 2026-12-04 第一方文档文本读回；不能取得 HTTP 原始响应字节时明确记为未归档、未重算 SHA-256（不能把网页文本摘要当原始响应）。

本票只研究，不修改生产代码、报价政策、正式选价、实例；研究建议不是 User 新决策。固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[display coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[all.json](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)、[selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)、[ratio config](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。

## 实际 13 条阻断

固定候选均为 `not-selected` + `regional-display-blocked:unverified-zero-charge`，端点 https://api.z.ai/api/paas/v4，sourcePrice.cache_write=0。独立读取 [2026-12-04 官方归档](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/zai-2026-12-04.gz)（Git blob SHA 856d86e87d5b8ba460532ec818b7721cc1c7c500，政策登记解压 SHA-256 47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f）和 [当前官方价目](https://docs.z.ai/guides/overview/pricing.md)。以下为 USD/百万 token，p/cr/c： 

| 目标 | p | cr | c | 官网存储项 |
|---|---:|---:|---:|---|
| glm-4.5-air | .2 | .03 | 1.1 | Limited-time Free |
| glm-4.5v | .6 | .11 | 1.8 | 同上 |
| glm-4.6v | .3 | .05 | .9 | 同上 |
| glm-4.7 | .6 | .11 | 2.2 | 同上 |
| glm-4.7-flashx | .07 | .01 | .4 | 同上 |
| glm-5 | 1 | .2 | 3.2 | 同上 |
| glm-5.1 | 1.4 | .26 | 4.4 | 同上 |
| glm-5.2 | 1.4 | .26 | 4.4 | 同上 |
| glm-5.3 | 1.4 | .26 | 4.4 | 同上 |
| glm-5.3-flash | .15 | .03 | .5 | 同上 |
| glm-5.3-flashx | .37 | .075 | 1.25 | 同上 |
| glm-5.4 | 1.4 | .26 | 4.4 | 同上 |
| glm-5v-turbo | 未核实 | 未核实 | 未核实 | 当前及 12-04 归档价表无精确行；固定上游 1.2/.24/4 非官方现场证明 |

12 条现行公开行和归档一致。官方列名是 Cached Input Storage，不等同于每百万缓存写入 token 的零价；12 条有条件可按 12-03 已批准规则形成不含限时免费金额/收费条件/公式项的正式区域价目，但必须核实计量语义（省略 cc 与 cc*0 在 New API 中并不天然等价），保留原始 upstreamReportedCost，不能直接删除数据。GLM Legal 仍 deferred；glm-4.5 deprecated；glm-4.5-flash/4.6/5-turbo not-offered；两条全 Free 保持原核实策略，不扩大。当前适配器 [zai-international.mjs](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/zai-international.mjs#L14-L109) 对 Limited-time Free 主动 throw，且注册列表缺 glm-5.4，不能用现有核价报告的 failed 认定官网无三项金额。若补齐经核实收费形状，需考虑 [check-official-cny 原始记录形状连续性](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L273-L300) 的已核价收费项不能静默丢弃约束，且不扩大 R3/不改统一国内选价。

## 待核

open：取得当前原始响应字节/哈希、Z.AI 自身缓存计量说明，独立确认 glm-5v-turbo 当前精确官方行或保留缺价；验证现有 adapter 的目标与收费项变更审核接缝。12 条可补证是研究方向，不是批准批量放行。

## 第二轮核验 · 2026-12-04

**13 条阻断中，12 条已有完整的普通输入、命中和输出原价，可按限免规则准备单独的正式核价记录。另 1 条 `glm-5v-turbo` 仍缺可核实的当期国际原价。** 这次补到了精确型号页，但页内没有价格。13 条现有上游记录继续接受 R3 检查，未改变任何展示、选价或导出。

沿用上文业务提交 `4b7687d8` 和[固定发布清单](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/manifest.json) `f800b9ff…be052`。本轮重新核对清单内相关文件的 SHA-256。在[展示清单](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)筛选 `sourceRecords` 中 `providerId=zai`、`sourceType=upstream`、`notDisplayedReason=regional-display-blocked:unverified-zero-charge` 的记录，再按完整 ID 联结 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[英文目录](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)和 [selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)。筛选得到 13 条，不能用模型级的 `explicit-official-price-selected` 代替这次筛选。

### 精确型号、原价与核价结果

Z5 确认按量端点 `https://api.z.ai/api/paas/v4`。以下身份为 `upstream:zai:<完整 ID>:USD`，排除 Coding Plan、国内同名价和另计的工具费。文末来源 Z1 第 7 行定币种，各分表按百万 Token 计。金额顺序均为**普通输入 / 命中 / 输出**，CNY 列只按原价乘 7 一次，供核对。Z1 的 12 个精确行均将存储（Cached Input Storage）标为 Limited-time Free。表中行号按此次 Markdown 原文从 1 起算。

| ID | Z1 行 | USD | CNY | 固定核价 |
|---|---:|---|---|---|
| `glm-4.5-air` | 68 | 0.20 / 0.03 / 1.10 | 1.40 / 0.21 / 7.70 | 限免分支失败 |
| `glm-4.5v` | 83 | 0.60 / 0.11 / 1.80 | 4.20 / 0.77 / 12.60 | 限免分支失败 |
| `glm-4.6v` | 80 | 0.30 / 0.05 / 0.90 | 2.10 / 0.35 / 6.30 | 限免分支失败 |
| `glm-4.7` | 32 | 0.60 / 0.11 / 2.20 | 4.20 / 0.77 / 15.40 | 限免分支失败 |
| `glm-4.7-flashx` | 65 | 0.07 / 0.01 / 0.40 | 0.49 / 0.07 / 2.80 | 限免分支失败 |
| `glm-5` | 31 | 1 / 0.20 / 3.20 | 7 / 1.40 / 22.40 | 限免分支失败 |
| `glm-5.1` | 30 | 1.40 / 0.26 / 4.40 | 9.80 / 1.82 / 30.80 | 限免分支失败 |
| `glm-5.2` | 29 | 1.40 / 0.26 / 4.40 | 9.80 / 1.82 / 30.80 | 限免分支失败 |
| `glm-5.3` | 18 | 1.40 / 0.26 / 4.40 | 9.80 / 1.82 / 30.80 | 限免分支失败 |
| `glm-5.3-flash` | 19 | 0.15 / 0.03 / 0.50 | 1.05 / 0.21 / 3.50 | 限免分支失败 |
| `glm-5.3-flashx` | 20 | 0.37 / 0.075 / 1.25 | 2.59 / 0.525 / 8.75 | 限免分支失败 |
| `glm-5.4` | 17 | 1.40 / 0.26 / 4.40 | 9.80 / 1.82 / 30.80 | 未注册 |
| `glm-5v-turbo` | 无 | 待核 | 不据此换算 | 精确行缺失 |

12 行的 36 个金额均与[固定上游](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/upstream/f1101735/en.json#L25464-L26345)相符。Z9 的价卡也给 `glm-5.4`、`glm-5.3-flash`、`glm-5.2`、`glm-4.6v` 相同费率和限免存储。Z10 仍显示 `glm-5.3-flash` 的历史五折活动，标明截至 2026-09-09 24 时（UTC+8），取与 Z1 一致的标准原价。

13 条 `upstreamReportedCost` 和 `sourcePrice` 都有 `cache_write=0`，原上游表达式均含 `cc * 0`。三语国际摘要均为 `unavailable`、`selectedQuoteId=null`、`exported=false`。逐键比对确认正式配置取国内 `cn-zhipu-<完整 ID>-standard`，与国内 `cost.publication_expr` 逐字相符。

### 命中、写入与存储

- Z4 说明服务端自动识别缓存，首次请求建立缓存，过期后重新计算。计费示例把总输入 2,000 拆成命中 1,200 和普通 800，另计输出 500。Z3 把 `usage.prompt_tokens_details.cached_tokens` 明确为命中数量。**因此在公开 Chat 口径下，普通输入取总输入减命中，首次建立缓存的新内容仍按普通输入处理。** 命中费率取逐型号价表。指南的通用示例比例和 FAQ 的概算都不能覆盖 Z1。
- Z1 的 `Cached Input Storage` 指存储，Z9 也单列存储。它没有给出独立写入单价。Z3 的用量结构列出总输入、命中、输出，未列独立写入量或存储时长。Z4 没有规定可据以定价的固定 TTL、续存单价或限免截止日。现有公开证据足以支持三项计价，不能据此认定所有协议都不会上报写入量，或声明写入永久为零。
- 据[已批准的限免规则](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/docs/requirements/CNY-SOURCE-REGISTRY.md#L209-L231)，保留官网字样用于核价和原始上游零值用于审计。若新建经审核的三项价目，限免项不写金额、收费条件、公式或页面文案。价表缺列、语义变化、转为收费时均需停止自动接受，重新审核。独立存储若开始计费，届时还须核实单位与用量来源。

### 离线验证省略写入项的影响

在固定 New API `f2aa9123`（Go 1.26.10）直接运行[表达式变量识别](https://github.com/QuantumNous/new-api/blob/f2aa91232ed3e5878a614762ace6736a2b74257f/pkg/billingexpr/compile.go#L257-L271)与[结算参数构造](https://github.com/QuantumNous/new-api/blob/f2aa91232ed3e5878a614762ace6736a2b74257f/service/tiered_settle.go#L96-L135)。以 `glm-5.4` 为例，复算时对固定国际表达式和仅省略 `cc * 0` 的对照分别调用 `billingexpr.UsedVars`，用得到的变量表调用 `service.BuildTieredTokenParams(&usage, false, vars)`，再以 `billingexpr.RunExpr` 的结果除以百万。取 Z4 第 298–311 行的示例，`PromptTokens=1200`、`PromptTokensDetails.CachedTokens=800`、`CompletionTokens=300`，其余量默认零。第二行人为加一个短写字段，用于检测语义差异。

| 传给结算的 CacheWriteTokens | 含零项时的普通输入 / CNY | 省略时的普通输入 / CNY |
|---|---:|---:|
| 0（文档示例） | 400 / 0.014616 | 400 / 0.014616 |
| 100（合成对照） | 300 / 0.013636 | 400 / 0.014616 |

实测 `cc * 0` 仍使 `UsedVars["cc"]` 为真，会把对应写入量从普通输入扣掉。对照差额为 0.00098 CNY。只要具体通路可能送入非零写入量，就需单独检查计量语义。算例没有发起模型请求，不能证明线上收到该字段，不能批量改写既有公式。

### glm-5v-turbo 的证据边界

Z7 返回 200，第 347–351 行将精确 ID 绑定到国际 Chat 路径，并链接缓存能力说明。该页无美元价表。Z1 的普通及折叠价表、Z2 HTML、Z6 文档合集、Z9–Z11 官方动态价卡与 FAQ 均未找到该型号的当期精确报价。官网 Pricing 页脚也指向该型号介绍。Z6 未收录这个仍可直达的页面，故无搜索命中不能推断停用。

[固定上游的 1.20 / 0.24 / 4](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/upstream/f1101735/en.json#L26335-L26346)继续只供审计，不能借用 `glm-5-turbo`、国内价格或套餐补齐。**仍缺同端点、同 ID 的有效 USD 原价、存储状态及适用条件，或厂商明确的下线公告。** 在出现这类新证据前保留国际缺口，不推定免费、退役或撤价。

### 适配器回放与后续判断

1. Z1 与[固定响应](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/zai-2026-12-04.gz)解压正文逐字节相同。把任一正文以字节传给[现有适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/zai-international.mjs#L14-L109)的 `adapter.parse({body})`，19 个注册目标的结果一致。应读取最新、文本、折叠文本和折叠视觉四表，忽略大小写后按完整 ID 匹配。Z1 有 12 个目标价格行，其中 11 个已注册，能读出金额后因限免且缺写入价主动返回错误。`glm-5.4` 在最新表第一行，注册表遗漏。`glm-5v-turbo` 在四表命中数为 0。
2. 固定源码以 TypeScript 5.9.2 编译至 `.cache/cny-build` 后调用 [checkOfficialPrices](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L545-L604)。`baseline` 取发布包固定版本目录的 manifest、coverage、selection、policy 四个原始 JSON，`adapters` 只传 `zai-international`，`attemptedAt` 取开始下载时间，`getResponse` 仅回放 Z1 的 `body`、`url`、`status` 和 `obtainedAt`。按上表 13 个 ID 过滤结果，得到 12 个 `failed`（11 个限免、1 个缺行）和 1 个 `not-registered`，均未选中、没有变价候选。这是局部回放。
3. 单独的合成对照仅替换内存中 `glm-5.3` 的解析结果，保持身份、单位，传入三项官价、相同三项 `required` 与空条件。固定[收费项连续性检查](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L273-L285)实报 `Previously reviewed applicable charge missing: cache_write`。单改解析器返回值仍会失败。[提案筛选](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/prepare-official-cny.mjs#L132-L144)也会跳过未选且无现有自有记录的变动。
4. 研究建议逐条审核这 12 个精确身份的独立三项官价，并与上游原值分开保存。补注册 5.4，保留限免、收费、缺列、重复行和缺行测试。若获准采用独立自有区域报价，需明确其证据、持续核价、主展示和表达式归属。若采用原上游记录的规范化路径，需逐条证明收费形状变更并保留原值，不能绕过连续性或 [R3](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/pricing-view.mjs#L946-L970)。具体方案留给 [#142](https://github.com/naoshengyun/llm-metadata/issues/142)。
5. [两条全 Free 的精确范围](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L1566-L1613)仍为 `glm-4.6v-flash`、`glm-4.7-flash`，回放均为 `unchanged`。`glm-4.5-flash` 虽列全免费，仍属未提供。保留 [Legal 的精确延期](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L1015-L1025)、其他服务范围限制和全部国内统一选价。本次只研究公开证据。

### 原始响应

均为 2026-12-04 公开 GET 返回的 HTTP 200，链接即最终地址。使用 `Accept-Encoding: identity`，直接对保存的正文计算 SHA-256。UTC 为完成读取时间，截至秒。Z8 的初始 HTML 未列出动态价卡。复查时打开官网 Pricing 和 API 产品页（Z12），在公开页面请求中找 `operation/query`。Z9–Z11 需先解外层 JSON，再解析各条 `data[].content` 字符串。Z9 取 1163、1164，排除订阅 1166，Z10 取 1165，Z11 取 1167。未使用账户或余额接口。

| 原始响应与定位 | UTC | 字节 | SHA-256 |
|---|---|---:|---|
| [Z1 开发者完整价表 Markdown](https://docs.z.ai/guides/overview/pricing.md) | 11:04:44 | 3,075 | `47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f` |
| [Z2 同价表 HTML](https://docs.z.ai/guides/overview/pricing) | 11:04:46 | 152,907 | `d3f69f57c0d8c50a8d225b52ea6f1019d01ddb854dccfb2a2a7201c32606c420` |
| [Z3 Chat Completion，第 520–538 行](https://docs.z.ai/api-reference/llm/chat-completion.md) | 11:05:10 | 35,678 | `e7d934a503b38665232690a42a292e35ceda1f30c49eac87f22b3255ab439deb` |
| [Z4 缓存指南，第 9–16、298–311、424–480 行](https://docs.z.ai/guides/capabilities/cache.md) | 11:05:10 | 16,874 | `f8a6ec50993c2767e2e07f52566613050a096094757a11e4beab3e5952620b31` |
| [Z5 国际端点说明，第 16–23 行](https://docs.z.ai/api-reference/introduction.md) | 11:05:12 | 8,170 | `03db41204202ffecddaf41ae017e9c3865e6e6759c7e39e1c8d2e089a4581c89` |
| [Z6 公开文档合集，按完整 ID 检索](https://docs.z.ai/llms-full.txt) | 11:05:13 | 609,142 | `837c1d5784a8e68c8a524f38461db58ae8cba98cea543998ca6abc7691a5d8a9` |
| [Z7 GLM-5V-Turbo 型号页，第 49、347–351 行](https://docs.z.ai/guides/vlm/glm-5v-turbo.md) | 11:05:50 | 29,058 | `525bd4b527358b11a6f4d1d2c7b217381cb87e4b28ab909fb89a7c76be78f2aa` |
| [Z8 官网 Pricing 页面](https://z.ai/pricing) | 11:05:52 | 180,581 | `1590d9a11739288910c9ec99eba6add52502e49f6bc0c75b4f82c6a45301408f` |
| [Z9 Pricing 公开价卡数据](https://api.z.ai/api/biz/operation/query?ids=1163,1164,1166) | 11:07:40 | 5,476 | `592418d78bafcde71bb6156487603e45668dd11bdef552a4a1e34b51d46282d2` |
| [Z10 Pricing 公开 FAQ 数据](https://api.z.ai/api/biz/operation/query?ids=1165) | 11:07:40 | 5,877 | `619c1391bb4761a7fb4d61e63bcb72b673e4756a536bc63075b54ddcd6cc928e` |
| [Z11 官网 API 产品页公开型号卡数据](https://api.z.ai/api/biz/operation/query?ids=1167) | 11:08:46 | 2,255 | `f8ad8856e00b32a7c5bb40ba4984fbf8da5025c070ecd4b74c080b92d3c5b917` |
| [Z12 官网 API 产品页](https://z.ai/model-api) | 11:05:55 | 171,891 | `97eeaf73850254e6166ed8a3d6d778632ec3b0f39e25b2e21db2a6850f1df633` |
| [N1 固定 New API 计量源码](https://raw.githubusercontent.com/QuantumNous/new-api/f2aa91232ed3e5878a614762ace6736a2b74257f/service/tiered_settle.go) | 11:06:40 | 9,267 | `d971643c61f74645a774f0e680606dadd7f678ddb7d3e237a498690045ed175a` |
| [N2 固定 New API 编译源码](https://raw.githubusercontent.com/QuantumNous/new-api/f2aa91232ed3e5878a614762ace6736a2b74257f/pkg/billingexpr/compile.go) | 11:08:21 | 10,516 | `b769ddc3aa185f23a607f97cbeec3de43e144d37c4ff591e8ac2ef31ac3d7461` |
