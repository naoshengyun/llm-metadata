# MiniMax 国际 M3 未打折原价及其他模型缺价

## 研究基线与边界

核对日 2026-12-04；业务 HEAD `4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717`，已验证发布 `f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052`，上游 `f110173507b86c44978de304f15158f4f8cb6669`。实际下载 [Pages 发布包](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15827064283)，ZIP SHA-256 `2ad3e3fd9a4c1b04413bd8b438bfb0f44ab4c0f47e70b7c0fd1c200b955fc0f2`；逐文件校验 site manifest 1029/1029、candidate manifest 120/120；candidate manifest SHA-256 `69e5ab81af1fc07f5b5841f255abb4df0ac803ff360b3f4d82569d2ba6927f6c`，site manifest `7ea02efee8f39d268abd24e0c5088b9d8566d5c25bcea3806d1aeffb4c4cf2f8`。另读回 [verified-release.json](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15828811718)，source/release/site hash 一致、run 47310505213 attempt 1、required/read 均 290，commit status success。公网 current.json 直接访问在当前执行环境失败，故使用这一已验证历史固定包，不声称重新现场验收。厂商现行网页来自 2026-12-04 第一方文档文本读回；不能取得 HTTP 原始响应字节时明确记为未归档、未重算 SHA-256（不能把网页文本摘要当原始响应）。

本票只研究，不修改生产代码、报价政策、正式选价、实例；研究建议不是 User 新决策。固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[display coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[all.json](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)、[selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)、[ratio config](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。

## 结论

国际端点 https://api.minimax.io/anthropic/v1。固定 M3 上游 p/c/cr = USD .30/1.20/.06，>512000 档 .60/2.40/.12；同时源 cost 有 legacy context_over_200k 与结构化 tiers，不能直接把旧对象当完整准确阶梯。R3 精确阻断促销价。[当前国际官方定价](https://platform.minimax.io/docs/pricing/overview.md) 的 Legacy Models / Standard 两档明确标记永久五折并有删除线原价；与解压 [11-18 固定响应](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/minimax-md-2026-11-18.gz) 一致（Git blob SHA 922bf64375105adc8f4526bdf0916d50ff04e2cc；政策记录解压 SHA-256 1d4cc50a2f31017d75f01498e3c24a517a8fa4bec10a8e2af0b82970141a275f）。原价 USD/M：

| 标准档 | p | c | cr | CNY p/c/cr |
|---|---:|---:|---:|---|
| ≤512000 | .60 | 2.40 | .12 | 4.2/16.8/.84 |
| >512000 | 1.20 | 4.80 | .24 | 8.4/33.6/1.68 |

Priority 是不同价目，原价 .90/3.60/.18 与 1.80/7.20/.36，不混入 standard。依据 12-03 原价政策，不采用永久折扣金额。研究预期公式 `len <= 512000 ? tier("0_512k", p * 4.2 + cr * 0.84 + c * 16.8) : tier("512k_plus", p * 8.4 + cr * 1.68 + c * 33.6)`（推导未实际构建）。当前 [国际缓存规则](https://platform.minimax.io/docs/api-reference/text-prompt-caching.md) 为自动缓存/命中折价；未找到现行 M3 专属最低门槛明确文本，不把国内旧 512 token 条件直接迁入；需核实精确缓存适用和 meter。现有 [minimax-international.mjs](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/minimax-international.mjs#L88-L140) 已解析标准 M3 删除线与两个阈值，目标存在，复用即可；当前仍需要实际 fresh fixture adapter 检验，不假定所有文案变化已适配。

19 条中 M4/M3.1 Flash 正常独立金额；M3 1 条折扣阻断；8 not-offered（M2/M2.1/M2.1-highspeed/M2.5/M2.5-highspeed/M2.7/M2.7-highspeed/image-01）；6 speech-* unsupported-unit:per_10k_chars（02-hd/02-turbo/2.6-hd/2.6-turbo/2.8-hd/2.8-turbo）；H3-Max unsupported-unit:per_second_480p；H3 是 unsupported 上游但有 ready 任务官方记录 us-minimax-minimax-h3-global-video 的 reference-only。服务范围/计量能力不是价格缺失，不建议以覆盖率恢复。M4 国际持续核价独立任务不混入。

本票主要原因与原价研究已确认；留 open 仅待当前官方原始字节/hash、M3 专属缓存条件和现有 adapter 定向读回。不得提前解除 M3 精确阻断。