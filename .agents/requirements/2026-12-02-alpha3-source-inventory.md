# alpha.3 原开发分支源码核对（2026-12-02）

原开发分支 `038cee8767` 尚未完全进入 `main`。GitHub 已保存一份 alpha.3 内核快照，清单指向 `918db9e871`。在原分支改动的 6,856 个路径中，有 **1,184 个路径在主线源码和这份快照中都与原分支末端不同**。其中 998 个在本次核对时已按原分支末端状态进入本地暂存区，余下 186 个需要单独核对。手工整合、移动文件和有意保留主线实现都可能造成差异。[内核清单](../../kernel/0.2.3-alpha.3/source.json) · [已验收功能及剩余缺口](2026-12-01-release-dashboard.md#功能验收)

## 对照范围

以产品基线 `839f560a5c` 和原开发分支末端 `038cee8767` 的差异确定范围，其中新增 2,361 个路径、修改 3,855 个、移除 640 个。以下比较以文件路径、Git 对象 ID、文件模式及路径是否存在为准。数字只说明源码状态，功能是否可用以运行验收为准。

| 对照位置 | 与原分支末端一致 | 仍与产品基线一致 | 与两者均不同 |
|---|---:|---:|---:|
| GitHub 主线源码 `eaaf5109e8` | 1 | 6,806 | 49 |
| 同一主线清单指定的 alpha.3 快照 `918db9e871` | 5,671 | 245 | 940 |
| 同次核对的本地暂存区 | 6,635 | 67 | 154 |

快照中 5,671 个一致项包括 2,248 个新增、2,861 个修改和 562 个在两边都已移除的路径。主线与快照均未对齐的 1,184 个路径中，112 个对应原分支的新增，994 个对应修改，78 个对应移除。原分支自己的内核清单记录的是另一棵树 `bf32bd163b`。暂存区按本机当时的 Git 索引读取，不含未暂存改动。

对主线保存的补丁另行核对了文件头。相对清单中的上游基线 `841f76d3c5`，补丁记录了 879 个新增和 393 个修改，全部 1,272 项的路径、文件模式和对象 ID 前缀均与 `918db9e871` 的对应变更匹配。

## 主线缺少的新增包目录

下列 38 个目录在原分支末端各有一个 `package.json`，在产品基线和所核对的 GitHub 主线中均无目录条目。共涉及 1,094 个路径。30 个包在主线内核快照中逐项一致，35 个包在本地暂存区中逐项一致。表中保留目录名，便于核查移动、改名或在旧包里实现的功能。

| `packages/` 下的目录 | 原分支路径数 | 快照与原分支一致 | 暂存区与原分支一致 |
|---|---:|---:|---:|
| `client/ui-connector-account` | 38 | 30 | 30 |
| `client/ui-responsive` | 17 | 17 | 17 |
| `client/ui-session-panel` | 38 | 38 | 38 |
| `client/ui-session-status` | 33 | 32 | 33 |
| `connector/cli-account` | 25 | 25 | 25 |
| `connector/dingtalk` | 32 | 32 | 32 |
| `connector/feishu` | 34 | 34 | 34 |
| `connector/linear` | 22 | 22 | 22 |
| `connector/notion` | 22 | 22 | 22 |
| `connector/tencent-docs` | 22 | 22 | 22 |
| `connector/tencent-meeting` | 33 | 33 | 33 |
| `connector/upstream-skills` | 19 | 19 | 19 |
| `connector/wecom` | 33 | 33 | 33 |
| `core/tool-registry-native` | 14 | 14 | 14 |
| `core/tool-registry-ptc` | 30 | 27 | 29 |
| `document/tool-document` | 20 | 20 | 20 |
| `experimental/client-ui-connectors` | 54 | 54 | 54 |
| `experimental/client-ui-office-frame-forwarding` | 98 | 95 | 98 |
| `experimental/client-ui-read-aloud` | 32 | 32 | 32 |
| `experimental/client-ui-sidechat` | 27 | 26 | 27 |
| `experimental/environment-local` | 15 | 15 | 15 |
| `experimental/environment-ssh-config` | 19 | 19 | 19 |
| `experimental/environment-ssh` | 22 | 22 | 22 |
| `experimental/environment` | 36 | 36 | 36 |
| `experimental/frame-forwarding` | 59 | 59 | 59 |
| `experimental/im-bundle` | 9 | 9 | 9 |
| `experimental/im-session-commands` | 20 | 20 | 20 |
| `experimental/im` | 50 | 49 | 50 |
| `experimental/llm-mock` | 15 | 15 | 15 |
| `experimental/office-frame-forwarding-bundle` | 19 | 19 | 19 |
| `experimental/read-aloud-bundle` | 21 | 21 | 21 |
| `experimental/read-aloud` | 26 | 25 | 26 |
| `experimental/sandbox-policy-git` | 19 | 19 | 19 |
| `experimental/speech-to-text-deepseek` | 24 | 24 | 24 |
| `experimental/text-to-speech-deepseek` | 22 | 22 | 22 |
| `experimental/text-to-speech` | 18 | 18 | 18 |
| `mcp/mcp-account` | 36 | 20 | 20 |
| `shared-texture/shared-texture` | 21 | 21 | 21 |

例如，`client/ui-session-panel` 的 38 个路径在快照中齐全。另一个包 `client/ui-session-status` 在快照中有 32 个路径一致，差异落在 Host 入口 `src/index.ts`。两者在已推送主线中都没有同名包目录。旁问 V4 读取则涉及已有包。原候选的 V4 编解码器、文件头校验、核心会话类型和对应的格式变更记录都能在冻结快照中找到相同内容，已运行的主线仍使用 alpha.2。

## 逐路径复核

在持有上述 Git 对象的本地仓库中运行下列命令。默认输出各项统计和缺少的包目录。`--paths` 输出每个路径的对照结果，`--index` 加入运行时的本地暂存区。脚本只读 Git 对象与索引，原候选对象只存在于本地时也可使用。[核对脚本](../../scripts/compare-kernel-trees.mjs)

```sh
node scripts/compare-kernel-trees.mjs 839f560a5c 038cee8767 eaaf5109e8 918db9e871 --index --paths
```

逐路径结果中的 `candidate` 表示对照位置与原分支末端一致，`baseline` 表示与产品基线一致，`different` 表示与两者都不同。改名分计为原路径的移除和新路径的新增。源码核对不会替代旧会话读写、插件加载或桌面安装的验收。
