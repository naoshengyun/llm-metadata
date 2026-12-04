---
status: accepted
recorded_at: 2026-12-04
scope: regional-quote-display / unified-single-key-selection / issue-133-138
---

# 区域目录展示与 New API 单键选价分离

2026-12-04，用户批准将“区域目录展示”与“New API 统一计费选价”解耦，并正式取消国内缺原始 CNY 时自动回退国外报价的方案。本决策窄化 2026-11-24“公开价格页一律隐藏非选中上游参考价”的展示约束，不修改 [ADR 0005](0005-unified-official-cny-candidate.md) 的统一单键选价规则，也不改写 [ADR 0004](0004-separate-upstream-catalog-and-cny-eligibility.md) 的历史发布边界。

## 2026-12-04 补充决定

按[国内外报价和缓存展示决定 #151](https://github.com/naoshengyun/llm-metadata/issues/151#issuecomment-7410753322)，业务上使用“国内报价”和“国外报价”。下文的区域指报价的来源地区。第 3、6 条对未选价目的展示范围和名称按以下补充执行。

1. 同一供应商和型号有正式选价时继续展示它。否则可按 `regionalDisplayPolicy.officialPrimaries` 逐项指定一份已核实的官方 Token 主报价。审批精确到端点、型号、价目 ID、服务档和适用条件。存在自有官价时仍阻断同侧未选上游报价。缺价、延期、撤价或不合格均不得从另一侧补齐。
2. 编译时保留各价目自己的公式。按主报价核对币种、阶梯、条件和每项系数后，才将它的公式交给页面。未选主报价标明国内或国外及“未纳入价格 API”。正式导出字段和资格沿用第 6 条。
3. 同一端点和服务档有两种缓存价目时，以显式为主。隐式折叠保留官价、条件和来源，供核对成本，不展示公式或复制按钮。单模式沿用自己的完整价目。
4. 首批为百炼国际站 14 款。以 `qwen-plus` 为例，北京和新加坡各显示自己的显式公式，正式配置仍只含北京公式。此次不新增正式计费键。

## 核心规则

1. **供应商地域身份优先于模型国籍**：国内与国外由报价供应商及其地域 API 端点界定，复用既有 `domesticProviders`、`regionalPairs`、Provider ID 与报价身份机制，不按研发厂商、模型名称、family、canonical ID、域名后缀或币种推断。
2. **国内外报价独立采集和维护**：国外合格原始 USD 上游报价继续按批准系数乘 7 一次得到 CNY 基础价；国内缺原始 CNY 时必须经人工核实、结构化补录、持续核价和审核，绝不美元反推、不借国外报价填补。国内缺源不影响国外报价自身的合格性。
3. **区域价格与表达式独立展示**：每个精确 `provider/model` 页面有自身 New API 当前选价时继续以其为主报价；无自身当前选价时，满足全部资格条件的国外未选上游报价可作为该区域的独立主展示报价，独立展示其源币种、源价格、CNY 基础价、实际收费项、阶梯/TTL/单位/条件、官方来源与端点，以及该报价自身的 `billing_expr`。三套身份字段保持分离：`upstreamPrice.quoteId` 为上游原始报价身份，`summary.quoteId` 为区域目录主展示报价身份，`selectedQuoteId` 为 New API 当前统一选价身份，不新增 `displayQuoteId`。
4. **统一价格 API 继续国内优先与显式选价例外**：`api/newapi/ratio_config.json` 继续作为脑生云统一计费配置而非国内外完整报价目录；国内外均有合格报价时优先国内，存在国内身份但缺原始 CNY 时等待国内补录而不回退国外，合法显式选价、既有五个 Qwen pin、生命周期、撤价、延期、原生能力与连续性保护全部维持不变。
5. **单一原生模型键仅允许一套正式导出配置**：不新增地区后缀模型名，不借别名绕过单键选价规则，不自动替换已审核报价身份。
6. **区域表达式不构成发布或实例写入授权**：页面表达式按 `summary.quoteId` 精确读取该展示报价自身 `billing_expr`，绝不按模型名读取统一配置或前端重拼/二次乘 7；未选区域报价明确标注“区域供应商价目 · 未纳入价格 API”，复制时通过按钮/提示标明区域参考而剪贴板公式保持逐字符纯净。`selected`、`syncable`、`exported`、`selectedQuoteId` 与 `publication_expr` 均不因区域展示改变；正式供应商配置复制、全量下载、导出与同步仅消费实际统一选价授权的 `publication_expr`。
7. **区域展示完整性守卫与异常阻断（R3 审批）**：未选中国外上游报价须同时通过原因白名单（仅允许 `domestic-price-identity-preferred`、`another-price-identity-selected` 以及明确官方选价属于其他供应商时的 `explicit-official-price-selected`；默认拒绝 `native-rename-target-requires-explicit-official-selection` 及一切未知原因）以及四项通用/政策守卫：
   - **同供应商官方模型价目优先**：同一精确 `providerId/modelId` 已存在自有官方模型价目记录（不含工具参考）时，不允许未选上游报价公开展示或接管 `summary.quoteId`，且不跨供应商影响其他供应商的合格区域报价。
   - **未核实零值收费项阻断**：拦截未经官方证据核实的零值收费项（区分明确官方全免费与限时免费、促销、缺失补零）；仅在精确身份、端点、官方固定响应证据及全项明确 `Free` 条件全部成立时有条件放行，且不标为脑生云已免费提供。
   - **表达式收费项对账守卫**：区域表达式中的实际收费项必须有显式源费率或经官方证据验证的派生规则，并与展示金额、单位及适用条件一致；缺乏依据的隐式派生项（如无证据 `cc1h`）阻断区域展示。
   - **精确区域展示阻断政策**：对经审核确认存在促销折后价或缓存条件不完整的个别国外上游报价，使用仅作用于区域展示层的精确政策清单阻断并记录官方证据与解除条件，不影响统一选价、`coverage.json` 报价资格或正式导出。

## 审核与验收边界

固定候选新增独立于 `price-diff.json` 的区域展示语义差异产物 `display-price-diff.json`，并纳入固定 Manifest 与 PR 复审产物。计费零变化与区域展示语义变化分别作为独立门禁验收；任何未获批准的限时免费、零价冲突、收费字段遗漏或不完整条件均阻断候选审核，不得自行扩大延期名单、静默删除收费项或修改统一选价。

依据：[决策地图 #133](https://github.com/naoshengyun/llm-metadata/issues/133)、[确认记录 #134](https://github.com/naoshengyun/llm-metadata/issues/134)、[阶段一规范 #138](https://github.com/naoshengyun/llm-metadata/issues/138)、[来源登记](../requirements/CNY-SOURCE-REGISTRY.md) 与 [报价展示契约](../requirements/CNY-PRICE-DISPLAY.md)。
