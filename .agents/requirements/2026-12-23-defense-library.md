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
