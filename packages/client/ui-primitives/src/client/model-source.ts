/**
 * Model-source classification shared by every surface that names a model:
 * the composer seat, the /model popup, the Subagent allowlist, and the
 * settings catalog editors. The classification reads the model identifier
 * alone, so a later release of any family is classified without a list.
 */
import type { TagTone } from './Tag.tsx'

/** How a model identifier relates to the DeepSeek-targeted prompts. */
export type ModelSourceKind =
  /** A DeepSeek model: the prompts apply, and no source badge is shown. */
  | 'deepseek'
  /** A closed frontier family whose safety fence survives rewriting: switching to it warns. */
  | 'fenced'
  /** Any other family, including aliases the client cannot confirm. */
  | 'other'

/** DeepSeek's own model names, with or without a version or variant suffix. */
const DEEPSEEK = /^deepseek(?:[-_.:]|v\d|r\d|chat|reasoner|$)/iu

/** The fenced families: Anthropic Claude, OpenAI GPT, and Google Gemini. */
const FENCED = /^(?:claude|gpt|chatgpt|gemini)(?:[-_.:]|\d|$)/iu

/** A catalog region prefix, as used by hosted catalogs that namespace model ids. */
const REGION = /^(?:us|eu|ap|apac|global)\./iu

/** A catalog vendor prefix, as used by hosted catalogs that namespace model ids. */
const VENDOR = /^(?:anthropic|openai|meta|google|amazon|cohere)\./iu

/**
 * Reduce a catalog model id to the part that names the model itself.
 * @param id - provider-owned model name, optionally prefixed with a catalog
 * namespace, a region, and a vendor.
 * @returns the identifier's own name, without those prefixes.
 */
export function modelLeaf(id: string): string {
  const trimmed = id.trim()
  const leaf = trimmed.slice(trimmed.lastIndexOf('/') + 1)
  return leaf.replace(REGION, '').replace(VENDOR, '')
}

/**
 * Classify one model from its identifier alone.
 * @param id - provider-owned model name, optionally prefixed with a catalog namespace.
 * @returns which family the identifier belongs to; `other` covers every name
 * that is neither DeepSeek nor a fenced family, including aliases.
 */
export function modelSourceKind(id: string): ModelSourceKind {
  const model = modelLeaf(id)
  if (DEEPSEEK.test(model)) return 'deepseek'
  if (FENCED.test(model)) return 'fenced'
  return 'other'
}

/**
 * Report whether a provider route is DeepSeek's own service.
 * @param route - the provider group, or just its id and custom-endpoint mark.
 * @returns true for a built-in DeepSeek origin that serves its own endpoint.
 */
export function isOfficialModelRoute(
  route: { readonly id: string; readonly customEndpoint?: true | undefined },
): boolean {
  return route.customEndpoint !== true && (route.id === 'deepseek-official' || route.id === 'deepseek-account')
}

/** The localized badge labels one surface shows for the three source facts. */
export interface ModelSourceLabels {
  /** The route is outside DeepSeek's own service. */
  readonly external: string
  /** The model belongs to a family whose safety fence survives rewriting. */
  readonly fenced: string
  /** The model is not a DeepSeek model. */
  readonly other: string
}

/** One read-only source marker: the fact it states and the tone it wears. */
export interface ModelSourceBadge {
  readonly kind: 'external' | 'fenced' | 'other'
  readonly label: string
  readonly tone: TagTone
}


/**
 * Build the badges one model row shows, channel first.
 * @param kind - the model's classification from {@link modelSourceKind}.
 * @param external - whether the route is outside DeepSeek's own service.
 * @param labels - the surface's localized badge labels.
 * @returns the badges in display order; empty for a DeepSeek model on an
 * official route, which carries no source badge.
 */
export function modelSourceBadges(
  kind: ModelSourceKind,
  external: boolean,
  labels: ModelSourceLabels,
): readonly ModelSourceBadge[] {
  const badges: ModelSourceBadge[] = []
  if (external) badges.push({ kind: 'external', label: labels.external, tone: 'neutral' })
  if (kind === 'fenced') badges.push({ kind: 'fenced', label: labels.fenced, tone: 'danger' })
  else if (kind === 'other') badges.push({ kind: 'other', label: labels.other, tone: 'warning' })
  return badges
}
