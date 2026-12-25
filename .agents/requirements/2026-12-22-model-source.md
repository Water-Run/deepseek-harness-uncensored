# 模型来源提示

## 判断范围

[DeepSeek 接口文档](https://api-docs.deepseek.com/)列出兼容 OpenAI 和 Anthropic 的调用方式。协议名无法单独说明模型归属。内置账号与 API Key 路由检查实际地址来源，目录只返回自定义地址标记；其他路由标为第三方渠道。模型系列只按模型标识的正则判断，显示名称不会覆盖判断；标识上的命名空间、区域与厂商前缀先剥掉再匹配。安全围栏只覆盖 Claude、GPT、ChatGPT 与 Gemini，其余家族与客户端无法确认的别名一律标为非 DeepSeek。代理别名和服务端实际转发无法在客户端验证。

[OpenAI 的拒绝输出说明](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses)与 [Anthropic 的停止原因说明](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons)均说明了模型可能拒绝请求。客户端只提示功能适用范围，不保证某一模型的输出。

## 界面

模型行按顺序显示来源徽标：第三方渠道，其次是安全围栏或非 DeepSeek；官方路由上的 DeepSeek 模型不显示徽标。分类规则在 ui-primitives 只写一份，composer 触发按钮与菜单各行、`/model` 弹窗、子代理模型选择和设置模型页共用。切换到安全围栏模型时先关闭菜单，再弹出阻断提示：取消保持当前模型，仍要使用才切换。徽标与提示始终开启，没有关闭开关。

## 回归

- [模型选择器](../../packages/client/ui-model-selection/tests/model-select.client.spec.tsx)覆盖官方账号、第三方 DeepSeek、其他家族、安全围栏模型与未知别名的徽标分类，以及安全围栏切换的取消与确认。
- [命令弹窗](../../packages/client/ui-commands/tests/popup-view.client.spec.tsx)覆盖 `/model` 弹窗的徽标行，以及没有勾选框的阻断提示。
- [地址变更](../../packages/llm/llm-deepseek/tests/provider-hooks.spec.ts)覆盖配置热更新和相似域名，接口不暴露实际地址。
- [真实页面](../../apps/web/tests/model-source-notice.e2e.ts)切换模拟网关，检查徽标、阻断提示的取消与确认，以及设置中不再有开关。全程没有要求模型生成答复。
