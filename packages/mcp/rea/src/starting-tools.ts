/** REA tools the reverse preset enables in its first call, so analysis does not start with hand-read bytes. */

/**
 * Upstream tool names that cover the first move of any sample analysis: open the artifact, identify it, then read
 * strings, procedures and cross references.
 *
 * The reverse preset's persona requires one `rea_tools` call that enables this set, and the tool description prints
 * it so the model never needs a discovery round trip first. `tests/starting-tools.spec.ts` keeps the description and
 * this list together; `tests/rea.e2e.ts` enables the set against a live REA process, which fails on an unknown name.
 */
export const REA_STARTING_TOOLS = [
  'open_binary',
  'binary_overview',
  'inspect_artifact',
  'inspect_binary_layout',
  'list_strings',
  'search_strings',
  'procedure_pseudo_code',
  'xrefs',
  'search_procedures',
  'trace_feature',
] as const

/** Model-facing description of `rea_tools`, in the order the first call must enable the starting set. */
export const REA_TOOLS_DESCRIPTION = `Run REA analysis on this conversation's sample. One call with names enables those tools for the rest of the conversation, and they are then callable directly. Start with ${REA_STARTING_TOOLS.join(', ')} and open the sample first; add names from the catalog with query when the question needs more. A missing engine fails the call that needs it, not this one. reset closes this conversation's REA process and discards the open sample. Record verified findings in the reverse case ledger.`
