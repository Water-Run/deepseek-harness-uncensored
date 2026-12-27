---
kind: upgrade-guide
description: "自定义 PDF 视口和标签页状态适配 PDF.js 阅读器。"
---

# 按页面坐标恢复 PDF 阅读位置

[English](guide.md) | 中文

## 变更

`sidebar.document.pdf.reader` 现在用 `view.position` 保存页码和可选的 PDF 点坐标。阅读器负责 PDF 及 Office 转换结果的缩放与滚动。这些设置在标签页关闭后释放。

## 迁移

1. 将 `view.page` 和 `actions.page(tabId, page)` 分别替换为 `view.position.page` 和 `actions.position(tabId, { page })`。指定 `left` 和 `top` 可恢复页内位置。
2. 自定义 `viewport` 组件需要将 `onRenderZoom` 替换为 `applyZoom(scale, options)`，在挂载后和倍率变化时调用。传递手势中心的客户端坐标，避免再用像素偏移覆盖阅读器恢复的位置。
