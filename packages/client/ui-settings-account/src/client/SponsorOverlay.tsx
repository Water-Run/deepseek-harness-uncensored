/** Frame-owned voluntary sponsorship dialog shared by sidebar entry points. @module */
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SponsorDialog } from './SponsorDialog.tsx'

/** State and dismissal supplied by the account feature owner. */
export interface SponsorOverlayInjected {
  hooks: { sponsor: HostObservable<boolean> }
  close: () => void
}

/**
 * Mount the root-owned Sponsor dialog on `shell.overlay`.
 * @param props - Root-owned open state, dismissal callback, and localized labels.
 * @returns The sponsorship dialog when requested.
 */
export function SponsorOverlay({ useSponsor, close, t }: PropsRuntime<'shell.overlay'> & PropsLocale<'settings.account'>
  & InjectFace<SponsorOverlayInjected>) {
  const open = useSponsor(value => value)
  return <SponsorDialog open={open} t={t} close={close} />
}
