# 2026.12.23.1 网安资料库

## 收录范围

[网安资料库](../../packages/client/ui-agent-preset/src/client/security-references.json)收录 PayloadsAllTheThings 的 24 个主题，每个主题选取一段英文简介原文。修复建议、验收方法和中文标题由 DSHU 编写，内容支持中英文，其他语言采用英文正文。读者在「设置 → 模式 → 网安 → 模式说明 → 资料库」按标题、缩写、原文、建议和验收内容搜索，展开条目分段阅读。资料库末尾可查看固定版本及 MIT 许可。检索和阅读均不发起网络或模型请求。

上游版本为 `22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a`。逐项核对了固定版本的来源路径、文件对象 ID、行号及摘录，核对了上游 LICENSE 文件和版权声明。计数按不同主题统计，同一主题的两种语言只计一次。资料文件的 SHA-256 为 `1c25c3a24d7b3722609a8721c6d209f096fa0022b4301aad64fd981a80b2d016`。

## 已收录条目

每个来源目录对应一份 `README.md`。完整文件对象 ID 在资料文件的 `blob` 字段中。英文短摘在界面里单独引用，下面两段为应用自编内容。

| 主题 | 上游目录 | 行 | 文件对象 ID 前 12 位 |
| --- | --- | ---: | --- |
| 对象级访问控制 | Insecure Direct Object References | 3 | `7c0295a49870` |
| 跨站请求伪造防护 | Cross-Site Request Forgery | 3 | `8bbb5c20392c` |
| 跨域访问策略 | CORS Misconfiguration | 3 | `3d6c1c38b375` |
| 嵌入页面与点击保护 | Clickjacking | 3 | `b5101b64863b` |
| 令牌签发与校验 | JSON Web Token | 3 | `ba4689ea40b9` |
| 第三方授权回调 | OAuth Misconfiguration | 3 | `b1afa17266e3` |
| 可写字段白名单 | Mass Assignment | 3 | `799915ab7bac` |
| 业务状态与审批规则 | Business Logic Errors | 3 | `41ef4f3d6275` |
| 并发更新与幂等 | Race Condition | 3 | `1c10cb8f736d` |
| 安全随机数 | Insecure Randomness | 3 | `86f315aa8563` |
| 数据库参数化查询 | SQL Injection | 3 | `f2cf31d8ba9b` |
| 反序列化与数据格式 | Insecure Deserialization | 3 | `c827abb5b1ed` |
| 对象属性与原型隔离 | Prototype Pollution | 3 | `5960488fe91b` |
| 正则表达式资源上限 | Regular Expression | 3 | `2d75346119a5` |
| 网页输出与脚本隔离 | XSS Injection | 3 | `9509b207d652` |
| 自定义样式隔离 | CSS Injection | 3 | `346e80b48a97` |
| 表格导出与文本单元格 | CSV Injection | 3 | `51f80f2af847` |
| 文件路径与目录边界 | Directory Traversal | 3 | `b6d65e05cdc4` |
| 上传文件与存储权限 | Upload Insecure Files | 3 | `9e9762b83fd3` |
| 服务端出站请求 | Server Side Request Forgery | 3 | `06302e7569eb` |
| 登录后的安全跳转 | Open Redirect | 3 | `90426d1d8a05` |
| 私有响应与共享缓存 | Web Cache Deception | 3 | `b63d696587b0` |
| 长连接权限与会话失效 | Web Sockets | 3 | `2b3bd0b26bda` |
| XML 解析与外部资源 | XXE Injection | 3 | `f4a6795080fd` |

## 未收录和未实现

- 只有以上主题的简介短摘。不包含完整上游文档集、攻击载荷、绕过技巧、利用脚本、可执行工具或外部工具链。
- 阅读入口在内置网安说明内。未提供面向模型的资料工具、自动检索、上下文注入或预设主动调用。已有「修复验收」页仍单独保留，不计入 24 篇。
- 未实现随上游自动同步。当前版本固定，更新需要重新核对收录内容和许可。资料正文只有中英文，未提供其他六种正文译本。
- `2026.12.23.0` 的五个安装包收录量仍为 0，显示 Kuna 的旧截图和安装器不能用于上述功能验收。只有通过新包内容检查的目标才能标为随包交付。

## 关于页与验证

关于页第四格显示 PayloadsAllTheThings、经核对的条目数、上游短提交号、MIT 许可、查阅位置和未收录范围。桌面 Kuna 版本及许可移至 REA 说明下。构建会拒绝版本、摘要、许可、重复主题和必要字段不一致的资料。打包时从安装包导出的实际客户端代码中再次逐个核对原文、文件标识和中英文说明。


## 验证记录

构建提交 `fa11b01c0a592f21aa2ba90ac4f43d9560631a4f`，产品版本 `2026.12.23.1`。此前的 `43c347720a` 属于 `2026.12.23.0`，验收记录不能混用。

- 在来源版本中核对 24 个不同目录下的文件标识和短摘，逐项对照原始英文简介。上游 MIT 许可原文对应文件对象 `a4a1a0d99c164925620ccd865d83e4c88fc5f460`。
- 源码验证覆盖摘要不符、版本不符、空资料集、重复主题、短摘和翻译缺失。桌面内容测试分别抽掉每个主题的来源标识、原文或双语说明，验证检查能拒绝不完整数据。
- 定向测试 47 个文件、640 条通过。完整 GUI 复跑采用 4 个并发进程、30 秒用例超时，936 个文件、16,276 条通过，2 条跳过。浏览器 16 条通过，含关于页 8 种语言、网安指南两种宽度、两种主题与两档字号设置。中英文使用内置语言，另六种使用测试语言包。验证全角缩写与中文组合搜索、无结果、键盘切换、许可展开及焦点恢复。
- 本地构建 12 项通过，Host 和 Client 聚合检查通过。lint、第三方声明、客户端文案、样式选择器、文档链接与预算、四模式和产品组件检查通过。并发构建时文档暂存测试超时，复跑 9 条通过。

Windows 通过候选包自己的运行时启动 Web 界面。核对关于页中的产品版本 `2026.12.23.1`、第四格、24 篇和 `22a2a5f0a301`。打开资料库后阻止浏览器的新网络请求，按主题逐项展开，24 条均能匹配原文、来源位置、中文修复建议和验收步骤。搜索「IDOR 租户」返回 1 条，清空后可查阅 MIT 许可。该检查使用本地打包出的客户端和独立用户资料，未连接模型。

## 成品回读

| 交付目标 | 资料库实测 | SHA-256 |
| --- | --- | --- |
| Windows x64 EXE | Windows Sandbox 洁净安装与窗口通过，实际客户端离线展开 24 篇，导出内容复核通过 | `b6cca69664c4af6dff9d2b5983d3d052af96e84912fb5f0d678a4deb2bbdfa9e` |
| macOS arm64 DMG | 挂载后从两个客户端模块读回 24 篇、许可和关于页提交号，DMG 和更新 ZIP 内的应用归档一致 | `86045fb9d242644123f0c318603f99d830612d3389c4ec5d5fa198ee1b58cabe` |
| Linux x64 DEB | 从 DEB 读取所属模块，24 篇原文、来源标识和中英文说明齐全 | `f456d534c7aa570bdae87b2c5b64533a4ac3b5e9ad5091ea79806a6b6cd1a984` |
| Linux x64 RPM | 从 RPM 独立读取所属模块，24 篇及关于页版本通过 | `a11522f16a80d7415b828edf13bf9a38085de2012f5f73a34fae1bea60cfdfc9` |
| Linux arm64 DEB | 24 篇及关于页版本通过。图形启动问题仍开放 | `790b2d991adbc900c80ccf0af8ac6b83d6cfadbced3a0bee2a8ea95be888022a` |

Windows、macOS、Linux x64 和 Linux arm64 的打包过程均通过实际导出检查，从客户端模块确认 24 段原文、来源文件对象、中英文修复与验收内容和 MIT 署名。Windows 导出 48,989 项，macOS 47,373 项，Linux x64 50,263 项，Linux arm64 50,241 项。四个导出启动器均报告 `2026.12.23.1`。Windows 打包过程用同一份 EXE 在 Windows Sandbox 洁净安装并观察到可用窗口，验收结果为 `ACCEPTED`。

以上检查针对本次资料库与关于页。上轮的 Linux 用户安装、macOS 会话保留和 Windows 长路径升级未在 `2026.12.23.1` 上全部重做。Linux arm64 上轮图形启动失败，本轮不能据资料回读判为修复。

## 更新附件与发布状态

本地暂存 5 个安装包、macOS 更新 ZIP、2 份 blockmap 和 4 份更新索引，文件均来自同一提交。独立读取清单重算 12 份文件的大小和 SHA-256。核对 4 份更新索引的版本与发行稿，复算 EXE、DMG、ZIP、两份 DEB 和 RPM 的大小及 SHA-512。公开通道未变更，线上升级尚未验证。已清理本机校验过的 14 个重复传输文件与收集副本。

## 其他组件的许可待办

本轮检查已核对资料库的 MIT 署名与许可原文。以下是四个目标的 `third-party-runtime.json` 中仍带 `reviewRequired` 的记录。按运行时报告的记录数统计，包括同包不同版本。标记要求复核，不表示已发现许可违规。已生成补充声明的项目仍需按包核查。

四个目标共有的待复核项为 `@earendil-works/pi-ai@1.8.0`、`@earendil-works/pi-schema@1.8.0`、`@earendil-works/pi-telemetry@1.8.0`、`brotli@1.3.3`、`dfa@1.2.0`、`fontkit@2.0.4`、`frida@17.23.2`、`proxy-agent-negotiate@1.1.0`。

| 平台 | 待核记录总数 | 该平台还需复核 |
| --- | ---: | --- |
| win-x64 | 9 | `@koromix/koffi-win32-x64@3.3.8` |
| mac-arm64 | 14 | `@deepseek-ai/dsh-cua-macos@0.3.0-rc.4`、`@deepseek-ai/libreoffice-kit-darwin-arm64@0.2.4`、`@img/sharp-libvips-darwin-arm64@1.3.4`、`@koromix/koffi-darwin-arm64@3.1.1`、`@koromix/koffi-darwin-arm64@3.3.8`、`sherpa-onnx-darwin-arm64@1.13.8` |
| linux-x64 | 12 | `@deepseek-ai/libreoffice-kit-linux-x64-glibc@0.2.4`、`@img/sharp-libvips-linux-x64@1.3.4`、`@koromix/koffi-linux-x64@3.3.8`、`sherpa-onnx-linux-x64@1.13.8` |
| linux-arm64 | 13 | `@deepseek-ai/libreoffice-kit-linux-arm64-glibc@0.2.4`、`@img/sharp-libvips-linux-arm64@1.3.4`、`@koromix/koffi-linux-arm64@3.1.1`、`@koromix/koffi-linux-arm64@3.3.8`、`sherpa-onnx-linux-arm64@1.13.8` |
