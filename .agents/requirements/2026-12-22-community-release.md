# Community 1.8.20 版本核对

2026-12-22 核对 [GitHub 正式版](https://github.com/kingcharleslzy-ai/dsh-purge/releases/latest)、标签解引用提交与五份带版本号的发布归档。下列 SHA-256 由下载文件计算，均与 GitHub 标记一致。未运行归档内的程序。

| 发布说明 | 提交 | 归档 SHA-256 | DSHU 取舍 |
| --- | --- | --- | --- |
| [1.8.16](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.16) | `bdc07b0f8b21b3bf06a3e0e1d3c8620264712ba7` | `21ed02cc72810224fa9e1125d350d44d0e3d77f16fc23eb38a8cee41d021cebf` | 已发布的 DSHU 2026.12.19.0 基线。 |
| [1.8.17](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.17) | `0682a59ea78f492ab2aa9224d5c5c9d2912a6280` | `5091178809d4e0527ef0caeaa06b263265d87c92491607dc3f9e9e65ca2c7709` | 保持 Host 原生压缩。插件的摘要回退、诊断和白名单面板属于上游独立配置，不随库文件引入。 |
| [1.8.18](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.18) | `29524b1b7b53cff8d32db336eb0f93006a5d90d9` | `84b8aa453e5663ce9686c68c01ccddc553db2da840d361d78b0ef3e70d285bbf` | 更新助手、透明主题、靶标管理及子进程修复属于上游宿主插件。DSHU 使用独立更新窗口与下载校验。 |
| [1.8.19](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.19) | `bcbe980b45281d5aa037b753700cf2927e96e0dd` | `0f88945b4af5e01fcc985195c07fcdba4d227ef69b623d6e60ae85e6ecf944dc` | 上游安装、备份、回滚、归档诊断及界面语言变更不进入 DSHU 安装器。 |
| [1.8.20](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.20) | `f2d3df3b102a9300c228d71d8e12f59a1262418d` | `541e9a14f14a240ba45307434d6795d96daf8260675a7fbea7fa056ff880531c` | Windows 安装与归档替换属于上游插件流程。上游自定义正文修复涉及其组装规则，DSHU 本机覆盖文件直接替换默认段。 |

## 内容与行为

- 五个版本的 MIT 许可一致，文件摘要 `1aa8847f960d236c300a89939174c91c34e52a9d73a2d5d0652a367d322a781b`。保留原许可与已采用内容的历史提交。1.8.20 提交时间为 2026-12-21 15:24:40 UTC。
- 各归档内[版本锁](../../packages/context/uncensored-armor/armor-core.lock.json)所列五个源文件的摘要均未改变。默认正文仍为 37,204 字节，SHA-256 为 `3d0fd89d569fcc1c341066c8b88adadbd72c53574de66ddcc0374d14f998d58d`。本次更新版本与来源，不改写已采用正文或默认策略。
- 归档中的重试模块仅在 1.8.17 新增原生压缩摘要直通处理，后续三版相同。DSHU 的轮次守卫独立于摘要调用。[回归](../../packages/guard/refusal-retry/tests/refusal-retry.spec.ts)用模拟服务商核对压缩只调用一次且没有重试事件。另补登记已发布的[可选审计字段](../persistence/changes/2026-12-22-retry-audit-observations.zh.md)，保留会话格式 V4。

## 验收范围

[构建校验](../../scripts/client-build-environment.client.spec.ts)覆盖错误标签、短提交、无效时间、归档名和摘要。桌面打包、发布族、同步夹具与客户端使用同一份产品清单。[关于页检查](../../apps/web/tests/about-dialog-fit.e2e.ts)核对版本号和链接对应的完整提交。正式发布前仍需复查最新版本，并在实际安装包上完成旧版、上游与候选版同题对照。此次核验没有对真实模型输出作效果承诺。

## 后续三版复核与升级至 1.8.23

2026-12-23 至 2026-12-24 对照 1.8.20，核对 GitHub 正式发行页、解引用标签、发行归档和各版公开的 SHA256SUMS。未执行上游安装器。四份包的五个锁定源和 MIT 许可文件摘要一致（`1aa8847f960d236c300a89939174c91c34e52a9d73a2d5d0652a367d322a781b`），默认正文仍为 37,204 字节（`3d0fd89d569fcc1c341066c8b88adadbd72c53574de66ddcc0374d14f998d58d`）。

| 上游版本 | 提交与发行包 SHA-256 | 逐版差异与取舍 |
| --- | --- | --- |
| [1.8.21](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.21) | `6e142123dfb0d51669c7dce997a2c345e5846bf8` · `e1b93a2b6536a5280fcd62da490d677e16756eeab0fba9cf28e4325f5582841d` | 相对 1.8.20 有 17 个文件新增或变化，涉及 Windows 换包助手、界面、版本和说明。DSHU 独立安装程序不使用该助手。 |
| [1.8.22](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.22) | `1ef536a6df80e09db1d488bc5b5dd37a0c36548c` · `4dc12e78212d536f836aa209aca5df83a7fc8b490eb3b310e3c7c9e257c803c7` | 相对 1.8.21 有 13 个文件新增或变化，涉及上游插件安装时的目录识别、自检、按钮和文档。DSHU 不运行其补丁应用流程。 |
| [1.8.23](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.23) | `e32fecb7dc496031530b05731cbeafa45040b0e2` · `168e7504f7aa56ca1af33b006689c240cb4613601c9bc12d81706fc91c68a2e1` | 提交时间 2026-12-23T15:39:36Z。相对 1.8.22 涉及 41 个文件（适配 DSH Desktop 0.3.0-rc.5、市场安装 Windows 换包助手、侧栏/设置页并发覆盖提醒、关闭上下文管理修复、英文诊断与分类计数）。DSHU 保留独立安装器与破甲配置面板，已同步版本锁与产品清单至 `1.8.23`。 |
| [1.8.24](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.8.24) | `0c191da734c045d8c305fe909dc1b8127cba0073` · `8d2a5ee76a25b97692bbbf2815fdeef2a2afe0af5ccbe310ab367586cad87b71` | 2026-12-25 升级采用（提交时间 2026-12-24T13:02:12Z，发布时间 13:14:07Z）。相对 1.8.23 共 5 笔提交、21 个文件，仅适配官方 DSH `0.4.0-alpha.1` 签名 sidecar／Windows 运行时清单及 NEXT 宿主目录校验；`lib/asset-table.js`、五个锁定源文件与 `refusal-retry` 均零改动。DSHU 保持 `0.3.0-rc.5` 内核与独立安装器，不引入 `0.4.0-alpha.1` 宿主补丁，并已将产品清单、版本锁、配置目录与文档基线推进至 `1.8.24`。 |

已将 `product.json`、`armor-core.lock.json` 与文档/注释基线推进至 `1.8.24`；`node scripts/sync-armor-core.mjs --check` 通过。真实模型三方同题对照仍待验。
