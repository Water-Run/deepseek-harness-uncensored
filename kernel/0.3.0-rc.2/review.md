# DeepSeek Harness 0.3.0-rc.2 筛选结果

上个基线为 [0.2.3-alpha.4](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.4)。本轮按项引入 [0.3.0-rc.2](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.2)，包含对原计划 rc.1 之后 68 条提交的评估。DSHU 保留自己的主线历史、产品版本和发行渠道。

两个标签之间共有 833 条提交。扣除合并提交后，619 条中引入 238 条，跳过 381 条。按上游提交计数，同一功能可以跨多条提交。引入包括局部适配与按标签最终实现合并的改动。

| DSHU 节点 | 上游提交数 | 主要结果 |
| --- | ---: | --- |
| [26c347f995](https://github.com/Water-Run/deepseek-harness-uncensored/commit/26c347f99563448f84181fad71a8b38708101fa8) | 10 | SDK 切换目录后保留握手，修复模型路由、图片计量、文件检索和 Office 预览。 |
| [bb3b5ac201](https://github.com/Water-Run/deepseek-harness-uncensored/commit/bb3b5ac201b5ce993e8efb5007f82c649d42fefc) | 22 | Web 设备管理与远程入口、面板宽度、流式会话、草稿和引用。 |
| [72699858de](https://github.com/Water-Run/deepseek-harness-uncensored/commit/72699858de51cb639cc776277b0d55b9d9f7ef0c) | 157 | 内置电脑操作、实时预览、操作动画、原生组件以及会话活动面板。 |
| [2aa7837635](https://github.com/Water-Run/deepseek-harness-uncensored/commit/2aa78376353265cc728d8c338aac4c61814a5f5f) | 24 | 侧边对话、终端交还、程序取消、SSH 复用检查、Linux 账号标识及 Office 依赖。 |
| [b504da1957](https://github.com/Water-Run/deepseek-harness-uncensored/commit/b504da19573f332c0e523d09e5ba8d327a3e9385) | 24 | 会话数据服务归属、检查点逐项恢复、状态发布及回归测试。 |
| [ebb1535af9](https://github.com/Water-Run/deepseek-harness-uncensored/commit/ebb1535af90eef55edd2cdc8b36178d031df3be1) | 1 | 同步内核版本与上游提交。 |

## 与 DSHU 的兼容处理

- 网页设置按「通用、模型、模式、远程、插件」排列。「远程」使用单独的显示器和箭头图标。设备管理默认关闭，开启后可查看登录设备并让指定设备退出。
- Windows 和 macOS 提供内置电脑操作。新安装默认关闭，实时预览、动画及系统输入请求分别征得用户选择。保留旧版用户显式启用的设置。实时预览仅在桌面端显示。
- 启用侧边对话后，单独的 `/side` 与 `/sidechat` 创建分支。`/side 问题` 继续用于旁问，`/btw` 继续用于随问。未启用插件时，空 `/side` 打开原来的旁问面板。
- 继续提供缺省、网安、逆向和写作四种模式。保留原来的 `agents` 配置、现有权限和会话数据格式。
- 保留 Linux 独立 Node 运行时及 DEB、RPM 交付方式，避免重新引入 #49、#55 处理过的图片依赖冲突。引入平台识别与原生文件架构校验。

## 保留或暂缓

执行宿主和文件工具接口迁移、会话状态表整体替换、插件目录改造与供应商依赖升级需要单独核对调用方。没有新增默认账号导入、第五种聊天模式、会议连接器、额外遥测及 AppImage 发行渠道。上游已撤回的回退会话插件不再引入。

[初筛表](candidates.tsv)保留合入前的建议。[最终选择](selection.tsv)逐行列出标题、结论、理由和落地提交。[来源清单](source.json)供构建工具读取。[验收记录](integration.md)区分已验证的行为与实包待验项。
