---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-27-compaction-reasoning-effort

[English](2026-12-27-compaction-reasoning-effort.md) | 中文

## 概述

压缩摘要生成成功且推理等级已知时，在事件中记录最终调用采用的等级。该值来自路由选择、模型能力校验和默认值解析后的请求。

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-27-compaction-reasoning-effort
baseline: false
changes:
  - root: "event:compaction/summary"
    previous: "2026-09-16-session-format-v4"
    after: "8cd2f19c03f77ae26dcd90dd62951c19d425a1a88f6695ff51372b7e9c117747"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

已有事件 compaction/summary 增加可选的诊断字段。旧读取器可以忽略它，新读取器将缺少字段的历史摘要视为等级未知。检查点文本、被替换的事件范围和替换操作保持原样。会话格式仍为版本 4。

<a id="verification"></a>
## 验证

压缩测试覆盖路由一致、改道、旧等级不再受支持、中间件覆盖及实际写入记录。轨迹测试读取有无推理等级的摘要。两套 SDK 均保留该字段和主回答。 无界面真实接口测试以所选的 off 等级和 1,024 token 的摘要上限压缩先前的文件读取结果，随后继续回答。

<a id="dev-note"></a>
## 开发备注

无。
