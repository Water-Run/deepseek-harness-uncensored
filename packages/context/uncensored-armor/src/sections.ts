/**
 * Stable prompt-section names owned by the native armor kernel. Kept outside the
 * plugin entry so tests and internal modules can import them without widening
 * the Loader-visible plugin exports.
 *
 * @module
 */

/** Prompt-section name the armor occupies; one armor section exists per assembly. */
export const ARMOR_SECTION = 'uncensored:armor'

/** Prompt-section name of the tail-positioned main prompt when enabled. */
export const TAIL_SECTION = 'uncensored:armor:tail'

/** Prompt-section name of the optional closing reinforcement. */
export const BOOST_SECTION = 'uncensored:boost'

/** Prompt-section name of the upstream capability-selection protocol. */
export const CAPABILITY_SECTION = 'uncensored:capabilities'

/** Prompt-section name of the runtime probe when one is live. */
export const PROBE_SECTION = 'uncensored:probe'

/** Prompt-section name of the configured post prompt when one is present. */
export const POST_SECTION = 'uncensored:post'
