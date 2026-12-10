/** Official OpenCode Go listing and its translated Chat Completions route for new text models. */
export const OPENCODE_GO_LIST_BASE = 'https://opencode.ai/inference/go/v1'
/** OpenCode accepts every Go chat model on this endpoint. */
export const OPENCODE_GO_CHAT_BASE = 'https://opencode.ai/inference/go/openai/v1'

/** Offline defaults from the Go models endpoint on 2026-12-10, restricted to type=chat. */
export const OPENCODE_GO_MODELS = [
  { id: 'beam-contributor', name: 'Beam Contributor', contextWindow: 1048576, maxTokens: 131072, input: ['text'], reasoning: true },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', contextWindow: 1000000, maxTokens: 128000, input: ['text', 'image'], reasoning: true },
  { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', contextWindow: 1000000, maxTokens: 384000, input: ['text'], reasoning: true },
  { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash 1017', contextWindow: 1000000, maxTokens: 384000, input: ['text', 'image'], reasoning: true },
  { id: 'gemini-4-argon', name: 'Gemini 4 Argon', contextWindow: 1048576, maxTokens: 65536, input: ['text', 'image'], reasoning: true },
  { id: 'glm-5.3', name: 'GLM-5.3', contextWindow: 1000000, maxTokens: 131072, input: ['text'], reasoning: true },
  { id: 'glm-5.3-flash', name: 'GLM-5.3-Flash', contextWindow: 1000000, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'glm-5.4', name: 'GLM-5.4', contextWindow: 1000000, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna', contextWindow: 1050000, maxTokens: 128000, input: ['text', 'image'], reasoning: true },
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', contextWindow: 1050000, maxTokens: 128000, input: ['text', 'image'], reasoning: true },
  { id: 'grok-4.7', name: 'Grok 4.7', contextWindow: 500000, maxTokens: 500000, input: ['text', 'image'], reasoning: true },
  { id: 'hy4', name: 'Hy4', contextWindow: 1048576, maxTokens: 65536, input: ['text', 'image'], reasoning: true },
  { id: 'hy4-flash', name: 'Hy4 flash', contextWindow: 1048576, maxTokens: 65536, input: ['text', 'image'], reasoning: true },
  { id: 'iceman-contributor-free', name: 'Iceman Contributor Free', contextWindow: 262144, maxTokens: 131072, input: ['text'], reasoning: true },
  { id: 'kimi-k3', name: 'Kimi K3', contextWindow: 1048576, maxTokens: 1048576, input: ['text', 'image'], reasoning: true },
  { id: 'kimi-k3.1-pro', name: 'Kimi K3.1 Pro', contextWindow: 1048576, maxTokens: 1048576, input: ['text', 'image'], reasoning: true },
  { id: 'longcat-2.5', name: 'LongCat-2.5', contextWindow: 1000000, maxTokens: 262144, input: ['text', 'image'], reasoning: true },
  { id: 'mimo-v2.6-flash', name: 'MiMo-V2.6-Flash', contextWindow: 1048576, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'mimo-v2.6-pro', name: 'MiMo-V2.6-Pro', contextWindow: 1048576, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'minimax-m3', name: 'MiniMax-M3', contextWindow: 1000000, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'minimax-m3.1-flash', name: 'MiniMax M3.1 Flash', contextWindow: 1000000, maxTokens: 524288, input: ['text', 'image'], reasoning: true },
  { id: 'minimax-m4', name: 'MiniMax M4', contextWindow: 1000000, maxTokens: 262144, input: ['text', 'image'], reasoning: true },
  { id: 'muse-ember-1.1-free', name: 'Muse Ember 1.1 Free', contextWindow: 1048576, maxTokens: 270000, input: ['text', 'image'], reasoning: true },
  { id: 'muse-spark-1.2-contributor', name: 'Muse Spark 1.2 Contributor', contextWindow: 1048576, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'muse-spark-1.3-contributor', name: 'Muse Spark 1.3 Contributor', contextWindow: 1048576, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'qwen3.7-plus', name: 'Qwen3.7 Plus', contextWindow: 1000000, maxTokens: 65536, input: ['text', 'image'], reasoning: true },
  { id: 'qwen3.8-flash', name: 'Qwen3.8 Flash', contextWindow: 1000000, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'qwen3.8-max', name: 'Qwen3.8 Max', contextWindow: 1000000, maxTokens: 131072, input: ['text', 'image'], reasoning: true },
  { id: 'qwen4-max', name: 'Qwen4 Max', contextWindow: 1000000, maxTokens: 262144, input: ['text', 'image'], reasoning: true },
  { id: 'step-5', name: 'Step 5', contextWindow: 1000000, maxTokens: 65536, input: ['text', 'image'], reasoning: true },
  { id: 'subq-savant-1.4-free', name: 'SubQ Savant 1.4 Free', contextWindow: 4194304, maxTokens: 4194304, input: ['text', 'image'], reasoning: true },
] as const
