# 无界面导出与网安首次确认回归

## 实包导出

2026 年 12 月 22 日，使用 [2026.12.19.0 发行包](../../发布稿/Release-2026.12.19.0.md)中的 Electron 44.11.5、归档及外部运行时，在各平台临时目录中放入本次修改的导出入口。Windows 使用本机已安装版本，DMG、两份 DEB 和 RPM 均按发行说明核对了 SHA-256。此次测试针对导出入口，未重新制作安装包或执行整机升级。

| 平台 | 导出文件及目录数 | 启动器 | 返回版本 |
| --- | ---: | --- | --- |
| Windows x64 | 48,979 | `bin/dsh.cmd` | 2026.12.19.0 |
| macOS arm64 | 47,351 | `bin/dsh` | 2026.12.19.0 |
| Linux x64 DEB | 50,241 | `bin/dsh` | 2026.12.19.0 |
| Linux x64 RPM | 50,241 | `bin/dsh` | 2026.12.19.0 |
| Linux arm64 DEB | 50,219 | `bin/dsh` | 2026.12.19.0 |

[随包检查](../../apps/desktop/scripts/smoke-headless-export.ts)逐项检查导出树没有符号链接，核对 CLI 入口、运行时版本文件、两个启动器及 POSIX 执行权限，再运行本平台的启动器并比较 `--version`。只遍历归档而在外部运行时沿用 `cpSync` 时，macOS 仍会留下 `runtime/primary-runtime/dependencies/python/bin/python` 链接。两棵目录均逐项展开后通过。

## 网安模式

[首次确认和设置回归](../../apps/web/tests/target-protection-settings.e2e.ts)覆盖默认 Web 配置和[可选受控配置](../../apps/cli/config/examples/target-protection.yml)。默认模式页仍提供独立代理，不加载目标设置服务。开启敏感操作确认后，首次进入须等待十秒并输入完整的授权声明。受控配置在输入期间变更规则不会重置草稿。独立配置的所有者仍可写入规则，受保护文件的监听和读取仍受规则约束。

[模式页回归](../../apps/web/tests/agent-preset-authoring.e2e.ts)核对中文无障碍树、四种模式和窄屏布局。英文首次确认检查了宽屏输入中和 390 像素深色窄屏确认状态。未执行新安装包发布验收。

## 首次导引

[默认配置](../../apps/web/tests/onboarding-native.e2e.ts)覆盖 Web 静态终帧和带桌面标记的动画。标语下方显示构建版本号，未配置模型时点「登录」打开账号登录和添加 API Key 的选择框。关闭后可以继续使用工作区，刷新不会再次弹出。[凭据设置](../../apps/web/tests/onboarding-deepseek-config.e2e.ts)覆盖保存密钥和再次展示时保留「开始」。[组件测试](../../packages/client/ui-settings-models/tests/welcome-notice.client.spec.tsx)另覆盖已登录账号、第三方模型和无密钥本地模型。
