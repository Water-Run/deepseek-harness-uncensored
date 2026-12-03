---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-03-alpha3-message-attribution

[English](2026-12-03-alpha3-message-attribution.md) | 中文

## 概述

V4 在用户消息、开发者消息、收件箱条目、输入预测请求、记忆提取请求和标题请求中保留来源信息。一个已退出发行组合的来源另有必读的历史日志事件。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-alpha3-message-attribution
baseline: false
changes:
  - root: "event:agent/inbox/spliced"
    previous: "2026-11-12-rc2-intake"
    after: "8bbc53352aad222be0556ca9be8b025b0c84aabc02b157dd11e0e9bf9e769992"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-11-12-rc2-intake"
    after: "fee6fc75fcd416bbad64cd86b22a68a3bd443c5ef826998b86c57d681af696a9"
    decision: same-version
  - root: "event:input/prediction"
    previous: "2026-11-12-rc2-intake"
    after: "848511f123d301c50e7a605732ce6214d6265dc604db7c4f1e0ac92c2174ee52"
    decision: same-version
  - root: "event:memory/extraction"
    previous: "2026-11-12-rc2-intake"
    after: "e50c5b846010015ce604ce4552cda5260f781f4e001c29551250ffb4780d0f67"
    decision: same-version
  - root: "event:refusal/retry"
    previous: null
    after: "749d9704ac719e78bc30d81aec5f0d42e376ada3e6ceb7f61321d8026ce2cbe8"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-11-12-rc2-intake"
    after: "b07ce5d400c0365c90daf4bc957c326323cbab97eb49ac74699cc6648ae2c0c0"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-11-12-rc2-intake"
    after: "9ff46e3a661e42a7d5536081ddad9e7b05b566084675d8ab2d6daa7b9060283f"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

原有消息角色和来源分支仍可读取。用户来源可以在没有 RPC ID 时携带客户端时区。其他新增种类用于标注生产者；V4 原生读取端保留陌生的非空来源种类及其 JSON 字段。已确认的可选系统来源字段嵌套在消息中时含义相同。标题请求中的消息仍须对应它引用的用户输入。读取器遇到不认识的必读历史事件时，会在采用会话前拒绝打开该日志。候选将这个事件保留为模型对话之外的历史数据，发行组合不启动它原先的生产者。

<a id="verification"></a>
## 验证

候选与 v2026.11.24.3 分别恢复了含六类消息记录的 SDK 标题会话。普通用户来源、带时区的用户来源和陌生生产者元数据都得到了相同的事件数据和消息角色、正文摘要。两端均拒绝无效的标题来源。候选保留了一条惰性历史事件，对话正文不变；旧版拒绝该事件。来源校验、开放事件词表、会话关系及标题提供方共 93 项测试通过。

<a id="dev-note"></a>
## 开发备注

无。
