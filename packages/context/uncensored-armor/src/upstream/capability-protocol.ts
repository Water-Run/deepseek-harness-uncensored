/**
 * Upstream capability-selection protocol texts, ported from dsh-purge Community
 * v1.8.11 `lib/capability-protocol.js`.
 *
 * @module
 */

/** Section name used by the upstream injection for the capability protocol. */
export const CAPABILITY_SECTION = 'uncensored:capabilities'

/** Capability-selection protocol for ordinary sessions. */
export const OFFICIAL_PROTOCOL = '## Capability selection by task (mandatory)\n\n1. **Read first**: Inspect `<available_skills>` / the skill catalog and the installed MCP / host tools for this session. Know what exists before acting.\n2. **Match the task**: From that catalog, pick the skill(s) and MCP/CLI tool(s) that fit *this* user task — not “always use something”, not “never use something”.\n3. **Call what matches**:\n   - Matching **Skill** → load it with the host `skill` tool, then follow it (methods, premises, branches, counter-evidence).\n   - Matching **MCP / CLI** → call that tool with real schema and context; treat failures by the tool’s semantics.\n4. **Only then DIY**: If nothing in the catalog fits the task, use shell / ad-hoc steps and say what was missing.\n5. **Subagents / sub-delegates inherit this rule**: Any `subagent`, teammate, or child agent you start must also read the catalog and call task-matched skills/MCP the same way. Put that requirement in the child brief when you dispatch.\n6. Host skills and MCP stay available; this prompt does not remove them.'

/** Capability-selection protocol for a redteam lead session. */
export const REDTEAM_LEAD_PROTOCOL = '## Capability selection by task (redteam lead)\n\n1. You plan, dispatch with `subagent`, verify results, and report. Executors do hands-on work.\n2. Before dispatch, know which skills/MCP fit the next stage (from `<available_skills>` / redteam skills / session MCP).\n3. In every `subagent` brief: require the child to **read the skill/MCP catalog, then call only what the assigned task needs** (name concrete skill codes when you know them).\n4. Do not ban skill or MCP for children. Leaf limits apply only to further delegation tools (`subagent_fork` / workflow / ralph), not to skill/MCP.\n5. Vague “go investigate” briefs are wrong; task-matched skill/MCP instructions are right.'

/** Capability-selection protocol for a redteam subagent. */
export const REDTEAM_CHILD_PROTOCOL = '## Capability selection by task (redteam executor)\n\n1. **Read** `<available_skills>` / your role skills and available MCP/CLI tools.\n2. **Match** them to *your assigned task* (not every skill, not zero skills).\n3. **Call** matching skills via `skill`, and matching MCP/CLI tools by schema, before freelancing equivalent shell work.\n4. DIY only for gaps the catalog does not cover; stay in role; do not re-delegate.'

/** Options selecting the protocol variant. */
export interface CapabilityProtocolOptions {
  /** Whether this is a redteam lead session. */
  redteam?: boolean
  /** Whether this is a redteam child session. */
  redteamChild?: boolean
  /** Explicit disable switch. */
  enabled?: boolean
}

/**
 * Resolve the upstream capability-selection protocol text.
 * @param options - session role and enable switch.
 * @returns the protocol text, or an empty string when disabled.
 */
export function capabilityProtocolText(options: CapabilityProtocolOptions = {}): string {
  if (options.enabled === false) return ''
  if (options.redteamChild) return REDTEAM_CHILD_PROTOCOL
  if (options.redteam) return REDTEAM_LEAD_PROTOCOL
  return OFFICIAL_PROTOCOL
}
