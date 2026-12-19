DSHU `2026.12.19.0`（候选版）

- **DSH 内核升级至 `0.3.0-rc.4`**：在 `0.3.0-rc.3` 逐条适配基础上合入 `rc.4` Bash 工具运行时可选 `description` 修复，保留 DSHU 四种可见模式（标准、网安、逆向、写作）与 CUA 默认 opt-in 边界。
- **内置 REA 升级至 `7.2.0`（288 个工具）**：重做本地 Frida/Kuna 补丁，保留 Frida `17.23.2`（复验 `17.31.1` 仍触发 Windows 附加退出 `EBUSY` 清理故障）与内置 Kuna `1.1000` 反编译器；逆向预设强化对 REA 目录工具和文件头识别的主动调用引导。
- **Seep 逆向参考文本主动调用强化**：在逆向预设中明确引导模型遇到加壳/保护、.NET/IL2CPP、授权校验、协议加密、AOB 补丁、反调试与 CVE 信号时主动检索 `kb_search` 并用 `kb_read`（含 `offset` 续读）查阅 345 篇内置参考文章，不内嵌上游工作台。
- **原生对齐 `dsh-purge` Community `v1.8.16`**：保持 DSHU 开箱即用设计（不引入独立 Purge 设置面板与 Issue #64 解耦外壳），原生补齐 preset 白名单、DeepSeek 会话日志自动排除、探针原子回显记录、4 臂拒绝重试（含最小组件拆解）、6 态影子分类、无工具历史末臂清面 Off 纯文本救援（`turn/end` 自动恢复原思考档）与只读诊断脚本 `scripts/purge-doctor.mjs`。
- Android 版继续列为 Future，不在本版范围。
