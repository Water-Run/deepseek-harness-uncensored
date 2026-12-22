---
description: "设置 → 模式中的网安代理区域：开关、地址、凭据、真实连接检查、覆盖范围与已捕获流量查看器。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-security-proxy

[English](README.md) | 中文

## 概述

本插件在模式卡片下方渲染网安模式自己的网络设置：启用开关、协议、地址、端口、由凭据系统保存的密码、以真实代理状态为准的连接检查、如实的覆盖范围列表，以及有界的已捕获交换查看器。提醒开启时，网安对话顶部持续显示独立代理未开启的横幅。横幅开关可关闭提醒，不改变代理状态。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

Web 应用以浏览器行加载，无需另行安装。该区域注册进 `settings.mode.materials`，也就是预设卡片下方的模式资料座；只有当前选中模式是 `security` 时才绘制。它使用的 Remote 命名空间是 [`@deepseek-ai/dsh-security-proxy-local`](../../guard/security-proxy-local/README.zh.md) 的 `securityProxy`。

命令覆盖项包含一次性命令和持久 shell 终端，需由应用遵守代理环境变量；已捕获的 HTTP 与保持加密的 HTTPS 隧道分别标注。

桌面原生页面在流量列表中标为「侧栏浏览器」，桌面标签在代理或模式变化后重新连接。Web 内嵌页不使用此代理。独立代理对网安会话生效期间，Playwright MCP、Chrome DevTools MCP 和 Stagehand 不启动浏览器并拒绝其调用，因为它们的浏览器无法使用会话代理。

网安会话启用独立代理后，普通 MCP 工具与资源按实际调用的 Agent 建立独立连接。Streamable HTTP 请求经会话代理转发，stdio 子进程接收代理环境变量，实际出站路径取决于进程是否支持这些变量。启动发现、无会话调用和普通会话使用应用网络。

外部委派覆盖项包含 ACP、Codex、Claude Code 和 DSH SDK 启动并遵守代理变量的子进程。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 —— 点击展开</summary>

`controller.ts` 拥有该区域的读取与写入。设置读取、筛选列表和详情分别维护代际，仅当前请求可以发布数据或错误。关闭详情或清理捕获记录会使其待返回回复失效。清理成功后，较早的设置回复也不能恢复清理前的计数；有效列表回复同时刷新显示的捕获计数。设置写入使用单一串行槽。`SecurityProxySection.tsx` 通过注入的 `hooks` 组件从该存储渲染；组件本地状态只保存未保存的草稿、密码输入和清理捕获记录的确认状态。

列表读取失败时保留可用设置和记录；清理失败时保留已显示的记录和详情。设置保存确认与随后的流量刷新分别处理。

查看器展示 Host 存储的请求/响应头原文、有界正文、仅 CONNECT 行的隧道说明，以及明确的截断标记。交换详情分别显示 HTTP 状态码和传输结果。Host 提供阶段信息时，截断提示显示受影响的正文及触及的采集或保存上限。隧道行绝不伪装携带正文。设置反馈使用共享 toast 原语。提醒使用 `conversation.mode.notice`，读取当前对话模式并共享设置控制器；开启代理或关闭提醒后隐藏。

「导出 JSON」通过共享文件操作服务保存符合当前筛选的全部留存记录，不受界面列表条数限制。提供方执行[导出字节上限](../../guard/security-proxy-local/README.zh.md#use-this-package)。读取或保存失败时保留记录并允许重试。切换 Host 会清除设置、记录、筛选、密码和未保存的代理草稿；旧连接回复不能发布数据或启动下载。退出时等待已接收的文件保存完成，再释放文件操作服务。

全部文案都在带类型的语言字典（`en`/`zh`）中，组件内没有硬编码界面文字。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [提供者](../../guard/security-proxy-local/README.zh.md) —— 本界面驱动的设置、状态与捕获。
- [服务定义](../../guard/security-proxy/README.zh.md) —— 路由判定背后的接缝。
- [插槽包](../ui-slots/README.zh.md) —— 模式资料座的组合方式。

-----

<a id="model-experience"></a>
## 模型体验

无。本界面只读写配置，不发送任何模型可见内容。

#### KV 缓存影响

无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **导出范围** —— JSON 包含 Host 尚未清理且符合筛选的记录，包括按捕获原样保存的头部、有界正文、隧道说明及其中的凭据；不恢复已过期记录，也不导入其他 Host。
- **记录仅在内存** —— 重启会随 Host 的捕获存储一并清空列表。
- **依赖模式资料座** —— 该区域注册进模式设置页渲染的 `settings.mode.materials`，只有选中模式为 `security` 时才绘制。
- **提醒展示** —— 持续横幅需要已连接的图形界面；不改变命令行执行或代理路由。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 —— 点击展开</summary>

该区域刻意不做轮询：设置在客户端连接、面板打开和网安对话挂载提醒时读取，每次写入返回已提交状态，因此界面不会显示 Host 未确认的值。

</details>
