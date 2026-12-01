# 内核跟进策略（2026-12-01 起生效）

## 决定

本次内核升级到 `0.2.3-alpha.3` 之后，DSHU 的内核跟进**只接受上游 RC 与正式版**（`dsh-v0.2.3-rc.*` 与 `dsh-v0.2.3` 及之后的稳定标签）。

alpha 线不再跟进：`alpha.4`、`alpha.5` 等预发布标签一律跳过，直到上游把这段能力收进 RC。

## 原因

一条 alpha 的并轨成本不在合并本身，而在**产品侧适配**：本次 alpha.3 带来 25 个新包与 3 处删包改名（`tool-executor-native` → `tool-registry-native`、`tool-executor-ptc` → `tool-registry-ptc`、`tool-office` → `tool-document`），并改了 Client 包根入口约定（根入口只剩空 `apply`，类型移到 `/client` 子路径），连锁出数百条编译错误。这些接口在每个 alpha 之间还会再变，跟得越勤，重复劳动越多。

RC 与正式版的接口在发布前已收敛，同样的适配做一次即可长期有效。

## 例外

出现以下情况时可以破例单独评估某个 alpha：

1. 上游在该 alpha 中修复了影响 DSHU 已发版本的缺陷（安全问题、数据损坏、会话无法读取）。
2. 该 alpha 是 RC 的前置依赖，且上游明确说明 RC 之前不会再有接口调整。

破例须在 `.agents/requirements/` 下单独记录理由与范围，不得默认沿用。

## 当前基线

- 产品树基线：`0.2.3-alpha.3`（本次并轨完成后由 `product.json` 的 `upstreamVersion` / `upstreamCommit` 标定）。
- 下一个跟进目标：`dsh-v0.2.3-rc.*` 或正式版，取先到者。
