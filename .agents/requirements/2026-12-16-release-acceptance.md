# DSHU 2026.12.16.2 发布验收

[GitHub Release](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.16.2) · [发行说明与校验值](../../发布稿/Release-2026.12.16.2.md) · [安装及升级测试记录](2026-12-16-candidate-acceptance.md)

2026 年 12 月 16 日发布。标签对应构建提交 [`13b2c8888c`](https://github.com/Water-Run/deepseek-harness-uncensored/commit/13b2c8888cb82edd08dc61ac51f983fe97c80602)。发布的五个安装包与候选包逐个核对 SHA-256，字节未变。本版沿用未签名打包流程。

## 图片和模型

五个包分别通过运行时入口、登录跳转、四种模式、会话列表、Host 加载和两次真实 DeepSeek 问答检查。每包核对了 425 个运行时包，未发现漏打的入口。

桌面端用本地回放服务测试粘贴、发送图片、读取文件、重启后的缩略图及续聊。发布前另用各包自带的 SDK 运行时将三色 PNG 作为消息附件发给 DeepSeek Flash。色块随机排列，提示词中不含答案。五次返回均与实际排列一致。

| 平台 | 色块从左到右 | 模型返回 |
| --- | --- | --- |
| Windows x64 | 绿、蓝、黄 | `green blue yellow` |
| macOS arm64 | 绿、黄、红 | `green yellow red` |
| Linux x64 · DEB | 绿、蓝、红 | `green blue red` |
| Linux x64 · RPM | 绿、红、蓝 | `green red blue` |
| Linux arm64 · DEB | 绿、黄、红 | `green yellow red` |

## 安装包和更新

GitHub Latest 指向本版，标签与构建提交一致。12 个附件的名称、大小和 SHA-256 全部与发布清单一致。客户端解析出的五个安装包与正文中的 SHA-256、SHA-512 一致。Windows、macOS、Linux x64 和 Linux ARM64 的四个更新索引均通过校验。macOS 更新 ZIP 解压校验通过，其中 16,308 个常规文件与 DMG 内实测应用逐一比对，内容一致。
