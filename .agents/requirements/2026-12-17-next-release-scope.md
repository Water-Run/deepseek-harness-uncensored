# DSHU 下一版范围记录（2026-12-17）

当前正式版为 [v2026.12.16.2](https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.16.2)，下一版范围见[开发清单](../TODO.md#下一版)。

## 下一版

- **DSH 内核 `0.3.0-rc.3`**：作为下一个版本的内核目标。2026-12-17 已按正向逐条方式在主线引入 rc.2→rc.3 的 80 条普通提交、跳过 4 条；[product.json](../../product.json) 现指向 `0.3.0-rc.3`（`181d6850adc0aee018af2e4d66def7f42f23e3be`，rc.2 标签为 `3c8592f5417a5cb74e52832ac656260f3a3b58ee`）。rc.2 到 rc.3 两个标签间共有 98 个提交（含 14 条合并提交），取舍与验证见[审查](../../kernel/0.3.0-rc.3/review.md)、[逐项取舍](../../kernel/0.3.0-rc.3/selection.tsv)与[集成验收](../../kernel/0.3.0-rc.3/integration.md)；快照回放、原生构建、五平台实包与[产品基线](2026-12-04-windows-product-baseline.md)核对仍在打包阶段完成。
- **内置 REA `7.2.0`**：作为下一版升级内容。上游 `rea-agents-7.2.0` 于 2026-12-17 01:59 UTC 发布，npm `latest` 同样为 7.2.0；本地仍固定 7.1.0（`57fb885602b99388366fd3a55d2c0dbf3ac12ac3`）。升级时需要更新依赖、[product.json](../../product.json) 与关于页，重做 [REA 7.1.0 补丁](../../patches/rea-agents@7.1.0.patch) 到新版 dist 产物，并重新验收 Frida/Kuna 行为、头识别导入、工具目录与安装包。
- **Seep 参考文本补全与长文续读**：已在本轮完成并随下一版验收。上游固定提交下的三类语料已全部收入，知识库 294 篇、softseep 10 篇、exe-reverse 41 篇，共 345 篇文章（锁内 348 项含三份许可证）；`kb_read` 新增 `offset` 续读参数，默认 6000 字符上限下也能逐段读完长文。说明见 [Seep 知识包](../../packages/skill/seep-knowledge/README.zh.md)。
- **dsh-purge Community 跟进**：保留[版本跟进与差异核对](dsh-purge-release-review.md)，在构建前和发布前复查。

## Future

- **Android 版**：需要大量开发，列为 Future，不列入下一版。交互式终端、PRoot Fedora、手机与键盘平板、Launcher 专用网络网关的既有方案保留在[产品定位](2026-12-16-next-release-gaps.md#android-产品定位)；待专项排期后再进入版本范围。

## 设计边界

- **Seep 只作为知识参考层**：随包提供检索与阅读的 Markdown 参考文本，不内嵌上游 `seep-lab` 的 MCP 工具、Python 引擎、lab 面板或预置工具链。此边界是设计决定，不是下一版待补功能；见 [Seep 知识包](../../packages/skill/seep-knowledge/README.zh.md)。
