---
kind: upgrade-guide
description: "Adapt custom PDF viewport components and tab state to the PDF.js viewer."
---

# Restore PDF positions in page coordinates

English | [中文](guide.zh.md)

## Change

The `sidebar.document.pdf.reader` Factory now stores a page number and optional PDF point offsets in `view.position`. The viewer owns PDF scrolling and zoom, including for converted Office documents. These preferences last for the tab lifetime.

## Migration

1. Replace `view.page` reads and `actions.page(tabId, page)` calls with `view.position.page` and `actions.position(tabId, { page })`. Include `left` and `top` to restore a point within a page.
2. A custom `viewport` component should invoke `applyZoom(scale, options)` after mount and when the scale changes. Replace `onRenderZoom`. Pass the gesture origin in client coordinates and avoid restoring pixel offsets over the PDF viewer’s own scroll position.
