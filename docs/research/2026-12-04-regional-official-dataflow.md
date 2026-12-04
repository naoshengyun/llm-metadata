# 未选中自有官方价目区域主展示与表达式数据流

## 研究基线与边界

核对日 2026-12-04；业务 HEAD `4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717`，已验证发布 `f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052`，上游 `f110173507b86c44978de304f15158f4f8cb6669`。实际下载 [Pages 发布包](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15827064283)，ZIP SHA-256 `2ad3e3fd9a4c1b04413bd8b438bfb0f44ab4c0f47e70b7c0fd1c200b955fc0f2`；逐文件校验 site manifest 1029/1029、candidate manifest 120/120；candidate manifest SHA-256 `69e5ab81af1fc07f5b5841f255abb4df0ac803ff360b3f4d82569d2ba6927f6c`，site manifest `7ea02efee8f39d268abd24e0c5088b9d8566d5c25bcea3806d1aeffb4c4cf2f8`。另读回 [verified-release.json](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15828811718)，source/release/site hash 一致、run 47310505213 attempt 1、required/read 均 290，commit status success。公网 current.json 直接访问在当前执行环境失败，故使用这一已验证历史固定包，不声称重新现场验收。厂商现行网页来自 2026-12-04 第一方文档文本读回；不能取得 HTTP 原始响应字节时明确记为未归档、未重算 SHA-256（不能把网页文本摘要当原始响应）。

本票只研究，不修改生产代码、报价政策、正式选价、实例；研究建议不是 User 新决策。固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[display coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[all.json](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)、[selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)、[ratio config](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。

## 事实

1. [officialRows](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/build-unified-cny.mjs#L423-L599) 先编译完整 officialRecords + 统一 compileSelection，覆盖行可为 ready 且有 CNY cost；但 551 行 `if (!key) continue`，只有显式统一选价才走 599 行 row.billing_expr / unit。ready 不等于某个非选中价目已经单独编译并验证表达式。
2. [统一选价与正式配置](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/build-unified-cny.mjs#L657-L780) 和 [catalogFiles](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/build-unified-cny.mjs#L853-L930)：winner 绑定自身 provider，903 行才写 publication_expr/unit；[正式 billing_expr](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/build-unified-cny.mjs#L1123-L1160) 来自 selected。保持这条链不变。
3. [buildDisplayData](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/pricing-view.mjs#L1356-L1425) 已显示未选官方记录的 groups，但已有同 provider/model 官价阻断未选上游；1398 行 `primaryQuote = selectedQuote ?? regionalUpstreamQuote`，未选自有官方价目没有晋升主摘要路径。[summaryFor](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/pricing-view.mjs#L979-L1010) 无主报价而有实际行时 reference-only。[独立 reconciliation](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/pricing-view.mjs#L1740-L1790) 1781 行也仅对 selected+ready 计算官方 billing_expr；[2306 行](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/pricing-view.mjs#L2300-L2315) 同样只有 selected 或 regionalUpstream 主摘要。变更需要两端对账同步，不仅是改 UI。
4. [前端 displayModelExpr](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/web/src/lib/newapi.tsx#L114-L180) 按 summary.quoteId 或 legacy selectedQuoteId 找价目自身 billing_expr；正式 providerRatioConfig 只消费 publication_expr。无 summary quoteId 或该公式未生成，页面无表达式；不可借同名统一公式。
5. 固定包证实 alibaba 的 14 个 token 模型有 23 份 ready、非 selected/syncable 的官方价目，无 billing_expr，summary.kind=reference-only。qwen3.8-max 例：同 Singapore endpoint `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`；implicit USD input/output/read 2/6/.25；explicit 2/6/.17，write 2.5，TTL 300 秒，min 1024。两条 quoteId 分别 `dashscope--qwen3.8-max--sg-international-online-original-implicit` 和 `...-explicit`；source checkedAt 2026-11-19, model-card SHA `0dd74dd382bdb21a135376257b31e7b779d01b8d40693cd46538f5a3129b2b79`。推导 CNY 显式参考例 p*14+cr*1.19+cc*17.5+c*42 与隐式 p*14+cr*1.75+c*42（只是研究计算，不宣称当前已编译）。
6. 12 个 WAN 参考模型中 9 ready 任务、3 unsupported-shape；MiniMax H3 是 ready 任务参考而 model unsupported。不可把这 13 条与 token 公式混为一类。国内本次范围 stepfun/tencent 没有未选自有官方报价，33 missing-original-CNY 无自有记录；对照 alibaba-cn 有 3 个 reference-only 全为 unsupported-shape，说明代码路径对地域无特别豁免，但不能据此保证国内新补录均可生成公式。

## 待决策的可选方案（非授权）

A 保持现有行为，仅补证，不扩展区域主价：合规但 14 个已有 ready token 价仍仅参考。
B 建立独立区域主展示选择：自身统一选价优先；否则精确 provider/model/endpoint 已审核的独立官价，单份/多份主报价授权规则由 User 决定；最后仅允许 ADR0011 当前合格国外上游。多模式不能取首条或混合 implicit/explicit；未提供/废弃/撤价/延期/未来生效/不支持等保留限制。参考价、可表达、区域主报价、统一选价是四个不同状态。建议先限定完整 token 价目，任务、每张、每秒、多收费形状是否支持另行决定。
C 仅改文案，让已有详情参考更易找到：不解决主价格/公式的业务需求，但可避免“没价格”误解。可作为独立 UX 选项。

若批准 B，最小接缝：在服务器生成独立展示报价的已审核表达式（复用现有编译器按单 quote 编译，严禁把展示选择写进 compileSelection/正式 selection）；保留 summary.quoteId/selectedQuoteId 原语义，新增独立区域授权数据或复用明确政策，生产与独立 reconciliation 双向比对，display-price-diff v2 / ledger 追踪；前端无需重新拼公式，正式复制/下载不变。计费文件三项逐字节相同、price-diff 零变化为独立展示专项门禁；覆盖相同/不同价、多个模式无明确选择、同模型其他供应商已选、domestic gap、unsupported task、生命周期/延期、三语三宽度。不得预先把 ready 等同批准。具体架构及区域主价优先级需要补充 ADR0011，由 User 确认；本次不改代码、不做原生实例验证。

本票事实已回答，建议关闭研究，后续为 HITL 决策；没有进行新公式编译构建或浏览器实施验收。

## D1 补证 · 国内报价和国外报价的公式去向 · 2026-12-04

用户在[国内外报价展示确认记录 #151](https://github.com/naoshengyun/llm-metadata/issues/151)中沿用[既有决定 #134](https://github.com/naoshengyun/llm-metadata/issues/134#issuecomment-7400443715)。北京、新加坡是具体报价的来源地区。下文核对程序如何把各自的公式送到页面。上方第一轮记录中的方案选项止于当时的调查阶段。

### 在哪一步丢失了国外公式

[既有编译器](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/cny/generate.ts#L255-L355)先逐份编译合格官价，结果按 `quote.id` 存在函数内部。随后仅把正式选中的公式写入按原生计费键组织的 `models`。[返回值](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/src/cny/generate.ts#L374-L383)未提供逐份公式。[官方价目组装](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/build-unified-cny.mjs#L549-L601)只给有正式选价的记录写回表达式。由此可以更精确地定位第一轮所述的缺口。

可复用按报价身份生成的结果，保留现有正式选价路径。展示资格仍须逐项审查。不能直接公开编译器内部的全部结果，也不能用正式配置反查国外公式。

### 逐份离线复核

复核使用业务提交 `4b7687d8`、已验证发布 `f800b9ff…be052` 和[逐型号矩阵](https://github.com/naoshengyun/llm-metadata/blob/72ff50ccc869a1b73f72bb89909b159adee39320/docs/research/coverage-matrix.json)。本轮重新读回公网指针和两份清单，核验发布回执、1,029 个站点文件、120 个候选文件和 19 个构建输入。

| 检查 | 结果 |
| --- | --- |
| 14 款阿里模型的正式选价 | 均为北京，国外站的 23 份官价均未选中 |
| 不传选价 | 23 份记录均为 `ready`，对外返回的 `models` 为空 |
| 每次在内存中单独指定一份价目 | 全部能取出公式。反转同型号价目的输入顺序，逐份结果相同 |
| 对照官方原价乘 7 一次 | 50 个公式分支、25 处阶梯判断、178 个系数逐一核对相符，含思考输出、独立读写及缺项检查 |
| 对照北京正式公式 | 23 份新加坡公式都与各自同名的北京公式不同。另 9 组双模式中，每组两个公式也不同 |

例如新加坡 `qwen-plus` 首档的隐式缓存命中为 0.56 元/百万 Token。显式命中为 0.28，显式写入为 3.50。混用两份价目会同时改变读价和写入项。不能根据数组顺序、同名北京选价或有无写入用量猜测模式。

以上检查核对固定记录的公式结构和系数。它没有改变正式选价文件，也未验证真实请求计量。后续验收应核对具体报价身份，即使国内和国外数值碰巧相同也不能互借。

[最新官方响应复核](https://github.com/naoshengyun/llm-metadata/issues/147#issuecomment-7409858417)另有一道独立检查。仅 `qwen3.8-flash` 和 `qwen3.8-max` 的四份价目通过现有核价程序，12 款的 19 份仍需处理官方缓存文案变化。若只处理双模式中的一种，另一种也不能丢失来源和收费条件。

<details>
<summary>复跑方法和完整离线核对脚本</summary>

使用 Node 22.22.3 和固定业务提交的 TypeScript 构建。将上方矩阵按原始字节保存为 `coverage-matrix.json`。在临时目录编译该提交的源码，例如在其根目录执行 `node_modules/.bin/tsc --outDir .cache/cny-build`。将下面脚本保存为 `check-d1.mjs`，执行 `node check-d1.mjs . .cache/cny-build coverage-matrix.json`。输出仅供逐份核对。脚本不写配置，不发请求。

```js
// Offline research only. No config file is written or used for serving requests.
// node check-d1.mjs <pinned repo> <tsc output directory> <pinned coverage-matrix.json>
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const [repo,build,matrixFile]=process.argv.slice(2);
const sha=b=>createHash('sha256').update(b).digest('hex');
const {generateCny}=await import(pathToFileURL(resolve(build,'cny/generate.js')));
const bytes=readFileSync(matrixFile);
assert.equal(sha(bytes),'c387bdb037f11703a7b5b65cae000a0004e62807caff8b810b134ce70c2ed233');
const {candidate,rows}=JSON.parse(bytes);
const cat=readFileSync(resolve(repo,'data/cny/official-catalog.json'));
const selection=readFileSync(resolve(repo,'data/cny/proposed-selection.json'));
const byId=new Map(JSON.parse(cat).records.map(q=>[q.id,q]));
const chosen=JSON.parse(selection).selection;
const list=rows.filter(x=>x.provider==='alibaba' && x.summary.kind==='reference-only' && x.official.some(q=>q.sourceUnit==='per_million_tokens'));
assert.equal(list.length,14);
const output=[];
let thresholds=0, leaves=0, coefficients=0;
const groupCounts={};
for(const row of list){
  assert.equal(row.exported,false);
  assert.equal(row.selectedQuoteId,null);
  assert.match(row.unifiedSelection,/--cn-beijing-/);
  assert.equal(chosen[row.nativeKey],row.unifiedSelection);
  const recs=row.official.map(q=>{
    const {upstreamKey,...record}=byId.get(q.quoteId);
    assert.equal(q.status,'ready');assert.equal(q.billing_expr,null);
    assert.equal(q.selected,false);assert.equal(q.syncable,false);
    assert.equal(q.endpoint,record.endpoint);assert.equal(q.endpoint,row.endpoint);
    assert.equal(record.model,row.model);assert.equal(record.provider,row.provider);
    assert.equal(record.currency,'USD');assert.deepEqual(q.sourcePrice,record.cost);
    return record;
  });
  const modeSet=recs.map(q=>q.conditions.cacheMode).sort().join('+');
  groupCounts[modeSet]=(groupCounts[modeSet]||0)+1;
  const gen=(records,selection)=>generateCny({upstream:{providers:{}},records,selection});
  const empty=gen(recs,{});
  assert.deepEqual(empty.models,{});
  assert.ok(empty.diagnostics.every(d=>d.status==='ready'));
  const expressions=new Set();
  for(const q of recs){
    // An isolated, in-memory input asks the existing public function for one compiled expression.
    const pick={[row.model]:q.id};
    const a=gen(recs,pick), b=gen([...recs].reverse(),pick);
    assert.deepEqual(a.models,b.models);
    const expr=a.models[row.model].billing_expr;
    expressions.add(expr);
    const bands=[q.cost,...(q.cost.tiers||[])];
    const limits=bands.slice(1).map(b=>b.tier.size);
    if(limits.length)assert.deepEqual(limits,q.conditions.inputBands.slice(0,-1).map(b=>b.upper));
    const modes=q.thinkingToggle?[true,false]:[false];
    assert.equal(expr.includes('param("enable_thinking") == true'),!!q.thinkingToggle);
    assert.deepEqual([...expr.matchAll(/len <= ([0-9]+)/g)].map(m=>Number(m[1])),modes.flatMap(()=>limits));
    thresholds+=limits.length*modes.length;
    const actual=[...expr.matchAll(/tier\("([^"]+)", ([^()]*)\)/g)];
    assert.equal(actual.length,bands.length*modes.length);
    let k=0;
    for(const think of modes)for(const band of bands){
      const [,label,body]=actual[k++];
      assert.equal(label.startsWith('thinking_'),think);
      const expected={p:band.input,cr:band.cache_read,...(q.conditions.cacheMode==='explicit'?{cc:band.cache_write}:{}),c:think?band.reasoning:band.output};
      const seen={};
      for(const term of body.split(' + ')){
        const match=/^([a-z0-9]+) \* ([0-9.]+)$/.exec(term);
        assert.ok(match);assert.ok(!Object.hasOwn(seen,match[1]));
        seen[match[1]]=Number(match[2]);
      }
      assert.deepEqual(Object.keys(seen).sort(),Object.keys(expected).sort());
      for(const [key,value] of Object.entries(expected)){
        assert.ok(Math.abs(value*7-seen[key])<1e-10,q.id+' '+label+' '+key);
        coefficients++;
      }
      leaves++;
    }
    output.push({model:row.model,endpoint:q.endpoint,quoteId:q.id,mode:q.conditions.cacheMode,beijingSelection:row.unifiedSelection,formulaSha256:sha(expr),distinctFromFormalFormula:expr!==row.unifiedExpression,leaves:actual.length,thresholds:limits,formulaForOfflineInspection:expr});
  }
  assert.equal(expressions.size,recs.length);
}
assert.equal(output.length,23);
assert.deepEqual(groupCounts,{'explicit+implicit':9,explicit:4,implicit:1});
assert.deepEqual(selection,readFileSync(resolve(repo,'data/cny/proposed-selection.json')));
const summary={models:list.length,quotes:output.length,groupCounts,leaves,thresholds,coefficients,distinctFromFormalFormula:output.filter(x=>x.distinctFromFormalFormula).length};
console.log(JSON.stringify({use:'Offline research only. No display or billing approval.',candidate,catalogSha256:sha(cat),formalSelectionSha256:sha(selection),matrixSha256:sha(bytes),summary,output},null,2));
```

</details>
