# #146 / #148 / #149 官方证据补证与候选展示建议

核对日：**2026-12-07**。研究代码基线：`b73ed4380fb6475186ea411b270507838cba1cd6`。范围仅为 GitHub issues **#146、#148、#149**，并只读参考 #142；腾讯不在本轮范围内。

本记录是只读证据研究和候选展示建议，不是正式选价、展示实施、价格发布、实例应用或真实计费授权。本轮没有执行 GitHub 写入，没有修改 `data/cny`、正式选价、`dist`、`web`、New API 配置或任何生产文件；本文件是唯一新增的仓库文件。

## 1. 方法、基线与证据等级

### 1.1 既有材料

已读取三票完整正文和评论，并复核其最新固定研究笔记：

- [#146：Z.AI 国际付费模型零值与限时免费](https://github.com/naoshengyun/llm-metadata/blob/f7be836484543b9c346ccc4eaefcf77be4a31f99/docs/research/2026-12-04-zai-limited-free.md)
- [#148：MiniMax 国际 M3 未打折原价及其他缺价](https://github.com/naoshengyun/llm-metadata/blob/62453cbf7f276999a0c7b1dc1ba7230008c4246a/docs/research/2026-12-04-minimax-global-m3.md)
- [#149：阶跃星辰国内原始 CNY 缺价](https://github.com/naoshengyun/llm-metadata/blob/4763be77545d0fff77334f7959a02ffdfe9dc78a/docs/research/2026-12-04-stepfun-cn-prices.md)

当前 HEAD 尚无 `docs/research/` 目录；上述固定提交和三票已经建立了该目录及 `YYYY-MM-DD-主题.md` 命名约定，因此本记录沿用该位置并使用新文件名，没有覆盖既有笔记。

### 1.2 固定上游元数据

模型元数据与报价分开核对。当前 [`unified-policy.json`](../../data/cny/unified-policy.json) 指向 `data/upstream/f1101735`；[`source.json`](../../data/upstream/f1101735/source.json) 绑定 basellm 上游提交 **`f110173507b86c44978de304f15158f4f8cb6669`**，快照时间 `2026-12-03T23:49:50Z`。本地四个固定文件的实际 SHA-256 与登记值逐一相符：

| 固定文件 | SHA-256 |
| --- | --- |
| `en.json` | `dfca5cef67b064e545142314e4780641ace012f34d91666e54e19fca3dfc4c7e` |
| `zh.json` | `a6881aeaad638f457b9fa3bf4c82ef9de30b75a6a3cb2e602b7a2d83caca9345` |
| `ja.json` | `b7ea57f6cc149e7c01f77d25c7c272a40ef0dcfa82e9f62edbe1a6c1bc4fd196` |
| `native.json` | `86c9a45ef71ed9e0eea73a1032bc70a5a6e64ca9e08a346162a8563fa7f0ebff` |

下文“固定上游已核实”表示字段确实存在于这个固定快照，且快照哈希已验证；不把它表述成厂商网页逐字段认证。另列的官方型号页/API 规范才是相应官方交叉证据。价格页没有被用来补显示名、发布日期、上下文、最大输出或模态。

### 1.3 当前官方响应

本轮对厂商公开 URL 使用 `curl -q -fsSL -H 'Accept-Encoding: identity'`，在内存中取得 HTTP 正文并直接计算 SHA-256；响应正文未落盘，也没有从下载目录运行解释器或构建工具。文末表中的字节数和哈希均指**未经文本转换的原始 HTTP 响应正文**，不是 Markdown 摘录、HTML 可见文本或浏览器渲染 DOM 的哈希。重复抓取用于核对稳定性。

本轮未使用 Exa，未使用二手文章，未登录账户，未发起模型推理或计费调用。所有金额均保留官方源币种；任何未来 CNY 基础价仍只能在批准构建中由 USD 原价乘 7 一次得到。

## 2. 结论与建议优先级

| 优先级 | 精确身份 | 本轮结论 | 展示边界 |
| --- | --- | --- | --- |
| **P1：可先整理候选** | `stepfun/step-5`、`stepfun/step-1o-turbo-vision` | 国内精确 ID、原始 CNY 三项费率、缓存计量和固定上游元数据均足够进入下一批候选审核。 | 国内报价不能套用 ADR 0011 的“未选中国外上游”通道；仍须另行结构化补录、明确选择和审核。本记录没有选价。 |
| **P2：金额已齐，先审收费形状** | #146 的 12 个 `zai` 有偿型号 | 当前三项 USD 原价和 `Cached Input Storage = Limited-time Free` 再次核实；固定上游元数据完整，包括 `glm-5.4`。 | 可进入候选整理，但现有上游零值记录仍不能自动解除 R3。须逐条审核限免后的记录路径、收费项连续性和 `cc` 计量语义；不能批量删除 `cc * 0`。 |
| **P3：暂缓** | `minimax/MiniMax-M3` | 两档 Standard/Priority 未打折原价、自动缓存和模型元数据均仍成立。 | `512k` 的整数边界和命中量是否参与选档仍会改变实际金额；现有适配器仍受折叠表格式影响。继续保留精确展示阻断。 |
| **不进入候选** | `zai/glm-5v-turbo` | 官方型号页和固定上游元数据存在，但当前国际价表仍无精确报价行。 | 无同端点、同 ID 的当期 USD 原价和存储条件；不得填零、借国内价或推定退役。 |
| **不进入候选** | `stepfun/stepaudio-2.5-chat`、`stepfun/stepaudio-2.5-asr` | 官方总价表与型号卡仍有费率冲突；音频缓存/SSE 计费时长缺口未消除。 | Chat 暂不选定一组金额；ASR 不生成 Token 公式，也不把缺价写成免费。 |

## 3. Issue #146：Z.AI 国际零值与限时免费缓存

### 3.1 报价身份与模型元数据

- 报价供应商：`zai`，国际按量端点 **`https://api.z.ai/api/paas/v4`**。官方[接口介绍](https://docs.z.ai/api-reference/introduction.md)原文第 18 行给出该地址。
- 源币种和单位：官方[价格页](https://docs.z.ai/guides/overview/pricing.md)第 7 行写明 “All prices are in USD”，第 13、24、61、76 行写明 “Prices per 1M tokens”。
- 固定上游身份：`upstream:zai:<精确小写 ID>:USD`。价格表使用显示名，精确小写 API ID 来自固定上游及相应官方型号/API 资料，不靠短名猜价。
- 当前 `proposed-selection.json` 对这些模型另有国内 `zhipuai` 选价；那是不同供应商/端点的正式选价，不是国际报价证据，也不禁止合格的国际区域价目独立展示。

固定上游 [`en.json`](../../data/upstream/f1101735/en.json#L25549-L26394) 的 13 项目标元数据如下。模态缩写：T=text、I=image、V=video、P=pdf；输出均为 text。

| 精确 ID | 显示名 | 发布日期 | 上下文 | 最大输出 | 输入模态 |
| --- | --- | --- | ---: | ---: | --- |
| `glm-4.5-air` | GLM-4.5-Air | 2025-07-28 | 131,072 | 98,304 | T |
| `glm-4.5v` | GLM-4.5V | 2025-08-11 | 64,000 | 16,384 | T/I/V |
| `glm-4.6v` | GLM-4.6V | 2025-12-08 | 131,072 | 32,768 | T/I/V |
| `glm-4.7` | GLM-4.7 | 2025-12-22 | 202,752 | 131,072 | T |
| `glm-4.7-flashx` | GLM-4.7-FlashX | 2026-01-19 | 202,752 | 131,072 | T |
| `glm-5` | GLM-5 | 2026-02-12 | 202,752 | 131,072 | T |
| `glm-5.1` | GLM-5.1 | 2026-04-07 | 202,752 | 131,072 | T |
| `glm-5.2` | GLM-5.2 | 2026-06-13 | 1,000,000 | 131,072 | T |
| `glm-5.3` | GLM-5.3 | 2026-08-14 | 1,000,000 | 131,072 | T |
| `glm-5.3-flash` | GLM-5.3-Flash | 2026-08-26 | 1,000,000 | 131,072 | T/I/V/P |
| `glm-5.3-flashx` | GLM-5.3-FlashX | 2026-09-18 | 1,000,000 | 131,072 | T/I/V/P |
| `glm-5.4` | GLM-5.4 | 2026-11-23 | 1,000,000 | 131,072 | T/I/V/P |
| `glm-5v-turbo` | GLM-5V-Turbo | 2026-04-01 | 202,752 | 131,072 | T/I/V/P |

官方交叉证据：

- [GLM-5V-Turbo 型号页](https://docs.z.ai/guides/vlm/glm-5v-turbo.md)第 15–29 行列 `Video / Image / Text / File` 输入、text 输出、`200K` 上下文和 `128K` 最大输出；第 347–351 行给出同一国际 Chat 端点及精确 ID `glm-5v-turbo`。固定上游的精确整数值比页面的 200K/128K 缩写更具体；官方页的 `File` 也未被本轮单独认证为仅 PDF。
- [国际型号概览](https://docs.z.ai/guides/overview/overview.md)第 31–34、51–54 行直接支持 GLM-5.4、5.3 系列的 1M 及 GLM-5.2/5.1/5/4.7 等规格；[Chat API](https://docs.z.ai/api-reference/llm/chat-completion.md)第 205–215 行列出当前枚举。枚举不包含若干仍有精确价格或独立型号页的型号，因此不能用枚举缺项推断停服。

### 3.2 当前官方原价：12 条完整，1 条仍缺

下表顺序为**普通输入 / 缓存命中输入 / 输出**，均为 **USD / 百万 Token**。`Cached Input Storage` 一列全部为官方原文 **`Limited-time Free`**，不是永久零价，也不是独立的每百万缓存写入 Token 价格。

| 精确 ID | 原价（输入 / 命中 / 输出） | 官方价表行 |
| --- | --- | ---: |
| `glm-5.4` | 1.40 / 0.26 / 4.40 | 17 |
| `glm-5.3` | 1.40 / 0.26 / 4.40 | 18 |
| `glm-5.3-flash` | 0.15 / 0.03 / 0.50 | 19 |
| `glm-5.3-flashx` | 0.37 / 0.075 / 1.25 | 20 |
| `glm-5.2` | 1.40 / 0.26 / 4.40 | 29 |
| `glm-5.1` | 1.40 / 0.26 / 4.40 | 30 |
| `glm-5` | 1.00 / 0.20 / 3.20 | 31 |
| `glm-4.7` | 0.60 / 0.11 / 2.20 | 32 |
| `glm-4.7-flashx` | 0.07 / 0.01 / 0.40 | 65 |
| `glm-4.5-air` | 0.20 / 0.03 / 1.10 | 68 |
| `glm-4.6v` | 0.30 / 0.05 / 0.90 | 80 |
| `glm-4.5v` | 0.60 / 0.11 / 1.80 | 83 |
| `glm-5v-turbo` | **未核实；当前价表无精确行** | 无 |

当前价格页正文 SHA-256 仍为 `47d99134…72c6f`，与 2026-12-04 第二、三轮笔记相同；12 条 36 个金额和限免字样没有变化。本轮重新取得了当前原始响应，因此旧票“需要当前响应与哈希”的程序性缺口已补到 2026-12-07，但 `glm-5v-turbo` 的实质报价缺口没有补上。

### 3.3 缓存计量与不能写入的字段

官方[缓存指南](https://docs.z.ai/guides/capabilities/cache.md)和 [Chat API](https://docs.z.ai/api-reference/llm/chat-completion.md)支持以下结论：

- 服务端自动识别缓存，命中量见 `usage.prompt_tokens_details.cached_tokens`；指南第 456–480 行把总输入 2,000 拆成命中 1,200、新内容 800、输出 500，分别计费。因此公开 Chat 口径为：普通输入 = 总输入 − 命中量。
- 首次建立缓存的新内容按普通输入收费，命中部分按该型号命中价收费；当前证据没有给出独立缓存写入单价。
- 价格页的收费项是 **Cached Input Storage**，本轮仍未取得可采用的固定 TTL、存储时长单价、限免截止日或独立写入计量规则。不得把它转成永久 `cache_write = 0`，也不得写入限免金额、收费条件、公式项或展示文案。
- 按已批准规则，限免字样必须留在核价依据中；若以后开始收费，适配器应失败并重新审核。原始上游 `cache_write=0` 和 `cc * 0` 继续保留作审计，不等于新官价必须继承该收费形状。

既有政策边界不变：`glm-5.3-flashx-legal` 仍是精确延期；`glm-4.6v-flash`、`glm-4.7-flash` 仍是已核全 `Free` 的两个例外，不能扩大到上述 12 款；`glm-4.5-flash` 等既有未提供/生命周期状态不因本研究改变。

### 3.4 旧证据是否仍成立、R3 与候选建议

本轮四个相关适配器从旧研究基线到当前 HEAD 没有代码差异；当前 `zai-international.mjs` 仍含限免主动失败分支，且没有 `glm-5.4` 注册目标。Z.AI 价格、缓存、Chat 和端点正文哈希又与旧研究相同，因此旧票离线回放结论仍有适用性：11 款因限免处理失败、`glm-5.4` 未注册、`glm-5v-turbo` 缺精确行。本轮没有伪称重新运行了旧测试。

**建议：12 款可进入第二梯队候选整理，但“官方金额已齐”不等于当前报价记录已通过 R3。** 后续审核仍需明确采用哪种合规记录路径，并处理：

1. 既有已审收费项的连续性检查，避免静默丢掉 `cache_write`；
2. New API 中 `cc` 是否出现及其从普通输入扣减的语义，不能假设省略 `cc * 0` 永远等价；
3. 每个精确 ID 的三项源费率、限免识别、开始收费/缺列/重复行/缺行的失败测试；
4. 页面仅使用该区域价目自身公式，不读取国内统一 `publication_expr`，并标注“区域供应商价目 · 未纳入价格 API”。

协议计量兼容性与官方报价是否存在应分别记录；上述事项不是把缺价写成免费或批量解除 R3 的理由。`glm-5v-turbo` 继续保持缺价，直到出现同端点、同 ID 的当期 USD 原价和存储条件，或具名停用/迁移公告。

## 4. Issue #148：MiniMax 国际 M3 与其他缺价原因

### 4.1 元数据已独立核实

固定上游 [`en.json`](../../data/upstream/f1101735/en.json#L9971-L10020) 与当前官方资料一致：

| 字段 | 已核实值 | 官方交叉证据 |
| --- | --- | --- |
| 精确 ID / 显示名 | `MiniMax-M3` / MiniMax-M3 | [Messages 规范](https://platform.minimax.io/docs/api-reference/text-chat-anthropic.md)第 718–728 行；[M3 型号页](https://www.minimax.io/models/text/m3) |
| 发布日期 | **2026-06-01** | [官方发布说明](https://www.minimax.io/blog/minimax-m3)服务端 HTML 可见文本为 `2026-06-01`，并写 “MiniMax M3 is officially released today.” |
| 上下文 | 1,000,000 | [Anthropic 兼容型号页](https://platform.minimax.io/docs/api-reference/text-anthropic-api.md)第 74–78 行；发布说明亦写 1M |
| 最大输出 | 524,288 | Messages 规范第 777–778 行：推荐 131,072，最大 524,288 |
| 模态 | 文本、图片、视频输入；文本输出 | Messages 规范第 721–728 行及发布说明的原生多模态、图片/视频输入描述 |

报价身份为 `upstream:minimax:MiniMax-M3:USD`，端点 **`https://api.minimax.io/anthropic/v1`**：Messages 规范第 23–29 行分别给出 server `https://api.minimax.io` 和路径 `/anthropic/v1/messages`。它与国内 `minimax-cn/MiniMax-M3` 的已选报价是不同身份；金额换算后相同不构成借用国内条件的理由。

### 4.2 当前未打折原价仍成立

官方[国际价表](https://platform.minimax.io/docs/pricing/overview.md)第 65、81、88 行定义列为 Input、Output、Prompt caching Read，单位均为 **USD / 百万 Token**。第 83–93 行同时给出删除线原价和 `Permanent 50% off` 折后价；按政策只取删除线原价。

| 服务档 | 请求输入长度 | 未打折原价：输入 / 输出 / 缓存读取（USD/百万 Token） |
| --- | --- | --- |
| Standard | ≤ 512k | 0.60 / 2.40 / 0.12 |
| Standard | > 512k | 1.20 / 4.80 / 0.24 |
| Priority | ≤ 512k | 0.90 / 3.60 / 0.18 |
| Priority | > 512k | 1.80 / 7.20 / 0.36 |

Priority 是独立服务档；第 93、789–791 行要求 `service_tier=priority`，官方说明其价格为 Standard 的 1.5 倍。不得把 Priority 与 Standard 混成一个报价，也不得采用折后价作为基础原价。

当前价表原始 SHA-256 为 `d78af592…6200a`，与 2026-12-04 相同；本轮当前响应再次确认了旧票金额结论。

### 4.3 仍有两个会改变金额的价阶缺口

官方[缓存指南](https://platform.minimax.io/docs/api-reference/text-prompt-caching.md)第 203–235 行明确：新输入 = 总输入 − 命中量，三项各乘单价；Anthropic 兼容响应的 `input_tokens` 已是新输入，OpenAI 兼容响应的 `prompt_tokens` 才是总输入。M3 型号页另明确 “Full automatic Cache support, no configuration needed.” Messages 规范第 737–738、1047–1050 行说明 M3 不支持手工 `cache_control`。

这些证据仍没有回答：

1. **价阶 `512k` 的精确整数是 512,000 还是 524,288。** 输出上限的 512K=524,288 不能代替输入计价边界；现有解析器采用 512,000 是仓库解释。
2. **缓存命中量是否参与请求价阶选择。** 文档能还原总输入，却没有明确跨档算例说明按总输入还是仅新输入选档。
3. **国际 M3 专属最短可缓存前缀、固定有效期和续期承诺。** 当前仍未披露；不得移用国内历史 512 Token 条件，也不得增加无来源的写入费或零价。

前两项会改变公式而不仅是文案。例如旧票的两个假设算例在不同解释下均出现一倍差额；它们不是实际调用或账单。故当前证据不足以核准逐 Token 展示公式。

### 4.4 适配器、R3 与其他 18 个身份

- 当前国际 M3 价表仍位于 `Legacy Models` 的双层引用折叠表；旧解析器只剥一层。适配器代码和当前正文均与旧回放时相同，因此旧票“原响应返回 `Missing or changed pricing table`，仅内存去一层后可读出原价”的定位仍成立。本轮没有修改适配器。
- `unified-policy.json` 的 `regionalDisplayPolicy.blockedQuotes` 仍精确阻断 `minimax/MiniMax-M3`，原因是上游发布的是促销折后价。当前官方响应虽再次证实删除线原价，仍未解决上述价阶与缓存条件，不建议仅替换来源哈希就解除阻断。
- 其他国际目录身份仍按旧票分类：M4、M3.1 Flash 已有正常区域金额；七个 M2/M2.1/M2.5/M2.7 普通或 highspeed 身份属未提供且官方退役清单仍列退役；`image-01` 属未提供；六条 `speech-*` 是按字符计费而非 Token；H3/H3-Max 涉及按秒、输入媒体、分辨率和不同服务条件。服务范围、任务资料价与原生单位限制不能被当作“缺一个文本价格”批量恢复。

**建议：M3 暂不进入下一批可展示候选。** 只有在官方明确整数边界及选档量，或取得能区分两种解释的官方计价示例后，再审核未打折价目与公式。国际 M4 持续核价仍不混入本票。

## 5. Issue #149：阶跃星辰国内原始 CNY

### 5.1 元数据与报价身份

国内按量端点为 **`https://api.stepfun.com/v1`**，官方 [Chat Completions](https://platform.stepfun.com/docs/zh/api-reference/chat/chat-completion-create.md)第 9–15 行明确区分按量 `/v1/chat/completions` 和 Step Plan `/step_plan/v1/chat/completions`。本轮只采用前者，不使用 `stepfun-ai` USD、订阅或腾讯报价。

| 精确 ID | 显示名 / 发布日期 | 固定上游上下文 / 最大输出 | 模态 | 官方独立交叉证据与限制 |
| --- | --- | --- | --- | --- |
| `step-5` | Step 5 / 2026-12-01 | 1,000,000 / 65,536 | 文本、图片、视频 → 文本 | [Step 5 型号页](https://platform.stepfun.com/docs/zh/guides/models/step-5.md)第 13–17 行逐项确认 ID、1M、64K 和模态；发布日期来自固定上游，未把 sitemap `lastmod` 当发布日。 |
| `step-1o-turbo-vision` | Step-1o Turbo Vision / 2025-01-21 | 32,768 / 32,768 | 文本、图片、视频 → 文本 | 当前[图片理解](https://platform.stepfun.com/docs/zh/guides/developer/image-chat.md)和[视频理解](https://platform.stepfun.com/docs/zh/guides/developer/video-chat.md)确认精确 ID 与图片/视频能力；日期和精确额度来自固定上游。猜测的独立型号卡 URL 返回 404，不能据此推断退役。 |
| `stepaudio-2.5-chat` | StepAudio 2.5 Chat / 2026-05-09 | **0 / 0** | 文本、音频 → 文本 | [官方型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-chat.md)第 21–30 行确认音频/文本输入、仅文本返回；没有给出实际上下文/输出额度，固定上游的 0 不能解释为真实上限。 |
| `stepaudio-2.5-asr` | StepAudio 2.5 ASR / 2026-04-24 | **0 / 0** | 音频 → 文本 | [官方型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-asr.md)确认精确 ID 和四种接入方式；未提供可填入上述零值的实际上下文/输出额度。 |

### 5.2 Step 5 与 Vision：国内原价及缓存条件完整

官方[国内 API 定价](https://platform.stepfun.com/docs/zh/guides/pricing/details.md)第 15–24 行给出人民币、每百万 Token 和精确行；以下均为**原始 CNY / 百万 Token**，不需要换汇：

| 精确 ID | 缓存未命中输入 | 缓存命中输入 | 输出 | 候选结论 |
| --- | ---: | ---: | ---: | --- |
| `step-5` | 7 | 0.70 | 20 | 金额、单位、端点和收费形状已核实 |
| `step-1o-turbo-vision` | 2.5 | 0.5 | 8 | 金额、单位、端点和收费形状已核实 |

适用条件：

- [Prompt 缓存](https://platform.stepfun.com/docs/zh/guides/developer/prompt-cache.md)第 11–17 行点名支持这两款，超过 256 Token 自动启用；第 60–72 行说明命中量包含在总输入中、最小缓存单元 256，以及图片/视频可进入缓存；第 97–99 行明确**首次写入内容按缓存未命中输入收费，没有独立缓存写入费**。
- 缓存淘汰是 LRU，第 27、79–89 行没有承诺固定付费 TTL。不得自行增加 TTL 金额或把恰好 256 Token 写成必然命中。
- 计费为 `((总输入 − 命中) × 未命中价 + 命中 × 命中价 + 输出 × 输出价) / 1,000,000`。图像和视频按实际输入 Token 进入同一价目，没有另造每张/每秒 Token 汇率。
- 总价表第 13 行的 Preview 老用户命中价 0.35 只适用于 2026-10-14 00:30 +08:00 前已调用 `step-5-preview` 的用户，不能迁移给 `step-5`。

当前总价表、缓存指南、Step 5 型号页、图片/视频文档和 Chat 规范的 SHA-256 均与旧票相同，适配器代码也未变。因此旧票“临时加入目标后文本解析器能读取 Step 5 与 Vision，既有四个已选身份 unchanged”的离线结果仍具适用性；本轮没有新增正式注册或选价。

**建议：两款列为 P1。** 证据足够进入下一批候选整理，但国内报价仍须经过自有官价结构化记录、明确选择、持续核价和审核，才能形成自身主展示报价；ADR 0011 的未选中国外上游展示规则不能直接放行国内缺源条目。本研究没有实施这些步骤，也没有提出新的统一 New API 键。

### 5.3 两项语音仍有冲突，不能选一组数字先行展示

| 型号 | 带生效日的总价表 | 同日型号卡/总览 | 仍未核实 |
| --- | --- | --- | --- |
| `stepaudio-2.5-chat` | 13 / 3 / 32 CNY/百万 Token（未命中 / 命中 / 输出），总价表第 49–53 行 | [型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-chat.md)第 57–65 行仍为 10 / 2 / 25 | 音频前缀是否按命中价计费、音频命中字段及粒度；零值元数据上限 |
| `stepaudio-2.5-asr` | 0.45 CNY/输入音频小时，总价表第 84–86 行 | [型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-asr.md)第 32–35、74–81 行仍为 0.15；语音总览也未消除冲突 | SSE 权威计费时长、最低单位、取整、静音/多声道规则及零值元数据上限 |

总价表第 28 行明确部分语音调价自 **2026-11-23 12:00:00 +08:00** 生效，时效依据强于旧型号卡；但本轮没有取得独立更正或例外条款，故仍保留冲突，不把研究倾向当作已核准金额。

[SSE 协议](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-sse.md)使用精确 ID `stepaudio-2.5-asr`，完成示例给 `audio_tokens`，没有权威计费秒数。音频 Token 不能直接替代“音频小时”，其他型号或其他接入路径的时长/取整规则也不能迁移。ASR 只能保留为待核资料价方向，不生成 Token 公式，不标免费。

`step-tts-2` 与 `stepaudio-2.5-tts` 虽在官方总价表有价格，仍属 #35 已批准延期，本轮不恢复、不纳入候选。

## 6. 剩余证据缺口与主线程整理提示

1. **#146：** 12 款的三项金额和限免存储已是当前证据；仍缺合规收费形状审核与适配器改动方案。`glm-5v-turbo` 仍缺当期国际 USD 原价、存储条件或具名生命周期公告。不能批量把限免转成永久零价。
2. **#148：** M3 金额本身无变化；阻断点是 512k 整数、命中量选档和缓存条件。其他国际条目多为范围或单位问题，不应为了提高覆盖率而伪造文本 Token 价。
3. **#149：** Step 5 与 Vision 可优先整理；Chat/ASR 的冲突和计量缺口仍在。两项语音的固定上游 0/0 不是实际额度。
4. **展示与正式选价分离：** 国外候选即便后续获准展示，也必须保持 `selectedQuoteId`、`publication_expr` 和统一导出不变，并显示“未纳入价格 API”。国内 Step 5/Vision 需要自己的审核路径，不能把候选研究等同于当前选价。
5. **本轮没有回填 #142。** 以上仅供应主线程整理和后续授权决策，不代表 tracker 已更新或任何条目已发布。

## 7. 本轮原始响应索引

以下除特别说明外均为 2026-12-07 公开 GET、HTTP 200。获取窗口约 02:54–02:59 UTC。哈希按原始响应正文计算；URL 即响应最终 URL。重复抓取的 Markdown 正文保持一致。

### 7.1 Z.AI / #146

| 官方响应 | 字节 | SHA-256 |
| --- | ---: | --- |
| [价格表 Markdown](https://docs.z.ai/guides/overview/pricing.md) | 3,075 | `47d99134e4ff677af65c5a24cbf2f0d86f726ab7d25df098e9866269e3972c6f` |
| [缓存指南](https://docs.z.ai/guides/capabilities/cache.md) | 16,874 | `f8a6ec50993c2767e2e07f52566613050a096094757a11e4beab3e5952620b31` |
| [Chat Completion API](https://docs.z.ai/api-reference/llm/chat-completion.md) | 35,678 | `e7d934a503b38665232690a42a292e35ceda1f30c49eac87f22b3255ab439deb` |
| [国际端点介绍](https://docs.z.ai/api-reference/introduction.md) | 8,170 | `03db41204202ffecddaf41ae017e9c3865e6e6759c7e39e1c8d2e089a4581c89` |
| [GLM-5V-Turbo 型号页](https://docs.z.ai/guides/vlm/glm-5v-turbo.md) | 29,058 | `525bd4b527358b11a6f4d1d2c7b217381cb87e4b28ab909fb89a7c76be78f2aa` |
| [型号概览](https://docs.z.ai/guides/overview/overview.md) | 5,497 | `fa63640d9c4fea861cd860801e2a13aad0cc3aa4eb8c0e212b0ab48d3d4ba716` |
| [发布记录](https://docs.z.ai/release-notes/new-released.md) | 5,161 | `b8c6fd0aca992008fe4fae82f4c20f96164e6abdd8af78ced9bc360e06434b1b` |

### 7.2 MiniMax / #148

| 官方响应 | 字节 | SHA-256 |
| --- | ---: | --- |
| [国际价格表 Markdown](https://platform.minimax.io/docs/pricing/overview.md) | 25,687 | `d78af5929dde68de71b0005c8a667e423f93f9c781b7b5e65cb4acc2c036200a` |
| [前缀缓存与用量](https://platform.minimax.io/docs/api-reference/text-prompt-caching.md) | 8,183 | `8d90857eece1d2661ee562ef1b41bcbdb1fb5b898142399e5d32e6a890edc65f` |
| [Messages API](https://platform.minimax.io/docs/api-reference/text-chat-anthropic.md) | 51,516 | `7f3575d38a68f3a22de8ac49af9af79eae4f27157496bd95cdfb5a9a678bb1dc` |
| [Anthropic 兼容型号](https://platform.minimax.io/docs/api-reference/text-anthropic-api.md) | 10,278 | `4b3f26968e1416305bde09fa1c1251e27adfb8d43d6c1be65eaf2b27f67474c9` |
| [可用与退役型号](https://platform.minimax.io/docs/faq/models.md) | 6,605 | `0f4811d5013b166b07d1300580f1ca8ae86f5c107520252f4ef72021cd148350` |
| [M3 官方型号页 HTML](https://www.minimax.io/models/text/m3) | 143,372 | 02:55:05Z：`d34aa9ce82fc81f30e4d09a7c517027cd5fd2f06585c63745c1a6749e8656f22`；02:57:15Z：`fe0af6d9a2d03a55e28916c7eeda68e16213f74162b099ba75f56ea91fc0da00` |
| [M3 官方发布说明 HTML](https://www.minimax.io/blog/minimax-m3) | 156,995 | `a15af8562a9056c56e14e3d89efa808e59f2b0e6f432e7bd4c51ddb6eeca8757` |

M3 型号页两次原始 HTML 的 `dateModified` 含请求时动态时间戳，因此哈希不同；本轮只用其服务端 HTML 可见文本交叉核对“自动缓存”和型号资料，不把该 HTML 当稳定固定价表。发布说明的日期与发布声明也来自原始 HTML 的服务端文本提取。**这不是浏览器渲染文本哈希，且两种 HTML 哈希均未与 Markdown 价表哈希混用。**

### 7.3 阶跃星辰 / #149

| 官方响应 | 字节 | SHA-256 |
| --- | ---: | --- |
| [国内 API 定价](https://platform.stepfun.com/docs/zh/guides/pricing/details.md) | 5,798 | `f1962430b743ea4125859804a4faa77af94e7dd4840f9662d8317a35419306c0` |
| [计费概述](https://platform.stepfun.com/docs/zh/guides/pricing/intro.md) | 2,380 | `48bd5d07ef26b1ab73556b4c60a0d05d6b0ce44ec885ed381ac401b7baeb9b9c` |
| [Step 5 型号页](https://platform.stepfun.com/docs/zh/guides/models/step-5.md) | 4,499 | `2e0426f55ab76cfa8c50e02a958390c97a48a2e5d2570402caa0ebad10218e09` |
| [Prompt 缓存](https://platform.stepfun.com/docs/zh/guides/developer/prompt-cache.md) | 5,913 | `5d72764cec67f6318389e77c7156915b0a5a945ed22bbb0b076af7140a498d76` |
| [图片理解](https://platform.stepfun.com/docs/zh/guides/developer/image-chat.md) | 28,035 | `8e75e0357cacddea3b5b44e4aec6ed954d50d06c17ac7112d5282a73525adab8` |
| [视频理解](https://platform.stepfun.com/docs/zh/guides/developer/video-chat.md) | 7,772 | `6f8c62d846c5f08c95483635ba05e02fb8858230bf81a6b9f5389a52a3d41874` |
| [StepAudio 2.5 Chat 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-chat.md) | 4,252 | `96484e084b2ebacf1f395945c7cb8330193519ef145df5935868d8b757deb9f3` |
| [StepAudio 2.5 ASR 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-asr.md) | 4,382 | `e110822556691df66ffd2c38f4658567fcbc2bb25b666e77e574fe46e59570b4` |
| [语音型号总览](https://platform.stepfun.com/docs/zh/guides/models/audio.md) | 18,374 | `6267ae40b2460dd85c44ef2359a437f343d2392a26671944c171216ae3722613` |
| [ASR SSE 协议](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-sse.md) | 6,263 | `bc455911b361831e86de552625e9c14f7b9aaad3c78ce4365a4dc41a74d7e3be` |
| [Chat Completions API](https://platform.stepfun.com/docs/zh/api-reference/chat/chat-completion-create.md) | 50,416 | `236b7886a25ff6fe40aa3f1d31fcd78c184775a93f7cf829815ebd1fe797ecd8` |
| [站点地图](https://platform.stepfun.com/docs/sitemap.xml) | 24,339 | `7f944dcc5c506828c57ebd6b5099ee4ca9cfd2626d11a3c02962031a366f8c56` |
| [型号目录](https://platform.stepfun.com/docs/zh/guides/models/list.md) | 21,321 | `a481d3fa9ff1c8efc501a1b6cabdce3398c9a520c53c03565977ab01a9531999` |

### 7.4 抓取失败与动态页面限制

- `https://platform.stepfun.com/docs/zh/guides/models/step-1o-turbo-vision.md` 返回 **HTTP 404**；`curl -f` 未保留错误正文，因此不为该响应声明正文 SHA-256。Vision 的 ID、模态与价格另有上述有效官方资料，不能把这次猜测 URL 的 404 当作模型下线证据。
- MiniMax 两个官网 HTML 页面是服务端输出且含构建/时间戳数据；其中 M3 型号页原始哈希随请求变化。Markdown 开发者文档均直接成功，未需要浏览器渲染。HTML 可见文本仅作元数据交叉核对，价格结论全部来自稳定 Markdown 原始响应。
- 本轮没有公网 Pages 验收、真实供应商调用或实例计费验证，也没有把这些缺失状态伪装成发布结论。
