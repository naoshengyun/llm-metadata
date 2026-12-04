# 六供应商固定发布：实际缺价矩阵与统计口径

> 2026-12-04 更新。第二轮补证与当前结论见文末。下方第一轮记录保留当时的核验范围。

## 研究基线与边界

核对日 2026-12-04；业务 HEAD `4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717`，已验证发布 `f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052`，上游 `f110173507b86c44978de304f15158f4f8cb6669`。实际下载 [Pages 发布包](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15827064283)，ZIP SHA-256 `2ad3e3fd9a4c1b04413bd8b438bfb0f44ab4c0f47e70b7c0fd1c200b955fc0f2`；逐文件校验 site manifest 1029/1029、candidate manifest 120/120；candidate manifest SHA-256 `69e5ab81af1fc07f5b5841f255abb4df0ac803ff360b3f4d82569d2ba6927f6c`，site manifest `7ea02efee8f39d268abd24e0c5088b9d8566d5c25bcea3806d1aeffb4c4cf2f8`。另读回 [verified-release.json](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/artifacts/15828811718)，source/release/site hash 一致、run 47310505213 attempt 1、required/read 均 290，commit status success。公网 current.json 直接访问在当前执行环境失败，故使用这一已验证历史固定包，不声称重新现场验收。厂商现行网页来自 2026-12-04 第一方文档文本读回；不能取得 HTTP 原始响应字节时明确记为未归档、未重算 SHA-256（不能把网页文本摘要当原始响应）。

本票只研究，不修改生产代码、报价政策、正式选价、实例；研究建议不是 User 新决策。固定 [coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/coverage.json)、[display coverage](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/display-coverage.json)、[all.json](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/all.json)、[selection](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/selection.json)、[ratio config](https://naoshengyun.github.io/llm-metadata/versions/f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052/api/newapi/ratio_config.json)。

## 独立计算结果

| Provider | 记录 | single-token | reference-only | unavailable | 当前供应商自身导出 |
|---|---:|---:|---:|---:|---:|
| moonshotai | 6 | 3 | 0 | 3 | 0 |
| zai | 21 | 3 | 0 | 18 | 1 |
| alibaba | 52 | 20 | 26 | 6 | 17 |
| minimax | 19 | 2 | 1 | 16 | 0 |
| stepfun | 10 | 4 | 0 | 6 | 4 |
| tencent-tokenhub | 34 | 4 | 0 | 30 | 4 |
| 合计 | 142 | 36 | 27 | 79 | 26 |

实际 36 条金额摘要（26 自身统一选价 + 10 区域未选报价），27 条仅参考（均有详情报价组），79 条 unavailable。63 是有某种公开价格/参考摘要的总数；原汇报 62 = 不计 MiniMax H3 的参考报价，46/52 Alibaba 中实际仅 20 金额摘要。不要把 63 或 62 称为金额摘要。三个 locale 的 142 份 pricing_view 逐对象相等；无 multiple-units 或 fixed/range 摘要。79 条中：33 missing-original-CNY、1 missing-cost、19 R3 异常阻断（3 derived + 13 zero + 2 cache conditions + 1 discount）、11 not-offered、7 deferred、7 unsupported、1 deprecated。另 14 条 same-provider-official-quote 阻断的是重复上游，已有自有官方详情，所以属于 reference-only，不叠加成缺价。

27 条 reference-only：Alibaba 14 个 token 模型（23 份 ready 官方价目，9 个有两份、5 个只有一份）；Alibaba 12 个 WAN 任务，其中 9 ready、3 unsupported-shape；MiniMax H3 一份 ready 任务价目，但模型状态 unsupported。不能把全部 27 条自动判为可生成主公式。

完整分类见同分支 `coverage-classification.json`（每个模型精确 ID 与分类）。详细矩阵按下述可复跑脚本从固定发布包生成，实际生成的 JSON 587335 字节 SHA-256 `c387bdb037f11703a7b5b65cae000a0004e62807caff8b810b134ce70c2ed233`，含原始上游成本、官方原币/条件/来源、报价身份、ledger、实际显示行、公式、发布权限、选价身份、三语比较；不要只从列表截屏数。

## 复跑（研究用途，非生产代码）

下载上述 Pages ZIP，解压出 artifact.tar，在空目录用 Python 执行如下程序（Python 3；不发供应商请求）。先对照 verified receipt。
```python
import tarfile,json,hashlib,collections,pathlib
f=tarfile.open('artifact.tar'); members={x.name.removeprefix('./'):x for x in f.getmembers() if x.isfile()}; r=lambda p:f.extractfile(members[p]).read(); j=lambda p:json.loads(r(p)); sha=lambda b:hashlib.sha256(b).hexdigest();p=j('current.json');base=p['fixedBase'];m=j(base+'manifest.json'); sm=j('site-manifest.json')
assert p['releaseId']=='f800b9ffe9f1174f378b40695762f92b6185f7ebfbdb29d4e08c4fb1036be052' and p['sourceSha']=='4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717'
for prefix,manifest in [('',sm),(base,m)]:
 for k,v in manifest['files'].items():
  b=r(prefix+k); assert sha(b)==v['sha256'] and len(b)==v['bytes']
assert sha(r(base+'manifest.json'))==p['manifestSha256'];assert sha(r(p['modelSource']))==p['modelSourceSha256'];assert r(p['modelSource'])==r('api/newapi/ratio_config.json')
ps=['moonshotai','zai','alibaba','minimax','stepfun','tencent-tokenhub'];cov=j(base+'coverage.json');dc=j(base+'display-coverage.json');cat=j(base+'api/all.json');local=[j(base+f'api/i18n/{l}/all.json') for l in ['zh','ja']];sel=j(base+'selection.json');ratio=j(base+'api/newapi/ratio_config.json')['data']
cm={(x['providerId'],x['modelId']):x for x in cov['models']};cq={x['quoteId']:x for x in cov['quotes']};ld=collections.defaultdict(list)
for x in dc['sourceRecords']:ld[(x.get('providerId'),x.get('modelId'))].append(x)
rows=[]
for pr in ps:
 for mid,model in cat[pr]['models'].items():
  c=cm[(pr,mid)];v=model['pricing_view'];summary=v['summary'];q=c.get('upstreamPrice') or {};quotes=[x for g in v['groups'] for x in g['quotes']];off=[cq[k] for k in c['quoteIds'] if k in cq];ledger=ld[(pr,mid)]
  a={'provider':pr,'model':mid,'endpoint':c.get('endpoint'),'status':c['status'],'reason':c.get('reason'),'summary':summary,'selectedQuoteId':v.get('selectedQuoteId'),'exported':model['cnyPrice']['exported'],'nativeKey':c.get('nativeKey',mid),'unifiedSelection':sel.get(c.get('nativeKey',mid)),'unifiedExpression':ratio['billing_expr'].get(c.get('nativeKey',mid)),'upstream':{k:q.get(k) for k in ['quoteId','status','reason','endpoint','sourceCurrency','sourcePrice','sourceUnit','upstreamReportedCost','conditions','tariffEvidence','billing_expr','selected','syncable']},'official':[{'quoteId':x['quoteId'],'status':x['status'],'sourcePrice':x['sourcePrice'],'sourceCurrency':x['sourceCurrency'],'sourceUnit':x['sourceUnit'],'endpoint':x.get('endpoint'),'source':x.get('source'),'originalConditions':x.get('originalQuote',{}).get('conditions'),'billing_expr':x.get('billing_expr'),'selected':x.get('selected'),'syncable':x.get('syncable')} for x in off], 'displayedQuotes':[{'quoteId':x['quoteId'],'status':x.get('status'),'billing_expr':x.get('billing_expr'),'selected':x.get('selected'),'syncable':x.get('syncable'),'displayRows':x.get('displayRows',[])} for x in quotes],'ledger':[{k:x.get(k) for k in ['sourceType','sourceRecordId','disposition','notDisplayedReason']} for x in ledger], 'localesAgree':all(model['pricing_view']==l[pr]['models'][mid]['pricing_view'] for l in local)}
  rows.append(a)
assert len(rows)==142 and all(x['localesAgree'] for x in rows)
pathlib.Path('matrix.json').write_text(json.dumps({'candidate':p,'manifestSha256':sha(r(base+'manifest.json')),'siteManifestSha256':sha(r('site-manifest.json')),'rows':rows},ensure_ascii=False,indent=2)+'\n')
print(collections.Counter(x['summary']['kind'] for x in rows), sha(pathlib.Path('matrix.json').read_bytes()))
```

## 证据限制/未完成

固定包内 coverage 的 upstreamReportedCost、originalQuote 是固定输入的审计投影（manifest upstream/en.json 和 official-catalog 输入哈希分别 dfca5cef… 与 e65bdd0e…）；本轮未再次直接对仓库全部原始输入逐字节做独立比对。实际 Chromium 启动后站点导航被环境 ERR_BLOCKED_BY_ADMINISTRATOR 拒绝，公网 current.json 直读也不可达；不能声称桌面/移动端重新验证。保留本票 open，交本机对同固定版本做 6 页 × 两视口 DOM 对账及原始输入 readback，再关闭。正式配置仍 227 键，SHA-256 2d1b1681b3f7547943001e4865b926e00d6a42ddd5d19ebc5603337ecd593550，未作任何变更。

## 第二轮核验 · 2026-12-04

已完成原始输入对账和公网浏览器实测。六个供应商合计 142 条记录，两个视口都显示 36 条金额摘要、27 条仅参考、79 条暂无现行价格。36 条中有 26 条导出本供应商的正式报价，另 10 条仅展示区域报价。两条已核实的 Z.AI 全免费价目计入金额摘要。公开页面的“暂无现行价格”描述当前展示状态，不能据此推断厂商没有公布价目。

- [完整矩阵](coverage-matrix.json) 与上文脚本产物逐字节相同，SHA-256 为 `c387bdb037f11703a7b5b65cae000a0004e62807caff8b810b134ce70c2ed233`。按 `provider` 和 `model` 联结[核验记录](coverage-verification.json)，可逐行查看分类原因、卡片文字、表格四列、详情、费率行数及表达式归属。核验记录还列出 19 项输入的实际路径与哈希、12 组视口实测的时间和响应摘要。
- [公网指针](https://naoshengyun.github.io/llm-metadata/current.json)、[站点清单](https://naoshengyun.github.io/llm-metadata/site-manifest.json)、候选清单、[发布回执](https://github.com/naoshengyun/llm-metadata/actions/runs/47310505213/attempts/1) 与上文固定版本一致。重新下载 Pages 包，比对长度和 SHA-256，站点 1,029/1,029、候选 120/120 通过。发布当次回执的公网读取范围为 290/290。本轮浏览器另核对实际加载的页面、脚本、样式、API 清单和六份固定中文供应商响应与站点清单一致。
- 按[构建输入读取逻辑](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/build-unified-cny.mjs#L36-L101)，直接读固定提交里的 10 项文件和发布包中的 9 项历史输入，19/19 与候选清单一致。核验记录的 `source/` 指固定提交根目录，`versions/` 指发布包根目录。旧 `previous/ratio_config.json` 来自首个上游快照，`previous/api/newapi/ratio_config.json` 来自紧邻前驱，两者分别核对。
- 129 条有固定上游同供应商、同 ID 记录，逐条核对端点与原始 cost（含缺值）。另 13 条由官方目录增补，分别为阿里 12 条 WAN 和腾讯 `hy3-preview`。全范围关联到的 41 份自有官方报价逐对象等于原始记录。三语 `pricing_view`、正式选择、227 个配置键和本范围 26 条正式导出表达式均通过比对。[上游原值](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/build-unified-cny.mjs#L304) · [官方原值及增补](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/build-unified-cny.mjs#L423-L553) · [主摘要选择](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/scripts/pricing-view.mjs#L1398)

### 公网实测

2026-12-04 北京时间 19:07 至 19:08，Playwright 调用 Chrome 158.0.8127.108，以中文、全新上下文分别打开桌面 1366×900 和移动模拟 375×844。每端依次核对六个供应商的卡片、表格和全部 142 个详情。三语一致性来自固定 JSON 对账。以下为每个视口的实测数。

| 供应商 | 模型 | 详情费率行 | 正式表达式 | 区域表达式 |
| --- | ---: | ---: | ---: | ---: |
| [Moonshot](https://naoshengyun.github.io/llm-metadata/#p=moonshotai) | 6 | 9 | 0 | 3 |
| [Z.AI](https://naoshengyun.github.io/llm-metadata/#p=zai) | 21 | 10 | 1 | 2 |
| [阿里百炼](https://naoshengyun.github.io/llm-metadata/#p=alibaba) | 52 | 248 | 17 | 3 |
| [MiniMax](https://naoshengyun.github.io/llm-metadata/#p=minimax) | 19 | 12 | 0 | 2 |
| [阶跃星辰](https://naoshengyun.github.io/llm-metadata/#p=stepfun) | 10 | 13 | 4 | 0 |
| [腾讯 TokenHub](https://naoshengyun.github.io/llm-metadata/#p=tencent-tokenhub) | 34 | 12 | 4 | 0 |
| 合计 | 142 | 304 | 26 | 10 |

复核时按页面显示的精确模型 ID 匹配卡片和表格。检查 `data-pricing-summary`、可见文字、输入/缓存读/缓存写/输出四列，缺值应为 `—`。进入 `#p=<provider>&m=<model>` 后展开缓存审计，按 `data-quote-id` 和 `data-pricing-row` 比对每行币种、金额、单位和 CNY 金额，按 `data-expr-quote-id` 核对公式全文及作用域。每端均有 72 份详情价目、304 行费率、36 条表达式。两端逐项相符，页面根节点无横向溢出，实测未见站内 HTTP 错误或未捕获页面异常。[摘要及缓存列](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/web/src/components/pricing-view.tsx#L34-L130) · [表达式来源](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/web/src/lib/newapi.tsx#L133-L168)

有一处影响人工计数的重复文案。例如腾讯 `minimax-m4` 和阿里 `qwen4-max` 在状态提示和摘要各显示一次“暂无现行价格”。统计按供应商和模型去重。阿里 `qwen3.8-max` 实测为“仅供参考”，详情有独立的隐式、显式价目，表格四列均为横线。两种现象均与固定输出相符。[状态提示](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/web/src/components/pricing-notice.tsx#L37-L44) · [卡片](https://github.com/naoshengyun/llm-metadata/blob/4b7687d8d2074d44d2a2ea82f7f9c3597f5d0717/web/src/components/model-cards.tsx#L110-L113)

本票的覆盖口径、原始输入、固定包和页面核验已完成。厂商现行价目的补证及区域展示授权分别跟踪在同组研究票和[决策地图 #142](https://github.com/naoshengyun/llm-metadata/issues/142)。
