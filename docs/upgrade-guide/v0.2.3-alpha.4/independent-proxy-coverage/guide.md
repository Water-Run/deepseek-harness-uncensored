---
kind: upgrade-guide
description: The independent proxy reports MCP servers as not routed, refuses the experimental browser providers while it serves a conversation, and replaces the browser proxy helpers of the browser runtime package.
---

# Independent proxy stops claiming MCP and browser coverage

English | [中文](guide.zh.md)

## Change

The independent proxy (`security-proxy-local`) reported the `mcp` coverage row as `partial`, and its Client hints described routed Streamable HTTP calls, proxy variables for stdio servers and routed launch-mode browsers. No code routed those connections. The row is now `uncovered`; MCP servers keep the application's network path in every mode, and the Settings hints state the real coverage.

While the proxy is enabled for a Security conversation, the Playwright MCP, Chrome DevTools MCP and Stagehand providers start no browser. Such an activation has no browser tools, and a browser tool or resource call made for it fails with `BrowserSessionError` code `BROWSER_PROXY_UNROUTED`, a new member of `BROWSER_SESSION_ERROR_CODES`. A server that started before the proxy was enabled keeps running and receives the same refusal on every later call. Other modes and conversations are unchanged.

`@deepseek-ai/dsh-experimental-browser-use-runtime/proxy` no longer exports `resolveBrowserProxy`, `resolveBrowserProxyRoute`, `writeChromiumProfileTrust` or `BrowserProxyRoute`. It exports `browserProxyCovered(ctx, agent, provider)` and `refuseProxiedBrowser(ctx, agent, provider)`.

## Migration

1. In clients and scripts that read `securityProxy/get`, treat coverage code `uncovered` on the `mcp` row as not routed. `partial` no longer occurs on that row.
2. In Host plugins and tests that handle browser failures, add `BROWSER_PROXY_UNROUTED` beside the other `BrowserSessionErrorCode` values. A tool result carrying it means the conversation's independent proxy is on: the owner turns the proxy off to use that browser, and a Session created afterwards has its browser tools again.
3. Replace `resolveBrowserProxy` and `resolveBrowserProxyRoute` with `refuseProxiedBrowser` before a browser acquisition. Delete `writeChromiumProfileTrust` calls; no provider loads a CA into a Chromium profile.
4. Confirm: with the proxy enabled, open Settings, then Modes, then Security, and read "MCP tools and resources: Not routed" under Coverage. Call a Playwright MCP tool in a Security conversation and check that the result carries `BROWSER_PROXY_UNROUTED`.
