# 阶跃星辰国内原始 CNY 缺价

> 2026-12-04 更新。第二轮补证与当前结论见文末。下方第一轮记录保留当时的核验范围。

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

## 第二轮核验 · 2026-12-04

**建议优先补审 `step-5` 和 `step-1o-turbo-vision`。** 两者的国内按量单价、计量分区和现有解析器可复用范围均已核清。语音两项有带生效日的正式价表，但同日读取的型号卡仍列不同金额。保留冲突，待核对后再决定采用。ASR 另缺原生音频小时计量。

本轮沿用上文业务提交及发布，核对了[固定覆盖清单](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[正式选价](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)和[价格 API](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。`stepfun` 的 4 条缺口都没有自有官价记录，也没有同名统一导出键。`step-5` 同时出现在腾讯广州的待核范围，两处需分别取证，正式键仍只能选一家。以下均为 `https://api.stepfun.com/v1` 的人民币原价，不引入国际站、订阅或折扣。

### 逐项核对

按[国内 API 定价](https://platform.stepfun.com/docs/zh/guides/pricing/details.md)与[计费概述](https://platform.stepfun.com/docs/zh/guides/pricing/intro.md)，下表三列金额依次为未命中输入、命中输入、输出，单位为元/百万 Token。命中量包含在总输入中。独立搜索、文件存储等增值费用按各自单位处理。

| 型号 | 未命中 | 命中 | 输出 | 证据及适用范围 |
|---|---:|---:|---:|---|
| `step-5` | 7 | 0.70 | 20 | [Step 5 规格](https://platform.stepfun.com/docs/zh/guides/models/step-5.md)确认文本、图像、视频入，文本出，1M 上下文、64K 输出。[Preview 调价公告](https://platform.stepfun.com/docs/zh/announcements/step-5-preview-price-adjustment.md)的老用户命中价 0.35 只涉及在 2026-10-14 00:30 +08:00 前用按量 API 调过 `step-5-preview` 的用户。 |
| `step-1o-turbo-vision` | 2.5 | 0.5 | 8 | [图片理解](https://platform.stepfun.com/docs/zh/guides/developer/image-chat.md)说明图片转输入 Token，低分辨率每张约 169，`detail=high` 依图像大小变化。文档将示例标为历史输出。[视频理解](https://platform.stepfun.com/docs/zh/guides/developer/video-chat.md)的 5,238 与 24,064 个输入 Token 样例分别为 0.013095、0.06016 元，均与 2.5 的单价相符。没有独立的每张、每秒或高清加价行。 |
| `stepaudio-2.5-chat` | 13 | 3 | 32 | S1 的语音对话表列按量计费，只有这三个费率。[StepAudio 2.5 Chat 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-chat.md)和[Chat Completions](https://platform.stepfun.com/docs/zh/api-reference/chat/chat-completion-create.md)确认音频或文本入、仅文本出，不能套用 Realtime 的输出价 90 或 TTS 字符价。S9 同时仍列 10、2、25，见下。 |

**输入拆分。** [Prompt 缓存](https://platform.stepfun.com/docs/zh/guides/developer/prompt-cache.md)明确首次写入随未命中输入计费，命中部分单独计价。对列名支持的 Step 5 和 Vision，文档称超过 256 Token 自动启用，最小缓存单位 256，低于 256 不命中。不要推断恰好 256 必然命中。相同图片、视频也可入缓存，按 LRU 淘汰，未列固定付费 TTL。总输入 `T`、命中 `H`、输出 `O` 时，按 `((T-H) × 未命中价 + H × 命中价 + O × 输出价) / 1,000,000` 复算。例如 S5 的 Step 5 样例为 591、512、120，得 0.0033114 元。S6 的旧图像样例为 497、256、130，按本次原价得 0.0017705 元。两者都是文档算例。

**协议边界。** S5 / S6 示例用 `usage.cached_tokens`，S8 的普通及流式字段表将命中量列在可选的 `usage.prompt_tokens_details.cached_tokens` 下。需验证实际路径能取到唯一命中量、流式按最终累计值结算、图像/音频输入仍计入总输入，避免重复计算或漏算。S5 没有点名 2.5 Chat，也未承诺音频前缀可缓存。其命中单价有价表依据，音频命中范围、缓存粒度和真实返回字段仍待核实。未找到单独的音频输入加价或可把时长换成该模型输入 Token 的固定系数。按 [ADR 0009](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/docs/adr/0009-separate-quotation-and-usage-compatibility.md#L7-L11) 分开记录报价、表达能力和协议兼容性。

### 语音调价冲突与 SSE

- S1 将调整后的语音价明确为 **2026-11-23 12:00:00 +08:00 已生效**。上文 11 月 18 日价表夹具解压后也提前列出 Chat 的 13 / 3 / 32、ASR 的 0.45 及生效时刻。S9 和 [StepAudio 2.5 ASR 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-asr.md)均指向 S1 查看完整定价，但各自仍列 10 / 2 / 25、0.15。[语音模型列表](https://platform.stepfun.com/docs/zh/guides/models/audio.md)仍明确将 SSE 写为 0.15，且正文哈希与 11 月 18 日音频夹具相同。**研究判断**倾向带生效说明的 S1。没有看到将低价延续给特定语音账户的条款，也没有据此认定分渠道、促销或两个并行服务档。请保留冲突直至厂商澄清或资料一致。
- `stepaudio-2.5-asr` 在 S1 为 **0.45 元/输入音频小时**。[SSE 协议](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-sse.md)确认 `POST /v1/audio/asr/sse` 一次提交音频，`audio.input.transcription.model` 接受该 ID，增量和完成文本由 SSE 返回。同一 ID 也见于[同步转写](https://platform.stepfun.com/docs/zh/api-reference/audio/transcriptions.md)和[文件识别](https://platform.stepfun.com/docs/zh/api-reference/audio/asr.md)，不据此断言各路径的时长舍入、失败请求或多声道规则完全相同。[双向流协议](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-stream.md)使用不同 ID `stepaudio-2.5-asr-stream`，S1 标 4.20 元/小时，S10、S11 仍列 1.20。该 WebSocket 型号不在本次国内 10 条中。
- S12 的完成事件样例给出输入音频 Token 和输出 Token，未列权威计费秒数。可选片段起止毫秒、服务端时间戳和推理耗时均不能代表完整计费时长。S14 成功结果有音频 `duration` 秒，不能据此假定 SSE 也会返回。未查到该型号的最低计费时长、取整及静音规则，不沿用 StepAudio 3 的口径。建议仅讨论带单位、协议和来源冲突说明的资料价，不生成 Token 公式。

### 固定适配器离线复跑

1. 取本节下表的 S1、S10 原始正文。在上文固定提交执行 `npm ci --ignore-scripts` 和 `npx tsc --outDir .cache/cny-build`。从上文 Pages 包同一 `versions/<releaseId>/` 取 `manifest.json`、`coverage.json`、`selection.json`、`policy.json` 放在同一目录作为 `baseline`。按[核价入口](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L543-L566)及[响应注入](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L644-L686)调用 `checkOfficialPrices`，仅传以下两个 adapter。`getResponse` 按注册 URL 返回对应文件的 `Buffer`、最终 URL、HTTP 状态和实际获取时间，`attemptedAt` 取本次开始读取时刻。只统计 `identity.providerId === 'stepfun'`。
2. [文本适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/stepfun-cn.mjs#L3-L77)的四个已选身份均为 `unchanged`。两款 3.5 Flash 为 0.70 / 0.14 / 2.1，3.7 Flash 为 1.35 / 0.27 / 8.1，Preview 为 7 / 0.70 / 20，精确用户条件与[既有记录](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/official-catalog.json#L7936-L7966)一致。另有 4 条上游 USD 身份 `not-registered`，含 Preview 的未选上游身份和三条缺原始 CNY 的型号。两条 TTS 仍按 [#35](https://github.com/naoshengyun/llm-metadata/issues/35) 和[精确政策](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L122-L128)延期。11 条报价核查对应 10 个型号。
3. [ASR 适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/stepfun-cn-asr.mjs#L3-L54)对 S1 和 S10 的真实组合返回 `failed`，原因为 `Incomplete StepFun ASR current and future timing evidence`。S1 的现行句式不再匹配旧正则。旧夹具的[未来价断言](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/official-domestic.test.mjs#L360-L366)不能说明当天解析通过。即使修复解析并保留 `referenceOnlyReason`，已过生效时刻的成功参考观察按[核价逻辑](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L476-L497)及[状态分支](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L523-L538)应为 `unsupported`。固定发布的目录原因仍是 `missing-cost`。
4. 另在内存中逐个复制首个文本 target、更换型号和临时标识，调用 `adapter.parse({body})` 后移除。Step 5 与 Vision 可直接取齐数值，仍需正式注册并校验缓存条件。Chat 报 `missing or ambiguous`，因旧解析器只读语音章节前的四列，Chat 位于后面的五列表，需校验按量状态及生效说明。用[固定表达式生成器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/billing/expr.ts#L121-L172)的 `buildBillingExpr(cost, {})` 对三组明示费率离线试算，均无警告，分别产生 `p/cr/c` 三项。这里只假设 `p` 是非命中净输入；不能据此确认实际网关传值。ASR 单独传 `{amount: 0.45}` 得 `expr: null`，[模型单位检查](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/check-official-cny.mjs#L293-L298)也不接受 `per_audio_hour`。

[固定 Step 5 元数据](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/upstream/f1101735/en.json#L18092-L18134)与 S3 的模态、上下文和最大输出相符。四个缺口在英、中、日目录均有名称、描述、日期和模态，但[两项语音元数据](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/upstream/f1101735/en.json#L18219-L18279)的上下文和输出上限均写 0，不能解释为实际额度。后续应独立核实适用性。建议在语音冲突和待核计量有明确处理记录前保持研究票开放。此次没有修改生产配置、正式选价或发起推理。

### 本轮官网原始响应

下列链接均为最终 URL，2026-12-04 公开 GET 返回 HTTP 200。用 `curl -q -fsSL -H 'Accept-Encoding: identity' "$url" -o body` 和 `shasum -a 256 body` 复核。哈希覆盖完整响应正文，未转写或规范换行。网页更新后应重新核对收费行及条件。

| 官方依据 | 获取时间 UTC | 字节 | SHA-256 |
|---|---|---:|---|
| S1 · [国内 API 定价](https://platform.stepfun.com/docs/zh/guides/pricing/details.md) | 11:04:59 | 5798 | `f1962430b743ea4125859804a4faa77af94e7dd4840f9662d8317a35419306c0` |
| S2 · [计费概述](https://platform.stepfun.com/docs/zh/guides/pricing/intro.md) | 11:05:33 | 2380 | `48bd5d07ef26b1ab73556b4c60a0d05d6b0ce44ec885ed381ac401b7baeb9b9c` |
| S3 · [Step 5 规格](https://platform.stepfun.com/docs/zh/guides/models/step-5.md) | 11:05:33 | 4499 | `2e0426f55ab76cfa8c50e02a958390c97a48a2e5d2570402caa0ebad10218e09` |
| S4 · [Preview 调价公告](https://platform.stepfun.com/docs/zh/announcements/step-5-preview-price-adjustment.md) | 11:05:34 | 1181 | `1c1f4fde144c33a62f6cbddad8c47ec4f69e20f3aab38f4519a62794cdc3a890` |
| S5 · [Prompt 缓存](https://platform.stepfun.com/docs/zh/guides/developer/prompt-cache.md) | 11:05:33 | 5913 | `5d72764cec67f6318389e77c7156915b0a5a945ed22bbb0b076af7140a498d76` |
| S6 · [图片理解](https://platform.stepfun.com/docs/zh/guides/developer/image-chat.md) | 11:05:33 | 28035 | `8e75e0357cacddea3b5b44e4aec6ed954d50d06c17ac7112d5282a73525adab8` |
| S7 · [视频理解](https://platform.stepfun.com/docs/zh/guides/developer/video-chat.md) | 11:05:33 | 7772 | `6f8c62d846c5f08c95483635ba05e02fb8858230bf81a6b9f5389a52a3d41874` |
| S8 · [Chat Completions](https://platform.stepfun.com/docs/zh/api-reference/chat/chat-completion-create.md) | 11:05:34 | 50416 | `236b7886a25ff6fe40aa3f1d31fcd78c184775a93f7cf829815ebd1fe797ecd8` |
| S9 · [StepAudio 2.5 Chat 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-chat.md) | 11:06:18 | 4252 | `96484e084b2ebacf1f395945c7cb8330193519ef145df5935868d8b757deb9f3` |
| S10 · [语音模型列表](https://platform.stepfun.com/docs/zh/guides/models/audio.md) | 11:04:59 | 18374 | `6267ae40b2460dd85c44ef2359a437f343d2392a26671944c171216ae3722613` |
| S11 · [StepAudio 2.5 ASR 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-asr.md) | 11:06:18 | 4382 | `e110822556691df66ffd2c38f4658567fcbc2bb25b666e77e574fe46e59570b4` |
| S12 · [SSE 协议](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-sse.md) | 11:05:34 | 6263 | `bc455911b361831e86de552625e9c14f7b9aaad3c78ce4365a4dc41a74d7e3be` |
| S13 · [双向流协议](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-stream.md) | 11:05:34 | 13792 | `9d35948391910890ff2204af5b57339e3e5147c7147d7020429f69d6672be816` |
| S14 · [文件识别](https://platform.stepfun.com/docs/zh/api-reference/audio/asr.md) | 11:07:25 | 9965 | `4be86de52ea01993a7f2312a8778763cc6062e8461780896084e846f9d02bad7` |
| S15 · [同步转写](https://platform.stepfun.com/docs/zh/api-reference/audio/transcriptions.md) | 11:07:25 | 1942 | `432a1084dab3417e1cc7fad2994cbcf5b5764298c1df904a2e3683c42f7e0b4c` |

## 第三轮核验 · 2026-12-04

**建议[阶跃星辰国内价目研究 #149](https://github.com/naoshengyun/llm-metadata/issues/149)保持开放。** 新证据加强了优先参考国内总价表的理由，也明确了如何核对折前金额。两款语音模型仍缺可消除分歧的独立证据。本轮只查公开资料，沿用第二轮的业务基线和优先顺序，未访问账户、发起推理或更改选价。

### 生效日与版本

- [计费概述](https://platform.stepfun.com/docs/zh/guides/pricing/intro.md)和两张型号卡都引向[API 定价](https://platform.stepfun.com/docs/zh/guides/pricing/details.md)核对完整费率。总表明确部分语音调价自北京时间 **2026-11-23 12:00** 生效。[站点地图](https://platform.stepfun.com/docs/sitemap.xml)的 `lastmod` 显示，总表标记为 12 月 1 日，仍列较低价格的[语音总览](https://platform.stepfun.com/docs/zh/guides/models/audio.md)标记为 11 月 5 日，早于生效日。这里使用 UTC 日期。页面更新时间只能佐证先后，不能替代费率适用声明。
- [型号列表](https://platform.stepfun.com/docs/zh/guides/models/list.md)仍链接至[Chat 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-chat.md)和[ASR 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-asr.md)。两页均可读取，均未单列在站点地图中，因而不能把总览日期套给它们。Chat 总表为 **13 / 3 / 32**，卡片为 **10 / 2 / 25**，依次为未命中输入、命中输入、输出，单位为元/百万 Token。ASR 总表按 `stepaudio-2.5-asr` 列 **0.45 元/小时**，卡片列 **0.15**，总览也将 SSE 列为 **0.15**。未找到按量 SSE 保留低价的例外条款。
- 按 URL 对齐[文档全集](https://platform.stepfun.com/docs/llms-full.txt)和地图，双方各 162 页，集合相同。检索 2026 年 11 月 23 日及常见数字日期写法，仅总表命中两次。检查六份公告、两份 Step Code 版本记录和[平台常见问题](https://platform.stepfun.com/docs/zh/faq/common-questions.md)，未发现独立的 2.5 调价确认或撤回。公告涉及 Step Plan、组织后付费、Step 5 Preview 和图像模型下线，均未列出这两个语音 ID。范围限于可见资料，不能排除未编入索引的通知。

### 计量证据

| 待核项 | 这次能确认的边界 |
|---|---|
| `stepaudio-2.5-chat` | 全集里有 5 页出现该 ID，只有[Chat 协议](https://platform.stepfun.com/docs/zh/api-reference/chat/chat-completion-create.md)同时出现 `cached_tokens`。协议列可选的 `usage.prompt_tokens_details.cached_tokens`，[缓存说明与 FAQ](https://platform.stepfun.com/docs/zh/guides/developer/prompt-cache.md)用 `step-5` 示范 `usage.cached_tokens`，均未拆出音频命中数。缓存指南的地图日期为 11 月 30 日，正文列举消息、图片、视频和工具，未单列音频。[Token 计数](https://platform.stepfun.com/docs/zh/api-reference/token-count.md)仅给总量或输入量，[语音对话示例](https://platform.stepfun.com/docs/zh/guides/developer/audio-chat.md)中的用量示例属于 `step-audio-2`。据此无法判定音频前缀是否参与命中，也不能把缺字段当作零或把两处命中数相加。 |
| `stepaudio-2.5-asr` | [SSE 协议](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-sse.md)将该 ID 用于一次提交。完成事件示例给出 `usage.input_token_details.audio_tokens`，未列计费秒数。片段时间只覆盖转写位置。[文件识别](https://platform.stepfun.com/docs/zh/api-reference/audio/asr.md)的 `duration` 是成功文件的音频秒数，未承诺等于 SSE 结算时长。仍缺权威时长来源、最低单位、取整、静音及多声道处理。总表的整秒进位和四舍五入分别写在其他型号下，均不可移用。双向流 `-stream` 也不能替代 SSE。 |

ASR 型号卡链接的[ASR 研究项目](https://stepaudiollm.github.io/step-audio-2.5-asr/)另给出 32K 上下文和单次最长 30 分钟的模型能力，可供复查[固定元数据](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/upstream/f1101735/en.json#L18219-L18279)。该页没有把这两个数定义为国内 SSE 接口上限或计费单位。

### 还需要什么证据

优先查找明确覆盖这两个按量 ID 的官方更正、计费样例或接口说明。Chat 需要区分音频与文本命中的例子，SSE 需要能对应到折前金额的计费时长规则。[账单与付款](https://platform.stepfun.com/docs/zh/guides/organization/billing.md)的明细导出说明可按时间、模型或功能筛选。输入金额合并命中和未命中两项，再加输出得到原价，折扣另算。若后续有经授权的生效后脱敏历史明细，可按调用时刻、协议、型号关联用量与原价交叉核验。文档未保证导出分模态命中数或计费秒数，单笔实付金额无法解决上述问题。保留上一轮[固定 ASR 适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/stepfun-cn-asr.mjs#L3-L54)复跑结果，不生成时长到 Token 的换算。

### 第三轮复核材料

下表列出 2026-12-04 公开 GET 的最终地址，HTTP 200。按第二轮的 `curl` 与 `shasum` 命令复核原始正文。沿用 S 编号的 9 份响应与第二轮对应正文的 SHA-256 一致。复核范围时，按行首 `Source: ` 将 R2 分段，与 R1 的 `loc` 对比，再查 `lastmod`。在各段分别检索日期、精确型号、`cached_tokens`，另循 R3 查未编入地图的两张卡。全集收录的同页内容只算一个来源。

| 官方依据 | 获取时间 UTC | 字节 | SHA-256 |
|---|---|---:|---|
| R1 · [站点地图](https://platform.stepfun.com/docs/sitemap.xml) | 11:24:40 | 24339 | `7f944dcc5c506828c57ebd6b5099ee4ca9cfd2626d11a3c02962031a366f8c56` |
| R2 · [文档全集](https://platform.stepfun.com/docs/llms-full.txt) | 11:24:41 | 1131831 | `3e5d8e4458b9f8c5584db574d8afb7877ec822cc555ba3a717397a7cc2b401be` |
| R3 · [型号列表](https://platform.stepfun.com/docs/zh/guides/models/list.md) | 11:25:39 | 21321 | `a481d3fa9ff1c8efc501a1b6cabdce3398c9a520c53c03565977ab01a9531999` |
| R4 · [平台常见问题](https://platform.stepfun.com/docs/zh/faq/common-questions.md) | 11:24:40 | 3799 | `c961f11ceae808ad062f6f10551810f8040411256088c5a5b4728d063a72f90f` |
| R5 · [账单与付款](https://platform.stepfun.com/docs/zh/guides/organization/billing.md) | 11:24:41 | 4741 | `c53efaf687736b9d1c985af42deb924d970b941ed1e897e7fa76d7b85bda2c57` |
| R6 · [Token 计数](https://platform.stepfun.com/docs/zh/api-reference/token-count.md) | 11:24:41 | 8095 | `45754eab3bf1d370cfe70e240c4e3fecd0038d9035e6de304a9b87db21f14592` |
| R7 · [语音对话示例](https://platform.stepfun.com/docs/zh/guides/developer/audio-chat.md) | 11:25:39 | 25357 | `e5602effa9caf10935e6e30e1c7e6d9875daa4fac7c80173153b9f937409f4b5` |
| R8 · [ASR 研究项目](https://stepaudiollm.github.io/step-audio-2.5-asr/) | 11:26:14 | 9204 | `878a6c87da0e375ee0c83649743b70ab4f127dfae70eb55ae8a4d60024544366` |
| S1 · [API 定价](https://platform.stepfun.com/docs/zh/guides/pricing/details.md) | 11:24:41 | 5798 | `f1962430b743ea4125859804a4faa77af94e7dd4840f9662d8317a35419306c0` |
| S2 · [计费概述](https://platform.stepfun.com/docs/zh/guides/pricing/intro.md) | 11:24:41 | 2380 | `48bd5d07ef26b1ab73556b4c60a0d05d6b0ce44ec885ed381ac401b7baeb9b9c` |
| S5 · [缓存说明与 FAQ](https://platform.stepfun.com/docs/zh/guides/developer/prompt-cache.md) | 11:24:41 | 5913 | `5d72764cec67f6318389e77c7156915b0a5a945ed22bbb0b076af7140a498d76` |
| S8 · [Chat 协议](https://platform.stepfun.com/docs/zh/api-reference/chat/chat-completion-create.md) | 11:25:39 | 50416 | `236b7886a25ff6fe40aa3f1d31fcd78c184775a93f7cf829815ebd1fe797ecd8` |
| S9 · [Chat 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-chat.md) | 11:24:41 | 4252 | `96484e084b2ebacf1f395945c7cb8330193519ef145df5935868d8b757deb9f3` |
| S10 · [语音总览](https://platform.stepfun.com/docs/zh/guides/models/audio.md) | 11:24:41 | 18374 | `6267ae40b2460dd85c44ef2359a437f343d2392a26671944c171216ae3722613` |
| S11 · [ASR 型号卡](https://platform.stepfun.com/docs/zh/guides/models/stepaudio-2.5-asr.md) | 11:24:41 | 4382 | `e110822556691df66ffd2c38f4658567fcbc2bb25b666e77e574fe46e59570b4` |
| S12 · [SSE 协议](https://platform.stepfun.com/docs/zh/api-reference/audio/asr-sse.md) | 11:24:41 | 6263 | `bc455911b361831e86de552625e9c14f7b9aaad3c78ce4365a4dc41a74d7e3be` |
| S14 · [文件识别](https://platform.stepfun.com/docs/zh/api-reference/audio/asr.md) | 11:25:39 | 9965 | `4be86de52ea01993a7f2312a8778763cc6062e8461780896084e846f9d02bad7` |
