# 腾讯 TokenHub 广州端点人民币矩阵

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