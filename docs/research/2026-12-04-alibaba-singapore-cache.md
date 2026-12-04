# 阿里百炼国际新加坡缓存价目

> 2026-12-04 更新。第二轮补证与当前结论见文末。下方第一轮记录保留当时的核验范围。

## 研究基线与边界

核对日 2026-12-04；业务 HEAD `4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717`，已验证发布 `f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052`，上游 `f110173507b86c44978de304f15158f4f8cb6669`。实际下载 [Pages 发布包](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15827064283)，ZIP SHA-256 `2ad3e3fd9a4c1b04413bd8b438bfb0f44ab4c0f47e70b7c0fd1c200b955fc0f2`；逐文件校验 site manifest 1029/1029、candidate manifest 120/120；candidate manifest SHA-256 `69e5ab81af1fc07f5b5841f255abb4df0ac803ff360b3f4d82569d2ba6927f6c`，site manifest `7ea02efee8f39d268abd24e0c5088b9d8566d5c25bcea3806d1aeffb4c4cf2f8`。另读回 [verified-release.json](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15828811718)，source/release/site hash 一致、run 47310505213 attempt 1、required/read 均 290，commit status success。公网 current.json 直接访问在当前执行环境失败，故使用这一已验证历史固定包，不声称重新现场验收。厂商现行网页来自 2026-12-04 第一方文档文本读回；不能取得 HTTP 原始响应字节时明确记为未归档、未重算 SHA-256（不能把网页文本摘要当原始响应）。

本票只研究，不修改生产代码、报价政策、正式选价、实例；研究建议不是 User 新决策。固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[display coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[all.json](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)、[selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)、[ratio config](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。

## 两个目标与现有 14 个参考模型

固定端点 https://dashscope-intl.aliyuncs.com/compatible-mode/v1；两条上游 eligible、not-selected、无 tariffEvidence/conditions、精确 R3 `incomplete-official-cache-conditions`。qwen4-max 上游 USD p/c/cr/cc = 1.5/4.5/.075/1.875；qwen-plus-character = .5/1.4/.1（无写入）。当前 [Model Invocation Pricing](https://www.alibabacloud.com/help/en/model-studio/model-pricing) 标注 2026-12-04、Singapore International 在线：qwen4-max 0<Token≤1M p/c=1.5/4.5；qwen-plus-character p/c=.5/1.4，明确 Session Cache。两个基础价格有一手证据，不代表缓存完整。

[Context Cache](https://www.alibabacloud.com/help/en/model-studio/context-cache) 将 qwen4-max 的 explicit 写入/读取及 implicit 读取明列为通用倍率例外，须查 Model Studio console；因此不能用通用 125%/10%/20% 或北京价/TTL 套给 Singapore，不能因当前固定上游数值看起来吻合而放行。需新加坡专属 model card/console 的原价、5m/1h 实际写入费率与 TTL、最小输入与读写互斥、续期升级适用证据。[北京 qwen4-max adapter](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/alibaba-qwen4-max.mjs#L3-L52) 明确北京端点及 CNY，不是国际证据；可研究复用结构，不能直接复用金额。

[qwen-character 官方说明](https://www.alibabacloud.com/help/en/model-studio/role-play) 证实 Singapore .5/1.4、session cache 采用 implicit cache 计价，使用 x-dashscope-aca-session；[通用 implicit 说明](https://www.alibabacloud.com/help/en/model-studio/context-cache) 明确 Qwen Character 属支持范围，非列举例外通常为输入价 20%，技术最小 1024 tokens、无固定 TTL。研究推导 .1 USD/M 与固定上游匹配；仍须核实 session 专属最小长度/适用规则及端点，不能把显式 5m 写入规则或通用最低门槛未经核对当作本模型官方条件。对应固定 cache 文档 [bailian-sg-cache-2026-11-19.gz](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/bailian-sg-cache-2026-11-19.gz) 已解压读取（Git blob SHA 7b696e7aee1a6ffb95d116d65847fcc174f1dac2），同样将 qwen4-max 列为例外。复用 [alibaba-singapore-cards](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/alibaba-singapore-cards.mjs#L216-L250)、[alibaba-international](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/alibaba-international.mjs#L45-L66) 的 region/mode 核价。

14 token models 23 ready 官价但 reference-only：qwen-flash,max,plus; qwen3-coder-flash,qwen3-vl-plus; qwen3.5-flash,plus; qwen3.6-flash,plus; qwen3.7-flash,max,plus; qwen3.8-flash,max。9 模型双模式、5 单模式，详见数据流票；不自动选第一条。WAN 12 条另分类。4 条 deferred qwen3-asr-flash,qwen3-omni-flash,qwen3-vl-30b-a3b,qwen3.8-omni-flash 不恢复；五 Qwen pin 不变。

## 未完成

open：新加坡 Qwen4-Max exact console 原价/完整收费形状及两个目标当前原始响应 SHA-256 仍缺；需要本机拿到第一方完整价目（不访问账号隐私或执行真实调用），再决定解除阻断。官方公示普通金额不是足够证据。

## 第二轮核对（2026-12-04）

本节更新第一轮的待核项，沿用页首固定提交、上游和发布。**两个新加坡型号都有直接的官方缓存单价。** `qwen4-max` 上游少了 1 小时写入费率，`qwen-plus-character` 三项金额与官方完全相符，但缺少结构化适用条件。两项都需要单独审核后才可恢复展示。[现有精确阻断](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L1537-L1564)保持。

### 新加坡端点和原价

[地域说明 A8](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/singapore-regional-access-information.md) L34–65 仍把固定的 `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` 列为新加坡 `ap-southeast-1` 的兼容端点，推荐的新工作空间域名另列。本次按 `alibaba`、Singapore、International、标准在线按量计价核对。两个控制台详情页均以美元和每百万 Token 为单位展示。未使用北京价、通用近似倍率、促销额度、Batch 或工具费。

| 型号及用量 | 原价 USD/百万 Token | CNY 基础价/百万 Token | 官方证据 |
| --- | ---: | ---: | --- |
| qwen4-max 普通输入 | 1.5 | 10.5 | [控制台 A1](https://modelstudio.console.alibabacloud.com/ap-southeast-1/model/market/detail/qwen4-max)、[型号卡 A3](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen4-max.md) |
| 输出（含思考） | 4.5 | 31.5 | A1、A3 |
| 隐式命中 | 0.075 | 0.525 | A1 的 `input_token_cache` |
| 显式命中 | 0.075 | 0.525 | A1 的 `input_token_cache_read` |
| 显式创建 5 分钟 | 1.875 | 13.125 | A1 的 `input_token_cache_creation_5m` |
| 显式创建 1 小时 | 3 | 21 | A1 的 `input_token_cache_creation_1h` |
| qwen-plus-character 普通输入 | 0.5 | 3.5 | [控制台 A2](https://modelstudio.console.alibabacloud.com/ap-southeast-1/model/market/detail/qwen-plus-character)、[原价卡 A4](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen-plus-character.md) |
| 输出 | 1.4 | 9.8 | A2、A4 |
| 隐式命中（含按此计量的角色会话命中） | 0.1 | 0.7 | A2、A4 L89–102、[角色文档 A7](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/role-play.md) L12–151 |

CNY 仅为源价乘 7 一次的核算结果。A3 L77–168 对思考、非思考共用一档 `0 < 输入 ≤ 1M`，输出含思考和回复。A4 明示排除限时促销，直接列出了 0.1，修正第一轮将其列为推导值的判断。

### Qwen4-Max 的两种缓存

- [上下文缓存 A6](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/context-cache.md) L16–21、75–99、520–525、922–934、1078–1125、1475–1488 把该精确型号列入新加坡两种模式，并排除通用读写倍率。同一请求只用一种模式。未设缓存参数时走隐式，系统自动按公共前缀匹配，达到 1,024 Token 才满足技术条件，命中无保证、无固定 TTL。隐式未命中和创建按普通输入，只有命中部分走读取价。
- [Qwen4 专项说明 A5](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/explicit-cache-qwen4.md) L18–44、493–559、696–729 确认显式支持 Chat Completions、Responses、Anthropic Messages。手动断点或自动设断点都可开启。仅在 Chat 请求里填 TTL 不足以开启。显式前缀至少 1,024 Token，过短不创建。每请求最多保留最后四个有效断点，自动断点占一个，每个回看最多 20 个内容块。
- 写入默认 5 分钟，可选 1 小时。串行命中按本次 TTL 续期，取较晚到期时间并保留较高档，短请求不降档。5m 升至 1h 时升级部分只按 1h 创建，原已有效的 1h 部分按读，新增前缀按对应写入。并发覆盖时不保证保留最晚到期。普通输入、读、两档写逐 Token 互斥，输出价不变。
- A5 L563–683 给出三种用量口径。Chat 的 `prompt_tokens` 和 Responses 的 `input_tokens` 含读写，须扣除已分类部分才能得到普通输入。两者分别按 `prompt_tokens_details.cache_creation`、`input_tokens_details.cache_write_tokens_details` 分 TTL。Anthropic 的 `input_tokens` 已是普通输入，读取和两档创建另计。总创建量与分档不得重复相加。文档支持公式表达，网关传值仍需独立验证，尤其要看 1h 是否落入短档。参见[既有计量提示](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/alibaba-qwen4-max.mjs#L212-L214)和 [ADR 0009](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/docs/adr/0009-separate-quotation-and-usage-compatibility.md#L7-L15)。

### Character 会话的适用边界

A4 L9–11 确认由百炼提供推理。A6 的新加坡表列出精确 `qwen-plus-character` 支持隐式，未列入显式。A6 L1078–1149、1475–1488 适用于该部署方的隐式缓存。公共前缀至少 1,024 Token，系统自动管理，无固定 TTL，达到长度也不保证命中。创建含在普通输入中。OpenAI 兼容 Chat 的 `usage.prompt_tokens_details.cached_tokens` 已包含在总输入中，仅对实际命中量收取读价。若响应缺少命中量，不能按最低长度推算。文件 Batch 不享受这里的缓存折价。

A7 L151、3058–3073 将角色会话的命中计量和收费指向同一隐式规则。要显式启用该会话功能，须在 `x-dashscope-aca-session` 请求头传业务自定义的唯一会话 ID 字符串。该请求头只控制角色会话功能，普通隐式缓存自动生效。固定系统消息、保留最近若干轮属于命中优化建议。**角色页没有另列会话专属的最低长度、独立写价或固定有效期。** 1,024 是官方对百炼部署的隐式缓存给出的技术条件，不可据此承诺每个会话达标即命中。也不要套用显式 5m/1h 或[另一套 Responses 会话开关 A9](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/compatibility-with-openai-responses-api.md) L755–769。现有公开资料足以按实际命中量核算，若要承诺独立会话保留行为，仍需厂商直接说明。

另有一处元数据冲突。A4 L58–61、A7 L67–89 与[固定目录](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)一致，列上下文 131,072、最大输出 32,768，A7 另列默认输出 4,096。A2 控制台精确项却给 `contextWindow=32768`、`maxOutputTokens=4096`。应向厂商独立确认，不能据此改动报价、把默认值当上限，或借用同一响应中的日文型号。

### 固定版本和离线复跑

在 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json) 中按供应商和完整 ID 取两条 `upstreamPrice`，再查[展示记录](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)及[统一选择](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)。两条都是上游合格、未选择、不可同步，区域无金额，原生键仍选北京。将 A1、A2 的字段按模式分别放入 `cost`，在固定提交编译 TypeScript 后以[纯函数](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/upstream-cny.mjs#L82-L121) `adaptPrice({id:'alibaba'}, {cost})` 离线计算，得到下列 CNY 表达式。这里仅验证单位、一次换算和表达能力。

| 区域及模式 | 计算结果 |
| --- | --- |
| Qwen4 隐式 | `tier("standard", p * 10.5 + cr * 0.525 + c * 31.5)` |
| Qwen4 显式 | `tier("standard", p * 10.5 + cr * 0.525 + cc * 13.125 + cc1h * 21 + c * 31.5)` |
| Character 隐式 | `tier("standard", p * 3.5 + cr * 0.7 + c * 9.8)` |

`upstream:alibaba:qwen4-max:USD` 缺少上表的 `cc1h`，短档也未写明 TTL。`upstream:alibaba:qwen-plus-character:USD` 的式子已相符，仍须结构化记录模式、请求头、命中和写入规则。两个目标都未注册到现有新加坡适配器。下列复跑使用适配器的原始目标清单，没有把北京或 `-ja` 冒充通过。

1. 对[国际表适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/alibaba-international.mjs#L8-L68)，以 A10 为主、A11 为 `singapore` 辅页执行 `parse`。35 个注册目标中 9 个返回金额，26 个返回逐项错误。返回金额只说明该解析函数取到了字段。例如 `qwen-plus-character-ja` 只读到输入和输出，不能据此认证无后缀型号或完整缓存。
2. 逐张读取 A14–A27 的 Pricing → Singapore → International，排除 Batch。按 `providerId/modelId/quoteId` 对照[固定自有价目](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/official-catalog.json#L1388-L3091)和已发布的 `coverage.quotes`。逐阶核对输入范围、普通输入、输出、适用思考、按模式读取及显式创建。14 型号、23 份报价共 168 个金额位置与固定价目相符（按价目逐档计，含跨模式复用金额），模式也与 A6 两份支持表一致。固定发布标为 `ready` 且仅参考。9 个双模式型号不能自动取第一条。单模式中 `qwen-max` 只有隐式，3.5 和 3.6 的 flash、plus 四项只有显式。
3. 实际以 Node 22.22.3 加载下列模块的 `adapter`，按每个 `a.url` 和 `a.supplemental` 匹配索引中原始字节，调用 `a.parse({body, supplemental: new Map(a.supplemental.map(s => [s.id, {body: bytes(s.url)}]))})`，其中 `bytes` 表示按 URL 读取对应文件。既要捕获抛错，也要检查返回 Map 的每个 `error`。
   - [新加坡卡适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/alibaba-singapore-cards.mjs#L119-L169)用 A6，`qwen-plus` 另传 A12。12 张卡共 19 份报价的原响应全部抛出 `Unexpected Qwen cache charges or validity conditions`。A6 L16 的显式有效期单元格现注明默认 5 分钟、命中刷新，另列 Kimi 可选 1 小时。旧正则只接受短句。仅在内存副本把这一个单元格恢复为旧文案 `5 minutes (resets on hit)`，19 项可解析，金额和 `conditions` 与固定记录全等。此对照只解释失败原因。修复时应校验例外绑定的型号，避免放宽到任意 TTL 变化。
   - [3.8 适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/alibaba-qwen38.mjs#L134-L188)只取 `providerId=alibaba`，用两张新加坡 USD 卡及代码指定的中文缓存辅页 A13。两卡四项在原响应上解析成功，金额与条件相符。另用 A6 复核新加坡适用性。

### 恢复条件与研究边界

本票所需的公开原价和按实际命中量计费的依据已经定位。未发现尚缺的公开收费项。后续须逐型号结构化、注册持续核价，按原始响应验证异常和条件变化。Qwen4 需分别保留两模式及长短写入，Character 只登记有证据的隐式条件。修复通用缓存表解析后重跑受影响的 19 份价目。区域主报价选择仍须单独决定并审核，按 [ADR 0007](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/docs/adr/0007-qwen-explicit-cache-baseline.md#L12-L20) 和 [ADR 0011](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/docs/adr/0011-separate-regional-display-and-unified-selection.md#L13-L23) 保持模式和正式单键边界。不得通过删除阻断直接公开缺项的上游报价。[五个既有明确选择](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L1027-L1033)、[四项延期](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L119-L123)和已有选价均保持。本轮没有推理调用、价格变更、实例操作或发布。

### 复核公开响应

下表均于 2026-12-04 取得，HTTP 200。普通链接为最终 GET URL。使用 `curl -q -fsSL -H 'Accept-Encoding: identity' URL -o FILE`，直接对正文执行 `shasum -a 256 FILE`。行号对应本次正文。

A1、A2 的链接是公开型号页。使用未登录的全新浏览器上下文，核对页面显示 Singapore、美元符号及每百万 Token 单位。在页面加载时保存其[公开价目 POST 的最终响应](https://bailian-singapore-cs.alibabacloud.com/data/api.json?action=IntlBroadScopeAspnGateway&product=sfm_bailian&api=zeldaHttp.dashscopeModel./zelda/api/v1/modelCenter/listFoundationModels&_v=)。两种请求均为 `region=ap-southeast-1`、`queryPrice=true`，分别指定精确模型。使用 Playwright `response.body()` 取得按 HTTP gzip 解码的 JSON 正文字节，先哈希再解析。未对 JSON 重排。动态请求标识会改变整份哈希，本轮各读取两次，精确型号的 `prices` 数组逐项相同，表中固定第二次响应。

验证外层 `successResponse=true` 和内层 `data.DataV2.data` 成功，再从内层 `data.list[].items[]` 按完整 `model` 唯一匹配。核对 `scope=PUBLIC`、`serviceSites=["international"]`、`priceTimeBands=["standard"]` 和逐行 `type / price / priceUnit / timeBand`。A2 含多个型号，不能取首行或做前缀匹配。

<details>
<summary>27 份公开响应的 URL、时间、字节数和 SHA-256</summary>

| 官网入口 | UTC | 字节 | 正文 SHA-256 |
| --- | --- | ---: | --- |
| [A1 Qwen4-Max 控制台](https://modelstudio.console.alibabacloud.com/ap-southeast-1/model/market/detail/qwen4-max) | 11:07:47.937 | 24947 | `4f1f0ea04987f344ba24d51624b86b022fb51d1e2142d6d7d08232e718bf1ff3` |
| [A2 Character 控制台](https://modelstudio.console.alibabacloud.com/ap-southeast-1/model/market/detail/qwen-plus-character) | 11:07:54.169 | 35369 | `0928a4ce55ec405b12a1c5f1b75dc98920ec2c858e599490087170cd7ca5e590` |
| [A3 Qwen4-Max 型号卡](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen4-max.md) | 11:05:05 | 46495 | `7994ba5ec704b1879b2e95f7f023d5f22b71cd2e4852c76a22f30554be273561` |
| [A4 Character 型号卡](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen-plus-character.md) | 11:05:03 | 12675 | `ddde0dc53c5f3fa718104c35d00fd55e85d93bc9b1d5543463fcc3b544287d49` |
| [A5 Qwen4 显式缓存](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/explicit-cache-qwen4.md) | 11:05:05 | 45576 | `2765513920c33e3b680f3084b85dd4961841df30bc2b82083d853cdc105515b2` |
| [A6 上下文缓存](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/context-cache.md) | 11:05:04 | 74434 | `8c53d3c7c679d16a03f4036deb19d95f0c79deb30114bc682740d13f62edeb2c` |
| [A7 角色扮演](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/role-play.md) | 11:05:07 | 172821 | `0ed753ec0e0e64c182eabf907631ea22de73a33f407a48c567b30e0332d05a4d` |
| [A8 新加坡地域及端点](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/singapore-regional-access-information.md) | 11:05:45 | 10461 | `dc90d2c76368a420f8ad3c36bbefe0a02d9aa9d60ecb77c6419889348e58fc03` |
| [A9 Responses 会话说明](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/compatibility-with-openai-responses-api.md) | 11:05:47 | 63316 | `713a2dff7c18b6b7e13d85d096ea75fe55465cfa32daacebcaae1e4bc345dc36` |
| [A10 国际价格总表](https://www.alibabacloud.com/help/en/model-studio/model-pricing) | 11:05:02 | 536327 | `4260812bd59b5649edc9f5927043edb7e054da4b8320af6a91b7a2569883a53e` |
| [A11 地域表 HTML](https://www.alibabacloud.com/help/en/model-studio/singapore-regional-access-information) | 11:05:02 | 15582 | `e399e04af0600624ad09a6584aeddb414a22aaa0210758dd7d33187ab169ec53` |
| [A12 思考模式](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/deep-thinking.md) | 11:05:46 | 98729 | `fa6d69c479495493d6a66b3d2d014318954f3814b8346748749c4dfc61a02cc3` |
| [A13 3.8 适配器指定的缓存辅页](https://docs.bailian.console.aliyun.com/zh/model-studio/context-cache.md) | 11:06:56 | 74519 | `6eb9a034fbf82decd47507ebe1ce2976ca38216c82bb34dba071627bcf432dc0` |
| [A14 qwen-flash](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen-flash.md) | 11:06:53 | 27366 | `2c6f10fe71fa7bb10edbf942cb65d0cab562c523c1eb83fe3ac218944e04a7f4` |
| [A15 qwen-max](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen-max.md) | 11:06:53 | 5168 | `7d63c91b6e46836aaea9c26bd085db3cb7edb0d423afc7b25e159a3c87c2ff53` |
| [A16 qwen-plus](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen-plus.md) | 11:05:45 | 67308 | `8c3f9e3ea4a0c9eec8faabf5d00ce6a1ebb437d0a6cf060924391acbe423e614` |
| [A17 qwen3-coder-flash](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-coder-flash.md) | 11:06:53 | 26908 | `f5a5309dd6a82198c6f88880442066c1829a8aa1e20c89e7d51bf1d0b782b91c` |
| [A18 qwen3-vl-plus](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-vl-plus.md) | 11:06:53 | 20378 | `94a6a8061446aea31d301ffdcbae8bc84bae13aae5c6fd426079b6309f7c1794` |
| [A19 qwen3.5-flash](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-5-flash.md) | 11:06:54 | 26643 | `945abeb19da11db048c8b849ddc83309563e45a871143fbc4c4596240f464ec3` |
| [A20 qwen3.5-plus](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-5-plus.md) | 11:06:55 | 29512 | `a9656a8bab76af934270e383bc09d48650440a28ed924e2e28b4e644309099bf` |
| [A21 qwen3.6-flash](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-6-flash.md) | 11:06:56 | 28748 | `fd13790ddfc8869d4c424d7df18651da4dc961ffaec90b01d482f937211ef0eb` |
| [A22 qwen3.6-plus](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-6-plus.md) | 11:06:55 | 26634 | `99d393306d14ace039d14c8f98f89733da02f260971b5824f8f105ffd453f8fb` |
| [A23 qwen3.7-flash](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-7-flash.md) | 11:06:54 | 42279 | `b2fb6b417a70542f64259359154d65fc2ee1a74012947d42634b06ddea09c985` |
| [A24 qwen3.7-max](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-7-max.md) | 11:06:59 | 38161 | `7a8791a8b2cc72ee6ca24872b2974e83d0fe0874a6259033b68f330657df4bcf` |
| [A25 qwen3.7-plus](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-7-plus.md) | 11:06:58 | 34468 | `e8ee953afd2eef0e55e3e8b964f005b89fb92576208d461c1611d72256d20c33` |
| [A26 qwen3.8-flash](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-8-flash.md) | 11:06:56 | 16061 | `51784bbc5791f22d8db2e8a1e94bbffb84fd4b221ddaa01fab67a0e724de0f70` |
| [A27 qwen3.8-max](https://docs.modelstudio.console.alibabacloud.com/en/model-studio/qwen3-8-max.md) | 11:06:57 | 31828 | `ee6c92a55922bcaec0c380341df1adfa8a1a11cbe703f4c43ee5e81f98acb6c3` |

</details>
