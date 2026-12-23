/** Local display hints derived from the committed route. No prompt, endpoint or credential is sent to the model. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ModelProviderGroup } from '@deepseek-ai/dsh-api-settings-controller/types'

const OTHER_FAMILIES = new RegExp(
  '^(?:qwen|gemini|llama|mistral|grok|glm|kimi|o[1345]|minimax|doubao|hunyuan|yi|moonshot|step|nova|command-?[ar]|sonar|jamba|ernie)'
  + '(?:[-_.:]|\\d|$)',
  'iu',
)

/** Classify a route by its adapter and model identifier, independently of display names and wire protocol.
 * @param group - Registered provider metadata.
 * @param id - Provider-owned model name, optionally prefixed with a catalog namespace.
 * @param t - Active model-picker translations.
 * @returns The notice, or undefined for a recognized DeepSeek model using a built-in origin.
 */
export function routeNotice(group: Pick<ModelProviderGroup, 'id' | 'customEndpoint'>, id: string,
  t: TranslateNS<'model'>): string | undefined {
  const official = !group.customEndpoint && (group.id === 'deepseek-official' || group.id === 'deepseek-account')
  const trimmed = id.trim()
  const leaf = trimmed.slice(trimmed.lastIndexOf('/') + 1)
  const regionStripped = leaf.replace(/^(?:us|eu|ap|apac|global)\./iu, '')
  const model = regionStripped.replace(/^(?:anthropic|openai|meta|google|amazon|cohere)\./iu, '')
  const source = official ? '' : t('route.external')
  if (/^deepseek(?:[-_.:]|v\d|r\d|chat|reasoner|$)/iu.test(model)) return source || undefined
  const family = /^claude(?:[-_.:]|$)/iu.test(model) ? 'Claude'
    : /^(?:gpt(?:[-_.:]|\d|$)|chatgpt(?:[-_.:]|$))/iu.test(model) ? 'GPT' : undefined
  const message = family ? t('route.family', { family })
    : OTHER_FAMILIES.test(model) ? t('route.other') : t('route.unknown')
  return source ? source + ' ' + message : message
}
