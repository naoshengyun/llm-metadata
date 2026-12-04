# Z.AI 国际付费模型零值与限时免费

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