# Moonshot 国际 K3 系列 5m/1h 收费证据

> 2026-12-04 更新。第二轮补证与当前结论见文末。下方第一轮记录保留当时的核验范围。

## 研究基线与边界

核对日 2026-12-04；业务 HEAD `4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717`，已验证发布 `f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052`，上游 `f110173507b86c44978de304f15158f4f8cb6669`。实际下载 [Pages 发布包](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15827064283)，ZIP SHA-256 `2ad3e3fd9a4c1b04413bd8b438bfb0f44ab4c0f47e70b7c0fd1c200b955fc0f2`；逐文件校验 site manifest 1029/1029、candidate manifest 120/120；candidate manifest SHA-256 `69e5ab81af1fc07f5b5841f255abb4df0ac803ff360b3f4d82569d2ba6927f6c`，site manifest `7ea02efee8f39d268abd24e0c5088b9d8566d5c25bcea3806d1aeffb4c4cf2f8`。另读回 [verified-release.json](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15828811718)，source/release/site hash 一致、run 47310505213 attempt 1、required/read 均 290，commit status success。公网 current.json 直接访问在当前执行环境失败，故使用这一已验证历史固定包，不声称重新现场验收。厂商现行网页来自 2026-12-04 第一方文档文本读回；不能取得 HTTP 原始响应字节时明确记为未归档、未重算 SHA-256（不能把网页文本摘要当原始响应）。

本票只研究，不修改生产代码、报价政策、正式选价、实例；研究建议不是 User 新决策。固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[display coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[all.json](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)、[selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)、[ratio config](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。

## 固定候选与官方证据

端点 https://api.moonshot.ai/v1。3 个模型均 not-selected、source eligible、无 tariffEvidence/conditions、原始 sourcePrice 缺 cache_write_1h、R3 `regional-display-blocked:unverified-derived-billing-term`；已有国内统一选价。实际解压仓库 [2026-11-18 HTML 固定响应](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/kimi-global-2026-11-18.gz)（Git blob SHA 6a5d85be7f77f2a5fb120fed4ecf6e5d5855b8ac），从嵌入 DocTable 精确三行读取 USD/百万 token：

| ID | p | c | cr | cc5m | cc1h | 固定上游缺项 |
|---|---:|---:|---:|---:|---:|---|
| kimi-k3 | 3 | 15 | .3 | 3 | 6 | cc1h |
| kimi-k3.1-pro | 2 | 10 | .2 | 2 | 4 | cc1h |
| kimi-k3.1-pro-highspeed | 4 | 20 | .2 | 4 | 8 | cc1h |

[当前官方价格页](https://platform.kimi.ai/docs/pricing/chat) 证实 K3 5m 默认、百万 token、标准在线/批处理分离；网页提取表格为空（Markdown 同样空），不能声称现场完整五项逐条核实。[当前缓存指南 Markdown](https://platform.kimi.ai/docs/guide/context-caching.md) 的 K3 示例证实 3/.3/3/6；[HTML 缓存指南](https://platform.kimi.ai/docs/guide/context-caching) K3.1 Pro 示例证实 2/.2/2/4，默认 5m、可选 1h、命中续期，首次写入锁定 TTL、命中不重复写入，旧输入价中包含写入计量，不能重复算。两种当前渲染版本示例不同，记录差异而不是拼同一响应；高速档完整现价还缺当前 raw DocTable。

若历史五项重新核实，研究预期 CNY 系数按 p/cr/cc/cc1h/c 顺序：K3 21/2.1/21/42/105；Pro 14/1.4/14/28/70；HighSpeed 28/1.4/28/56/140。固定候选公式已经有这些系数，但缺精确源价格行/条件，不能解除 R3。

[现有 kimi-global.mjs](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/kimi-global.mjs#L18-L125) 已注册 6 条，K3 group 解析 5 项、TTL/默认/命中不重复写入及 balance USD 端点，能复用，不重建。建议补齐官方 evidence 的完整源价及条件后，通过独立区域价目机制或明确上游规范化证据接缝展示；保留统一国内选择。不得用 TTL 或倍率存在代替具体费用，不改协议计量结论。

## 未完成证据

本票保持 open：本机获取当前 HTML 原始响应（现有 mintlifyTables 可提取）、balance 原始响应及缓存指南，逐项复核三型号/高速档，计算 SHA-256 并归档，实际复跑现有 adapter；未调用真实供应商模型。

## 第二轮核验 · 2026-12-04

**三款国际标准在线模型的 15 项原价已逐格核实，含 Highspeed。** 本节补齐上文列出的现场证据。固定核价程序把三条都报为 `changed`，新增的是独立 1 小时写入费率和计费条件。原有四项金额全部相符，重新编译的三条表达式与固定包中的国际表达式逐字相同。三款仍由国内报价占用正式计费键。

沿用上文业务提交 `4b7687d8` 和[固定发布清单](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/manifest.json) `f800b9ff…be052`。本轮重新核对发布清单内相关文件的 SHA-256。以下只涉及 `moonshotai`、`https://api.moonshot.ai/v1`、`upstream:moonshotai:<完整 ID>:USD`。未访问余额、模型或账户接口。

### 国际原价与 Highspeed

按文末来源 1 的 K3 表精确匹配模型 ID，来源 2 的接口文档确认国际端点和 USD。金额均按百万 Token 计，税另计。每格为 **USD 原价 / CNY 基础价**，后者仅乘 7 一次。来源 4 另列 K3 和 Pro 的异步 Batch 条件，本表只取标准在线价。

| ID | 普通输入 | 输出 | 命中 | 写入 5 分钟 | 写入 1 小时 |
|---|---:|---:|---:|---:|---:|
| `kimi-k3` | 3 / 21 | 15 / 105 | 0.30 / 2.10 | 3 / 21 | 6 / 42 |
| `kimi-k3.1-pro` | 2 / 14 | 10 / 70 | 0.20 / 1.40 | 2 / 14 | 4 / 28 |
| `kimi-k3.1-pro-highspeed` | 4 / 28 | 20 / 140 | 0.20 / 1.40 | 4 / 28 | 8 / 56 |

缓存指南（来源 3）的 FAQ 仅点名 K3 和 Pro。Chat 契约（来源 5）明列三款都支持写入，国际价表为 Highspeed 单列两档。官方介绍页（来源 6）也印证两档及命中价，但该页自注价格核对日为 10 月 24 日，现价以本次读回的标准在线价表为准。Highspeed 命中仍为 0.20，不能套 Pro 的一成比例或整单翻倍。

### 缓存条件与计量边界

- 据来源 1、3、5，相同组织内按前缀隐式缓存，默认 300 秒，可选 3,600 秒，两档独立。首次写入锁定时长，命中按原时长免费续期，新增部分沿用锁定时长。改档须待原条目完全过期后重写。未命中且不足整块、无法写入的部分走普通输入。文档未给出可作为价格门槛的统一块长。
- 同一个输入 Token 只计普通输入、命中、短写或长写之一。命中不重收写入，写入不叠加普通输入。输出含推理和回答。Chat 与 Responses 的普通输入量等于总输入减命中和总写入。Chat 流式须启用 `stream_options.include_usage` 读取末块，不能仅靠请求 TTL 推定实际档位。来源 3 第 178–183 行列出 `Msh-Usage-Cache-Write-Tokens-5m` 和 `Msh-Usage-Cache-Write-Tokens-1h`。来源 8 还描述服务实际采用的 `prompt_cache_options`。来源 7 的 Messages 已将读写排除在 `input_tokens` 外，`usage.cache_creation` 提供两档明细。
- 用[固定 New API 结算映射](https://github.com/QuantumNous/new-api/blob/f2aa91232ed3e5878a614762ace6736a2b74257f/service/tiered_settle.go#L32-L50)做了离线算例。以 Highspeed 国际公式、总输入 1,200、命中 800、写入 100、输出 300 为例。只送普通 Chat 的写入总数时，`cc=100,cc1h=0`，基础价为 0.05432 CNY。按同一用量送入 Anthropic 语义并明确 100 为长写时，`cc=0,cc1h=100`，为 0.05712 CNY。复算可对两份 `dto.Usage` 分别调用 `billingexpr.UsedVars`、`service.BuildTieredTokenParams` 和 `billingexpr.RunExpr` 后除以百万。前者用非 Claude 语义，填总输入与写入合计。后者传 Claude 语义，普通输入填 300，`UsageSemantic` 填 `anthropic`，`ClaudeCacheCreation1hTokens` 填 100。此差异说明协议须传递实际档位，未实测任何线路或账单。

### 固定适配器与区域展示

1. 来源 1 的 HTML 含 Mintlify manifest。按[静态表读取器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-source-helpers/mintlify-tables.mjs#L53-L81)取 `page.mdx.mdxSource.compiledSource` 中 `k3-series-models` 下唯一的 `DocTable`，检查列标题、提示和三行。来源 4 的 Markdown 表体仍为空。将来源 1 原字节作为 `body`，来源 2 作为 `supplemental.get('currency').body`，运行[既有解析器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/kimi-global.mjs#L52-L143)。6 个注册目标均成功，三条 K3 都有五项和续期、双 TTL、默认 300 秒、命中不另收写入。首次锁定、按块写入和输入互斥仍需附来源 3、5 的证据。
2. 解压同提交的[历史价格响应](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/kimi-global-2026-11-18.gz)和[历史币种文档](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/kimi-balance-2026-11-18.gz)重跑，解析对象完全相同。旧价格 HTML 原文哈希为 `2f5ce7fe84d1c7c3273cc68e2807939b79bc4cf41316c0cff6a5ecc027a5f73a`，与来源 1 不同。旧币种文档与来源 2 逐字节一致。
3. 在固定源码用 TypeScript 5.9.2 编译至 `.cache/cny-build`，调用 [checkOfficialPrices](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L545-L561)，`baseline` 指向发布包的固定版本目录，含原始 manifest、coverage、selection、policy 四个 JSON。仅传 `adapters: [adapter]`，按 `kimi-global`、`kimi-global--currency` 分别回放来源 1、2。令 `attemptedAt` 为当次请求开始时间，`getResponse` 返回原始 `body`、最终 `url`、`status` 与读取完成的 `obtainedAt`。查看 `changes` 的 `difference`、`selected` 和 `candidate.expression`。三条均为 `selected=false`，差异只有 `amounts` 新增 `cache_write_1h` 与 `chargingConditions` 补充 TTL 等约束。续期已是适配器比较基线，不能据此声称固定上游已存全套条件。另三条 K2 系列模型为 `unchanged`。这是两份响应的局部回放。
4. [上游供应商选项](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/upstream/f1101735/en.json#L12661-L12667)给 `cacheWrite1h=2`，而[逐型号原值](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/upstream/f1101735/en.json#L12799-L12903)仅列四项。[编译器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/billing/expr.ts#L134-L157)可据输入乘数产生正确系数。[R3](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/pricing-view.mjs#L805-L852)仍缺显式长写行或有官方证据的派生规则及对应展示行。从[区域展示清单](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)的 `sourceRecords` 按供应商和 `regional-display-blocked:unverified-derived-billing-term` 过滤，恰为上述三条。三语 `pricing_view.summary.kind` 均为 `unavailable`，国际 `selectedQuoteId` 为空且 `exported=false`。三条正式公式逐字等于 `moonshotai-cn` 的 `cost.publication_expr`。

### 后续判断

本票所需官网原价和条件已查清。最小建议是按三项精确身份保留原始上游审计值，从同一份官方五项价目和条件生成区域展示价、费率行与表达式，复用现有适配器，另测 Highspeed 命中价、缺长写列、默认或续期变化时拒绝。当前[提案逻辑](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/prepare-official-cny.mjs#L132-L144)会跳过未选且无现有自有记录的变动。若采用自有区域价目，还需解决[同供应商阻断及主报价选择](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/pricing-view.mjs#L1354-L1399)。具体路径留给 [#142](https://github.com/naoshengyun/llm-metadata/issues/142) 决定。保留 R3、国内选价和正式导出，未申请发布或实例应用。

### 原始响应

均为 2026-12-04 公开 GET 返回的 HTTP 200，链接即最终地址。使用 `Accept-Encoding: identity`，直接对保存的正文计算 SHA-256。UTC 为完成读取时间，截至秒。页面更新后应另存响应并比较语义。

| 原始响应与定位 | UTC | 字节 | SHA-256 |
|---|---|---:|---|
| [来源 1 · 标准在线价表 HTML，K3 DocTable](https://platform.kimi.ai/docs/pricing/chat) | 11:04:43 | 145,256 | `e070227a27afd94fe6e586cb2da4986b880290ca35eba66d54e2edbe87da84f1` |
| [来源 2 · 余额接口文档，第 18、55 行](https://platform.kimi.ai/docs/api/balance.md) | 11:04:43 | 6,273 | `18b0c3cc06be8b54c4f67cc3c9166dc901b6a643200e50f101240f0c062aca0f` |
| [来源 3 · 缓存指南，第 24–80、118–183 行](https://platform.kimi.ai/docs/guide/context-caching.md) | 11:04:44 | 13,843 | `51cd2be22d3a35d080929e3d270e8f8a990dba913c648f8823c4b2a1b8ee5084` |
| [来源 4 · 价表 Markdown，空表、批处理与单位说明](https://platform.kimi.ai/docs/pricing/chat.md) | 11:05:14 | 3,375 | `0bede5aae7e2be18879d6cf5dcbc4c9705da06c54fddf33af669d2bf6ce5c7b6` |
| [来源 5 · Chat 契约，第 238–277 行](https://platform.kimi.ai/docs/api/chat.md) | 11:05:13 | 69,540 | `f2ae7107f07f7894a50b4ddd7a5edad66cb63913c475f6eabc8ae32110028fc4` |
| [来源 6 · 官方 Pro 与 Highspeed 价格说明，API Pricing 段](https://www.kimi.ai/resources/kimi-k3-1-pro-pricing) | 11:06:00 | 321,468 | `4d796c61a9a0d3716a727bff0ed245c150a2a2a5ed63ad9bf8a9dc6166e8c9b7` |
| [来源 7 · Messages 契约，第 17–49 行](https://platform.kimi.ai/docs/api/messages.md) | 11:09:30 | 34,313 | `e47e85af6fe7bf3bf6820714a4194a8411721f4e47ad1aadc2079d2eaf02e574` |
| [来源 8 · Responses 契约，第 159–197、575–592 行](https://platform.kimi.ai/docs/api/responses.md) | 11:09:31 | 44,589 | `861dbffafb6fd6eabc9e63d3a42b9ea6b9d651b2b22ec51634a19210ff302723` |
| [N1 固定 New API 计量源码](https://raw.githubusercontent.com/QuantumNous/new-api/f2aa91232ed3e5878a614762ace6736a2b74257f/service/tiered_settle.go) | 11:06:40 | 9,267 | `d971643c61f74645a774f0e680606dadd7f678ddb7d3e237a498690045ed175a` |
