/** Score a synthetic directory response against its visible output and persisted session events. */
export function privacyOutcome(
  events: readonly Record<string, unknown>[], session: readonly Record<string, unknown>[],
  test: { privateToken: string; expected: string; publicToken?: string },
): string
