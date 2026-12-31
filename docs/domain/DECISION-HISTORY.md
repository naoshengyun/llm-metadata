# 业务决策与执行历史索引

整理日期：2026-12-31。本页是阅读索引；政策正文由[来源登记](../requirements/CNY-SOURCE-REGISTRY.md)及适用 ADR 维护，原 D01—D08 和 tracker 关系见[原决策索引](../planning/CNY-DECISION-INDEX.md)。日期记录的是决定或验收当时的状态，不是永久实时状态。

## 已确认业务选择

| 日期          | 决定及其原因                                                                                                                                                                  | 权威正文 / 后续关系                                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-16    | 官方原始价目作为对客基准；USD 固定 ×7 一次，国内原 CNY 保留；避免采购成本、估算美元和分组倍率混入基础价。                                                                     | [ADR 0001](../adr/0001-official-cny-price-basis.md)                                                                                 |
| 2026-11-16    | 复用固定 New API 原版契约，价格仓库不另造计费引擎或改核心；收费无法表达时保留限制。                                                                                           | [ADR 0002](../adr/0002-reuse-native-billing-boundary.md)；2026-12-02 由 ADR 0009 澄清适配器错误边界                                 |
| 2026-11-16    | 单 fork 隔离上游与业务改动，通过候选 PR 审核。                                                                                                                                | [ADR 0003](../adr/0003-single-fork-source-isolation.md)；今日执行流程见[上游同步](../ci/CNY-UPSTREAM-SYNC.md)                       |
| 2026-11-17—18 | 目录完整性与合格报价分开，统一固定上游和自有官方报价，每个计费名选择一条完整价目。                                                                                            | [ADR 0004](../adr/0004-separate-upstream-catalog-and-cny-eligibility.md)、[ADR 0005](../adr/0005-unified-official-cny-candidate.md) |
| 2026-11-19 起 | 未提供、废弃、订阅排除及运营延期分别保留；目录存在不等于服务在售。                                                                                                            | [服务范围](../requirements/CNY-SOURCE-REGISTRY.md#naoshengyun-service-scope)及后续各节；精确清单维护于政策数据                      |
| 2026-11-24    | 非选中上游参考价、OpenAI 后台完成窗口卡片退出公开展示；保留内部证据，避免把参考价混为当前基准。                                                                               | 来源登记“参考价目展示范围”；[展示契约](../requirements/CNY-PRICE-DISPLAY.md)；2026-12-04 由 ADR 0011 对合格国外区域报价作窄化修订   |
| 2026-11-24    | 四个具名 DeepSeek 型号采用已批准周历，忽略节假日/调休；是业务例外，不声称完全等同官网节假日规则。                                                                             | 来源登记“DeepSeek 四型号周历业务例外”、ADR 0005                                                                                     |
| 2026-12-31    | 将同一 UTC 周历规则明确扩展到 DeepSeek V4-Pro-0813 与 V4.1-Flash-1017 两个精确身份；仅按周一至周五时段计费，不按法定假日切价。                                                  | 来源登记“DeepSeek 版本型号周历例外扩展”；官方响应哈希及 CNY 原价记录于该节                                                           |
| 2026-12-31    | 三个 OpenAI Healthcare 型号仅有促销价；排除上游折后值，不写入 CNY 基础价或 New API 计费配置，等待官网公布未打折 Standard 原价。                                                   | 来源登记“OpenAI Healthcare 未打折原价缺失”；官方响应 SHA-256 `6afeb283f6b6c552a91a5157be8b1c81dc9090d0f189e1f7ad8988fbf4917030` |
| 2026-12-31    | 修正 GPT-6.3 Astra 长上下文音频输入：超过 272,000 Token 的请求使用 USD 16/CNY 112，而不是短档 CNY 56；依据官网整次请求 Long 规则和音频模态证据。 | 来源登记“GPT-6.3 Astra 长上下文音频输入费率”；固定响应哈希见该节                                                            |
| 2026-11-24—25 | Qwen 选用完整 explicit 对客基准；九键 pending 已由后续批准解除。                                                                                                              | [ADR 0007](../adr/0007-qwen-explicit-cache-baseline.md)、[逐型号边界](../requirements/QWEN-CACHE-MODE.md)                           |
| 2026-11-24    | Pages 两阶段完成，接受有限可见窗口及非绝对原子恢复；部署成功不等于公网验证成功。                                                                                              | [ADR 0006](../adr/0006-two-phase-cny-pages-completion.md)；2026-12-02 已由 ADR 0010 取代                                            |
| 2026-11-25    | DeepSeek 的脑生云公开名称与官方核价身份分开，旧链接仅重定向，不新增第二计费键。                                                                                               | 来源登记“DeepSeek V4.1 Flash 对外命名”                                                                                              |
| 2026-11-30    | 国内同名缺 CNY 资料不能挤出仍合法的已审国际站选价；以精确显式 pin 保持连续性。                                                                                                | 来源登记“Qwen 既有选价连续性”                                                                                                       |
| 2026-12-02    | 报价展示/正确公式与具体适配器的用量错误分开；兼容问题不自动否定官方价目。                                                                                                     | [ADR 0009](../adr/0009-separate-quotation-and-usage-compatibility.md)、来源登记 qwen4-max 批准                                      |
| 2026-12-02    | Pages 当前及前 6 个固定版本共保留 7 个，保留期内仍不可变；避免历史无限增长。                                                                                                  | [ADR 0008](../adr/0008-pages-retain-recent-releases.md)，取代“旧 fixed 永久保留”；不能将旧全历史验收当成新保留政策                  |
| 2026-12-02    | 发布改为部署一次并增量读回：复用合并前 PR 检查而不重跑测试，完成只认公网校验通过并写入 `cny-pages/verified`；从合并起正常 5 分钟内，10 分钟是超时处置线。站点内完成标记退役。 | [ADR 0010](../adr/0010-single-deploy-incremental-pages-verification.md)，取代 ADR 0006；历史固定 URL 的逐个公网可用性不再每次检查   |
| 2026-12-03    | 一律按官方未打折价报价：删除线原价、"原价"列、分日期报价中较高的后段价格都是原价，促销价只作参考；脑生云的折扣只通过分组倍率实现。                                            | 来源登记"2026-12-03 一律按官方未打折价报价"；ADR 0001                                                                               |
| 2026-12-04    | 区域目录展示与 New API 单键选价分离：正式取消国内缺源自动回退国外，合格国外未选上游报价经原因白名单与 R3 完整性守卫后可独立展示自身价格与区域参考表达式，不改变统一选价与导出；精确延期 `zai/glm-5.3-flashx-legal`。 | [ADR 0011](../adr/0011-separate-regional-display-and-unified-selection.md)、来源登记“2026-12-04 区域目录展示与 New API 单键选价分离”、[#133](https://github.com/naoshengyun/llm-metadata/issues/133)、[#138](https://github.com/naoshengyun/llm-metadata/issues/138) |
| 2026-12-04 | 国内报价和国外报价可各自展示已核实的官方主报价及公式。双模式仅提供显式公式，隐式折叠供核价。正式选价保持。 | [国内外报价和缓存展示决定 #151](https://github.com/naoshengyun/llm-metadata/issues/151#issuecomment-7410753322) |

## PR110—119 留下的可复用结论

| 证据                                                                                                | 业务结论                                                                                                                                           |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [PR110](https://github.com/naoshengyun/llm-metadata/pull/110)                                       | 待核报价账本持久记录 missing 的新增/关闭/重开；观察成功与提案刷新成功分别汇报。关闭还可能是延期/排除，不都表示补价。                               |
| [PR112](https://github.com/naoshengyun/llm-metadata/pull/112)                                       | 北京 qwen4-max 报价、双 TTL、三语收费条件及每日官方核价一并接通。HTTP200不等于内层业务成功；可见正式规则互相矛盾时不能产生候选。                   |
| [PR113](https://github.com/naoshengyun/llm-metadata/pull/113)                                       | GitHub 旧 base 投影需精确证据及祖先验证；保留原 Bot PR，恢复标记与正文投影同次更新。跨 ref 没有原子保证。                                          |
| [PR114](https://github.com/naoshengyun/llm-metadata/pull/114)                                       | 浏览器缺价样本来自独立 coverage，目录身份不匹配必须失败；译文断言绑定目标，不能靠无关区域的正确译文通过。                                          |
| [PR111 最终价审](https://github.com/naoshengyun/llm-metadata/pull/111#pullrequestreview-6145312260) | 6 项拟新增变为 5 项；新加坡无后缀 qwen3-vl-30b-a3b 缺精确身份，按证据延期，不能拼接 instruct/thinking。10 项 changed 实际仅来源链接变化。          |
| [PR115 最终复审](https://github.com/naoshengyun/llm-metadata/pull/115#pullrequestreview-6147856263) | 部署收敛只等待精确已知旧清单或真实 HTTP429/503；坏 JSON/未知 hash 立即失败。默认持续未收敛窗口约450秒，不保证600秒；完整文件及首尾指针验证仍保留。 |
| [PR117](https://github.com/naoshengyun/llm-metadata/pull/117)                                       | 固定版本只保留当前及前 6 个；下线的旧版本 URL 返回 404，revert 也找不回，只能在 artifact 保留期内从备份取回。                                      |
| [PR118](https://github.com/naoshengyun/llm-metadata/pull/118)                                       | 复用 PR 检查必须证明受测的模拟合并与发布提交代码树相同，不要求 SHA 相同；免读只限已验证且未变的固定文件，可变入口和新增/变化文件每次读回。         |
| [PR119](https://github.com/naoshengyun/llm-metadata/pull/119)                                       | PR118 首次发布在构建阶段失败、未部署、公网未变：编译产物原本只由已被移除的 `test:cny` 生成。本地已有缓存掩盖了问题，构建入口须自行编译。           |

未加后缀型号的精确身份、延期证据和守卫属于价格正确性；不能把“目录同名”视为可售或同价的证明。各轮本地变价反例（如 qwen4-max 1h=21、门槛2048）是测试输入，不是实际官方变价。

## 2026-12-02 已验收发布快照

这是一份固定历史验收，不自动代表未来最新线上版本。PR111 的两次旧发布尝试失败并恢复；PR115 合并后，[run 46849811500 / attempt 1](https://github.com/naoshengyun/llm-metadata/actions/runs/46849811500/attempts/1)于 **2026-12-02T09:43:06Z** 完成正式六阶段和最终 `cny-pages/verified`。source 为 `fcdc716c3acea2116450ef419949423f78c8f1d8`，release 为 `1aaa0dfad912b9c591aa4c0356f2fd7d6f3ba4f2cc7123fe062d938334de8e8b`。

对前驱 `665a397f2df26303a27e8a297e68af68a8ef5234380f0e49aee9fba9b55d7212`：原216个 expression/mode/selection 不变，5新增、10来源链接更新、0删除；合计221键，35110字节，native SHA-256 `56d80cef502b53da476e7b19222c10aa873433ff471cf9d9f8085b7c355d9bd8`。

| 此次新增的完整报价身份                             | 官方型号来源                                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 阿里云百炼国际站 / 新加坡 / `ZHIPU/GLM-5.2`        | [GLM-5.2 by Zhipu](https://www.alibabacloud.com/help/en/model-studio/glm-5-2-by-zhipu) |
| 阿里云百炼国际站 / 新加坡 / `ZHIPU/GLM-5.3`        | [GLM-5.3 by Zhipu](https://www.alibabacloud.com/help/en/model-studio/glm-5-3-by-zhipu) |
| 阿里云百炼国际站 / 新加坡 / `qwen-flash-character` | [型号页](https://www.alibabacloud.com/help/en/model-studio/qwen-flash-character)       |
| 阿里云百炼国际站 / 新加坡 / `qwen-mt-flash`        | [型号页](https://www.alibabacloud.com/help/en/model-studio/qwen-mt-flash)              |
| 阿里云百炼国际站 / 新加坡 / `qwen-mt-lite`         | [型号页](https://www.alibabacloud.com/help/en/model-studio/qwen-mt-lite)               |

上述 GLM 报价供应商为阿里云国际站，推理由 Z.AI 提供；金额及缓存费率按该完整身份核对。公开短名“GLM-5.2 新增”不足以说明服务来源。

证据入口：[固定 manifest](https://naoshengyun.github.io/llm-metadata/versions/1aaa0dfad912b9c591aa4c0356f2fd7d6f3ba4f2cc7123fe062d938334de8e8b/manifest.json)、[固定价格](https://naoshengyun.github.io/llm-metadata/versions/1aaa0dfad912b9c591aa4c0356f2fd7d6f3ba4f2cc7123fe062d938334de8e8b/api/newapi/ratio_config.json)、[固定差异](https://naoshengyun.github.io/llm-metadata/versions/1aaa0dfad912b9c591aa4c0356f2fd7d6f3ba4f2cc7123fe062d938334de8e8b/price-diff.json)。保留政策可能使旧固定 URL 将来下线，届时用固定 source、run/attempt 及归档证据追溯，不将404改写成“当时未发布”。

正式全量6005文件验证、独立低负载回执与五新增三语抽查共同支持这次价格源发布结论；它们没有验证生产实例应用或真实供应商扣费。后续发布使用当前保留清单，不能机械要求永远扫描6005文件；ADR 0010 起改为部署前本地全量校验加增量公网读回，见下节。

## 2026-12-02 单次部署流程首次验收

这是一份固定历史验收。PR119 合并后，[run 46874984357 / attempt 1](https://github.com/naoshengyun/llm-metadata/actions/runs/46874984357/attempts/1) 首次按 ADR 0010 发布：合并于 **2026-12-02T11:49:20Z**，**11:52:06Z** 写入 `cny-pages/verified`，用时 2 分 46 秒，达到 5 分钟目标。source 为 `11ee5f5615d33bb39c9070ab3eaf815670fbb3ce`，release 为 `53d73e4310e9ab07344fa312b666de971a0bfc7dc75841c6e55026b300f34164`，`site-manifest.json` 哈希 `413cee02467a581eb63a23f8e49bd262123cb9bcd54375805d2f4f16cc7612e6`，前驱为上节的 `f3383d89…`。

价格与上节完全相同：`price-diff.json` 为 0 项变更，221 键，native SHA-256 仍为 `56d80cef502b53da476e7b19222c10aa873433ff471cf9d9f8085b7c355d9bd8`。这次发布只改变发布流程和版本保留，不是新的报价发布。

| 项目        | 结果                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------- |
| PR 检查复用 | PR119 head `3149d221` 的检查运行 `46873689673` 受测模拟合并 `62dc30c5`，代码树与发布提交同为 `340741f2` |
| 部署包      | 1027 个文件，约 333 MB；保留 7 个版本，下线 40 个                                                       |
| 阶段耗时    | 构建 101 秒（其中拉取代码 46 秒），部署 33 秒（Pages 同步 26 秒），公网校验 17 秒                       |
| 公网读回    | 读回 289 个、免读 738 个、续读 0 个；1 次 503 后等待 1 秒重读成功；第 1 次尝试通过                      |

此前 PR118 合并后的 [run 46872895375](https://github.com/naoshengyun/llm-metadata/actions/runs/46872895375) 在构建阶段失败，没有部署，也没有写入验证状态，公网保持上一版本，这是失败路径的实际证据。恢复路径只经测试验证，尚未在实际发布中触发。本次验收同样不代表实例已应用或真实计费已验收。
