# Z.AI 国际按量价与缓存证据复核

2026-12-07 北京时间复核。[#146](https://github.com/naoshengyun/llm-metadata/issues/146) 的 13 个国际上游报价仍触发零值展示阻断。其中 **12 款有精确官方行，36 项 USD 原价与固定上游相符**。官网把缓存存储标为限时免费。公开标准 Chat 只给出普通输入、命中和输出三项计费口径。另 1 款 `zai/glm-5v-turbo` 仍缺当期国际原价及缓存存储条件，也未找到具名停用或迁移公告。范围与 12 月 4 日相同，本轮将结论重新绑定到 [PR #155](https://github.com/naoshengyun/llm-metadata/pull/155) 的公网版本。[官方价表](https://docs.z.ai/guides/overview/pricing.md) · [缓存指南](https://docs.z.ai/guides/capabilities/cache.md) · [12 月 4 日研究](https://github.com/naoshengyun/llm-metadata/blob/f7be836484543b9c346ccc4eaefcf77be4a31f99/docs/research/2026-12-04-zai-limited-free.md)

## 固定发布上的实际范围

[公网 current.json](https://naoshengyun.github.io/llm-metadata/current.json) 在核对时指向发布 `c9160bc29b0927295607274ed6e3016295b439afa65b9bc67d3efdb77f9a5929`，源码为 #155 merge commit `9b7ca0d6477edec7d1cb0dab9727559a71ecdd8d`，固定上游为 `f110173507b86c44978de304f15158f4f8cb6669`。固定 manifest 原始 SHA-256 为 `adc1f741b105b7ba5bb542cab2d8699f1799b29e2e6a288810be4c2172dcb92a`，与 current 一致。按该 Manifest 核验了展示覆盖、报价覆盖、选价和 New API 导出的字节数与哈希。源码的 `cny-pages/verified` 指向 run 47748929298 第 1 次运行，状态为 success。[固定 manifest](https://naoshengyun.github.io/llm-metadata/versions/c9160bc29b0927295607274ed6e3016295b439afa65b9bc67d3efdb77f9a5929/manifest.json) · [Pages 验证](https://github.com/naoshengyun/llm-metadata/actions/runs/47748929298/attempts/1)

在展示覆盖的 `sourceRecords` 以 `providerId=zai`、`sourceType=upstream` 和 `notDisplayedReason=regional-display-blocked:unverified-zero-charge` 筛选，得到下列 12 款和 `glm-5v-turbo`。按完整 ID 联结报价覆盖和正式选价。13 条均为 `not-selected`、无展示组，原始上游 `upstreamReportedCost.cache_write` 与 `sourcePrice.cache_write` 均为 0，上游公式都含 `cc * 0`。逐键核对后，13 个正式价目的身份仍为国内 `cn-zhipu-<ID>-standard`，各自公式与正式导出逐字一致。导出共 227 键，SHA-256 为 `2d1b1681b3f7547943001e4865b926e00d6a42ddd5d19ebc5603337ecd593550`。另核对 `glm-4.6v-flash`、`glm-4.7-flash` 两个全 `Free` 上游展示，以及 `glm-5.3-flashx-legal` 的精确延期。[展示覆盖](https://naoshengyun.github.io/llm-metadata/versions/c9160bc29b0927295607274ed6e3016295b439afa65b9bc67d3efdb77f9a5929/display-coverage.json) · [报价覆盖](https://naoshengyun.github.io/llm-metadata/versions/c9160bc29b0927295607274ed6e3016295b439afa65b9bc67d3efdb77f9a5929/coverage.json) · [正式选价](https://naoshengyun.github.io/llm-metadata/versions/c9160bc29b0927295607274ed6e3016295b439afa65b9bc67d3efdb77f9a5929/selection.json) · [正式导出](https://naoshengyun.github.io/llm-metadata/versions/c9160bc29b0927295607274ed6e3016295b439afa65b9bc67d3efdb77f9a5929/api/newapi/ratio_config.json)

## 12 个精确价目

身份为 `zai/<完整 ID>`，国际标准按量端点为 `https://api.z.ai/api/paas/v4`，Chat 路径为 `/chat/completions`。本轮另外核实了厂商的 API Key 指南。自 2026-10-16 起，新建标准 API Key 与 Coding Plan Key 的计费身份由密钥类型确定。指南也单列了历史兼容密钥使用该标准端点时的账户余额或适用用量包计费。订阅、国内站及其他协议的价格和计量条件各有适用范围。[国际端点](https://docs.z.ai/api-reference/introduction.md) · [标准 API Key 指南](https://docs.z.ai/devpack/notice/api-key-management.md) · [Chat 规范](https://docs.z.ai/api-reference/llm/chat-completion.md)

读取当前官价最新、文本、折叠文本及折叠视觉四表。每个目标按完整 ID 忽略大小写匹配，且只出现一次。行号取未经处理的 Markdown 正文。三列金额为未打折 **USD/百万 Token**，36 项逐值与本次固定发布上游原值对照。12 行的存储栏均为 `Limited-time Free`。价卡对其中 `glm-5.4`、`glm-5.3-flash`、`glm-5.2`、`glm-4.6v` 给出相同金额与存储状态。公开 FAQ 里的 `glm-5.3-flash` 五折活动已于 2026-09-09 24:00（UTC+8）截止。[官价 Markdown](https://docs.z.ai/guides/overview/pricing.md) · [官网价卡](https://api.z.ai/api/biz/operation/query?ids=1163,1164,1166) · [官网 FAQ](https://api.z.ai/api/biz/operation/query?ids=1165)

| 模型 ID | 官价行 | 普通输入 | 命中 | 输出 |
| --- | ---: | ---: | ---: | ---: |
| `glm-4.5-air` | 68 | 0.20 | 0.03 | 1.10 |
| `glm-4.5v` | 83 | 0.60 | 0.11 | 1.80 |
| `glm-4.6v` | 80 | 0.30 | 0.05 | 0.90 |
| `glm-4.7` | 32 | 0.60 | 0.11 | 2.20 |
| `glm-4.7-flashx` | 65 | 0.07 | 0.01 | 0.40 |
| `glm-5` | 31 | 1.00 | 0.20 | 3.20 |
| `glm-5.1` | 30 | 1.40 | 0.26 | 4.40 |
| `glm-5.2` | 29 | 1.40 | 0.26 | 4.40 |
| `glm-5.3` | 18 | 1.40 | 0.26 | 4.40 |
| `glm-5.3-flash` | 19 | 0.15 | 0.03 | 0.50 |
| `glm-5.3-flashx` | 20 | 0.37 | 0.075 | 1.25 |
| `glm-5.4` | 17 | 1.40 | 0.26 | 4.40 |

## Chat 收费用量与存储限免

- 官方指南第 9–16、424–445 行说明标准 Chat 自动识别并建立隐式缓存，过期后重新计算。第 454–480 行按普通新输入、命中和输出分别计费。首次建立缓存的新内容随普通输入计费。未找到同一端点服务档有可选择的显式缓存价目、独立写入单价、明确 TTL、续期计费或限免结束时间。[缓存指南](https://docs.z.ai/guides/capabilities/cache.md)
- Chat 规范第 520–538 行和 OpenAPI 的响应结构给出 `usage.prompt_tokens`、`usage.prompt_tokens_details.cached_tokens`、`usage.completion_tokens`。按指南算例，普通输入取总输入减命中，三项原价分别乘对应 Token 数后除以一百万。例中总输入 2,000、命中 1,200、输出 500，对应普通输入 800、命中 1,200、输出 500。指南的示例折扣比例只服务于算例，逐型号费率取价表。公开 Chat schema 未定义独立写入量或存储时长，其他协议及 New API 实际路径的用量映射仍需各自核实。[Chat 用量规范](https://docs.z.ai/api-reference/llm/chat-completion.md) · [OpenAPI](https://docs.z.ai/openapi.json) · [缓存计费算例](https://docs.z.ai/guides/capabilities/cache.md#billing-information)
- `Limited-time Free` 仅出现在这 12 行的存储栏。12 月 3 日批准的规则要求限免项只留原始核价证据，报价、公式及展示省略其收费项。上游零值继续供审计。以后价表出现独立费用、收费含义变化或条件缺失，须核价失败并转审核。既有上游 `cc * 0` 会影响某些用量拆分，旧公式的语义风险有上一次的离线算例。[来源登记](../requirements/CNY-SOURCE-REGISTRY.md#2026-12-03-一律按官方未打折价报价) · [12 月 4 日离线算例](https://github.com/naoshengyun/llm-metadata/blob/f7be836484543b9c346ccc4eaefcf77be4a31f99/docs/research/2026-12-04-zai-limited-free.md#离线验证省略写入项的影响)

## glm-5v-turbo 继续待核

- 官方型号页仍返回 200，原始 SHA-256 与 12 月 4 日一致。第 347–364 行使用精确小写 ID 在同一国际 Chat 端点演示图片输入。2026-04-02 官方发布记录也链接该国际型号。2026-09-02 的停止维护声明指的是 GLM-V 代码仓库。现行 OpenAPI 的 10 款 Chat 请求枚举省略目标，同样省略目前有精确官价的 `glm-4.6v`。型号示例和枚举只提供文档证据，实际可调用状态未测。[官方型号页](https://docs.z.ai/guides/vlm/glm-5v-turbo.md) · [OpenAPI](https://docs.z.ai/openapi.json) · [GLM-V 固定发布记录](https://github.com/zai-org/GLM-V/blob/e584620b056a03545f3038cb7e7f8d83fc67fc14/README.md#L34-L37)
- 开发者 Markdown 和 HTML 价表、官网按量价卡和 FAQ、API 产品卡与用量包均未出现该型号的国际按量价。官网 Pricing 和 API 产品页中关于该型号的匹配来自型号文档链接。官方更新记录、GLM-5.4 迁移指南、文档索引与全文索引未给出目标的具名停用或迁移时间。相对 [#146 第三轮](https://github.com/naoshengyun/llm-metadata/issues/146#issuecomment-7410184643)，本轮没有新增可认定该型号定价或退役的证据。固定上游中的 `1.20 / 0.24 / 4.00` 仅可追溯原记录。[官网 Pricing](https://z.ai/pricing) · [API 产品页](https://z.ai/model-api) · [公开用量包](https://z.ai/usage-bundles) · [更新记录](https://docs.z.ai/release-notes/new-released.md) · [迁移指南](https://docs.z.ai/guides/overview/migrate-to-glm-new.md)
- 这一条仍需同端点、同 ID 的当期 USD 普通输入、命中、输出及存储计费条件，或列明精确型号、端点及生效时间的官方停用或迁移公告。12 款现有官方证据可独立用于逐项审批。此次以公开 HTTP GET 和离线解析核对，未调用模型接口或账户服务。[#146 研究范围](https://github.com/naoshengyun/llm-metadata/issues/146) · [区域展示审批规则](../adr/0011-separate-regional-display-and-unified-selection.md)

## 原始响应 SHA-256

以下响应于 2026-12-07 04:43–04:44 UTC 读取，最终 URL 返回 HTTP 200。请求使用 `Accept-Encoding: identity`，对保存的原始正文计算 SHA-256（转换、解 JSON 或解析 Markdown 之前）。官价正文与 [12 月 4 日固定响应](https://github.com/naoshengyun/llm-metadata/blob/9b7ca0d6477edec7d1cb0dab9727559a71ecdd8d/tests/fixtures/official-check/zai-2026-12-04.gz)解压后逐字节相同。缓存、Chat、型号页、OpenAPI、更新和迁移文档以及官网三份动态数据也与 12 月 4 日登记的 SHA-256 相符。官网动态数据先解外层 JSON，再读取对应 `operationId` 的内嵌 `content` JSON。按量价卡取 1163 和 1164，1166 为订阅内容。

| 原始响应与定位 | 字节 | SHA-256 |
| --- | ---: | --- |
| [开发者国际价表 Markdown](https://docs.z.ai/guides/overview/pricing.md) | 3,075 | `47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f` |
| [开发者国际价表 HTML](https://docs.z.ai/guides/overview/pricing) | 152,911 | `b6e3d128bda58b6ee374e36fc53294ade6f7d537644b49cd2afed3c1699de37e` |
| [国际端点说明](https://docs.z.ai/api-reference/introduction.md) | 8,170 | `03db41204202ffecddaf41ae017e9c3865e6e6759c7e39e1c8d2e089a4581c89` |
| [API Key 指南，第 11–23、41–56 行](https://docs.z.ai/devpack/notice/api-key-management.md) | 7,529 | `5e487aa8e2f99171733f112c558610a0fbe0a24a101a9411453a6cd26eb866e7` |
| [缓存指南](https://docs.z.ai/guides/capabilities/cache.md) | 16,874 | `f8a6ec50993c2767e2e07f52566613050a096094757a11e4beab3e5952620b31` |
| [Chat Completion](https://docs.z.ai/api-reference/llm/chat-completion.md) | 35,678 | `e7d934a503b38665232690a42a292e35ceda1f30c49eac87f22b3255ab439deb` |
| [GLM-5V-Turbo 型号页](https://docs.z.ai/guides/vlm/glm-5v-turbo.md) | 29,058 | `525bd4b527358b11a6f4d1d2c7b217381cb87e4b28ab909fb89a7c76be78f2aa` |
| [国际 OpenAPI](https://docs.z.ai/openapi.json) | 137,184 | `e61eae3e88f3d10f7cab7d8eac35bdcd1453be857af21f15ec018af2a80355d1` |
| [文档索引](https://docs.z.ai/llms.txt) | 9,103 | `5ce7c67710ead25140bc48b3510f3e93540fcba742572c6c0a011e8763560ae7` |
| [文档全文索引](https://docs.z.ai/llms-full.txt) | 609,142 | `837c1d5784a8e68c8a524f38461db58ae8cba98cea543998ca6abc7691a5d8a9` |
| [国际更新记录](https://docs.z.ai/release-notes/new-released.md) | 5,161 | `b8c6fd0aca992008fe4fae82f4c20f96164e6abdd8af78ced9bc360e06434b1b` |
| [迁移指南](https://docs.z.ai/guides/overview/migrate-to-glm-new.md) | 7,661 | `fe99de615210a7b486ebf31c1beecd2ffc72e60e712f48ab8a1d3fd49a37e417` |
| [官网价卡 1163、1164、1166](https://api.z.ai/api/biz/operation/query?ids=1163,1164,1166) | 5,476 | `592418d78bafcde71bb6156487603e45668dd11bdef552a4a1e34b51d46282d2` |
| [官网 FAQ 1165](https://api.z.ai/api/biz/operation/query?ids=1165) | 5,877 | `619c1391bb4761a7fb4d61e63bcb72b673e4756a536bc63075b54ddcd6cc928e` |
| [官网 API 产品卡 1167](https://api.z.ai/api/biz/operation/query?ids=1167) | 2,255 | `f8ad8856e00b32a7c5bb40ba4984fbf8da5025c070ecd4b74c080b92d3c5b917` |
| [公开用量包产品目录](https://api.z.ai/api/biz/product/public/overview?productFunctionType=ALL&channel=2) | 2,463 | `63684d8fb4a00d115e685c3cb980078988496027ef9cdb3a8409398c8d4117f0` |

## 展示门禁与离线复核

1. **当前入口。** 固定发布中的 13 个原生计费键全部选中各自的北京 `zhipuai` 自有价目。12 条国外原价具备独立核价输入，当前上游价目的 `cache_write: 0` 和 `cc * 0` 原样保留，用于审计。现有上游展示会阻断未核实零值。#155 已有按价格身份单独批准自有官价展示的入口，但通用隐式缓存验证还要求填写 `cacheWriteIncludedInInput`、`cacheTtl` 和正数 `cacheMinimumInputTokens`。Z.AI 指南说明了自动命中和过期，未给出最小输入量或固定有效期。使用当前入口不能靠猜门槛或套用其他供应商的条件过关。后续实施可审核只适用于这 12 个精确国际价目身份的收费校验，要求三项实收费率与官方证据逐项对账，并如实省略未公布字段，保持通用 R3 和已核全免费路径。[当前上游展示守卫](https://github.com/naoshengyun/llm-metadata/blob/9b7ca0d6477edec7d1cb0dab9727559a71ecdd8d/scripts/pricing-view.mjs#L943-L973) · [自有官价公式守卫](https://github.com/naoshengyun/llm-metadata/blob/9b7ca0d6477edec7d1cb0dab9727559a71ecdd8d/scripts/pricing-view.mjs#L1023-L1055) · [精确价目批准入口](https://github.com/naoshengyun/llm-metadata/blob/9b7ca0d6477edec7d1cb0dab9727559a71ecdd8d/scripts/pricing-view.mjs#L1091-L1136)
2. **公式与协议。** 官方 Chat 示例的用途是按 `prompt_tokens - cached_tokens`、`cached_tokens`、`completion_tokens` 分别计价。用官方示例的 2,000 输入、1,200 命中、500 输出和 GLM-5.4 实际原价计算，三项费用合计为 **0.003632 USD／0.025424 CNY**。固定 rc.50 的非 Anthropic 路径在表达式引用 `cc` 时也会从 `p` 扣掉缓存写入。如合成输入再上报 100 个写入 Token，当前上游的 `cc * 0` 会得到 **0.024444 CNY**，只对官方公开 Chat 的三个用量字段计价仍为 **0.025424 CNY**。差额 **0.000980 CNY**。此算例依据源码及静态用量，实例兼容性留待独立验收。[官方缓存计价示例](https://docs.z.ai/guides/capabilities/cache.md#billing-information) · [固定 New API 用量映射](https://github.com/QuantumNous/new-api/blob/f2aa91232ed3e5878a614762ace6736a2b74257f/service/tiered_settle.go#L110-L132)
3. **核价回放。** 用项目实际 `checkOfficialPrices` 对 #155 固定候选及 12 月 7 日价表离线回放。11 个已注册且有精确行的目标因限免分支返回 `failed`，`glm-5.4` 为 `not-registered`，`glm-5v-turbo` 为缺精确行的 `failed`。另在内存把 GLM-5.3 的存储价格格换成收费数值，回放返回该价目 `failed`，生成零项正式变更。后续实现应为独立国外展示报价注册核价目标，继续测试从限免变为收费时，该精确价目进入审核。保留两条已核全免费规则、Legal 延期和 `glm-5v-turbo` 缺口。[当前适配器](https://github.com/naoshengyun/llm-metadata/blob/9b7ca0d6477edec7d1cb0dab9727559a71ecdd8d/scripts/official-sources/zai-international.mjs#L72-L111) · [已批准的限免规则](https://github.com/naoshengyun/llm-metadata/blob/9b7ca0d6477edec7d1cb0dab9727559a71ecdd8d/docs/requirements/CNY-SOURCE-REGISTRY.md#2026-12-03-一律按官方未打折价报价)
4. **固定验收。** 从公网重新下载并校验 Manifest 列出的 120 个固定文件。现行下载、固定下载和 #155 前驱的 `ratio_config.json` 逐字节相同，共 35,789 字节、227 个正式键。单独检查了 13 款的三语目录元数据和各北京选价，国外展示未来不得改变 `selectedQuoteId`、`publication_expr`、Price API、正式下载或实例。[公网指针](https://naoshengyun.github.io/llm-metadata/current.json) · [Pages 运行](https://github.com/naoshengyun/llm-metadata/actions/runs/47748929298/attempts/1) · [验证回执](https://github.com/naoshengyun/llm-metadata/actions/runs/47748929298/artifacts/16029870008)

复查数据：`public-readback.json` SHA-256 `62c183905c1b5857ca9771b815702a3a6a87a8755760189fec899398ee3c07b0`，`zai-matrix.json` SHA-256 `0515d619a4cbd4be1ba92378aa971c781c0af32b4096c8bc2df3e9d829ebba52`，`official-check-replay.json` SHA-256 `2944085c8c784206a8d2f97ebd7965c42ef5f05418809f7b87f37629b87ee885`。
