# 每日上游同步

GitHub Actions 每天北京时间 09:17 从业务分支 `naoshengyun` 检查 `basellm/llm-metadata` 的 `main`。手动入口使用同一流程，读取运行启动时固定的业务提交和上游提交。组织 fork 的镜像分支保持原样。

```sh
gh workflow run naoshengyun-upstream-sync.yml --repo naoshengyun/llm-metadata --ref naoshengyun
gh run list --repo naoshengyun/llm-metadata --workflow naoshengyun-upstream-sync.yml --limit 5
```

## 读回运行结果

- `unchanged` 表示上游提交与业务分支的已固定来源一致，不创建候选 PR；同一运行仍从当前可信业务覆盖数据生成并持久保存待核报价观察。
- `candidate-ready` 表示用上次固定上游、当前业务提交、本次固定上游三方计算候选，再以实际站点和价格文件验证。已选自有价目和表达式、币种政策、正式撤价、延期和恢复状态必须保持。上游工作流变更保留在隔离目录。失败原因在作业日志和检查产物中。
- `created`、`reused` 或 `refreshed` 分别表示创建、复用或更新同一上游提交的 App 审核 PR。业务基线前进时，仅更新仍与原收据一致的机器人分支。更新使用草稿状态，完成后重新标为可审核，触发必需检查并要求审核最新提交。人工更新的分支和已关闭的 PR 保留现状。

打开运行的 Summary 和 `cny-upstream-check-*` / `cny-upstream-proposal-*` 产物，可查固定提交、候选、完整产物差异和 PR 链接。PR 正文记录逐项价格变化，超出正文容量时附完整差异产物。

每次成功准备后，无论 `unchanged` 还是 `candidate-ready`，观察步骤都从当前可信业务构建读取 `status=missing` 行。独立 `observation` 任务把完整观察追加到 [`cny-price-review-state/price-review.json`](https://github.com/naoshengyun/llm-metadata/blob/cny-price-review-state/price-review.json)，维护者无需等待候选 PR 或手工筛选公开覆盖表。候选 PR 只展示有界摘要并链接该稳定入口；完整当前观察和候选观察始终通过文件及运行产物交接，Actions 输出和 PR 正文均有字节上限。

状态转换只比较**上一次成功持久观察**与当前可信覆盖，不从当前业务代码重建旧状态。提供方、型号和区域端点组成元组身份；首次观察记为新增，持续缺价不重复产生事件，业务侧选价/延期/排除/撤价或目录移除记为关闭，已关闭身份再次缺价记为重开。关闭历史持久保留，异常覆盖行、非法 status、无效旧快照、矛盾 transitions、校验失败或引用冲突不会推进状态。国际非缓存模型按其实际币种和计量获取核价提示，不附加强求 CNY 或缓存证据。

每份观察同时绑定读取时账本前驱的精确 revision 与状态字节 SHA（首次均为 null）、生产 run/attempt 和 artifact 名。单独重跑失败的 `observation` 任务使用成功 check 在 job outputs 中保留的生产身份下载原 artifact，不使用消费端的新 attempt；缺任何有效绑定即失败。发布前核对可信业务 ref 与观察 source，拒绝旧业务 SHA 的新时间戳重跑，以及最后一次读取业务 ref 时已经可见的业务推进。

非幂等发布必须仍指向观察记录的前驱 revision，并用该前驱与当前完整 coverage 重新推导全部 changes/transitions 后逐行核对；revision 或内容变化时只重新计算或明确失败，绝不把旧结果挂到最新父提交。条件式非快进更新保护账本前驱，写后读回只确认账本 revision 和内容。业务 ref 与账本 ref 是独立 API 操作，不存在跨 ref 原子事务；最后一次业务读取之后、账本写入之前发生的业务推进不会被该读回发现，也不会触发盲目撤销已成功写入的账本。需要写后业务版本结论时，必须另行读取业务 ref 并标明该次读取时点。已发布同一观察的重试只读返回，不因生产 attempt 不同而重复写入。

该清单只组织人工核价，不自动选择报价、生成价格或扩大发布权限。PR 要通过 [CNY reviewed build 和人工门禁](CNY-REVIEWED-PAGES.md)，人工合并后才由现有 Pages 工作流发布。

该清单只组织人工核价，不自动选择报价、生成价格或扩大发布权限。PR 要通过 [CNY reviewed build 和人工门禁](CNY-REVIEWED-PAGES.md)，人工合并后才由现有 Pages 工作流发布。

## 仓库配置

- `cny-upstream-sync` 是独立的 Actions 环境，部署分支仅允许 `naoshengyun`。在该环境保存 `CNY_UPSTREAM_PR_APP_PRIVATE_KEY`。App `Naoshengyun CNY PR Codex` 只安装到业务仓库，权限为 Pull requests 写入和 Metadata 读取。
- 检查作业持有只读仓库权限。观察发布与提 PR 复用同一受环境保护的 `contents: write`，不增加权限或 secret；缺价观察只写独立的追加式状态分支，候选 PR 的创建条件不变。候选的依赖安装在独立容器中执行并禁用安装脚本，候选测试和构建在断网容器中执行。业务分支的已审核构建独立生成目录、价格和差异，并与候选实际产物逐字节核对。提 PR 作业只重现已检查的 Git 提交，使用仓库令牌推送 `codex/upstream-sync/<upstream-sha>`，使用 App 安装令牌创建 PR。
- 保留仓库的精确 Action SHA 允许列表。新工作流使用现有已允许的 checkout、setup-node 和 upload-artifact 固定版本。
