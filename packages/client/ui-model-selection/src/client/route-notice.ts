/** Local display hints derived from the committed route. No prompt, endpoint or credential is sent to the model. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ModelProviderGroup } from '@deepseek-ai/dsh-api-settings-controller/types'

/** Classify a route by its adapter and model identifier, independently of display names and wire protocol.
 * @param group - Registered provider metadata.
 * @param id - Provider-owned model name, optionally prefixed with a catalog namespace.
 * @param t - Active model-picker translations.
 * @returns The notice, or undefined for a recognized DeepSeek model using a built-in origin.
 */
export function routeNotice(group: Pick<ModelProviderGroup, 'id' | 'customEndpoint'>, id: string,
  t: TranslateNS<'model'>): string | undefined {
  const official = !group.customEndpoint && (group.id === 'deepseek-official' || group.id === 'deepseek-account')
  const model = id.trim().split('/').at(-1) ?? ''
  const source = official ? '' : t('route.external')
  if (/^deepseek(?:[-_.:]|$)/iu.test(model)) return source || undefined
  const family = /^claude(?:[-_.:]|$)/iu.test(model) ? 'Claude'
    : /^(?:gpt(?:[-_.:]|\d|$)|chatgpt(?:[-_.:]|$))/iu.test(model) ? 'GPT' : undefined
  const message = family ? t('route.family', { family })
    : /^(?:qwen|gemini|llama|mistral|grok|glm|kimi|o[134])(?:[-_.:]|\d|$)/iu.test(model)
      ? t('route.other') : t('route.unknown')
  return source ? source + ' ' + message : message
}
