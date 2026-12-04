# 阶跃星辰国内原始 CNY 缺价

## 研究基线与边界

核对日 2026-12-04；业务 HEAD `4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717`，已验证发布 `f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052`，上游 `f110173507b86c44978de304f15158f4f8cb6669`。实际下载 [Pages 发布包](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15827064283)，ZIP SHA-256 `2ad3e3fd9a4c1b04413bd8b438bfb0f44ab4c0f47e70b7c0fd1c200b955fc0f2`；逐文件校验 site manifest 1029/1029、candidate manifest 120/120；candidate manifest SHA-256 `69e5ab81af1fc07f5b5841f255abb4df0ac803ff360b3f4d82569d2ba6927f6c`，site manifest `7ea02efee8f39d268abd24e0c5088b9d8566d5c25bcea3806d1aeffb4c4cf2f8`。另读回 [verified-release.json](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15828811718)，source/release/site hash 一致、run 47310505213 attempt 1、required/read 均 290，commit status success。公网 current.json 直接访问在当前执行环境失败，故使用这一已验证历史固定包，不声称重新现场验收。厂商现行网页来自 2026-12-04 第一方文档文本读回；不能取得 HTTP 原始响应字节时明确记为未归档、未重算 SHA-256（不能把网页文本摘要当原始响应）。

本票只研究，不修改生产代码、报价政策、正式选价、实例；研究建议不是 User 新决策。固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[display coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[all.json](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)、[selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)、[ratio config](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。

## 事实：4 个缺价中，官网确实有价格

国内 https://api.stepfun.com/v1（[官网入口](https://platform.stepfun.com/)），10 条固定记录 4 有金额（step-3.5-flash/2603、step-3.7-flash、step-5-preview），3 missing-original-CNY、1 missing-cost、2 deferred。当前 [API 定价](https://platform.stepfun.com/docs/zh/guides/pricing/details.md) 明确按实际用量、人民币，逐精确行：

| 模型 | 固定缺价原因 | 官网当前原价 | 单位 |
|---|---|---|---|
| step-5 | missing-original-CNY | p7 / cr .70 / c20 | 元/百万 tokens |
| step-1o-turbo-vision | missing-original-CNY | p2.5 / cr .5 / c8 | 同上 |
| stepaudio-2.5-chat | missing-original-CNY | p13 / cr3 / c32 | 同上 |
| stepaudio-2.5-asr | missing-cost | .45 | 元/音频小时 |

11-18 历史 [定价 fixture](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/domestic/stepfun-2026-11-18.gz) 已解压（Git blob SHA 5443e123924593057e4d43622eba3adbdd811823，已选 preview source SHA-256 c9613abfa436faeb75f33c72e491a4a49fa8e5de547e338d5dc02038bbd39cf3）；同样有 vision、2.5-chat、ASR 行，历史生效说明指 2026-11-23 12:00 +08:00，当前明确已生效，step-5 新精确行需要新的证据。不要把 preview 旧用户 .35 的例外迁给 step-5。原始 USD 上游（例如 step-5 1.05043/3.00124/.10504）不是国内原价，不能乘汇率补录。两条 TTS `step-tts-2` 和 `stepaudio-2.5-tts` 虽官网有价，但 #35 已延期，保持不动。

[stepfun-cn](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/stepfun-cn.mjs#L3-L14) 目前只有四个已显示目标，三条待补 token 价需注册/复用该 adapter；audio chat 需核实音频与文本计量形状，[stepfun-cn-asr](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/stepfun-cn-asr.mjs#L3-L42) 已注册 SSE audio-hour referenceOnlyReason，旧 parser 要求未来生效说明；当前已经进入生效期、文案改变，不能直接照搬旧 future-effective 判断。ASR 应核查为官方资料价/原生计费暂不支持，不假造 per-token 公式。历史 [音频 fixture](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/fixtures/official-check/domestic/stepfun-audio-2026-11-18.gz) 证明 SSE 精确 ID（Git blob SHA e9fdc59e5e247375eec7eae58a410f01fca330b7）。

## 待补

open：当前官网原始字节与 SHA-256、vision 图像 token 计量、音频 chat 实际收费分区及 ASR 当前 SSE 条件需要完整归档；随后才能提交可审核补录方案。现价文字的调查事实已明确，未实施/未选价。