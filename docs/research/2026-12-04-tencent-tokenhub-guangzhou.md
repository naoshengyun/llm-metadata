# 腾讯 TokenHub 广州端点人民币矩阵

> 2026-12-04 更新。第二轮补证与当前结论见文末。下方第一轮记录保留当时的核验范围。

## 研究基线与边界

核对日 2026-12-04；业务 HEAD `4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717`，已验证发布 `f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052`，上游 `f110173507b86c44978de304f15158f4f8cb6669`。实际下载 [Pages 发布包](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15827064283)，ZIP SHA-256 `2ad3e3fd9a4c1b04413bd8b438bfb0f44ab4c0f47e70b7c0fd1c200b955fc0f2`；逐文件校验 site manifest 1029/1029、candidate manifest 120/120；candidate manifest SHA-256 `69e5ab81af1fc07f5b5841f255abb4df0ac803ff360b3f4d82569d2ba6927f6c`，site manifest `7ea02efee8f39d268abd24e0c5088b9d8566d5c25bcea3806d1aeffb4c4cf2f8`。另读回 [verified-release.json](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15828811718)，source/release/site hash 一致、run 47310505213 attempt 1、required/read 均 290，commit status success。公网 current.json 直接访问在当前执行环境失败，故使用这一已验证历史固定包，不声称重新现场验收。厂商现行网页来自 2026-12-04 第一方文档文本读回；不能取得 HTTP 原始响应字节时明确记为未归档、未重算 SHA-256（不能把网页文本摘要当原始响应）。

本票只研究，不修改生产代码、报价政策、正式选价、实例；研究建议不是 User 新决策。固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[display coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[all.json](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)、[selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)、[ratio config](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。

## 关键发现

固定 provider 34 条、4 条自身选价，30 missing-original-CNY，无自有官方记录；[腾讯官方 API 使用说明](https://cloud.tencent.com/document/product/1823/130078)（更新 2026-11-27）明确 `tokenhub.tencentmaas.com` 是广州，中国大陆；`tokenhub-intl.tencentmaas.com` 是新加坡，全球，不能混价。[现行官方模型价格](https://cloud.tencent.com/document/product/1823/130055/) 最近更新时间 2026-12-03 23:07:30，在线推理两个地域表，广州表含精确调用参数与五项价格列。以下逐条对齐固定缺价 30 条，广州原价观察（CNY/百万 tokens，p/c/cr/cc5m/cc1h；— 非零价，不擅自补零）。所有 ID 在广州表存在，未发现必须借用其他厂商价目的情形。

| ID | p | c | cr | cc5m | cc1h | 条件 |
|---|---:|---:|---:|---:|---:|---|
| deepseek-v4-pro | 12 | 24 | 1 | — | — | 普通 |
| deepseek-v4-pro-0813 | 4.5/9 | 13.5/27 | .15/.3 | — | — | 谷/峰 |
| deepseek-v4.1-flash | 1/2 | 4/8 | .02/.04 | — | — | 谷/峰 |
| deepseek-v4.1-flash-1017 | 1/2 | 4/8 | .02/.04 | — | — | 谷/峰 |
| deepseek/deepseek-flash | 1/2 | 4/8 | .02/.04 | — | — | 原厂直供谷/峰 |
| deepseek/deepseek-v4-pro | 4.5/9 | 13.5/27 | .15/.3 | — | — | 原厂直供谷/峰 |
| glm-5.2 | 8 | 28 | 2 | — | — | |
| glm-5.3 | 8 | 28 | 2 | — | — | |
| glm-5.3-flash | .8 | 2.8 | .23 | — | — | |
| glm-5.3-flashx | 2 | 7 | .57 | — | — | |
| glm-5.4 | 8 | 28 | 2 | — | — | |
| hy-mt3-lite | .3 | 1.2 | — | — | — | |
| hy-mt3-plus | .5 | 2 | — | — | — | |
| hy-mt3-pro | .5 | 2 | — | — | — | |
| hy4-flash | .5 | 2 | .02 | — | — | 11-30 限时优惠已结束，保留目录价 |
| kimi-k2.6 | 6.5 | 27 | 1.1 | — | — | |
| kimi-k2.7-code | 6.5 | 27 | 1.3 | — | — | |
| kimi-k2.7-code-highspeed | 13 | 54 | 2.6 | — | — | |
| kimi-k2.8-preview | 6.5 | 27 | 1.7 | — | — | |
| kimi-k3 | 20 | 100 | 2 | 20 | 40 | 两 TTL |
| kimi-k3.1-pro | 13 | 68 | 1.3 | 13 | 26 | 两 TTL |
| kimi-k3.1-pro-highspeed | 26 | 136 | 1.3 | 26 | 52 | 两 TTL |
| mimo-v2.5-pro | 3 | 6 | .025 | — | — | |
| mimo-v2.6-flash | 1 | 2 | .02 | — | — | |
| mimo-v2.6-pro | 3 | 6 | .025 | — | — | |
| minimax-m3 | 2.1/4.2 | 8.4/16.8 | .42/.84 | — | — | ≤512k/>512k |
| minimax-m3.1-flash | 1 | 4 | .1 | — | — | |
| minimax-m4 | 5 | 20 | .3 | — | — | |
| step-5 | 7 | 20 | .7 | — | — | |
| step-5-preview | 7 | 20 | .35 | — | — | |

官方当前峰谷规则：工作日北京时间 9–12/14–18 高峰，其余谷，周末全天谷，按服务器接收时间。原厂直供与其它模型生效日期分开，既有 DeepSeek 四型号业务例外不能自行扩到新身份；后续需明确是否沿用并核实全部适用。腾讯自身 M3 价表未按 MiniMax 官网删除线价表达，不能借用厂商折扣政策抬高腾讯原价；广州 M4 5/20/.3 与 MiniMax 国内同价只是独立来源碰巧相同，新加坡表 M4 5.7572/22.3093/.3598，更证明 region 要精确。Step 5 preview 广州 .35 与阶跃国内 .70 不同。Hy4 目录价 6/18/.3，当前限时五折仍保留原价。

[现有 tencent-cn](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/tencent-cn.mjs#L12-L67) 仅 4 个 hy 目标（hy3-preview 经迁移按 hy3），已有官方来源记录 2026-11-18 SHA-256 c5ed68b39062902a451e8b478ed41e64cdedd266bff280ad454f1ee1631844db；其它 30 未注册/未录入，而非腾讯不公布价。不能通过简单复制 Hy 标准三字段 parser 处理 peak/valley、两 TTL、阶梯、多原生调用 ID；需要各型完整条件与固定响应。

## 正式导出影响边界

按固定 coverage 的 model.nativeKey（含已审核 native rename）与 selection 对照，30 个缺价中 16 个有效统一计费键已有其他供应商选价：deepseek-v4-pro、deepseek-v4.1-flash（映射到 deepseek-flash）、glm-5.2/5.3/5.3-flash/5.3-flashx/5.4、kimi-k2.6/2.7-code/2.7-code-highspeed/k3/k3.1-pro/k3.1-pro-highspeed、mimo-v2.6-flash/pro、step-5-preview。不得自动替换。

另外 14 个固定键未选：deepseek-v4-pro-0813、deepseek-v4.1-flash-1017、deepseek/deepseek-flash、deepseek/deepseek-v4-pro、hy-mt3-lite/plus/pro、hy4-flash、kimi-k2.8-preview、mimo-v2.5-pro、minimax-m3/m3.1-flash/m4、step-5。它们是待核身份/是否接入的决策集合，不自动加 14 个正式计费键；尤其大小写与 slash ID 不得自行折叠。建议先确认区域展示是否支持国内未选官方报价（数据流票），再决定逐条新增统一键。

## 未完成

open：当前官网页面抓取为可见文字，原始 HTML/表格 region DOM、API 域名原始响应 SHA-256 未取得；所有 30 条是可补录的精确官方价目线索，仍须本机原始归档、Kimi 缓存计量条件、峰谷适用、无缓存字段意义和 adapter 形状回归后才能作为发布证据。未实施任何补录。

## 第二轮核验 · 2026-12-04

**广州表能逐项对齐，但有两条不宜据表补录。** `step-5-preview` 的缓存命中价与腾讯调价公告冲突，`mimo-v2.5-pro` 的在列状态与同名、大小写不同的下线公告冲突。另有两条已选模型即将下线，需单独审查。以下修正第一轮对广州 Preview 命中价及改名方向的表述，并补充峰谷规则的适用范围。研究没有改价、改变生命周期或写入实例。

### 广州端点和 34 条目录身份

- [接口地域](https://cloud.tencent.com/document/product/1823/130078)本次读回的更新时间为 2026-12-03 23:07:30。中国大陆调度的广州默认域名为 `tokenhub.tencentmaas.com`，备用为 `tokenhub.tencentmaas.cn`。固定报价身份保留默认 `https://tokenhub.tencentmaas.com/v1`。新加坡为 `tokenhub-intl.tencentmaas.com` 或 `.cn`，调度范围全球。禁止把同一页面的两张地域表拼接。未调用需鉴权的模型列表或推理服务。
- 上文固定发布的[覆盖清单](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)含 33 个[上游身份](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/upstream/f1101735/en.json#L20300-L20318)和 1 个自有增补 `hy3-preview`。在[模型价格（Chrome）](https://cloud.tencent.com/document/product/1823/130055)的在线语言模型后付费区域选择广州，9 列、45 个数据行。展开合并单元格并按完整调用参数匹配后，33 个精确 ID 覆盖 39 个数据行，均可在[模型列表](https://cloud.tencent.com/document/product/1823/130051)的语言模型表再匹配。额外 6 行来自五个峰谷型号和一个阶梯型号的第二档。第 34 个身份通过迁移公告核价。第一轮表中 30 个缺口的全部五列及空项已与此次原始表逐格比较，金额一致。该表可用作观察记录，现价判断还要结合下列公告。
- 下文生效时间均为北京时间，模型 Token 单价均为人民币元/百万 Token，三项依次指输入、输出、命中。[计费方式](https://cloud.tencent.com/document/product/1823/130054)说明按量按小时结算，若请求中断，服务端已生成但未输出的 Token 仍计费。没有单列生效日的行只标本次观察日。保留官方目录原价，不套汇率、优惠或研发方直售价。

### 先复核已选身份的生命周期

[已选记录](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/official-catalog.json#L7968-L8104)和[选价](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/proposed-selection.json#L94-L98)的四个 ID 对应 `cn-tencent-<ID>-standard`。表中后续日期按公告记为计划，尚未验证实际切换。

| 已选 ID | 广州在线原价 | 当前依据和待办 |
|---|---|---|
| `hy3` | 1 / 4 / 0.25 | [Hy3 等下线](https://cloud.tencent.com/announce/detail/2602)精确列名，计划 2026-12-30 00:00 下线。符合条件才转 `hy4-flash`，两者费率不同。 |
| `hy3-preview` | 按 `hy3` | [Hy3 Preview 迁移](https://cloud.tencent.com/announce/detail/2391)明确自 2026-08-31 00:00 起，后付费旧参数自动转 Hy3 并按目标模型计费。A2602 未明确旧 Preview 能否继续转到 Hy4 flash，不能假定连续转发。固定三语目录该增补仅用 ID 作名称，缺日期、描述、上下文和模态，应单列元数据缺口。 |
| `hy4` | 6 / 18 / 0.3 | G 列限时五折截至 2026-12-31 23:59:59。保留目录原价，不将活动自动外推给 Preview。 |
| `hy4-preview` | 6 / 18 / 0.3 | M 标明下线，[Hy4 Preview 下线](https://cloud.tencent.com/announce/detail/2559)精确命中此 ID，计划 2026-12-07 00:00 下线并有条件转 `hy4`。优先核实该日后的路由和收费依据。 |

A2559 和 A2602 都要求后付费用户已开启目标模型按量付费，符合条件切换后按新模型计价，不符合条件则原请求会报错。不能因今天两款 Hy4 同价而跳过核对，也不能直接撤销或替换已选键。

[批量推理](https://cloud.tencent.com/document/product/1823/130849)和 G 另列广州 Batch 服务档，精确参数 `hy4`、`hy4-preview` 均为 3 / 9 / 0.15，`hy3` 为 0.5 / 2 / 0.125。未列 `hy3-preview` 的 Batch 调用依据。G 还列广州 GLM 5.2 预付 TPM 预留，输入、输出各为 175.04、612.87 元/kTPM/月。这些独立计费项不能并入在线三项。订阅、通用模型单元及按调用次数收取的工具费分开处理。

### 两处冲突需要厂商证据

1. **`step-5-preview`。** 广州表与第二次取回的完整 HTML 都写 7 / 20 / 0.35。[Step 5 Preview 调价](https://cloud.tencent.com/announce/detail/2542)却明确同一 ID 自 2026-11-06 00:00 起广州命中价由 0.35 调至 **0.70**，输入未命中和输出不变。新加坡也有同类冲突，表列 0.36、公告改为 0.72。公告没有列阶跃直售的老用户例外。未在[产品公告索引](https://cloud.tencent.com/document/product/1823/130758)找到撤回说明。需要腾讯对广州生效价和适用人群的更新依据。正式键继续保留原有阶跃选价。`step-5` 是另一个 ID，广州为 7 / 20 / 0.7。
2. **`mimo-v2.5-pro`。** G 列 3 / 6 / 0.025，M 和[MiMo 指南](https://cloud.tencent.com/document/product/1823/138677)均列小写参数。[MiMo 迁移](https://cloud.tencent.com/announce/detail/2494)使用 `MiMo-V2.5-Pro`，称 2026-10-20 23:59:59 下线，后付费用户须已开启新版才自动切换至 MiMo-V2.6-Pro 并按其计费，否则可能报错。I 标注的更新时间在公告生效前，M 和 G 在其后仍保留小写行。当前资料不能证明大小写等价、迁移已撤回或旧 ID 仍独立服务。需追查精确小写参数的状态和计费身份，不因两代同价直接折叠。

### 其余收费条件

**峰谷。** G 明确按平台收到请求的时间确定整次请求费率。周一至周五 09:00–12:00、14:00–18:00 为峰，其余含周六日全天为谷。北京时间换为 UTC 是同日 01:00–04:00、06:00–10:00。腾讯写明星期，未另列法定节假日或调休例外。[原厂峰谷](https://cloud.tencent.com/announce/detail/2449)、[非原厂峰谷](https://cloud.tencent.com/announce/detail/2492)给出两类规则生效时间，新增 ID 的适用性按 G 的实际双行核对，不把规则日期填成各型号上线日。

| 渠道与规则起点 | 固定调用参数 | 谷 → 峰，输入 / 输出 / 命中 |
|---|---|---|
| 原厂直供，2026-08-29 00:00 | `deepseek/deepseek-flash` | 1 / 4 / 0.02 → 2 / 8 / 0.04 |
| 同上 | `deepseek/deepseek-v4-pro` | 4.5 / 13.5 / 0.15 → 9 / 27 / 0.30 |
| 其他适用型号，2026-09-26 00:00 | `deepseek-v4.1-flash`、`deepseek-v4.1-flash-1017` | 1 / 4 / 0.02 → 2 / 8 / 0.04 |
| 同上 | `deepseek-v4-pro-0813` | 4.5 / 13.5 / 0.15 → 9 / 27 / 0.30 |
| 无峰谷 | `deepseek-v4-pro` | 全天 12 / 24 / 1 |

- [直供 Flash 升级](https://cloud.tencent.com/announce/detail/2516)确认直供 `deepseek/deepseek-flash` 于 10 月 17 日 10:00 升级到底层 1017 并保留 ID。[旧直供 ID 下线](https://cloud.tencent.com/announce/detail/2568)预告 12 月 10 日下线的四个旧参数均未命中这 34 个 ID。`deepseek/deepseek-flash` 在该公告中是迁移目标。直供 Pro 一格含三个参数，保持带斜线的固定 ID。
- [既有节假日例外](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/weekly-schedule-exceptions.mjs#L46-L75)限定 DeepSeek 自家端点及四个键。按腾讯明示周历表达无需扩大该例外。运行时是否按腾讯收到请求的时间选档仍未实测，应核对边界前后、跨时段完成和周末。
- 另有独立工具资料冲突。G 与[原厂搜索计费公告](https://cloud.tencent.com/announce/detail/2538)列直供 Search、Fetch 后付费各 5 元/千次成功请求，后者写明 11 月 1 日起收费。[DeepSeek 指南](https://cloud.tencent.com/document/product/1823/132248)则称自 11 月 18 日 12:00 起停收。单独保留疑点，不能从中推断模型 Token 降价或擅自改变工具政策。

**阶梯。** `minimax-m3` 按单次输入长度选档。G 首档为 `(0,512k]`，第二档标 `512k+`。对照 B 和[阶梯 K 值调整](https://cloud.tencent.com/announce/detail/2590)，2026-11-24 00:00 起阶梯 K 从 1,024 改为 1,000，**512,000 落首档，512,001 落次档**。对应三项为 2.1 / 8.4 / 0.42 和 4.2 / 16.8 / 0.84。不要把 524,288、输出长度或 MiniMax 直售折扣用作腾讯分档依据。按同一输入档取三项，仍须独立验证协议传入的长度是否包含命中部分。元数据也需另核，M 对 M3 最大输出留横线，[MiniMax 指南](https://cloud.tencent.com/document/product/1823/132246)列 512K。M 与 X 对 M4 列 512K 输出，X 支持视频，而[固定英文目录](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)的 `minimax-m4` 为 262,144 输出，仅列文本、图片输入。阶梯换算公告不能用来推算这些规格。

**缓存。** G 的横线只代表对应列未列单价，不填零，不派生倍率。M 对 33 个直接匹配 ID 中的 30 个标注 Cache，正好对应有命中金额的行。只有下列三个 K3 另列两种写入价。

| 广州 ID | 输入 / 输出 / 命中 | 写入 5 分钟 / 1 小时 |
|---|---|---|
| `kimi-k3` | 20 / 100 / 2 | 20 / 40 |
| `kimi-k3.1-pro` | 13 / 68 / 1.3 | 13 / 26 |
| `kimi-k3.1-pro-highspeed` | 26 / 136 / **1.3** | 26 / 52 |

- [Kimi 调用指南](https://cloud.tencent.com/document/product/1823/132232)指定三款 K3 的两种协议均默认 5 分钟，可选 1 小时。Chat 顶层 `prompt_cache_options` 的 `mode` 为 `implicit`，`ttl` 可设 `1h`。写入和命中分别看 `usage.prompt_tokens_details.cache_write_tokens`、`usage.prompt_tokens_details.cached_tokens`。Messages 顶层 `cache_control` 用 `type=ephemeral` 和 TTL，内容块内的同名设置会被忽略。写入、命中分看 `usage.cache_creation_input_tokens`、`usage.cache_read_input_tokens`。
- [Messages 字段](https://cloud.tencent.com/document/product/1823/135874)说明 Messages 的净输入、读、写互斥，同时警示分 TTL 明细可能不完整。[Chat 字段](https://cloud.tencent.com/document/product/1823/135872)也列部分模型的顶层读写字段，[语言模型协议](https://cloud.tencent.com/document/product/1823/130079)提示不同模型返回差异。应按精确模型优先使用 K 的说明。未查到腾讯明确保证每个响应都有 5 分钟/1 小时拆分、最小可写长度、续期或跨 TTL 升级规则。需验证请求 TTL 和实际用量对应、Chat 普通输入扣除已拆项且不重复收费。不要借用其他供应商的默认值或混合计量规则。
- K 的差异表明确 `kimi-k2.8-preview` 支持写入但并入普通输入。`kimi-k2.6`、`kimi-k2.7-code`、`kimi-k2.7-code-highspeed` 标为不支持该写入能力。四者的缓存命中仍分别按 G 收费。对其他有命中价但写入列为横线的模型，仅保留已列收费项，遇到新增写入费用须重新审核。
- `hy-mt3-lite/plus/pro` 三个翻译型号在 G 只有输入、输出，M 未标 Cache，L 仅列 Chat 协议支持。[产品动态](https://cloud.tencent.com/document/product/1823/130675)记录 11 月 25 日更名后新旧参数并存。同格的 `hy-mt2-*` 不能作为额外已批准原生键。

### 适配器复跑及补录顺序建议

1. **现有目标。** 在上文固定提交副本执行 `npm ci --ignore-scripts`、`npx tsc --outDir .cache/cny-build`。从固定 Pages 包同一版本目录取候选 `manifest.json`、`coverage.json`、`selection.json`、`policy.json` 作为 `baseline`。调用[核价入口](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L543-L566)，仅传 [`tencent-cn`](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/tencent-cn.mjs#L12-L89)。按[公开响应注入接口](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L644-L686)将 G 和 A2391 的原始正文作为 `body`，连同最终 URL、状态、实际时间返回，`attemptedAt` 取开始采集时间。过滤 `tencent-tokenhub` 后 37 个报价身份中 4 个已选均为 `unchanged`，含 Hy3 Preview 的 `billedAsModel=hy3` 和切换时间。其余 33 个上游 USD 身份均为 `not-registered`，含 3 个已有独立官价的型号。该适配器仅核对 Hy3 迁移，无法发现上述两次将来的下线。此次是离线回放。
2. **候选行解析。** 在内存中逐次向 `adapter.targets` 追加一个从首项复制、改成目标 ID、临时报价 ID 与 group 的对象，调用 `adapter.parse` 读取 G 并提供 A2391，随后移除。30 个缺口中 **18 个**能机械提取单档三项，包括上面两处冲突。**12 个**失败，分别是 3 个翻译和 1 个直供 Pro 同格多 ID 无法整格相等，另 4 个峰谷、1 个阶梯、3 个双 TTL 被收费条件校验拒绝。翻译还需允许仅两项。不能把机械解析成功当作官方条件审核通过。
3. **表达能力。** 按 G 五列有值才赋 `input/output/cache_read/cache_write/cache_write_1h`，对双行分别加入 `schedule` 或 `tiers`，用固定 [`buildBillingExpr(cost, {})`](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/billing/expr.ts#L376-L449)做离线形状试算。34 个目录身份均能产生算式且无编译警告，含按 Hy3 计的旧键及两条仅按表内值试算的冲突行。4 个已选算式逐字等于固定导出。核对[独立 TTL](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/billing/expr.ts#L130-L157)、[阶梯](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/billing/expr.ts#L179-L204)和[时区窗口](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/billing/expr.ts#L335-L361)，例如 K3.1 Pro HighSpeed 的 `cc/cc1h` 系数为 26 / 52，M3 判断为 `len <= 512000`。实际协议计量与供应商账单仍未验证。
4. **建议顺序。** 先审在用 Hy 的两次迁移和两处公告冲突。无冲突的 16 个单档三项可先进入报价审核，包括普通 `deepseek-v4-pro`、5 个 GLM、`hy4-flash`、4 个 Kimi K2、2 个 MiMo 2.6、MiniMax M3.1 Flash 和 M4、`step-5`。随后按上述 12 项分别扩充解析和测试，覆盖错地域、合并格、缺档、TTL 互换、原价折扣、起止边界及迁移条件。冲突项等待腾讯补证。

按固定 `coverage.models[].nativeKey` 精确连接[选价](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)和[正式导出](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)，上文 **16 个已由其他供应商占用、14 个未选**的分组不变。纠正改名方向，[批准映射](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L18-L26)只将 DeepSeek 自家 `deepseek-flash` 映为公开键 `deepseek-v4.1-flash`。腾讯同名原生键已被该自家报价占用，腾讯调用参数不反向改名。保留点号、连字符、大小写和斜线。对 16 个既有键维持选价，对 14 个未选键分别决定区域展示和是否另行审核接入。尤其 `step-5` 还与阶跃国内待补项共享同名键。建议保持本票开放，追踪上述冲突及有条件迁移，展示或选价范围交由用户决定。

### 原始 HTTP 证据与复核

下表为 2026-12-04 公开 GET 的最终 URL，全部 HTTP 200。普通 curl 有时只取得约 1 KB 的中间页，交给原解析器会报广州表缺失，必须检查正文。此次用全新 Chrome 158 浏览器上下文，记录实际含目标文档的主导航响应，保存 Playwright `response.body()`。另用 Node 22.22.3 `fetch` 直接读取同一价表得到 N。SHA-256 对 HTTP 解压后的完整正文计算，未重建 DOM、提取正文或规范换行。原文仅供本地复核。

两次整页哈希不同，广州在线价表相同。复算时去除脚本，按[适配器地域与表头条件](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/tencent-cn.mjs#L29-L48)定位唯一表，并核对广州为活动标签且对应活动内容，排除新加坡及批量表。以[原表格工具](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/lib/domestic-tables.mjs#L1-L26)读取该表，含表头和空格占位，计算 `SHA256(UTF8(JSON.stringify(table.map(row => row.map(c => c.text)))))`。G、N 均得 `65833adb6e58295fb9538267f5e0f1f29e876c59ccf76929476790c26e0baec3`。该摘要只核对表格文本。再展开 `rowspan=2` 与下行对应空占位，按调用参数格内分行拆成完整 ID，逐档核对条件、五列、日期公告与 M 中的能力。动态页面变化时仍须重审表外条件和公告。

| 官方依据 | 获取时间 UTC | 字节 | SHA-256 |
|---|---|---:|---|
| G · [模型价格（Chrome）](https://cloud.tencent.com/document/product/1823/130055) | 11:05:56 | 4390688 | `d9f400ad11d181af10c313c4ad54cc56a2aabbddb1a2473e2a658b05076c7354` |
| N · [模型价格（Node）](https://cloud.tencent.com/document/product/1823/130055) | 11:11:03 | 4390688 | `49e9162bf0ea3901061fb7cbf693d9321de09e8641efa1c0bc17232fe9cf31c6` |
| E · [接口地域](https://cloud.tencent.com/document/product/1823/130078) | 11:05:58 | 563867 | `1a8d99ca02019fe1eacf57e5f1a0b9d246ff7faeb31806e8e35d8fcbe377d1e2` |
| M · [模型列表](https://cloud.tencent.com/document/product/1823/130051) | 11:06:35 | 1411451 | `66b15af972d3f3d14a9b8c565c43c164dd496212f6f1511548adef3a5c23d18f` |
| B · [计费方式](https://cloud.tencent.com/document/product/1823/130054) | 11:06:33 | 389995 | `912d5b16a942f6ab74498c76ae9926cecf3992710c4c71eb7f8cf8506b0d63df` |
| L · [语言模型协议](https://cloud.tencent.com/document/product/1823/130079) | 11:07:32 | 564579 | `b6feb3a361c47b8a8c9e98e32ee6a7de6c25c53ea7cf391edc28743dedd79397` |
| J · [批量推理](https://cloud.tencent.com/document/product/1823/130849) | 11:07:41 | 625638 | `40c7a2da8b6ece7d2b7c81748fb5c8ff0a76fd7f050094602daeb92b6d03a93d` |
| K · [Kimi 调用指南](https://cloud.tencent.com/document/product/1823/132232) | 11:07:17 | 3070647 | `d5cd9b3de65427c636fa73e7bef273c41175c9f8bc667bbb1b2c755492e86553` |
| O · [Chat 字段](https://cloud.tencent.com/document/product/1823/135872) | 11:07:30 | 2627693 | `9fb6bc135e62f829c89a07ac39756396b392ad3bc15ecb5e0bb213f3942ea060` |
| P · [Messages 字段](https://cloud.tencent.com/document/product/1823/135874) | 11:07:28 | 2791163 | `b3da910fa281e71ef19f0e862f88f2463da64332094affa5c31cd384a0369a47` |
| X · [MiniMax 指南](https://cloud.tencent.com/document/product/1823/132246) | 11:07:26 | 2849599 | `58e9a2b16a8e90664185c297332b42580dda54f7c0eb30d5c8e07643c5c277b9` |
| I · [MiMo 指南](https://cloud.tencent.com/document/product/1823/138677) | 11:07:50 | 3566608 | `38eda445f17b42a8690c0a31410d5b60e3c92cf677447707a18a9ecaaad4fec1` |
| D · [产品动态](https://cloud.tencent.com/document/product/1823/130675) | 11:07:23 | 568567 | `c86976ee9bf82de0a629131d70c03cd11fad4ae0a787a55f1ae457d59d4d57ef` |
| Y · [DeepSeek 指南](https://cloud.tencent.com/document/product/1823/132248) | 11:07:37 | 3410665 | `4bdc947cef1d7e4e41d9e028ff913a8f9f8af19741ec640b8f77ceaa3773921d` |
| T · [产品公告索引](https://cloud.tencent.com/document/product/1823/130758) | 11:07:21 | 384977 | `9e968dad1a62bf31735a639ced18eba39185c5c91023887b50e1d6ffbef0263c` |
| A2391 · [Hy3 Preview 迁移](https://cloud.tencent.com/announce/detail/2391) | 11:06:00 | 41740 | `2808fab475033fad44b491d971f11060158d4e6957e61ca925e6a7b7fa630da8` |
| A2559 · [Hy4 Preview 下线](https://cloud.tencent.com/announce/detail/2559) | 11:07:51 | 72468 | `b4f1f5a8ef5624793516361e2b22079c14e9983d19c958f0911aba2c9f647e0f` |
| A2602 · [Hy3 等下线](https://cloud.tencent.com/announce/detail/2602) | 11:08:04 | 96395 | `c939eaca3362f0eaa784a18e2978e30deb273333e4fa659c0e1a2a056fe2ae05` |
| A2494 · [MiMo 迁移](https://cloud.tencent.com/announce/detail/2494) | 11:07:54 | 42831 | `ba075ed8f02e2a87decb2f956c5166e4e7c47f6ab03b63a2b6540ff14bfeb1bd` |
| A2542 · [Step 5 Preview 调价](https://cloud.tencent.com/announce/detail/2542) | 11:07:52 | 35252 | `6c6863cfc3dd2b9eabfd50bfc25c0a645510a28ecac9c4f239f12104fe1a1851` |
| A2590 · [阶梯 K 值调整](https://cloud.tencent.com/announce/detail/2590) | 11:07:49 | 46868 | `fbf89aa5c5c780223350fcb225557684b62bdbbbdc690a587fe22c36f1153f0b` |
| A2449 · [原厂峰谷](https://cloud.tencent.com/announce/detail/2449) | 11:07:58 | 32577 | `f3f471d09a7e4b6fe7abe9bfaef8ab4a743c3827c0de5ac6606b9e80b9f37c0e` |
| A2492 · [非原厂峰谷](https://cloud.tencent.com/announce/detail/2492) | 11:07:56 | 35256 | `21b1c52320b174a23a444fffbdeb8e20f8b1b97b73c02204bf894fd69eb98ee9` |
| A2516 · [直供 Flash 升级](https://cloud.tencent.com/announce/detail/2516) | 11:08:00 | 26921 | `9e4df632f68d458c7faaf27954544d6f8c380e51da8f506b43bb8e89d44d92d5` |
| A2568 · [旧直供 ID 下线](https://cloud.tencent.com/announce/detail/2568) | 11:08:02 | 77285 | `6045090143dc624fe88e7099d8741fbf7cae5266181f5ecc3982410dd486e519` |
| A2538 · [原厂搜索计费公告](https://cloud.tencent.com/announce/detail/2538) | 11:08:06 | 46895 | `b81d778fd392b819d5b2dba5e45dd8accf3c1c9e8d62b3443e8d525f0d49769b` |
