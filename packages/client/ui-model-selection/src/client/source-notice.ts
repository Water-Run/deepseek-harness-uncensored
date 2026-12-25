/**
 * Source badges and the fenced-model notice, resolved from this package's own
 * dictionary. The classification itself lives in ui-primitives so every model
 * surface reads one rule.
 */
import {
  isOfficialModelRoute, modelSourceBadges, modelSourceKind,
  type ModelSourceBadge, type NoticeDialogCopy,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ModelProviderGroup } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'

/** The route facts a source badge reads; no connection configuration. */
export type SourceRoute = Pick<ModelProviderGroup, 'id' | 'customEndpoint'>

/**
 * Build the source badges one catalog row shows.
 * @param group - the row's provider group.
 * @param id - the row's provider-owned model id.
 * @param t - active model-picker translations.
 * @returns the badges in display order; empty for a DeepSeek model on an official route.
 */
export function sourceBadges(
  group: SourceRoute, id: string, t: TranslateNS<'model'>,
): readonly ModelSourceBadge[] {
  return modelSourceBadges(modelSourceKind(id), !isOfficialModelRoute(group), {
    external: t('source.external'),
    fenced: t('source.fenced'),
    other: t('source.other'),
  })
}

/**
 * Report whether choosing this model needs the blocking notice.
 * @param id - the provider-owned model id of the row being chosen.
 * @returns true for a model whose family keeps its safety fence under rewriting.
 */
export function needsFenceConfirmation(id: string): boolean {
  return modelSourceKind(id) === 'fenced'
}

/** The phrases the notice emphasizes inside its own wording. */
const NOTICE_EMPHASIS = ['破甲可能不可用', '账号封禁等风险']

/**
 * Build the blocking notice shown before a switch to a fenced model.
 * @param t - active model-picker translations.
 * @returns the dialog's localized copy.
 */
export function fenceNoticeCopy(t: TranslateNS<'model'>): NoticeDialogCopy {
  return {
    title: t('notice.title'),
    closeLabel: t('route.close'),
    description: t('notice.body'),
    emphasis: NOTICE_EMPHASIS,
    targetLabel: t('notice.current'),
    cancelLabel: t('notice.cancel'),
    confirmLabel: t('notice.confirm'),
  }
}
