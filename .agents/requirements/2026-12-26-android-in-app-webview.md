# Android 页外部浏览器跳转改用内置 WebView 计划

记录日期：2026-12-26。状态：**已实现并通过小米平板 6 Pro 真机仪器回归（2026-12-29）**，已接入 `InAppBrowser.kt`、`Development.kt`、`CodeView.kt`、`Viewer.kt`、`MainActivity.kt`，补齐 Chromium WebView 159 `javaScriptCanOpenWindowsAutomatically` 弹窗支持与 `InAppBrowserPolicyTest.kt` / `PanelsTest.kt`（含实机 9/9 通过），待用户态手工冒烟复核真实 DeepSeek 登录授权。

## 目标

Android 应用内从开发页或文档预览发起的 `http` / `https` 浏览器跳转（包括 DeepSeek 账号登录授权页、充值与费用外链、关于/帮助与对话内外部链接、Markdown 预览链接）改为优先在应用内独立的内置 WebView 浮层打开，不再默认跳出到系统外部浏览器。

## 当前实现与触点

- `apps/android/app/src/main/java/com/dshuai/Development.kt`：
  - `webViewClient.shouldOverrideUrlLoading`（跨源主框架点击）调用 `openExternal(address)`，以 `Intent.ACTION_VIEW` 跳往外部浏览器。
  - `webChromeClient.onCreateWindow`（供 `packages/client/ui-settings-account/src/client/browser-login.ts` 预开 `about:blank` 再跳转 `authorizeUrl`，以及 `target="_blank"` 链接）创建隐藏临时 `WebView` 拦截首个非 `about:blank` URL 后调用 `openExternal(request.url)` 并销毁临时视图。
- `apps/android/app/src/main/java/com/dshuai/CodeView.kt`：
  - Markdown 预览的 `Markwon` `linkResolver` 对 `http` / `https` 链接直接发起 `Intent.ACTION_VIEW`。
- `apps/android/app/src/main/java/com/dshuai/MainActivity.kt`：
  - 统一承载面板栈、返回键分发、主题同步和全屏状态管理。

## 设计要点

1. **独立的内置浏览器浮层 / 页面组件（如 `InAppBrowser`）**：
   - 使用独立 `WebView` 实例承载外部网页，**绝不**注入 `DshuPanels` 或 `DshuWorkspace` 等本机桥接对象（保持与远程页一致的隔离边界）。
   - 顶部提供简洁工具栏：关闭按钮、页面标题/域名（及 HTTPS 安全指示）、后退/前进、刷新，以及菜单中的「复制链接」与「在系统浏览器打开」兜底入口。
   - 仅允许 `https` / `http` 主框架导航；屏蔽 `file://`、`content://`、`javascript:` 与未经确认的回环地址跳转；非 `http(s)` 自定义 scheme（如第三方拉起）按需明确提示或安全拒绝。
2. **DeepSeek 登录授权流闭环（`BrowserLogin`）**：
   - 支持 `onCreateWindow` 预开 `about:blank` 后由前端 `location.replace(authorizeUrl)` 导航到授权页，并在内置浏览器内完成登录与回调；授权页跳转回本机回调地址（如 `127.0.0.1` loopback callback）时正确放行给本机回调端口完成换票。
   - 监听 `WebChromeClient.onCloseWindow` 及登录完成事件，授权结束或前端调用 `popup.close()` 时自动关闭内置浏览器并释放 `WebView`。
   - 合理配置内置浏览器 `WebSettings`（启用 JS、DOM Storage、按需第三方 Cookie 以兼容登录态/验证码页，关闭文件/内容访问与混合内容）。
3. **交互与生命周期**：
   - 展示内置浏览器时拦截内容区左右滑页与面板切换，系统返回键优先执行 WebView `goBack()`，无历史记录时关闭内置浏览器返回原面板。
   - 处理 `onRenderProcessGone` 与异常加载错误，提供重试和「在系统浏览器打开」回退，避免白屏或卡死。
   - 远程桌面连接页与 Markdown 预览页（`CodeView.kt`）的外链跳转复用同一内置浏览器入口，保持行为一致。
   - 遵循当前明暗主题与软键盘 `adjustResize` 适配，确保登录表单输入框在横竖屏下可见。

## 验收要求

- 在 Android 模拟器或真机上验证 DeepSeek 账号登录：点击「登录」→ 内置 WebView 打开授权页 → 完成回调后自动关闭并更新登录状态，全程不跳出系统浏览器。
- 验证对话内 `target="_blank"` 链接、设置/关于外链与文件预览 Markdown 外链均在内置 WebView 打开，支持返回、刷新、复制链接与「在系统浏览器打开」。
- 验证内置 WebView 页面内 `typeof DshuPanels === 'undefined' && typeof DshuWorkspace === 'undefined'`，确认本机桥接未泄露。
- 补充 `PanelsTest.kt` 仪器测试并同步更新 `apps/android/README.md` 与 `apps/android/README.zh.md`。
