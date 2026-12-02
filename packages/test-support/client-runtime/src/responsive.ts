/**
 * Fixed browser Hooks for hand-built component props and the Slot test renderer.
 * @module @deepseek-ai/dsh-client-test-runtime/src/responsive
 */
import { Service, type Context } from '@deepseek-ai/cordis'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-responsive/client'

/** The responsive Hooks every Slot component receives. */
export type ResponsiveStandardProps = Pick<GlobalStandardProps, 'useMediaQuery' | 'useMobile'>

/** Fixed answers of {@link responsiveHooks}. */
export interface ResponsiveHookOptions {
  /** The `useMobile` answer; false when omitted. */
  readonly mobile?: boolean
  /** The `useMediaQuery` answer for each query; no query matches when omitted. */
  readonly matches?: (query: string) => boolean
}

/**
 * Supply responsive Hooks without subscribing to browser events.
 * @param options - media-query and device answers for this fixture.
 * @returns the responsive standard props, for component tests.
 */
export function responsiveHooks(options: ResponsiveHookOptions = {}): ResponsiveStandardProps {
  const { mobile = false, matches = () => false } = options
  return { useMediaQuery: matches, useMobile: () => mobile }
}

/**
 * Publishes the media-query and device props for the lifetime of the `uiResponsive` stand-in service.
 */
export class StaticUiResponsive extends Service {
  /** Root standard props are published through the Slot registry. */
  static inject = ['slots']

  /**
   * @param ctx - Context the service is provided on.
   * @param options - fixed answers passed to {@link responsiveHooks}.
   */
  constructor(ctx: Context, options: ResponsiveHookOptions = {}) {
    super(ctx, 'uiResponsive')
    const { useMediaQuery, useMobile } = responsiveHooks(options)
    ctx.slots.provideRoot({ props: { useMediaQuery, useMobile } })
  }
}
