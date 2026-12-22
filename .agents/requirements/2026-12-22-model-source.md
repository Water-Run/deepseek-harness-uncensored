# 模型来源提示

## 判断范围

[DeepSeek 接口文档](https://api-docs.deepseek.com/)列出兼容 OpenAI 和 Anthropic 的调用方式。协议名无法单独说明模型归属。内置账号与 API Key 路由检查实际地址来源，目录只返回自定义地址标记。其他路由标为非 DeepSeek 官方渠道。模型系列按最终的模型标识判断，显示名称不会覆盖判断。代理别名和服务端实际转发无法在客户端验证。

[OpenAI 的拒绝输出说明](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses)与 [Anthropic 的停止原因说明](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons)均说明了模型可能拒绝请求。客户端只提示功能适用范围，不保证某一模型的输出。

## 回归

- [模型选择器](../../packages/client/ui-model-selection/tests/model-select.client.spec.tsx)覆盖官方账号、自定义地址、第三方 DeepSeek、Claude、GPT、其他模型和未知别名。同一路由只调整推理等级不会重复提醒。
- [地址变更](../../packages/llm/llm-deepseek/tests/provider-hooks.spec.ts)覆盖配置热更新和相似域名，接口不暴露实际地址。
- [真实页面](../../apps/web/tests/model-route-notices.e2e.ts)切换模拟网关，检查中文提示、关闭开关、刷新后保持关闭，再切换模型。全程没有要求模型生成答复。
