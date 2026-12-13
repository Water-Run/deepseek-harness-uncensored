---
kind: upgrade-guide
description: 独立代理把 MCP 服务器报告为未路由，在服务会话期间拒绝实验浏览器提供方，并替换浏览器运行时包的代理辅助函数。
---

# 独立代理不再宣称覆盖 MCP 与浏览器

[English](guide.md) | 中文

## 变更

独立代理（`security-proxy-local`）此前把 `mcp` 覆盖项报告为“已转发”，客户端提示称 Streamable HTTP 调用经代理、stdio 服务器接收代理变量、launch 模式浏览器已被路由，但没有任何代码路由这些连接。该覆盖项的代码现在是 `uncovered`（不经过代理）；MCP 服务器在所有模式下都使用应用自身的网络路径，设置里的提示如实说明实际覆盖范围。

独立代理对某个网安会话生效期间，Playwright MCP、Chrome DevTools MCP 和 Stagehand 提供方不启动浏览器。这类激活没有浏览器工具，为它发起的浏览器工具或资源调用以 `BrowserSessionError` 代码 `BROWSER_PROXY_UNROUTED` 失败，该代码是 `BROWSER_SESSION_ERROR_CODES` 的新成员。代理开启前已启动的服务器保持运行，之后每次调用都收到同样的拒绝。其他模式和对话不受影响。

`@deepseek-ai/dsh-experimental-browser-use-runtime/proxy` 不再导出 `resolveBrowserProxy`、`resolveBrowserProxyRoute`、`writeChromiumProfileTrust` 和 `BrowserProxyRoute`，改为导出 `browserProxyCovered(ctx, agent, provider)` 与 `refuseProxiedBrowser(ctx, agent, provider)`。

## 迁移

1. 读取 `securityProxy/get` 的客户端和脚本，把 `mcp` 覆盖项上的 `uncovered` 代码视为未路由；该覆盖项不再出现 `partial`。
2. 处理浏览器失败的 Host 插件和测试，在其他 `BrowserSessionErrorCode` 取值旁边加上 `BROWSER_PROXY_UNROUTED`。工具结果带此代码表示该对话的独立代理已开启：所有者关闭代理后才能使用该浏览器，之后新建的会话重新拥有浏览器工具。
3. 浏览器获取前，把 `resolveBrowserProxy` 和 `resolveBrowserProxyRoute` 换成 `refuseProxiedBrowser`。删除 `writeChromiumProfileTrust` 调用；没有提供方再把 CA 加载进 Chromium 配置目录。
4. 确认：开启独立代理后打开设置，进入“模式”和“网安”，在“覆盖范围”下读到“MCP 工具与资源 不经过代理”。在网安会话中调用一个 Playwright MCP 工具，确认结果带 `BROWSER_PROXY_UNROUTED`。
