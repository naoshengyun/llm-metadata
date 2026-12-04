# MiniMax 国际 M3 未打折原价及其他模型缺价

> 2026-12-04 更新。第二轮补证与当前结论见文末。下方第一轮记录保留当时的核验范围。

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

## 第二轮核对（2026-12-04）

本节更新第一轮的待核项，沿用页首固定提交、上游和发布。**国际 M3 两档原价已核实，当前官方正文不能通过旧适配器。** 官方给出了自动缓存的用量口径，未查到国际 M3 最小缓存长度和固定有效期，也未见按量价表把 512k 分界展开成整数。建议继续跟踪精确条件，保留[该报价的区域展示阻断](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L1521-L1536)。

### 国际 M3 的原价、上下文与服务档

[官方按量表 来源 1](https://platform.minimax.io/docs/pricing/overview.md) 的 L77–93 及 [M3 发布说明 来源 6](https://www.minimax.io/blog/minimax-m3) 按每次请求的输入长度划档。固定身份为 `upstream:minimax:MiniMax-M3:USD`，端点 `https://api.minimax.io/anthropic/v1`。[Messages 规范 来源 3](https://platform.minimax.io/docs/api-reference/text-chat-anthropic.md) 列出该模型和 `/anthropic/v1/messages`。Standard 为默认，Priority 需 `service_tier=priority`，按独立价目保留。取删除线原价，排除永久五折、订阅和资源包。下表各列均按每百万 Token 的普通输入、输出、缓存读取排序，CNY 为 USD × 7 一次的核算值。

| 服务档 | 请求输入 | 原价 USD | CNY 基础价 |
| --- | --- | --- | --- |
| Standard | ≤512k | 0.60 / 2.40 / 0.12 | 4.20 / 16.80 / 0.84 |
| Standard | >512k | 1.20 / 4.80 / 0.24 | 8.40 / 33.60 / 1.68 |
| Priority | ≤512k | 0.90 / 3.60 / 0.18 | 6.30 / 25.20 / 1.26 |
| Priority | >512k | 1.80 / 7.20 / 0.36 | 12.60 / 50.40 / 2.52 |

[兼容型号页 来源 4](https://platform.minimax.io/docs/api-reference/text-anthropic-api.md) L74–78 给出 1,000,000 上下文，Messages 规范 L777–778 给出最大输出 524,288，均与固定目录一致。第一轮把 512,000 写成了官方精确分界。官价表实际写作 `512k input tokens`，本次按固定[解析逻辑](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/minimax-international.mjs#L108-L141)和[测试](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/tests/foreign-official-check.test.mjs#L490-L498)解释为 512,000，等号归低档。输出上限处的 512K 对应 524,288，不能拿输出上限代替输入价阶。若要求逐 Token 核准，需厂商明确输入分界以及缓存命中是否计入选档长度。总输入选档是依据计价说明和缓存公式的推断。

### 缓存计量和仍未披露的条件

- [缓存指南 来源 2](https://platform.minimax.io/docs/api-reference/text-prompt-caching.md) L9–21、L193–235 说明自动匹配相同前缀，依次考虑系统提示、工具列表和用户消息。命中按该档读取原价，未命中按普通输入，输出按同档输出。新输入量等于总输入减命中量。按文档，单次金额等于三项用量各乘单价后求和、再除以一百万。命中优惠是独立用量单价，表中的五折是另外的促销。
- Anthropic 兼容响应的 `usage.input_tokens` 已是新输入，`cache_read_input_tokens` 另列。[OpenAI 兼容端点 来源 5](https://platform.minimax.io/docs/api-reference/text-chat-openai.md) 的 `usage.prompt_tokens` 含命中，要减去 `prompt_tokens_details.cached_tokens` 才得到新输入。不得在前者再扣一次，也不得在后者重复收取。
- Messages 规范 L725–738、L1047–1058 明确 M3 不支持手工 `cache_control`。通用返回结构有 `cache_creation_input_tokens`，M3 官方价目和计费公式均未单列写入、持久存储或分 TTL 费用。没有依据增加写入费、零价或 5m/1h 项。
- 缓存指南的程序示例已使用 M4，算例使用 M3.1 Flash。对照两种协议、[官方常见问题 来源 9](https://platform.minimax.io/docs/faq/about-apis.md)及发布说明，未发现国际 M3 专属最短输入、保留时长或续期承诺。将这些字段标为未披露。不得移用国内历史 512 Token、假定绝无门槛或保证命中。实际按返回的命中量分项，文档证据不代替真实用量验收。

### 原响应离线复跑

在页首提交使用 Node 22.22.3，分别把 来源 1、来源 8 的 HTTP 正文保存为 `price.md`、`video.md`。从仓库根目录运行下方片段，参数为两份文件的路径。首行结果对应原响应，第二行只做故障定位。

```sh
node --input-type=module - price.md video.md <<'JS'
import { readFileSync as read } from 'node:fs'
import { adapter } from './scripts/official-sources/minimax-international.mjs'
const [price, video] = process.argv.slice(2).map(path => read(path))
const supplemental = new Map([['video-api', { body: video }]])
const parse = body => adapter.parse({ body, supplemental }).get('upstream:minimax:MiniMax-M3:USD')
console.log(parse(price))
const lines = price.toString().split('\n')
if (!lines[76].includes('Legacy Models') || !lines[92].includes('Priority')) throw Error('核对新版本行号')
console.log(parse(Buffer.from(lines.map((s,i) => i >= 76 && i <= 92 ? s.replace(/^> ?/, '') : s).join('\n'))))
JS
```

1. 原响应返回该目标的 `Missing or changed pricing table` 错误。现行 Markdown 把 Standard / Priority 放进 Legacy Models 折叠层，表格行前有两层引用。[适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/minimax-international.mjs#L88-L129)只剥一层，[表格工具](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-source-helpers/markdown-table.mjs#L14-L33)只接受以竖线开头的行。整次调用能返回 Map，必须检查精确目标的 `error`。同一原响应中 M3.1 Flash、H3 任务两档可解析。
2. 只在内存副本去掉 来源 1 L77–93 的外层引用，保留全部金额、促销和档位，旧逻辑读出上表两档 Standard 原价、`tiers[0].tier.size=512000`，但 `conditions={}`。这个对照定位了格式变化，现场核价仍失败。恢复核价需验证折叠层、唯一型号、两档边界、六个原价与完整条件，遇到无原价促销、新收费或歧义时阻断。
3. 单独编译固定 TypeScript 后，将对照结果的 `sourcePrice` 传给[纯换算函数](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/upstream-cny.mjs#L82-L121) `adaptPrice({id:'minimax'}, {cost:sourcePrice})`，实得第一轮所列 Standard 表达式。固定[编译器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/billing/expr.ts#L84-L98)优先使用结构化阶梯，重复的兼容字段 `context_over_200k` 不构成 200k 档。现有[统一选择](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)仍为 `cn-minimax-MiniMax-M3-standard`。系数恰好相同，不能据此借用国内条件或更换报价身份。

### 其余 18 个国际目录身份

逐项核对固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[展示记录](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[范围政策](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L70-L112)、[官方可用和退役清单 来源 7](https://platform.minimax.io/docs/faq/models.md)及 来源 1。下列美元金额都是该单位的官方原价。

| 型号 | 固定状态及本次核实 |
| --- | --- |
| M4、M3.1 Flash（2） | 保持国际区域金额。来源 1 L63–68 分别为 0.80 / 3.10 / 0.05、0.15 / 0.60 / 0.015。国际 M4 持续核价另案。 |
| M2，以及 M2.1、M2.5、M2.7 各自普通和 highspeed（7） | 项目均未提供。来源 7 L70–82 已把七个精确 ID 列为退役。M2.5/2.7 的按量调用退役日为 2026-11-18，订阅计划路由另计。M3 仍在可用清单，Legacy 分组本身不能判定退役。 |
| image-01（1） | 项目未提供。来源 7 仍列可用，来源 1 L654–658 有 0.0035/张。上游固定为文本端点，不能据此发布图片价。 |
| speech-02、2.6、2.8 各 hd/turbo（6） | 来源 1 L674–691 均有价，hd 100、turbo 60 美元/百万字符，折成每万字符 1、0.6，与上游一致。原生不支持 `per_10k_chars`，不可写成 Token 公式。 |
| MiniMax-H3-Max（1） | fal 扩展服务。来源 1 L230–245、339–342 的 480P/768P 输出为 0.05/0.08 每秒，参考任务视频输入为 0.0553/0.143 每秒，前两张输入图免收、超出每张 0.074，音频输入免费。上游缺这些输入条件，且[固定适配器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/minimax-international.mjs#L217-L232)标明无对应原生插件绑定。 |
| MiniMax-H3（1） | 上游秒价不支持，另有[双档任务参考](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/official-catalog.json#L3093-L3163)。来源 1 L118–169 的 768P/2K 输入、输出视频各为 0.08/0.13 每秒，按输出分辨率计输入时长。每任务前五张输入图免收，超出每张 0.04，音频输入免费。 |

**H3 还存在同一请求 ID 的第三种情况。** 来源 1 L327–342 与[视频 V2 规范 来源 8](https://platform.minimax.io/docs/api-reference/video-generation-v2-create.md) L194–204、352–360 都说明 `MiniMax-H3` 配 `480P` 使用 RunningHub 的 H3-RH。输出和参考任务视频输入各为 0.038/秒，图片前五张免收、超出每张 0.04。现有[任务解析](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/minimax-international.mjs#L144-L193)只读旗舰两档且 768P 无显式条件。即使两档复跑成功，也不能把 480P 归入 768P 或另造请求名。若以后扩展此参考，先单独审核服务范围和分辨率分支。

原价替换、适配器修复、H3 范围和展示授权都留待审核。未调用推理服务，未改价、选价或发布。

### 官方响应索引

下表均为 2026-12-04 的 HTTP 200，链接为最终 URL。公开 GET 使用 `curl -q -fsSL -H 'Accept-Encoding: identity' URL -o FILE`，直接对正文执行 `shasum -a 256 FILE`。行号对应这批字节。重新抓取时如哈希变化，按新版本重新核价。

| 官网入口 | UTC | 字节 | 正文 SHA-256 |
| --- | --- | ---: | --- |
| [来源 1 按量价目](https://platform.minimax.io/docs/pricing/overview.md) | 11:05:00 | 25687 | `d78af5929dde68de71b0005c8a667e423f93f9c781b7b5e65cb4acc2c036200a` |
| [来源 2 缓存与用量](https://platform.minimax.io/docs/api-reference/text-prompt-caching.md) | 11:05:00 | 8183 | `8d90857eece1d2661ee562ef1b41bcbdb1fb5b898142399e5d32e6a890edc65f` |
| [来源 3 Messages 接口](https://platform.minimax.io/docs/api-reference/text-chat-anthropic.md) | 11:05:42 | 51516 | `7f3575d38a68f3a22de8ac49af9af79eae4f27157496bd95cdfb5a9a678bb1dc` |
| [来源 4 Anthropic 兼容型号](https://platform.minimax.io/docs/api-reference/text-anthropic-api.md) | 11:05:42 | 10278 | `4b3f26968e1416305bde09fa1c1251e27adfb8d43d6c1be65eaf2b27f67474c9` |
| [来源 5 Chat Completions 接口](https://platform.minimax.io/docs/api-reference/text-chat-openai.md) | 11:05:42 | 60363 | `cdd2d2e70c0ed800c42bc1d148fb1ec1ff451383793db10eb207ba8c4c538411` |
| [来源 6 M3 发布说明](https://www.minimax.io/blog/minimax-m3) | 11:07:49 | 154565 | `cbdfe80c323fb9e0526803fbe8731d4218eb7a95c1141d8136114be568fb7dde` |
| [来源 7 可用和退役型号](https://platform.minimax.io/docs/faq/models.md) | 11:05:39 | 6605 | `0f4811d5013b166b07d1300580f1ca8ae86f5c107520252f4ef72021cd148350` |
| [来源 8 视频 V2 接口](https://platform.minimax.io/docs/api-reference/video-generation-v2-create.md) | 11:05:01 | 26770 | `05b30b27bb5c810dd1f504b2f47b9f51735a49adc9c247b8c51fe19127f045c7` |
| [来源 9 API 常见问题](https://platform.minimax.io/docs/faq/about-apis.md) | 11:05:39 | 6216 | `30dc8555eb9fb92bdb3930c2110cc9e4277b050f4c7439e548d1671497925824` |

## 第三轮核对（2026-12-04）

**建议继续保留待核状态。** 新找到国际 M3 本身支持自动缓存的直接证据。对决定整次请求价阶的两个问题，本轮没有找到足以定案的新证据。复取的按量价表、缓存指南、Messages 规范与第二轮逐字节一致，仍应保留[国际 M3 的精确展示阻断](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/data/cny/unified-policy.json#L1521-L1536)。

### 新证据能确认到哪一步

- **自动缓存适用于 M3。** [国际型号页](https://www.minimax.io/models/text/m3)的 API 接入说明明确无需配置。该页提到的最低 512K 描述上下文容量。结合[缓存指南](https://platform.minimax.io/docs/api-reference/text-prompt-caching.md) L193–235，可确认按实际命中计读价。两页均未给国际 M3 的缓存最短前缀、固定有效期或续期承诺。不能据此设成零门槛或给缓存写入另加费用。若已拿到实际命中量，这些技术条件影响能否命中，无需自行预测命中量。
- **按价表的写法，恰好 512k 属低价档，精确整数仍待确认。** [按量规则与 FAQ](https://platform.minimax.io/docs/pricing/overview.md) L77–93、743–757、783–791 将请求输入长度与 Standard / Priority 分开。每百万 Token 的换算除数明确为 1,000,000，未定义价阶缩写 k。[Messages](https://platform.minimax.io/docs/api-reference/text-chat-anthropic.md) L768–778 的 524,288 是最大输出。[客户端配置示例](https://platform.minimax.io/docs/m-plan/codex.md) L133–144 的 524,288 是建议窗口，成本对比使用 M3.1 Flash。这两处都无法证明国际 M3 按量输入切档。固定[解析器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/official-sources/minimax-international.mjs#L108-L140)按 512,000 处理，这是仓库解释。
- **能还原总输入，尚不能确证按哪个数选档。** 在本票固定的 Anthropic 兼容口径，按缓存指南可由新输入加缓存读取还原总输入。价表写请求输入，按总输入选档有文字依据，但未见明确包含命中量的条款或跨档算例。[Responses 规范](https://platform.minimax.io/docs/api-reference/responses-create.md) L1092–1094、1221–1227、1439–1453 将缓存路由标识、服务档和命中量分别列出，均不能直接读出长上下文价阶。L123–160 的短输入命中示例使用 M4，不能推定 M3 最低门槛。[输入量估算说明](https://platform.minimax.io/docs/api-reference/responses-input-tokens.md) L148–161 只返回估算量，[型号详情示例](https://platform.minimax.io/docs/api-reference/models/anthropic/retrieve-model.md)也不返回计价阈值。查阅[型号更新](https://platform.minimax.io/docs/release-notes/models.md)和 [API 更新](https://platform.minimax.io/docs/release-notes/apis.md)未找到补充定价条款。

### 两个可分别核实的计费问题

以下是**假设算例**，均取第二轮国际 Standard 未打折原价、输出 1,000 Token，整次请求按相应一档核算。括号内为乘 7 一次的 CNY 基础金额。未调用推理服务或读取账单。

| 待核问题 | 假设用量 | 两种解释下的单次金额 |
| --- | --- | --- |
| 512k 的精确整数 | 输入 520,000，无命中 | 分界为 512,000 时走高档，USD 0.6288（CNY 4.4016）。分界为 524,288 时走低档，USD 0.3144（CNY 2.2008）。两种解释只在选档长度为 512,001 至 524,288 时分歧。 |
| 命中是否参与选档 | 总输入 530,000，命中 30,000，新输入 500,000 | 两个候选分界下，总输入均入高档，USD 0.612（CNY 4.284）。若仅新输入决定档位，则均入低档，USD 0.306（CNY 2.142）。两种解释都按各自档位单列读取费。 |

两个算例中，高档金额都是低档的两倍。确认国际按量价表的整数分界和选档量定义，或取得能分别区分上述情况的官方计价示例，才足以核准逐 Token 公式。缓存技术门槛与有效期可单列为未披露。上述调查不改变适配器复跑失败、已选国内价及国外报价展示阻断状态。

<details>
<summary>本轮复核的十份官方响应</summary>

均于 2026-12-04 公开 GET，HTTP 200，链接为最终 URL。请求使用 `Accept-Encoding: identity`，直接计算正文 SHA-256。行号指本轮 Markdown 正文。HTML 型号页可定位到上下文介绍和 API 接入说明。未调用型号查询、用量估算、账户或推理接口。

| 官方来源 | UTC | 字节 | SHA-256 |
| --- | --- | ---: | --- |
| [M3 国际型号页](https://www.minimax.io/models/text/m3) | 11:25:00 | 140934 | `27826d816e8dff72c64b55722213d71d4a9e502f0076a06062efde4095cb7f93` |
| [按量价表和计费 FAQ](https://platform.minimax.io/docs/pricing/overview.md) | 11:24:56 | 25687 | `d78af5929dde68de71b0005c8a667e423f93f9c781b7b5e65cb4acc2c036200a` |
| [前缀缓存与计量](https://platform.minimax.io/docs/api-reference/text-prompt-caching.md) | 11:24:56 | 8183 | `8d90857eece1d2661ee562ef1b41bcbdb1fb5b898142399e5d32e6a890edc65f` |
| [Messages 规范](https://platform.minimax.io/docs/api-reference/text-chat-anthropic.md) | 11:24:58 | 51516 | `7f3575d38a68f3a22de8ac49af9af79eae4f27157496bd95cdfb5a9a678bb1dc` |
| [Responses 规范](https://platform.minimax.io/docs/api-reference/responses-create.md) | 11:24:57 | 65175 | `99959a4ecf9e2817b932887e5b67880e7adaea1fe54eca4d848d204a879d141f` |
| [输入量估算说明](https://platform.minimax.io/docs/api-reference/responses-input-tokens.md) | 11:25:18 | 11860 | `5a1654198ecddd34d0fe0477449433203cedbfb5cef59faf8e2710f9c8f2d7ec` |
| [客户端窗口示例](https://platform.minimax.io/docs/m-plan/codex.md) | 11:24:44 | 7915 | `7bec71584bb394b9fc0cdbfe0cb793062cf9b271797b39286eb78e164c2add0e` |
| [型号详情的返回结构](https://platform.minimax.io/docs/api-reference/models/anthropic/retrieve-model.md) | 11:24:43 | 2318 | `ed14ea385ea2043bdb2dac4ed6c8850057083697b944ba9f55b958f684a6f7f2` |
| [型号更新](https://platform.minimax.io/docs/release-notes/models.md) | 11:24:49 | 5522 | `23bc4db9fc871199a804dae7f5678a6a6838c8fbefc2063713ad573a88651862` |
| [API 更新](https://platform.minimax.io/docs/release-notes/apis.md) | 11:24:49 | 2105 | `46bb93b8d8ea0d6ee78921c0b2795446d42da809f612c7937b12066494bb6010` |

</details>
