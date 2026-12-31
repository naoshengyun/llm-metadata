# 统一 CNY：需求、决定与证据的唯一来源

业务阅读入口见 [领域导航](../domain/README.md)；行情列表、详情与三语展示约定见 [报价展示契约](CNY-PRICE-DISPLAY.md)。[历史索引](../domain/DECISION-HISTORY.md)链接后续决定与固定验收，不把历史运行状态当作实时状态。

现行增量以 [GitHub 规范 #34](https://github.com/naoshengyun/llm-metadata/issues/34) 为准。下方 v0.12 和 #29 材料保留各自的历史适用范围。需求记录：[需求记录：统一 CNY 官方价格源已批准基线与来源追溯](https://github.com/naoshengyun/llm-metadata/issues/5)；决策索引：[决策地图：统一 CNY 价格源的已确认选择与后续验收边界](https://github.com/naoshengyun/llm-metadata/issues/6)。本轮是既有批准的文档补充，不重访谈、不重造Spec、不重新派发T1—T7，也不改变业务选择。

## 历史 v0.12 维护来源与优先级

| 内容 | 唯一维护位置/责任 | 本仓库其他材料的用途 |
|---|---|---|
| 规范性需求、稳定AC及D/O/R适用性 | Planner维护obs专项Spec；当前批准基线v0.12 | [只读字节快照](snapshots/spec-v0.12.md)用于克隆后阅读；GitHub需求记录只索引，不维护第二份全文 |
| 原T1—T7拆解/Blocked by | Planner维护obs拆解v0.12 | [只读字节快照](snapshots/tickets-v0.12.md)及[追溯表](CNY-TRACEABILITY.md)；tickets/是历史实现记录，不是新增执行队列 |
| 原D01—D08及后续确认 | 原决策清单加本线程实际后续用户批准；[具名记录/状态索引](../planning/CNY-DECISION-INDEX.md)指向来源与GitHub记录 | 地图只作索引；已关闭确认记录不代替未定运营政策 |
| 领域词义 | 根[GLOSSARY.md](../../GLOSSARY.md) | 定义不承载实现细节、操作步骤或AC全文 |
| 难逆转架构选择的理由 | [ADR目录](../adr/)记录已确认选择与来源 | ADR不是另一个需求编辑入口；需求冲突交Planner，不由实现倒推批准 |
| 原价记录、来源URL/核对日期、候选选择 | [原价目录](../../data/cny/official-catalog.json)和[候选选择](../../data/cny/proposed-selection.json) | price-research文档是核对证据，不冒充自动持续现价；本次不更新价格 |
| 当前代码/托管/运行状态 | 固定PR/commit及独立QA、实际Actions/API回执 | 下方是2026-11-16核对点，不是永久实时状态 |
| 实际stg路径/确认 | [已审stg方案](../stg/CNY-INTEGRATION-ACCEPTANCE.md)及以后明确获批的路径级输入/意图 | [待定输入：所选 stg 目标、映射与实测条件](https://github.com/naoshengyun/llm-metadata/issues/10)和[待定确认：固定候选的实例应用与配置恢复意图](https://github.com/naoshengyun/llm-metadata/issues/11)保持开放；本轮不代填秘密或授权 |

原文件在`/Users/kohr/baymax_work/obs/outputs/qa/`；完整标题、实际版本/状态、SHA256及快照路径见[sources.json](sources.json)。Spec/Tickets快照与当前源文件逐字节相同，不能单独编辑；新需求由Planner更新唯一来源并产生新版本/新hash，随后追加新快照/审查，不改写已批准快照。需要改变AC时由Planner明确处理，禁止重编号覆盖旧义。

若原稿“未授权/未开工/owner待定”与后续已批准记录不一致，分别保留各自时点，使用明确后续批准判断当前授权。不得仅凭文件名含“草稿”否定已批准开发；也不得凭实现/PR已经存在反推未经记录的业务授权。原始不确定业务选择交Planner；纯状态以实际远程证据核对。

## 本轮读取的主材料

- Spec v0.12：[冻结副本](snapshots/spec-v0.12.md)，SHA256 `62af996b2d3136f34e17a86e5dd8887178addfee25cc572f355837ca5bf2af39`。
- 拆解 v0.12：[冻结副本](snapshots/tickets-v0.12.md)，SHA256 `fd4511a5ad5225d8b846f417035c24ac7879508fe0bb68ff0c6925ebbd1468f3`。
- 必要决策清单实际v0.12；覆盖矩阵实际v0.6；开发就绪差距报告实际v0.4。版本以文件读回为准，不把历史报告状态当当前完成状态。
- 找到的同步材料真实名称是`2026-11-16-脑生云llm-metadata-fork持续同步与维护边界.md`，状态proposed-for-planner。其定时、目录、发布及生成器参数示例是历史建议：当前实现先将原始USD归一为CNY，再用站内单位输出，不复制旧示例造成二次乘7；仅已确认布局和后续已审操作可作为当前决定。

快照内原Obsidian wikilink/frontmatter是原文的一部分，仍属于原vault上下文，不是本仓库待修复的相对Markdown链接；来源登记提供仓库可读入口。其余补充材料按原文件查询，不复制成另一套活正文。

## 后续用户批准的来源（不重新决定）

以下授权记录来自实施线程`8e06f49b-06f8-48e4-b20e-06b5092d3b46`实际原消息读回；messageId是内部追溯键，原消息访问受拥有者权限控制。PR/Actions只是执行证据，不能单独代替授权。

| 原消息/UTC时间 | 已批准内容 | 执行证据及界限 |
|---|---|---|
| `u9z3o25zqmdfbsyh2pmob53y` / 2026-11-16T09:55:54.610Z | “先做3吧，在这个组织仓库中做”并给出naoshengyun组织 | [组织fork与PR1](https://github.com/naoshengyun/llm-metadata/pull/1)；不是稳定价格源已经发布 |
| `cyknpwluwegdvceuplxa3j59` / 2026-11-16T10:25:57.076Z（宿主核实用户委派） | 按审查与规则集成原PR，独立配置，先审受控测试/候选CI；stg只准备方案 | [PR2](https://github.com/naoshengyun/llm-metadata/pull/2)、[PR3](https://github.com/naoshengyun/llm-metadata/pull/3)、[PR4](https://github.com/naoshengyun/llm-metadata/pull/4)；不部署/改价/付费调用 |
| `dkt89g3kod44n3jzkiwc1wja` / 2026-11-16T14:38:27.629Z | “如果PR审查没问题，就可以合并了” | 审查版本一致且规则满足可合并；不扩大为部署、价格发布/应用或付费调用授权 |

## 2026-11-16 实现/证据核对点（历史）

- 业务分支基线`f3ec5b79121b6f165355b34da2d2865536abd9f3`，PR1—4均已合并；纯镜像main仍`d9f6cf3d1b643ac186f1be82dfcab754505a9343`。本次文档使用独立分支，不更改这些运行配置。
- 原D开发独立审查、原价维护及实际远程PR审查通过绑定各自固定版本，报告不外推新commit。62条可表达原价及53候选范围核验，不是116排除资料穷尽事实认证、全136可售或141差5已解释。
- 手动[CI run43855884901](https://github.com/naoshengyun/llm-metadata/actions/runs/43855884901)独立通过：54测试、离线固定候选构建/下载校验，绑定`f5e02bb28e93a2a57a25ff069ff267f9f98e4b5e`，不是后续文档提交的CI。仅手动测试/候选workflow，未启用PR/push/schedule/自动同步/价格发布。
- 原候选`18098469191dc513e23644a1afbe59219ca3cfae908631f3b0794af25fc3b138`绑定source`d5a84ca10d8599343370c1541828439a56b8dd1b`；CI候选`5390a70419ebf58e4b1fc3ca4844b3d2e946c97c04674881a6d80068f1f72ad3`绑定f5。二者身份不同，确认不可通用，完整包仍incomplete。
- D验收完成范围、原版离线算例、隔离I、实际供应商usage/真实消费/O/R分别解释；受控CI运行与代码合并都不是上线完成。实际stg/生产仍未执行。
- 当前工作流隔离、API409修订和真实运行细节只维护在[CI运行手册](../ci/CNY-CI-ACTIVATION.md)，不在本索引另造可执行步骤。[AC/Ticket/seam映射](CNY-TRACEABILITY.md)保留D/O/R边界。

本轮没有新增需用户重选的D业务问题。Planner已核对AC-24为Spec横向约束，原票未显式分配，不追加原票AC或新任务。尚未决定的运营策略和输入见决策索引；它们只阻止相应后续O执行，不回溯阻止T1—T7开发。

## 完整上游目录与合格CNY价格增量（Spec v2.0，2026-11-17）

用户已选择仅用固定上游、缺价明确标注，并同步发布全部合格价格。新规范正文/批准记录/固定b755基线及hash见[独立来源登记](catalog-publication-sources.json)，对应现有[#29](https://github.com/naoshengyun/llm-metadata/issues/29)，不另建实施任务、不为文档整理设阻塞。旧v0.12、PUB-AC和43模型首发仅保留历史，不覆盖；新CAT-AC适用本增量。目录完整50/616与合格原生API键数量分开，旧fixed永久保留。


## 统一完整目录与自有官方价目（#34）

当前需求、延期和条件放行分别由 [#34](https://github.com/naoshengyun/llm-metadata/issues/34)、[#35](https://github.com/naoshengyun/llm-metadata/issues/35) 与 [#32](https://github.com/naoshengyun/llm-metadata/issues/32) 维护。统一构建采用固定的完整上游目录和经明确选择的完整自有官方价目。上游起点、逐文件哈希、原价、选择与规则见下表。旧快照和固定发布保留原身份。

| 当前输入 | 存放位置 |
|---|---|
| 上游版本、英文/中文/日文目录与原生配置 | [固定 24d3f35c 输入](../../data/upstream/24d3f35c/source.json) |
| 自有官方原价与当前选价 | [原价目录](../../data/cny/official-catalog.json) · [明确选价](../../data/cny/proposed-selection.json) |
| 上游输入指针、精确延期、币种纠错与撤价历史 | [统一构建政策](../../data/cny/unified-policy.json) |
| 本增量构建行为与候选交接 | [ADR 0005](../adr/0005-unified-official-cny-candidate.md) |

## Naoshengyun service scope

2026-11-19，用户确认脑生云不提供上一轮列出的 34 个模型，因此停止逐一核价，并从对客价目及 New API 同步候选排除。范围绑定 [PR #58](https://github.com/naoshengyun/llm-metadata/pull/58) 复核后仍失败或缺适配器的 34 个原生计费模型名。精确清单维护在 [统一构建政策的 `notOfferedModels`](../../data/cny/unified-policy.json)。

核价结果与目录状态标记为 `not-offered`。同名供应商价目不参与自动或显式选价。模型目录保留名称和元数据并标明脑生云未提供，价格差异和既有证据保留审计用途。适用范围按脑生云业务决定执行。历史发布、厂商退役、正式撤价和 #35 延期各按原契约追溯。#42 与 #43 按更新后的范围验收，之后启动 #46。

2026-11-19，用户确认脑生云已停止提供 MiniMax `image-01`，且不售卖向量嵌入（embedding）模型。MiniMax 中国和国际站的 `image-01` 目录身份均标记未提供。当前固定目录内的六个向量嵌入模型同样标记未提供。此前已有同步价的六个原生计费键退出候选，既有报价和原生计量证据保留供查阅。精确原生计费键见 [统一构建政策](../../data/cny/unified-policy.json)。

用户同时确认停止提供 `devstral-latest` 和 `devstral-medium-latest`。两条别名标记未提供，旧同步价移除，结束本轮别名核价。

脑生云原则上只向客户提供厂商最新型号。按用户确认及智谱停用公告，将 `glm-4.5`、`glm-4.5-x` 记为已废弃。当前目录只收录 `glm-4.5`，未收录的 `glm-4.5-x` 同样记录在生命周期政策中，以备后续上游同步核对。用户确认 `glm-4.6` 停止提供，按服务范围移除现行报价。[智谱型号页](https://docs.bigmodel.cn/cn/guide/models/text/glm-4.5)

国内外 Coding Plan、Token Plan、Step Plan 等订阅套餐整体退出当前目录。统一候选按上游 `subscription` 标记移除供应商及其模型，覆盖清单、三语目录和供应商详情统一执行此范围，并跳过官方核价。同型号的官方按量价目继续按既有规则处理。固定上游输入和已归档发布按原身份保留。

`dashscope-anthropic` 归入阿里云百炼中国站 `alibaba-cn`，两条官方价目引用仍区分 Anthropic 端点和原始报价身份。[阿里云接入地址](https://help.aliyun.com/zh/model-studio/base-url)

旧混元平台已下线，`hunyuan` 和其 `hunyuan-a13b` 模型退出当前目录。腾讯 TokenHub 使用 `tencent-tokenhub`，旧 A13B 的报价留作历史证据。[腾讯下线公告](https://cloud.tencent.com/announce/detail/2287) · [TokenHub 迁移指南](https://cloud.tencent.com/document/product/1823/131382)

### 2026-11-20 Seedance 2.5 同步范围

用户确认 `doubao-seedance-2-5-260628` 仅同步 480p、720p 和 1080p。4K 官价继续展示，等待官方 New API 和 Doubao 插件适配该型号。真实计费纳入后续统一验收，原始 4K 验收条件见 [#32](https://github.com/naoshengyun/llm-metadata/issues/32)。

### 2026-11-19 已废弃模型复核

用户确认，官方标记已废弃的模型退出 New API 价格 JSON。当前三语目录保留模型身份，显示「已废弃」并隐藏现行价格。覆盖记录保留原价和生命周期证据，固定历史版本按原身份保留。已明确通过旧 ID 路由至另一模型的记录，按原模型身份处理，替代型号使用各自价目。

| 供应商 | 本轮去向 | 官方证据 |
| --- | --- | --- |
| MiniMax 中国 | 当前中国区按量文本价格目录省略 `MiniMax-M2`。按用户指定的收录口径停止同步，历史发布价留作参考。 | [中国区当前定价目录](https://platform.minimax.cn/docs/pricing/overview) |
| 火山方舟 | `doubao-seed-1-8-251228` 已下线，公告时间为北京时间 2026-09-21 14:00。 | [方舟模型下线公告](https://docs.volcengine.com/docs/ark/model-deprecation-notice?lang=zh) |
| Google | `gemini-2.5-flash` 已明确废弃，12 月 1 日起自动路由。原 `gemini-3.5-flash` 与 `gemini-3.7-flash` 已从 AI Studio 撤下，旧 API ID 路由至后续型号。其余八条保留现状，包括已公告最早停用日期的 `gemini-2.5-flash-image` 和 `gemini-3.1-flash-lite`。 | [Gemini API 生命周期](https://aistudio.google.com/docs/deprecations) |
| Mistral | 九个固定或具名 ID 和官方点名已废弃的 `magistral-medium-latest` 退出同步，包括已标记废弃、退役日为 2027-04-30 的 `mistral-large-2512`。三个滚动别名 `devstral-latest`、`devstral-medium-latest` 和 `mistral-medium-latest` 的当前指向仍需核实。两个 Voxtral Small ID 的模型卡仍标 GA。 | [废弃模型目录](https://docs.mistral.ai/models#legacy-models) · [生命周期与滚动别名](https://docs.mistral.ai/inference/model-lifecycle) · [Voxtral Small](https://docs.mistral.ai/models/voxtral-small-25-07) |
| OpenAI | 本轮八个旧 ID 均列在 2026-10-23 下线表。仍有效的 `gpt-realtime-2.1` 官方 Standard 音频输入、输出和缓存输入费率为每百万 Token 32、64 和 0.40 USD。价目已取得，独立音频缓存用量仍待原生计费支持。 | [OpenAI 下线公告](https://developers.openai.com/api/docs/deprecations) · [OpenAI 价格](https://developers.openai.com/api/docs/pricing) |
| Upstage | `solar-pro2` 与 `solar-pro3` 的官方价卡标记服务于 2026-10-30 韩国时间结束。 | [Upstage API 价格](https://www.upstage.ai/pricing/api) · [型号历史](https://console.upstage.ai/docs/models/history) |

逐原生键的证据网址及原始响应 SHA-256 记录在 [统一构建政策的 `lifecycle`](../../data/cny/unified-policy.json)。

### #61 发布后的 14 条价目复核

公网版本 `8ff03ab541ae38d166acaa6da2f92017e61768b7ff4f24758a99e4f42b48290b` 对应 #61 合并提交。24 个废弃型号在英、中、日目录均有标记，价格 JSON 只移除了这 24 个键与 `MiniMax-M2`，其余 216 条表达式和模式与 #60 逐键一致。

| 模型 | 核查结果 | 官方证据 |
| --- | --- | --- |
| `gemini-2.5-flash-image` | 价格页明确标记已废弃，停用日期为 2027-03-15。目录标记废弃，从候选同步 JSON 移除。 | [Google 价格页](https://aistudio.google.com/docs/pricing#gemini-2.5-flash-image) |
| `mistral-medium-latest` | 官方配置指南将滚动请求 ID 绑定到 Medium 3.5，模型卡同时列出该别名与废弃状态。退役日期为 2027-04-30。目录标记废弃，从候选同步 JSON 移除。 | [Vibe 配置](https://docs.mistral.ai/vibe/code/cli/configuration) · [Medium 3.5](https://docs.mistral.ai/models/mistral-medium-3-5-26-04) |
| `gemini-2.5-flash-lite`、`gemini-3-flash-preview`、`gemini-3.1-flash-lite` | 缓存音频分别为 0.03、0.10、0.05 USD／百万 Token。显式缓存存储另收 1 USD／百万 Token 小时。原生结算缺独立的音频缓存读及存储计量。 | [Google 价格页](https://aistudio.google.com/docs/pricing) |
| `gemini-3.1-flash-live-preview`、`gemini-embedding-2` | 各自独立的视频输入费率为 1、12 USD／百万 Token。当前结算参数不能区分视频输入用量。 | [Google 价格页](https://aistudio.google.com/docs/pricing) |
| `lyria-3-clip-preview`、`lyria-3-pro-preview` | 标准付费分别为 0.04、0.08 USD／首。上一版的零价表达式移除。原版没有这两个模型的生成歌曲计量。 | [Google 价格页](https://aistudio.google.com/docs/pricing#lyria) |
| `voxtral-small-2507`、`voxtral-small-latest` | 具体型号卡仍标 GA，官方列文本 Token、音频输入分钟及缓存分钟。原生同步缺分钟计量组合。 | [Voxtral Small](https://docs.mistral.ai/models/voxtral-small-25-07) · [Mistral Standard](https://docs.mistral.ai/inference/pricing) |
| `gpt-realtime-2.1` | 官方标准音频缓存输入为 0.40 USD／百万 Token。原版结算有合计缓存与单列图片缓存，缺单列音频缓存。 | [OpenAI 价格](https://developers.openai.com/api/docs/pricing) |
| `devstral-latest`、`devstral-medium-latest` | 退役的 Devstral 2 模型卡列出两个别名，公开工具调用指南仍列 `devstral-latest`。当时公开资料未能确认两者的 API 指向。用户现已确认停止提供，按服务范围移除价格。 | [Devstral 2](https://docs.mistral.ai/models/devstral-2-25-12) · [工具调用](https://docs.mistral.ai/inference/conversations/function-calling) |

已有官方费率的 10 条保留目录及独立的 USD 报价证据，标记为原生计费不支持并退出候选同步 JSON。能力证据采用固定 [New API rc.50 计量参数](https://github.com/QuantumNous/new-api/blob/f2aa91232ed3e5878a614762ace6736a2b74257f/pkg/billingexpr/types.go) 和[结算映射](https://github.com/QuantumNous/new-api/blob/f2aa91232ed3e5878a614762ace6736a2b74257f/service/tiered_settle.go)。#42 和 #43 仍有范围内价目缺口，#46 以两票验收为前提。

### #62 发布后的核价范围

用户确认，音频业务的核价和计量补证延期至脑生云计划接入时。现有官方报价证据保留，先前移出的音频价目继续排除在 New API 同步 JSON 外。混合模态模型的非音频计量条件仍按 #42 和 #43 的验收标准核对。

百炼 `qwen3.8-flash` 和 `qwen3.8-max` 使用各自的官方型号页，分别保留北京人民币和新加坡国际站原始美元费率及两种缓存模式。北京区域的在线隐式缓存报价进入统一候选。其他报价保留区域和缓存模式身份。完整来源和逐费率见 [官方报价目录](../../data/cny/official-catalog.json)。[北京 Flash](https://help.aliyun.com/zh/model-studio/qwen3-8-flash) · [北京 Max](https://help.aliyun.com/zh/model-studio/qwen3-8-max) · [新加坡 Flash](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-flash#pricing) · [新加坡 Max](https://www.alibabacloud.com/help/en/model-studio/qwen3-8-max#pricing) · [缓存条件](https://help.aliyun.com/zh/model-studio/context-cache)

OpenAI 已将 `gpt-image-1-mini` 标为废弃，并列出 2026-12-01 停用日期。目录采用统一的已废弃状态，该模型继续排除在同步 JSON 外。[OpenAI 下线公告](https://developers.openai.com/api/docs/deprecations)

### 2026-11-24 参考价目展示范围

> 2026-12-04 起由下方“区域目录展示与 New API 单键选价分离（ADR 0011）”对未选中国外上游报价作窄化修订；OpenAI 后台 2h/8h 完成窗口卡片移除规则保持不变。

用户明确确认“去掉吧”，要求公开价格页不再展示未选中的上游目录参考价，以及 OpenAI Standard 后台 2h/8h 完成窗口卡片和导航。此次只缩小公开展示范围：原始上游资料、官方证据及覆盖账本继续保留内部追溯；上游来源本身是当前合法选价时仍显示准确主报价。常规 Standard/Batch/Flex/Fast/Ultrafast、既有阶梯、TTL 和收费条件不变，当前选价、原生计费配置与表达式不变。

### 2026-11-24 DeepSeek 四型号周历业务例外

用户明确批准仅 `deepseek-flash`、`deepseek-v4-flash`、`deepseek-v4-flash-vision-exp`、`deepseek-v4-pro` 按上游周历进入同步：北京时间周一至周五 09:00–12:00、14:00–18:00 为高峰，其余为低谷，忽略中国法定节假日和调休。Flash 低谷输入/输出/缓存读取为 1/4/0.02 CNY，高峰为 2/8/0.04；Pro 低谷为 4.5/13.5/0.15，高峰为 9/27/0.3，均为每百万 Token。上游 CNY 的 UTC 01:00–04:00、06:00–10:00 与上述北京时间窗口等价，不逆算 USD。

这是用户批准的业务偏差，不声称与官网“法定节假日全天低谷”规则完全一致。官网原金额、节假日证据和旧 ID 的 Flash 计费说明继续保留；政策中的 `weeklyScheduleExceptions` 只放宽上述精确 provider/endpoint 的四个型号，不放宽其他 unsupported、生命周期、延期或选择限制。日常核价按官网证据独立报告真实变价，不把该业务偏差误报为官方变价或自动撤销例外。

### 2026-12-31 DeepSeek 版本型号周历例外扩展

用户再次确认仅按 New API 可表达的时间段计费，并将 2026-11-24 的同一周历规则扩展到精确身份 `deepseek-v4-pro-0813` 与 `deepseek-v4.1-flash-1017`（provider `deepseek`，endpoint `https://api.deepseek.com`）：UTC 周一至周五 01:00–04:00、06:00–10:00 为高峰，其余时段为低峰；不按中国法定节假日或调休另行切价。它们只扩展为六个精确型号，不构成其他型号的通用授权。

2026-12-31 现场读取的 DeepSeek 官方页为 <https://api-docs.deepseek.com/zh-cn/quick_start/pricing/>，响应 SHA-256 `8324189b141d1faba155435088b26783d25444486ca672acdbf68ac8edd2b9a5`。官方仍以北京时间列出 09:00–12:00、14:00–18:00，并写明法定节假日低峰；本例外按固定 UTC 周历执行，保留官方原始条件和 Flash 当前由 `DeepSeek-V4.1-Flash-1214` 服务、按 `deepseek-flash` 计费的证据，但不声称对齐官网节假日切价。V4-Pro-0813 低/高峰 CNY 为 input/output/cache-read 4.5/13.5/0.15 与 9/27/0.3；V4.1-Flash-1017 为 1/4/0.02 与 2/8/0.04，均为每百万 Token。

### 2026-12-31 OpenAI Healthcare 未打折原价缺失

现场核对 <https://developers.openai.com/api/docs/pricing.md>，响应 SHA-256 `6afeb283f6b6c552a91a5157be8b1c81dc9090d0f189e1f7ad8988fbf4917030`。`gpt-6-luna-healthcare`、`gpt-6.1-terra-healthcare`、`gpt-6.3-astra-healthcare` 的 Standard 表行属于官网标明至少持续到 2026-12-31 的促销价；页面另列的 Fast 价目是不同服务档，不是未打折 Standard 原价。固定上游的三项 USD 数字与促销表一致，不能因为其被上游报告就当成正式原价。

三项仍纳入 OpenAI 官方核价适配器，但本候选在 `ineligibleUpstream` 中精确排除这三个上游促销报价，保留原始上游报告供审计，不生成 CNY 基础价、公开价格卡或 New API `billing_expr`。核价器继续报告促销价不可作为原价；只有官网为精确 Healthcare 型号公布未打折 Standard 价并核实完整上下文与缓存条件后，才可另行选价。

### 2026-12-31 GPT-6.3 Astra 长上下文音频输入费率

现场读取 OpenAI [Standard 价表](https://developers.openai.com/api/docs/pricing.md)，响应 SHA-256 6afeb283f6b6c552a91a5157be8b1c81dc9090d0f189e1f7ad8988fbf4917030；精确模型页 <https://developers.openai.com/api/docs/models/gpt-6.3-astra.md> 的响应 SHA-256 为 80500627f25b9deb1b49d732b50323a97fa3f43eb8969d459e8037ec4d20c45a。官网分别列出音频输入短档 USD 8/百万 Token、普通输入长档 USD 16/百万 Token，并规定超过 272,000 输入 Token 后整次请求的全部输入和输出适用长档；模型页确认 Astra 输入模态包括音频。因此长档音频输入按 USD 16，原币转 CNY ×7 后为短档 CNY 56、长档 CNY 112/百万 Token。

价目目录与官方核价适配器均记录 input_audio 短档 8、context_over_200k.input_audio 与 tiers[0].input_audio 长档 16；New API 公式在 len <= 272000 时按 ai * 56，超过阈值按 ai * 112。这项是计费输入的阶梯价，不是独立缓存费。

### 2026-11-24 Pages 两阶段完成状态

> 2026-12-02 起由下方“Pages 单次部署与增量公网读回”取代，原文保留。

用户明确选择“两阶段方案”：初始 `complete:false` 部署并经精确公网全量读回后，才能生成完成收据并提升根指针，再进行第二次部署和最终读回。候选验证状态与最终 `cny-pages/verified` 分开，完成收据绑定源码、release、初始证据和 run/attempt；固定 `versions/` 不变且不形成循环哈希。提升前及第二次部署前拒绝过期或并发替换。恢复接受两种已知失败 pointer，拒绝未知 pointer；用户接受短暂可见窗口和非绝对原子恢复边界。旧 `complete:false` 或缺字段指针保持兼容。这里的发布完成不等于目录覆盖完整、实例价格已应用或可售验收，详见 [ADR 0006](../adr/0006-two-phase-cny-pages-completion.md)。

### 2026-11-24 Qwen 显式缓存选择

用户确认“应该调成显式缓存。同时 newapi 计费最终走哪条路由传参数决定。”本次以北京 `qwen3.8-flash` 的完整 explicit 价目取代此前 implicit 默认：输入 0.8、输出 2.7、读取 0.1 不变，新增显式创建 1.25 CNY/百万 Token，TTL 300 秒及命中刷新条件保留。两模式前三项相同，普通/隐式请求 `cc=0` 不变，显式创建按实际用量补费。

另外九个完整 explicit 候选的读取价不同。统一 explicit 对客基准在技术上可行且不需要 New API 核心改动，但其读取单价变化尚待用户最终确认，因此本轮保持 implicit；只有要求逐请求精确匹配 implicit/explicit 两种官方费率时，才需要可信 cache mode 分路。`qwen-max`、`qwen3.8-omni-flash`、`qwen-plus-character` 缺完整证据不猜值，原四个 explicit 选择及其它地区/端点不变。逐键价格、协议用量和适用边界见 [Qwen 缓存选价与实际计量边界](QWEN-CACHE-MODE.md) 及 [ADR 0007](../adr/0007-qwen-explicit-cache-baseline.md)。

### 2026-11-25 Qwen 统一显式缓存批准

用户明确选择“展示和计费都统一为显式缓存”，解除上一节九键 pending，批准北京 `qwen-doc-turbo`、`qwen-flash`、`qwen-plus`、`qwen3-coder-flash`、`qwen3-vl-plus`、`qwen3.7-flash`、`qwen3.7-max`、`qwen3.7-plus`、`qwen3.8-max` 选用各自完整 explicit 价目。210 个原生键只改变这九条表达式，其余 201 条表达式和全部模式逐项不变；Flash 及原四个 explicit 选择保持正确。

本次采用统一 explicit 对客基准，不增加 cache mode 分路或跨仓核心改动，不声称逐请求匹配两套上游成本。主表展示 input/output/cache read/cache write，显式模式、TTL、地区/端点、阶梯、Standard/Batch 服务档及收费限制按证据保留；implicit 原始价目仅放入折叠审计，不再并列默认。缺完整证据的三键和国际站维持原选择。逐档原价、真实六 handler 离线用量验证及三语展示边界见 [Qwen 缓存选价与实际计量边界](QWEN-CACHE-MODE.md) 和更新后的 [ADR 0007](../adr/0007-qwen-explicit-cache-baseline.md)。

### 2026-12-02 报价表达与适配器用量能力分离

用户明确纠正报价政策：报价展示及提供正确的 New API 公式，与具体 New API 适配器能否正确上报用量是两件事。官方价目、收费条件和表达式能够准确表达时，不得仅因某一协议路径的兼容性错误把报价标记为缺价、不支持或禁止发布；适配器限制必须独立记录为兼容说明，实际实例计费仍另行验收。这条规则不改变真正的官方缺价、运营延期、服务范围或撤价门禁，也不授权批量发布其它型号。

本次仅批准 `alibaba-cn/qwen4-max` 使用北京在线标准价。固定控制台响应 SHA-256 为 `f9ab98219a8bb55faa5765e9675fd0907d1ab881d6fe6ab56d90652dc946e696`，单位均为 CNY/百万 Token：普通输入/输出 10/30，隐式及显式缓存读取均 0.5，5 分钟/1 小时显式创建 12.5/20。唯一公开原生键为 `qwen4-max`，明确选择 `dashscope--qwen4-max--cn-beijing-online-original-explicit`，沿用既有 `p / c / cr / cc / cc1h` 公式约定。

固定 New API 的 Chat Completions/Responses 适配器目前会把 qwen 1h TTL 明细归入短档并令 `cc1h=0`；这只是独立兼容限制，不是报价缺失或禁发理由。本次不要求禁用协议或 TTL，不修改 New API core，不写入实例，也不虚称实际计费已通过。缓存条件、协议字段及验证边界见 [Qwen 缓存选价与实际计量边界](QWEN-CACHE-MODE.md)。

### 2026-11-25 DeepSeek V4.1 Flash 对外命名

用户明确要求截图中 DeepSeek V4.1 Flash 1017 的对外模型名由 `deepseek-flash` 改为 `deepseek-v4.1-flash`，作为脑生云命名以区别于官方同名标识。页面模型 ID、复制值、搜索、详情链接和 New API 导出统一使用新键；旧键被替换而不是形成第二个计费身份。标题、原表达式、计费模式、金额和周历不变，旧详情链接仅重定向到新 ID，不展示旧计费键。

固定上游、官方原始证据、历史发布和官方核价继续使用 `deepseek-flash`；provider 仍为 `deepseek`，endpoint 仍为 `https://api.deepseek.com`。`weeklyScheduleExceptions` 与原生能力不足证据保持原四个官方身份，不把新名作为第五个例外，也不放宽其他 provider、endpoint、holiday-only、生命周期或 unsupported 限制。统一构建先按官方身份完成选择与全部保护检查，再仅对最终公开 `modelId`/`nativeKey` 应用精确映射；previous candidate 连续性按同一映射反解，避免日常检查撤价或回写旧名。实际 New API 实例若仍只接受旧模型名，需要另行明确渠道模型映射；本次不修改实例或跨仓 core。

### 2026-11-30 Qwen 既有选价连续性

固定上游从 [`469531fd`](https://github.com/basellm/llm-metadata/blob/469531fd20f31c50748cbe5c1a72c99e648fdb45/dist/api/all.json) 到 [`b7c82ea6`](https://github.com/basellm/llm-metadata/blob/b7c82ea684863bca9d24d3a094b55204629b0ece/dist/api/all.json) 时，`alibaba-cn` 新增 `qwen3.5-122b-a10b`、`qwen3.5-27b`、`qwen3.5-35b-a3b`、`qwen3.6-27b`、`qwen3.6-35b-a3b` 的同名目录身份。五个原有 `alibaba` 国际站报价仍存在、原始费用不变且保持 eligible；新国内行的 `cost` 未提供原始 CNY 币种，继续以 `missing-original-CNY` 保留缺口，不猜测币种，也不构成等价迁移或国内 replacement 证据。

`upstreamSelection` 分别显式固定为五项既有 `upstream:alibaba:<model>:USD`，只防止缺源国内目录身份把当前已审核选价挤出自动候选池，不改变 provider、国际站 endpoint、原始金额、CNY 换算或计费表达式。旧快照中有无这些显式 pin 的选择和 New API 输出必须一致；新快照中五项旧 quote/source/费用/表达式也必须保持一致。显式 pin 不得复活缺失、失效或 unsupported 报价，也不得覆盖正式撤价；continuity、withdrawal 和其它生命周期守卫继续执行。来源除上述两块固定快照外，还包括既有候选的选择与覆盖账本；通用[模型目录来源](https://www.alibabacloud.com/help/en/model-studio/models)不作为新国内费用的完整官方证据。

### 2026-12-02 Pages 只保留最近 7 个固定版本

用户确认，脑生云 mass 平台仍在构建中，尚未应用任何固定版本；Pages 只需保留最近 7 个版本。保留范围包括当前发布及版本链上之前的 6 个，构建时重新生成的首发和上游快照目录不计入其中。版本保留期间内容仍不可变。此决定取代 ADR 0004 中"旧 fixed 永久保留"的表述，规则见 [ADR 0008](../adr/0008-pages-retain-recent-releases.md)。本项只调整版本保留，不改变发布校验、价格或实例应用。

### 2026-12-02 PR111 报价审核与发布范围

实施线程中，用户要求“PR111 的 6 项新增和 10 项变价你审一下，没问题就直接合”，并在发布失败后明确要求“重新发布”。这次批准用于原 PR111 的固定候选及完成该次发布所需的已审修复，不是自动批准所有未来上游报价或实例写入。

独立价审将新加坡 `alibaba/qwen3-vl-30b-a3b` 无后缀身份排除于当前选价：官方精确 ID 查询返回 `MODEL_NOT_FOUND / 10110400`，不能把历史 `-instruct` 和 `-thinking` 拼成一个受认可的新 ID，也不据此宣称无后缀型号已官方退役。延期只作用于精确供应商/地区端点/型号；不同 provider 的同名条目独立核查，同 provider 的端点漂移拒绝。证据与最终守卫见 [PR111 固定复审](https://github.com/naoshengyun/llm-metadata/pull/111#pullrequestreview-6145312260)。

最终批准的五项新增均是阿里云百炼国际站新加坡报价：`ZHIPU/GLM-5.2`、`ZHIPU/GLM-5.3`、`qwen-flash-character`、`qwen-mt-flash`、`qwen-mt-lite`；10项 changed 实际仅来源链接变化。GLM 两项属于 Z.AI 提供推理的完整前缀身份，不与其它平台或小写同名服务混价。固定发布及来源链接见[历史验收快照](../domain/DECISION-HISTORY.md#2026-12-02-已验收发布快照)。此处的“新增”指报价集新增，不是厂商新模型发布公告。

本轮将已有业务词义、展示约定及决策关系整理为[领域导航](../domain/README.md)、[展示契约](CNY-PRICE-DISPLAY.md)和 [ADR 0009](../adr/0009-separate-quotation-and-usage-compatibility.md)。知识图谱只索引这些来源，不产生新的选价、授权或运行结论。

### 2026-12-02 Pages 单次部署与增量公网读回

用户因发布耗时过长确认以下口径：

- **完成**：本次公网校验通过并写入 `cny-pages/verified`。从合并开始计时，包含排队；正常发布的目标是 5 分钟以内。
- **超时**：10 分钟是超时处置阈值，到时仍未完成，记为"发布未确认/超时"并进入恢复，不跳过校验，恢复耗时单独记录。
- **复用检查**：发布时只重新构建站点，不再重跑 `test:cny` 和 Playwright。改为核对这个 PR 最终 head 上 `CNY reviewed build` 确实执行成功，且被测的模拟合并提交与发布代码树相同。
- **单次部署**：改为只部署一次。站点内的 `complete` 完成标记就此退役，旧站点仍可读取。用户接受新版本在公网可见、但尚未校验完成的短暂窗口。
- **两层校验**：部署前在本地对整个部署包逐个文件做全量校验。部署后在公网读回所有可变入口，以及新增或有变化的文件。历史固定版本 URL 的逐文件公网可用性不再每次检查。
- **测试稳定性**：同时修复两个偶发失败的计时测试，生产环境的失败边界不放宽。

规则见 [ADR 0010](../adr/0010-single-deploy-incremental-pages-verification.md)，它取代 ADR 0006。发布完成仍不代表价格已应用到实例或实际计费已验收。

### 2026-12-03 一律按官方未打折价报价

用户确认：脑生云的报价全部按厂商官方未打折的价格计算，脑生云自己的折扣只通过分组倍率实现，不再调整价格本身。各类页面写法统一按下表取原价：

| 官方页面写法                                                                  | 原价                                                   |
| ----------------------------------------------------------------------------- | ------------------------------------------------------ |
| 删除线价格加折后价，如"永久五折 ~~4.20~~ 2.10"                                | 删除线里的金额，不论标注"永久"还是"限时"               |
| "原价 / 折扣价（限时）"两列                                                   | 原价那一列                                             |
| 分日期价格：某日前较低、某日起较高，如 "$2 through Nov 30, $4 starting Dec 1" | 后面较高的价格；前面的低价属于限时折扣                 |
| 分日期价格：某日前较高、某日起较低                                            | 当前较高的价格；降价按未来生效价记录，到期后经审核生效 |
| 标准价表本身就是促销价、页面没给原价，如 GPT-5.6 Sol 促销期                   | 拿不到原价，核价判为失败并保留上次结果，不发布促销价   |

限时免费的缓存存储或写入（智谱、Z.AI、小米）不收费，价目里不记录金额，也不保留收费条件，不进入计费公式，页面上不展示。官方页面的“限时免费”字样仍是核价依据：一旦改为收费，该来源核价失败，待审核新收费后再上线。

本次核实时，以下已选价目发布的是折扣价，将由官方核价提案逐项改回原价并经审核生效：Gemini 4 Argon、Gemini 4 Carbon、Gemini 3.8 Flash、Gemini 3.6 Flash、GPT-5.6 Sol、MiniMax-M3、LongCat-2.0 及百灵 Ling 系列。GPT-5.6 的 4→5 / 20→30 属于官方未提前公告的直接调价，随同一批提案审核。

### 2026-12-04 区域目录展示与 New API 单键选价分离

用户批准两阶段方案，正式取消国内缺原始 CNY 时自动回退国外报价，并将区域目录展示与 New API 单键统一选价解耦，规则见 [ADR 0011](../adr/0011-separate-regional-display-and-unified-selection.md) 及 [决策地图 #133](https://github.com/naoshengyun/llm-metadata/issues/133)、[确认记录 #134](https://github.com/naoshengyun/llm-metadata/issues/134)、[阶段一规范 #138](https://github.com/naoshengyun/llm-metadata/issues/138)：

- 仅窄化 2026-11-24 对未选上游参考价的公开隐藏规则：当精确 `provider/model` 无自身统一选价时，满足非国内、记录 `not-selected`、上游 `eligible`、身份与条件完整、命中原因白名单（`domestic-price-identity-preferred`、`another-price-identity-selected`、跨供应商 `explicit-official-price-selected`；默认拒绝 `native-rename-target-requires-explicit-official-selection` 及未知原因）且通过 R3 通用守卫的国外上游报价，可独立展示自身价格与 `billing_expr`，标注“区域供应商价目 · 未纳入价格 API”，不改变 `selected`、`syncable`、`exported`、`selectedQuoteId`、`publication_expr`、五个既有 Qwen pin 与 ADR 0005 统一选价。
- 精确延期 `zai/glm-5.3-flashx-legal`（Endpoint `https://api.z.ai/api/paas/v4`，官方页 `https://docs.z.ai/guides/overview/pricing.md`，核对日 `2026-12-04`，SHA-256 `47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f`，`Cached Input Storage` 为 `Limited-time Free`），保留原始字段审计，不生成派生 CNY 或 `cc * 0`，不影响国内 `zhipuai` 或其他 Z.AI 模型。
- R3 全量区域展示差异审批生效：同一 `providerId/modelId` 已有自有官方模型价目时阻断未选上游；通用拦截未核实零值收费项（有条件放行经官方全 `Free` 证据核实的 `zai/glm-4.6v-flash`、`zai/glm-4.7-flash`）；通用拦截缺乏显式源费率或官方派生证据的表达式收费项；精确区域展示阻断 `minimax/MiniMax-M3`（上游永久五折促销价）、`alibaba/qwen4-max` 与 `alibaba/qwen-plus-character`（缓存条件不完整），均不影响 `coverage.json` 资格或统一导出。
- 阶段二国内 `minimax-cn/MiniMax-M4` 官方价目补录须在阶段一验收合并后另行执行。

### 2026-12-04 国内报价和国外报价各自展示官价

用户确认沿用[国内优先和两侧独立报价 #134](https://github.com/naoshengyun/llm-metadata/issues/134#issuecomment-7400443715)，要求按[国内外报价和缓存展示决定 #151](https://github.com/naoshengyun/llm-metadata/issues/151#issuecomment-7410753322)补齐已收录官价的展示。首批核验百炼新加坡 14 款的 23 份价目。双模式只复制显式主公式，隐式折叠供查价。单模式使用自己的公式。展示审批和正式选价分开，腾讯暂缓。详见 [ADR 0011 补充决定](../adr/0011-separate-regional-display-and-unified-selection.md)。

本次缓存说明原始响应 SHA-256 为 `8c53d3c7c679d16a03f4036deb19d95f0c79deb30114bc682740d13f62edeb2c`。复核用[压缩原文](../../tests/fixtures/official-check/bailian-sg-cache-2026-12-04.gz)。其中可选一小时的两款 Kimi 不改变这批 Qwen 的显式写入时长。

### 2026-12-07 智谱国际 12 款国外主报价展示

用户确认先实施 [#146](https://github.com/naoshengyun/llm-metadata/issues/146) 已有完整国际价目的 12 款，并以草稿 PR 送审：`glm-4.5-air`、`glm-4.5v`、`glm-4.6v`、`glm-4.7`、`glm-4.7-flashx`、`glm-5`、`glm-5.1`、`glm-5.2`、`glm-5.3`、`glm-5.3-flash`、`glm-5.3-flashx`、`glm-5.4`。报价供应商为 `zai`，端点为 `https://api.z.ai/api/paas/v4`，价目为国际标准按量 Chat。逐款三项未打折 USD 原价及模型元数据见[第四轮证据](../research/2026-12-07-regional-price-evidence-146-148-149.md)和[固定发布复核](../research/2026-12-07-zai-international-followup.md)。

- [官方价表](https://docs.z.ai/guides/overview/pricing.md)原始响应 SHA-256 为 `47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f`；[缓存指南](https://docs.z.ai/guides/capabilities/cache.md)为 `f8a6ec50993c2767e2e07f52566613050a096094757a11e4beab3e5952620b31`；[Chat 规范](https://docs.z.ai/api-reference/llm/chat-completion.md)为 `e7d934a503b38665232690a42a292e35ceda1f30c49eac87f22b3255ab439deb`。实际核对日均为 2026-12-07，后两份固定响应见[缓存夹具](../../tests/fixtures/official-check/zai-cache-2026-12-07.gz)和 [Chat 夹具](../../tests/fixtures/official-check/zai-chat-2026-12-07.gz)。
- 每份价目只记录普通输入、缓存命中、输出三项收费。公开 Chat 的普通输入为总输入减命中量，首次建立缓存的新内容按普通输入收费。`Cached Input Storage = Limited-time Free` 只保留在原始核价证据中，不记录金额或收费条件，不生成 `cc` 公式项，也不展示。原始上游 `cache_write: 0` 与 `cc * 0` 继续供审计，不被新价目继承；存储开始收费时核价必须失败并送审。
- 官方未公布最低缓存输入量或固定 TTL，不填 `cacheMinimumInputTokens`、`cacheTtl` 或相关时长字段。只有上述 12 个精确价目身份、自动隐式缓存条件及审批中逐型号三项费率和证据的 URL、SHA-256、核对日全部匹配时，展示守卫才允许省略这些未公布字段；缺必需费率、手写金额、替换证据、非批准型号复用、新增门槛、TTL、存储字段或零写入项均阻断构建。缓存指南或 Chat 规范响应字节发生任何变化时，核价先失败并送审，不依赖措辞猜测新语义。主价表仅归一 12 个获批型号的三个金额格，再校验整页正文及收费结构。单行解析失败时仍校验整页。正费率正常调价进入审核，零费率或收费条件变化以失败送审。这不是对其它供应商或价目的通用放宽。
- `regionalDisplayPolicy.officialPrimaries` 逐项批准 12 份国外主报价，并以 `sourcePriceByModel` 和 `reviewedSourceByModel` 分别绑定逐型号金额与证据。正常官方调价在同一审核候选中更新价目、对应审批和按 SHA-256 留档的原始响应。构建重算响应哈希，并逐项对照目录、审批与原始响应中的三项费率。主证据使用官方价表 URL，补充证据须匹配经审核的缓存与 Chat 响应哈希。页面公式只含各自 `p`、`cr`、`c` 三项，标注“未纳入价格 API”。国内 `zhipuai` 正式选价、`selectedQuoteId`、`publication_expr`、227 个正式计费键及正式配置字节保持不变；不写 New API 实例，腾讯继续暂缓。
- `glm-5v-turbo` 仍无同端点、同 ID 的当期国际价目及存储条件，留在 #146 跟踪，不填零、不借国内价。`glm-5.3-flashx-legal` 精确延期、两款已核全 `Free` 例外及既有生命周期范围不变。
