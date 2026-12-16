# 2026.12.07.0 发版时的 Issue 回复草稿

用法：发版并上传资产后逐条粘贴。每条都给了根因、修复提交、验证到什么程度；没验证到的部分写清楚，不要替用户打包票。`#40` 与 `#42` 是同一个缺陷，回复要互相引用。

## #40 插件列表页「本页面的插件未能完成同步」

根因是 alpha.3 合并时 `packages/api/remotes/src/client/index.ts` 丢了 `connectorAccounts` 这个 Remote 的运行时挂载：类型还在，条目审计等不到它，就把等待中的条目记成了失败，页面显示「未能完成同步」。

修复在 `9390c8e657`。除了补回挂载，还让审计的失败信息写出缺失的服务名，下次同类问题不用再猜。

验证：`assembly.client.spec.ts` 新增用例断言 `remote.connectorAccounts` 挂载并在卸载后收回，临时去掉挂载该用例失败；下一版安装包（2026.12.07.0）上运行时 392 个包的声明入口齐全、Host 启动无导入失败。

下一版发布后更新即可关闭。如果更新后仍然出现，请附版本号、插件列表页截图，以及 `%USERPROFILE%\.dsh-uncensored\logs` 里对应的 host 日志。

## #42 同一问题在 2026.12.05.0 上（#40 的重复报告）

和 #40 是同一个缺陷，同一处修复（`9390c8e657`），会一起在下一版发布。发布后如果还有，请直接回到 #40 追加信息，便于集中排查。

## #39 团队模式建完任务没有子智能体

根因是团队模式只有任务板、没有调度器：建任务不会启动队友，主智能体也不会自己拉人，所以看起来「建了任务却没动静」。

修复在 `9330ed6341`，两处：`TEAM_POLICY` 明确写进提示词——建任务不启动队友，要委派就在本轮结束前调用 `subagent` 或 `subagent_fork`，并把任务 id 交给队友认领；`agent-team` 新增可选配置 `delegationTools`，配了之后如果根的可见工具里没有任何委派入口，`setEnabled(true)` 会以 `team/delegation-required` 拒绝并说明原因。写作与极简模式不再显示打不开的团队开关。

验证：`vitest run packages/team packages/client/ui-agent-team` 333 项通过，含浏览器里建任务后一轮内出现子智能体的用例。下一版包包含该修复。

## #37 希望安装版提供无界面导出

下一版安装包内置了 `export-headless`（提交 `fd65d849e4`），位置在 `<安装目录>\resources\runtime\cli\bin\export-headless.cmd`，macOS/Linux 是对应的无扩展名脚本。

用法：`export-headless.cmd --out <空目录>`。它把 `app.asar/dsh` 与 `resources/runtime` 复制成普通目录，并写好 `bin/dsh`（POSIX）和 `bin/dsh.cmd`（Windows），之后 `bin/dsh --version`、`bin/dsh web --no-open` 都能直接用，不再依赖 Electron 读 asar。三个自有包（`dsh-uncensored-armor`、`dsh-refusal-retry`、`dsh-session-query-sqlite`）已经在运行时的 `node_modules` 里，导出的目录与安装包内容一致。

验证：`headless-export.spec.ts` 5 项（POSIX 上真跑一次导出后的 `bin/dsh`）、`cli-launcher` 2 项、`runtime-preparation` 相关用例通过；Windows 安装包的载荷里确认有该 worker 与启动器。

## #31 桌面版希望只起服务不开窗（WSL/服务器）

桌面版没有「只起服务不开窗」的启动参数，这一点没有变；安装包自带的 CLI 可以直接跑 `web --no-open`。

下一版另加 `export-headless`（#37 的同一改动 `fd65d849e4`），可以把运行时导出成不依赖 Electron 的目录，复制到 WSL 或服务器上跑 CLI 与 Web。远程访问相关的 `--host`、`--public-url`、`--trusted-host` 在[无界面运行](../../docs/user/guide/dshu.md#headless)那一节有说明。

## #29 Seep 逆向知识库

这一版先交付了 REA `7.0.0`（274 个工具）并随包 Kuna 反编译器（提交 `af848e174e`、`ed9b337688`、`a50bf38607`）：x86-64 PE、ELF、单架构 Mach-O 可以直接出伪代码，Windows 上不需要 Ghidra 或 Java。在 `whoami.exe` 上实测 `kuna.exe` 分析出 345 个函数，`rea doctor --provider kuna` 报告健康。

Seep 的 MCP 工具与 PE 引擎脚本没有进这一版：那套依赖 Python MCP、Java 服务和数百 MB 二进制，打包体积与首启代价都不合适。知识层会按独立技能包的形式排在下一版提供检索，不上它的服务端。下一版发布后如果你需要，我可以在这里补充接入方式。

## 暂不回复

- #30 写作模式仍有限制：不在这一版范围，且缺少可复现的最小会话，等下一个版本再谈。
- #32 方向键焦点：上一轮已答复，本次无新增信息。
