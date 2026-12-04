# Moonshot 国际 K3 系列 5m/1h 收费证据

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