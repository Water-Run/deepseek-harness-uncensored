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

公开下载回验覆盖全部 12 个附件，共 2,901,825,097 字节。每个文件的长度和 SHA-256 均与本地发布清单及 GitHub 资产摘要一致。macOS 更新 ZIP 另用 HTTP 分段下载核对，拼接后的 SHA-256 一致。

Windows 在隔离沙盒分两段复验。上一正式版 `2026.12.15.4` 通过本机代理发现 GitHub 公开更新，实际下载后进入就绪状态。前两轮测试没有完成独立确认弹窗的点击，安装未执行。工作区的「安装并重启」入口和确认弹窗内的按钮同名，验收时必须分别识别。

另开干净沙盒，将已从公开地址回下并核对过的 EXE 放入更新缓存，保留旧客户端的在线检查与安装校验。确认导引结束后，在更新确认弹窗选择「安装并重启」。自动重启后窗口可响应，版本为 `2026.12.16.2`，`app.asar` 与实测构建的 SHA-256 一致，测试资料保留。macOS 和 Linux 已核对在线更新元数据与下载文件，未实测旧客户端在线安装和重启。
