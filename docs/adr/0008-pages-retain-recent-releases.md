---
status: accepted
recorded_at: 2026-12-02
scope: cny-pages / fixed-release-retention
---

# Pages 只保留最近 7 个固定版本

用户于 2026-12-02 决定：Pages 只保留当前发布及其之前的 6 个固定版本，共 7 个 `versions/<release>/`。此决定取代 [ADR 0004](0004-separate-upstream-catalog-and-cny-eligibility.md) 中"旧 fixed 永久保留"的表述。脑生云 mass 平台仍在构建中，目前没有任何实例应用过这些版本，所以审计、实例读取和回退都不依赖更早的版本。

原有做法是每次发布都保留全部旧版本，每次新增约 50 MB。到 2026-12-02，站点已有 48 个版本、1.31 GB，超过了 GitHub Pages 1 GB 的站点上限；`deploy-pages` 同步接近 10 分钟的部署超时；每次发布的全站公网读回约 4 GB，并触发了 429 限流。

## 规则

- 保留顺序沿版本链往前数：从上一已发布 `current.json` 的 release 开始，按每个固定 manifest 中 `inputs["previous/manifest.json"]` 记录的哈希找到前一版本，直至连同新版本满 7 个，或链条中断。
- 站点生成器每次重新生成的固定目录（如 v0.12/43 首发及上游快照）照常保留，不计入 7 个，并继续与上一站点逐字节比对。
- 保留期内的固定文件仍不可变；超出范围的版本只是不再出现在新站点和 `site-manifest.json` 中，不会被改写。封版收据通过 `retainedReleases` 和 `droppedReleases` 记录本次保留和下线的版本。

将来如果有实例依赖某个更早的固定版本，应先调整保留范围，或另行归档该版本，再执行发布。
