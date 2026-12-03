---
description: "记录持久化类型更改及其兼容性确认。"
kind: persistence-change
---

# 2026-12-03-system-message-source

[English](2026-12-03-system-message-source.md) | 中文

## 概述

V4 �� system/message ��Դ����Я�� sections��reset �� complete Ԫ���ݡ�

## 目录

- [声明](#declaration)
- [兼容性](#compatibility)
- [验证](#verification)
- [开发备注](#dev-note)

<a id="declaration"></a>
## 声明

```yaml persistence-change
schemaVersion: 1
id: 2026-12-03-system-message-source
baseline: false
changes:
  - root: "event:system/message"
    previous: "2026-09-16-session-format-v4"
    after: "ed3b0ee800e0ef9ab6ddd10cb18ac8ea2e866f624e599a5201ff7ddc74780c5d"
    decision: same-version
```

<a id="compatibility"></a>
## 兼容性

�����ֶξ���ʡ�ԡ�ȱ����Щ�ֶεľɼ�¼�Կɻָ���v2026.11.24.3 ���ѡ��ȡ�˶������Ѵ����Դ���ݣ��Ա�����֤���ķ� V4 ��ʷ�Ƶ�����ͬ����Ϣ��ɫ�����ġ�

<a id="verification"></a>
## 验证

�ֱ�ʹ�������汾��ȡ autolink-cjk-punctuation��approval-composer��deepseek-chat-import �� minimal-compact �� V4 ���գ�Ϊ�淶����¼������������Ŀ¼����ź�ʱ�䡣6 ��ϵͳ�¼������ݾ������һ�£�ÿ�������Ự�Ƶ�������Ϣ��ɫ������Ҳ�������汾��һ�¡����ȱ�� sections �ľɼ�¼������ 3 ��ϵͳ��ʾ����ͨ����

<a id="dev-note"></a>
## 开发备注

无。
