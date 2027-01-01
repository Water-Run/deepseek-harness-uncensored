# 下一版计划：引入 Mobile Use

状态：计划，尚未实现。登记日期 2027-01-01。下一版指 `2026.12.31.0` 之后的首个版本。

## 目标

为 DSHU 增加 Mobile Use：让智能体操作真实手机，与现有 `computer-use`（电脑）和 `browser-use`（浏览器）并列。第一版以 Android 为主；iOS 与 HarmonyOS 是否跟进见「待决事项」。

## 参考对象与 Credit

参考 [DSH Go](https://github.com/ccch1mneyyy/dsh-Go)（作者 [ccch1mneyyy](https://github.com/ccch1mneyyy)，主页 go.chimneys.ai）的「手机操控」能力。以下事实来自 2027-01-01 读取的该仓库 README 与仓库元数据，实现前须重新核对：

- DSH Go 是 DeepSeek Harness 等编码智能体的社区客户端，覆盖 Android、iOS、HarmonyOS、Windows、macOS、Linux。
- 手机操控为可选功能：Android 使用 Accessibility 或 Shizuku，iOS 使用 CoreDevice 或 XCTest，HarmonyOS 使用系统动作。
- 密码、支付等敏感步骤默认拦截。
- 许可为 AGPL-3.0。DSH Go 的名称、标志和吉祥物不在 AGPL-3.0 覆盖范围内，DSHU 不使用这些素材。
- 最新发布为 `v2.3.3`（2026-12-23）。

落地 Credit 的规则：

1. 本计划登记当日已在 [README](../README.md#credit) 的 Credit 列表加入 DSH Go 条目。
2. 实现时若只借鉴设计，在发行说明和 README 中署名即可。
3. 实现时若复制或改写 DSH Go 的源码，除署名外还须保留其 AGPL-3.0 许可与版权声明，在 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) 逐项登记来源文件和提交，并核对 AGPL-3.0 与 DSHU 的 GPL-3.0-or-later 能否合并发布。核对前不得复制代码。
4. 发行说明写明参考来源，格式与其他署名一致。

## 范围

第一版包含：

- 设备连接：Android 设备经 Accessibility 或 Shizuku 授权后由智能体操作。
- 基本动作：截图、读取界面树、点击、输入、滑动、返回与主屏。
- 安全限制：密码、支付、验证码和系统设置类步骤默认拦截，需要用户逐次确认。
- 每次操作可在会话中查看，模型可见的输入都写入会话日志。

第一版不含：

- iOS 与 HarmonyOS。
- 无人值守的后台连续操作。

## 实施前置

- 按 [AGENTS.md](../AGENTS.md) 的约定，新增能力先画出 Service Definition、Service Provider 与 Consumer 三个角色，再决定包的划分。候选位置是 `packages/` 下与 `computer-use`、`browser-use` 对称的新包，尚未决定。
- 新增工具须设计界面呈现，并补充无密钥的录制会话快照测试。
- 用户可见的新增能力须更新 README 与发行说明，并按 [dsh-create-upgrade-guide](../.agents/skills/dsh-create-upgrade-guide/SKILL.md) 判断是否需要升级指南。

## 待决事项

| 问题 | 选项 | 负责人 |
| --- | --- | --- |
| 实现方式 | 只借鉴设计；复制或改写 DSH Go 源码；自行实现并引用其设计 | Water-Run |
| 与 DSH Go 联络 | 实现前是否先联系 ccch1mneyyy 告知并征询意见 | Water-Run |
| 设备连接位置 | 手机端 DSHU Android 应用本机操作；电脑端经 adb 操作手机；两者都做 | Water-Run |
| 平台范围 | 仅 Android；Android 加 iOS | Water-Run |
| 包划分 | 新建 `mobile-use` 包；并入现有 `computer-use` | Water-Run |
