# 0.4.0-rc.1 集成验收

[选取范围](review.md)和[产品清单](../../product.json)对应 Windows x64 与 Android arm64 测试包。公开版仍为 `v2026.12.25.0`。各次行为检查记录的是对应开发节点的结果，安装包身份以交付目录中的文件摘要和构建回执为准。

| 已验证范围 | 证据 |
| --- | --- |
| 版本 | `node scripts/verify-version-sync.ts` 核对 471 项内核版本声明与桌面、CLI 产品版本。版本和运行时声明测试 42 项通过。 |
| 关键行为 | 真实模型请求验证图片、分叉工具结果、压缩后继续对话和摘要推理等级。Windows 与 Linux 分别验证多目录、队列、搜索和模型设置。压缩回放保留 762 份原有会话输入的摘要。 |
| 阅读与评审 | Windows 与 Linux 各通过 4 项富文本引用回放及 8 项文档预览检查。240 页 PDF 连续跳页的各检查点保留不超过 16 张画布。关闭 Office 转换时仍能读取 XLS 和 XLSX。 |
| 本地收尾 | 界面子集通过 1,895 项测试，费用、快捷操作和模型标签另通过 7 项浏览器检查。基础样式检查通过。未引入尚未通过验收的整组布局与性能基准变更。 |

本轮保留的第三方工具缺失提示用到了 LegGasai 的 [2e7a3bcd44](https://github.com/deepseek-ai/deepseek-harness/commit/2e7a3bcd446c4f62181b879cbb50ec7db1312274)。工作簿读取沿用 Yudong Han 的 [c72724b42e](https://github.com/deepseek-ai/deepseek-harness/commit/c72724b42e02286dc86b16e3786fdbdce7d97c36) 所示的分流方式。两项早期依赖不计入 RC1 区间的普通提交数。

[后续验收](../../发布稿/下一版验收清单.md)仍包含实体 Android 设备、多平台正式签名、全平台升级和公开下载验证。以上专项检查不代表全仓检查通过。
