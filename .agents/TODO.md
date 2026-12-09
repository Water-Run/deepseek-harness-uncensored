# 下一版 TODO

**下一个正式版指 `v2026.12.07.0` 之后的那一版。** 本文件按版本换代：每发布一个新版本就重新起一份，已发布的条目随发布归档，不搬进下一版。[2026-12-07 之前的进度](archive/2026-12-08-todo-history.md)与[已完成功能清单（36 项）](archive/2026-12-09-completed-items.md)是历史，不再计入 TODO。

基线 `v2026.12.07.0`（tag `6b294b52`，2026-12-07 14:52：五个安装包、macOS 更新 ZIP 与两个 blockmap、四个 `latest*.yml`，全部 unsigned）。本版同时首次交付 `main` 上尚未进包的内容：Daybreak 权限与凭据修复 `3238e1c297`、PR #44 三批、安装器与卸载器界面重做 `7680331fb2`、README 与 `product.json` 同步 `e1e8b386b2`。

## 本版 TODO（38 条未勾）

唯一勾选台账是[下一版台账](requirements/2026-12-08-next-release-todo.md)，未勾项即本版剩余全集；范围理由见[下一版范围定稿](requirements/2026-12-07-following-release-plan.md)，发布门见[发布定义](HANDOFF.md#发布定义强制)，流程缺陷见[发布事故复盘](requirements/2026-12-06-release-failure-review.md)。

| 顺序 | 台账节 | 未勾 | 本版交付的事 |
| --- | --- | --- | --- |
| 1 | 一 删除保护 | 0 | pwsh 递归删除三层保护已落地：默认注入 `$ErrorActionPreference='Stop'`、自动变量赋值静态检查、嵌套载荷只按用户命令判断（含 `-EncodedCommand`），executor 112 通过 |
| 2 | 二 安装器收尾 | 7 | 真机沙箱验收、覆盖升级／同版重装／跨目录替换、静默更新与 `/KEEP_APP_DATA`、运行中提示三分支、卸载三页、8 语言×明暗×DPI 视觉矩阵。卸载检查已写入远端打包手册为必做步骤，本轮未实跑 |
| 3 | 三 提示词 | 2 | 三处 persona 与配套手册已改成同一条规定动作。剩下重录无密钥快照，以及带 key 的真实会话前后对比 |
| 4 | 四 按钮对换 | 1 | 旁问与会话面板对换后的宽窄屏实看 |
| 5 | 五 PR #44 残余 | 2 | 外置写入仍暂缓。Windows 补丁长期形态已复核：`GIT_CONFIG_GLOBAL=NUL`，快照超时 20 秒。本机已知的 tool-fs 3 条与 subagent cwd 2 条仍失败且与 PR 无关。剩下三条回归要安装版和真实 key |
| 6 | 六 缺省模式 | 1 | 新对话缺省模式三档验收：三档×同／跨工作区各两次，空会话与已删会话不作来源 |
| 7 | 七 内核 | 9 | 跟随 alpha.4 只引入变更项：候选清单→分诊→逐项适配→`product.json`→四模式与会话格式／SDK 复核 |
| 8 | 八 Seep 知识层 | 2 | 关于页和用户手册已说明这是参考文本。剩下 `runtime:declared-entries` 随桌面打包执行，出包后回复 #29 下一半 |
| 9 | 九 dsh-purge | 0 | 2026-12-09 `--check` 与锁一致（`v1.7.26`，4 个片段）；上游 Latest 仍是 `v1.7.26`。改破甲正文后要重跑 |
| 10 | 十 写作资料界面 | 1 | 应用内实看亮暗主题、≤480px 窄窗、缺失文件与空分组状态 |
| 11 | 十一 工作区搜索框 | 1 | 搜索框塌陷修复后的应用内实看（输入过滤、无匹配文案、键盘与焦点归位） |
| 12 | 十二 发版 | 8 | 版本号、`clean` 后 11 门全绿、五包同提交、五台真机带 key、`deliver`→上传→`verify-release`、哈希回填、清理未跟踪项。下一版发行草稿已重写 |
| — | 零 基线收口 | 4 | 上一版遗留：四台真机 `real-usage`、`verify-release` 回填、Kuna 实包伪代码、Issue 收口，与发版同批完成 |

合计 38 条。第十三节是范围外清单（整树合并、PR #44 暂缓项、Seep MCP 与引擎脚本、registry 发布、团队模式新参数、`continue-retry` 并入、真实目标保护、PTC Python 与个性化推荐），不进本版，防止被当成已交付。

## 长期项

长期项不随单版关闭，也不阻塞本版发布；状态以实际执行与验收记录为准。

### 进行中（8 项）

- [ ] **真实目标保护**（09.01–09.11、05.06、10.05）：默认关闭。`packages/guard/target-protection` 仍只有源码，没有 bundle 挂载行；Inspector 可选入口随包，Cua Driver 独立归档准入已验收，桌面包不分发该提供方。Windows 本地文件与 SQLite 规则、审计、文件监听与规则撤销已通过独立 Host 冷重启与实包验证；SSH 映射、PostgreSQL/MySQL 中央关联与未知路径拒绝已交付。远端执行、远端数据库重启、入站、部署、其他协议、物理身份与实体服务器验收继续保留。[本地冷重启](requirements/2026-11-18-protection-cold-restart.md) · [数据库关联](requirements/2026-11-17-database-resource-bindings.md) · [执行层](requirements/2026-11-02-native-execution.md)
- [ ] **网安特化与独立代理**（10.01–10.08）：正式 npm 四包的安装与注册、Codex 移除回装与不兼容恢复已验收；流量筛选、详情、清理与连接重置竞态已修复，完整脱敏 JSON 导出已随包验证，正式插件更高版本升级通过。剩余是进阶保护与更广的桌面联动验收。[流量查看与导出](requirements/2026-11-18-proxy-traffic-requests.md) · [原始记录](requirements/2026-11-03-browser-proxy.md)
- [ ] **官方版并存与桌面交付**（02.02、02.04、02.06、02.09、02.12、17.07）：保留资料更新、安装目录回退、双实装 Host 资料隔离、两版 Cookie 与 `localStorage`、Platform 存储清理与长路径偏好已用原生 Electron 验证；配置损坏后的诊断、备份与自动重启已通过。Linux x64 与 macOS arm64 已随 `v2026.12.05.0`／`v2026.12.07.0` 发布安装包。剩余是真实登录态、系统重启、签名与正式在线升级。[并存验收](requirements/2026-11-06-stability.md#windows-并存与重启2026-11-18) · [启动恢复](requirements/2026-11-18.9-delivery.md#启动时的配置恢复)
- [ ] **构建产物清理**（17.09）：WSL 专用缓存已归档清理，VHDX 缩小约 153.3 GiB；历史重复安装器与失败解包目录的删除多被自动审批拒绝，保留路径与回执见[清理与工作约束](HANDOFF.md#清理与工作约束)。当前工作区仍有未跟踪项：`packages/` 下 96 个（94 个编译残渣，另两个需先判定是漏提交还是残渣）与 `.tmp/`、`.tp-work/`、`.zcode/` 三个工作目录。[设备与回收](requirements/2026-11-18-linux-test-host.md)
- [ ] **稳定性与完整需求总验收**（00.08、05.08、05.10、17.01、17.03–17.08）：完整 Web、桌面单元与 Windows 数据保全已验收；Frida 关闭修复、SSH 清理与审计已交付；工作区文件密集变更的 Host 与预览客户端合并已随包实装；PostgreSQL 16.15／MySQL 8.0.46 共 14 项真实引擎场景通过，含数据独立回读与存储重开。剩余原生/关机、任意已有进程、远程设备与商业引擎等场景。[稳定性](requirements/2026-11-06-stability.md) · [真实数据库](requirements/2026-11-17-native-database-engines.md) · [SSH 关闭](requirements/2026-11-17-ssh-shutdown.md)
- [ ] **更新下载与发布路径**（15.06）：日期版原生比较、限流反馈、直接安装、更新渠道与重定向修复、差分索引校验、发布者配置、缓存签名与 SHA-512 复验、失败重试与清单重定向取消均已验收；换目录失败保留旧安装。新包与 DSHU 发布证书的在线升级待验收。[记录](requirements/2026-11-16-release-check.md)
- [ ] **依赖许可证审计**（16.07）：Windows 实包含 920 个 npm 包与 23 份补充声明，931 个声明文件摘要一致；已补入 Frida 及其内嵌组件、Fontkit 解码器与 Unicode 数据、dfa 内嵌解析器与代理认证原始实现的许可，按实包复算为 35 份声明，仍有 6 项待核查。新包分发、剩余署名及对应源码范围待验收。[明细](requirements/2026-11-03-dependency-notices.md)
- [ ] **保护审计与各功能联动**（05.06、09.09–09.11、10.05）：默认关闭，普通调试入口不隐式受保护。SSH 匹配 UUID 与原生 PostgreSQL/MySQL 资源关联已交付，双平台回归、Session 重放与实包检查通过。剩余独立 Worker 部署、数据库物理身份、入站、其他协议与最终装配。[文件回执](requirements/2026-11-17-ssh-resource-receipts.md) · [数据库关联](requirements/2026-11-17-database-resource-bindings.md)

### 后续版本（4 项）

- [ ] **Android＋PRoot Fedora**。
- [ ] **全新独立安装器**；当前继续维护现有 DSHU NSIS 安装器。[计划](requirements/desktop-installer-plan.md)
- [ ] **PTC Python 运行时**（[交接记录](HANDOFF.md#下一正式版)列为仍未交付）。
- [ ] **个性化推荐**（[交接记录](HANDOFF.md#下一正式版)列为仍未交付）。

## 后续顺序

优先推进[下一版台账](requirements/2026-12-08-next-release-todo.md)的未勾项与发行验收，顺序即台账节序，发版在最后。可选保护按「域名/主机与规则 → 服务器/数据库 → 审计联动」推进，保持默认关闭。仅 main、中文提交并推送，不使用 Computer Use。
