# 网安模式参考资料范围

`2026.12.23.1` 新增独立[防御摘编资料库](2026-12-23-defense-library.md)，收录 24 个主题。本文记录之前单独交付的「修复验收」页，该页不计入资料库。

## 已交付

在「设置 → 模式 → 网安 → 模式说明」选择「修复验收」。三组检查分别说明如何记录权限变更的预期结果、核对上传文件的存储与读取权限、保留脱敏证据。内容随客户端字典提供，支持八种语言。阅读器保持只读，切换页签不改变当前会话、模式、权限或默认值。

文案由 DSHU 编写。读者可自行打开 OWASP 的[权限检查](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)、[文件上传](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)和[日志处理](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)指南。未复制这些指南或将其挂载到模型上下文。

## 来源与许可

计划指定的 PayloadsAllTheThings 提交 `22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a` 的 [LICENSE](https://github.com/swisskyrepo/PayloadsAllTheThings/blob/22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a/LICENSE) 标注 MIT，版权声明为 2019 Swissky。「修复验收」页仅核对许可，收录 0 篇，未新增同步器、载荷检索、分段阅读或绕过引导。[2026.12.23.0 候选版](2026-12-23-candidate-acceptance.md#产品核查)移除了缺少收录依据的清单字段与关于页条目。

## 检查

[组件测试](../../packages/client/ui-agent-preset/tests/section.client.spec.tsx)检查内置网安专属页、键盘切换、关闭与焦点恢复。[浏览器测试](../../apps/web/tests/mode-guides.e2e.ts)覆盖不同宽度、字体大小和主题下的阅读器布局。

2026-12-22 在 Windows 的 Chromium 中通过八组浏览器检查，覆盖 390 与 1440 像素宽度、深浅主题、14 与 22 像素字号设置。测试验证了阅读器可见范围、标题数量、切换与关闭。未启动网安会话，未对外部网站执行检查。
