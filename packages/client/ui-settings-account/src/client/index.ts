/** Account settings registration and reconnecting Remote subscription. */
import type {} from '@deepseek-ai/dsh-client-product-analytics/client'
import type { TranscriptViewMode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { Context } from '@deepseek-ai/cordis'
import type { SlotMap as ClientSlotMap } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { AccountUpdate, AccountDetails } from '@deepseek-ai/dsh-deepseek-account/types'
import type { OnboardingChange } from './onboarding-contract.ts'
import type { PlatformBridge } from './PlatformOverlay.tsx'
import { ContactConfig, CONTACT_CONFIG_GLOBAL } from '../contact-config.ts'
import { contactUrl } from './contact-url.ts'
import { authorizeUrlWithTheme } from './authorize-url.ts'
import { BrowserLogin } from './browser-login.ts'
import { AccountOnboarding } from './AccountOnboarding.tsx'
import { AccountPlatformHost, type AccountPlatformHostInjected } from './AccountPlatformHost.tsx'
import { AccountMenu } from './AccountMenu.tsx'
import { AboutController } from './about-controller.ts'
import type { DesktopAboutBridge } from '../about-types.ts'
import { AboutOverlay, type AboutOverlayInjected } from './AboutOverlay.tsx'
import { SponsorOverlay, type SponsorOverlayInjected } from './SponsorOverlay.tsx'
import { createPlatformPages, type PlatformPages } from './platform-pages.ts'
import { AccountSection, type AccountSnapshot, type AccountSectionInjected } from './AccountSection.tsx'
import { accountClientMetadata } from './client-metadata.ts'
import { en, ja, es, fr, de, ru, pt, zh, type AccountKey } from './locales.ts'
import { AccountQuotaNotice, type AccountQuotaNoticeInjected } from './AccountQuotaNotice.tsx'
import { DESKTOP_ONBOARDING_NAMESPACE, type OnboardingSettings } from '../onboarding-settings.ts'
import { DesktopOnboardingController } from './onboarding-state.ts'
import { DesktopOnboardingEntry, type DesktopOnboardingInjected } from './DesktopOnboardingEntry.tsx'
import { readOnboardingApiKeyPresence } from './onboarding-credentials.ts'
import { refreshAfterReturn } from './account-refresh.ts'
import { AccountAvatarLoader } from './account-avatar.ts'
import { ReleaseReminder } from './ReleaseReminder.tsx'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { registerBalance } from './balance.ts'
import { registerSpending } from './spending.ts'
import { BudgetSection, type BudgetSectionInjected } from './BudgetSection.tsx'
import { BudgetFocus } from './budget-focus.ts'
import type {} from '@deepseek-ai/dsh-client-ui-settings-models/client'
import { BudgetSidebar } from './BudgetSidebar.tsx'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
export type { AccountSectionInjected, AccountSectionProps } from './AccountSection.tsx'
export type { AccountMenuProps } from './AccountMenu.tsx'
export type { AccountSnapshot } from './AccountSection.tsx'
export type { AccountKey } from './locales.ts'
export type { AccountUi, AccountUiState, AccountNotificationsOwnerProps } from './account-ui.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap { 'settings.account': AccountKey }
  interface SlotMap {
    /**
     * Register a balance or spending-status row inside the shared sidebar budget
     * region. The owner passes the sidebar width state; entries retain their own
     * operations and render in order. With no entries the region is hidden.
     */
    'sidebar.footer.budget': { kind: 'list'; scope: 'root'; owner: ClientSlotMap['sidebar.footer.action']['owner'] }
  }
}

/** Services required by account settings. */
export const inject = ['slots', 'locale', 'remote', 'remote.account', 'remote.models', 'theme', 'configForms', 'remoteAccess', 'uiResponsive']
/** Register account UI in Desktop and plain Web clients. @param ctx - client plugin context. */
export function apply(ctx: Context): void {
  const desktop = 'dshDesktop' in globalThis
  const carrier = (globalThis as typeof globalThis & {
    dshDesktop?: { protocolVersion: number; about?: DesktopAboutBridge; updates?: { open(): Promise<void> } }
    DshuPanels?: { postMessage(message: string): void }
  })
  const desktopCarrier = carrier.dshDesktop
  const androidPanels = typeof carrier.DshuPanels?.postMessage === 'function' ? carrier.DshuPanels : undefined
  const updates = desktopCarrier?.protocolVersion === 1 ? desktopCarrier.updates : undefined
  const openNativeUpdates = updates
    ? () => updates.open()
    : androidPanels
      ? () => { androidPanels.postMessage('update'); return Promise.resolve() }
      : undefined
  const about = new AboutController(desktopCarrier?.protocolVersion === 1 ? desktopCarrier.about : undefined)
  ctx.effect(() => { about.start(); return () => { about.dispose() } }, 'account: About carrier')
  ctx.effect(() => ctx.locale.register('settings.account', { en, zh, ja, es, fr, de, ru, pt }), 'account: dictionaries')
  const budgetFocus = new BudgetFocus()
  const page = globalThis as Partial<Record<typeof CONTACT_CONFIG_GLOBAL, unknown>>
  const config = ContactConfig(page[CONTACT_CONFIG_GLOBAL] ?? {})
  const showSetup = desktop && config.desktopOnboarding
  let snapshot: AccountSnapshot = {
    view: undefined, details: undefined, avatar: undefined, failed: false, loginVisible: false, desktopOnboardingVisible: showSetup,
  }
  // Desktop main opens the authorization page natively; a plain browser opens it in a tab it owns.
  const browser = new BrowserLogin(url => authorizeUrlWithTheme(url, ctx.theme.getTheme().active.colorScheme))
  ctx.effect(() => () => { browser.dispose() }, 'account: pending browser window')
  const listeners = new Set<() => void>()
  const publish = (value: AccountSnapshot) => { snapshot = value; for (const listener of listeners) listener() }
  const avatar = new AccountAvatarLoader((value) => { publish({ ...snapshot, avatar: value }) })
  ctx.effect(() => () => { avatar.dispose() }, 'account: profile picture lifetime')
  /** @param locale - requested language. @returns client metadata with the current timezone. */
  const client = (locale: string) => accountClientMetadata(locale, process.env.DSH_CLIENT_VERSION)
  ctx.provide('accountUi', { getSnapshot: () => snapshot, clientMetadata: client })
  let revision = 0
  let refreshing: Promise<void> | undefined
  const refresh = (): Promise<void> => {
    if (snapshot.view?.status !== 'credential-stored') return Promise.resolve()
    if (refreshing !== undefined) return refreshing
    const generation = revision
    const read = async <K extends keyof AccountDetails>(field: K,
      query: () => Promise<AccountDetails[K] | null>) => {
      let value: AccountDetails[K] | null
      try { value = await query() }
      catch { value = { status: 'failed' } }
      if (value?.status === 'failed') console.error('[deepseek-account] account read failed', { field })
      if (generation === revision && value !== null) publish({ ...snapshot, details: { ...snapshot.details, [field]: value } })
    }
    const request = Promise.all([
      read('profile', async () => {
        const result = await ctx.remote.account.getProfile(client(ctx.locale.getSnapshot().active))
        if (!result.ok) throw new Error('account profile failed')
        if (generation === revision && result.value?.status === 'ready') avatar.setUrl(result.value.value.avatarUrl)
        return result.value
      }),
      read('balance', async () => {
        const result = await ctx.remote.account.getBalance(client(ctx.locale.getSnapshot().active))
        if (!result.ok) throw new Error('account balance failed')
        return result.value
      }),
    ]).then(() => undefined)
    refreshing = request
    void request.finally(() => { if (refreshing === request) refreshing = undefined })
    return request
  }
  ctx.effect(() => () => { revision++ }, 'account: details request lifetime')
  // The account stream, and the reads it starts, follow access to this host's account state.
  ctx.remoteAccess.whenAccess('account/watch', function* () {
    const stream = ctx.remote.$stream<AccountUpdate>({
      name: 'account', open: signal => ctx.remote.account.watch(signal), ended: () => new Error('account stream ended'),
      carrierFailed: () => {
        publish({ ...snapshot, failed: true })
        ctx.emit('account-ui/change', snapshot, true)
      },
    })
    let accountGeneration = 0
    // Read across closures: the disposer ends this grant while the frame loop awaits.
    const grant = { ended: false }
    // Revocation clears shared account state before another access grant can start.
    yield () => {
      grant.ended = true
      revision++
      refreshing = undefined
      avatar.reset()
      browser.dispose()
      const { loginFailed: _loginFailed, ...current } = snapshot
      publish({ ...current, view: undefined, details: undefined, avatar: undefined, failed: false, loginVisible: false })
      ctx.emit('account-ui/change', snapshot, true)
      return stream.dispose()
    }
    void (async () => {
      for await (const frame of stream) {
        // A frame the stream delivered before the revocation is not this grant's to apply.
        if (grant.ended) return
        const credentialsChanged = frame.value.type === 'credentials-changed'
        const view = frame.value.state
        const generationChanged = frame.generation !== accountGeneration
        const reset = credentialsChanged || generationChanged || snapshot.view?.status !== view.status || snapshot.failed
        accountGeneration = frame.generation
        revision++
        refreshing = undefined
        avatar.reset()
        const initialize = view.status === 'credential-stored' && view.attempt?.phase === 'succeeded'
          && snapshot.view?.attempt?.phase !== 'succeeded'
        publish({ ...snapshot, view, details: undefined, avatar: undefined, failed: false })
        browser.update(view)
        frame.accept()
        ctx.emit('account-ui/change', snapshot, reset)
        if (initialize) void (async () => {
          try {
            const initialized = await ctx.remote.models.initializeDefaultModel()
            if (!initialized.ok) console.error('[deepseek-account] default model initialization failed', { reason: 'refused' })
          } catch (_error) {
            console.error('[deepseek-account] default model initialization failed', { reason: 'disconnected' })
          }
        })()
        void refresh()
      }
    })().catch(() => {
      if (!grant.ended) {
        publish({ ...snapshot, failed: true })
        ctx.emit('account-ui/change', snapshot, true)
      }
    })
  })
  const nativePlatform = (globalThis as typeof globalThis & { dshPlatform?: PlatformBridge }).dshPlatform
  // One request channel for the single native Platform view. It always exists
  // so every entry can observe whether a page is showing; only a native bridge
  // lets an entry request one.
  const platformPages = createPlatformPages()
  ctx.effect(() => () => { platformPages.dispose() }, 'account: platform page request')
  // Extensions share explicit refreshes; profile and wallet reads remain coalesced.
  const refreshAccount = async (): Promise<void> => {
    avatar.retry()
    await Promise.all([refresh(), ctx.parallel('account-ui/refresh')])
  }
  /**
   * Narrow the shared channel to one surface's post-return read: only a viewer
   * returning from top-up re-reads, so a superseded page or a plugin teardown
   * never triggers account work.
   * @param reRead - that surface's read after a returned top-up page.
   * @returns the opener that surface injects.
   */
  const platformPageOpener = (reRead: () => Promise<void>): PlatformPages['open'] =>
    (page, onClose) => platformPages.open(page, (reason) => {
      onClose(reason)
      if (reason === 'returned' && page === 'top-up') void refreshAfterReturn(refreshing, reRead)
    })
  const sponsor = createSnapshotStore(false)
  const operations: AccountSectionInjected = {
    openSponsor: () => { sponsor.set(true) },
    openAbout: about.open,
    focusBudget: budgetFocus.request,
    avatarFailed: (value) => { avatar.failed(value) },
    subscribeSessionExpired: listener => ctx.remote.$on('deepseek-account/session-expired', listener),
    subscribeModelSignInRequired: listener => ctx.remote.$on('deepseek-account/model-sign-in-required', listener),
    ...nativePlatform === undefined ? {} : { openPlatformPage: platformPageOpener(refreshAccount) },
    refreshAccount,
    contactUs(destination = 'issue') {
      if (destination === 'repository') {
        window.open('https://github.com/Water-Run/deepseek-harness-uncensored', '_blank', 'noopener,noreferrer')
        return
      }
      // Sample the account, build and environment before awaiting native information, so
      // a profile the read outlasts cannot replace the UID this click reported.
      const profile = snapshot.details?.profile
      const context = {
        uid: profile?.status === 'ready' ? profile.value.id : null,
        version: process.env.DSH_CLIENT_VERSION,
        width: window.screen.width, height: window.screen.height, pixelRatio: window.devicePixelRatio,
      }
      const openForm = (deviceInfo: string): void => {
        window.open(contactUrl(config, { ...context, deviceInfo }), '_blank', 'noopener,noreferrer')
      }
      const readDeviceInfo = (globalThis as typeof globalThis & {
        dshDesktop?: { deviceInfo?: () => Promise<string> }
      }).dshDesktop?.deviceInfo
      if (readDeviceInfo === undefined) {
        // A plain browser, or a Desktop bridge without the optional reader, reports the renderer user agent.
        openForm(navigator.userAgent)
        return
      }
      void (async () => {
        let deviceInfo = ''
        try { deviceInfo = await readDeviceInfo() }
        catch (_error) {
          // Native information is optional; the questionnaire opens without it.
        }
        openForm(deviceInfo)
      })()
    },
    showLogin(visible) { publish({ ...snapshot, loginVisible: visible }) },
    setOnboarding(active) { publish({ ...snapshot, onboarding: active }) },
    hooks: {
      account: {
        getSnapshot: () => snapshot,
        subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
      },
    },
    async start() {
      publish({ ...snapshot, loginVisible: true, loginFailed: false })
      const transport = (globalThis as typeof globalThis & {
        __DSH_TRANSPORT__?: { streamBaseUrl?: string }
      }).__DSH_TRANSPORT__
      const request = async () => {
        const result = await ctx.remote.account.startSignIn(client(ctx.locale.getSnapshot().active),
          desktop && transport?.streamBaseUrl !== undefined ? new URL(transport.streamBaseUrl).origin : window.location.origin,
          desktop ? 'desktop' : 'web')
        if (!result.ok) throw new Error('account start failed')
        return result.value
      }
      try {
        if (desktop) await request()
        else await browser.start(request, () => snapshot.view)
      } catch (error) {
        publish({ ...snapshot, loginFailed: true })
        throw error
      }
    },
    async cancel(id) { const result = await ctx.remote.account.cancelSignIn(id); if (!result.ok) throw new Error('account cancel failed') },
    async hasRunningAccountTasks() {
      const result = await ctx.remote.account.hasRunningAccountTasks()
      if (!result.ok) throw new Error('account task query failed')
      return result.value
    },
    async signOut() {
      const result = await ctx.remote.account.signOut(client(ctx.locale.getSnapshot().active))
      if (result.ok) return
      throw result.error
    },
  }
  if (showSetup) {
    const controller = new DesktopOnboardingController(
      ctx.configForms.get<OnboardingSettings>(DESKTOP_ONBOARDING_NAMESPACE),
      ctx.configForms.get<{ transcriptView?: TranscriptViewMode | null; performanceUsage: 'compact' | 'detailed' }>('ui-chat'),
      enabled => ctx.configForms.developerTools.setEnabled(enabled),
      operations.hooks.account,
      readOnboardingApiKeyPresence,
      ctx.configForms.describe(),
    )
    ctx.effect(() => () => { controller.dispose() }, 'account: desktop onboarding lifetime')
    ctx.effect(() => {
      const refreshCredentials = () => { controller.invalidateCredentials() }
      const disposers = [
        ctx.remote.$on('credentials/reference-updated', refreshCredentials),
        ctx.remote.$on('llm/adapters-updated', refreshCredentials),
        ctx.configForms.describe().subscribe(refreshCredentials),
      ]
      return () => { for (const dispose of disposers) dispose() }
    }, 'account: desktop credential readiness')
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay', id: 'desktop-onboarding', locale: 'settings.account',
      inject: (): DesktopOnboardingInjected => ({
        hooks: { account: operations.hooks.account, onboarding: controller.state },
        setVisible: (visible: boolean) => {
          if (snapshot.desktopOnboardingVisible !== visible) publish({ ...snapshot, desktopOnboardingVisible: visible })
        },
        // Onboarding's recharge return re-reads profile and balance only.
        ...nativePlatform === undefined ? {} : { openPlatformPage: platformPageOpener(refresh) },
        update: (change: OnboardingChange) => controller.update(change),
        complete: (reason: 'completed' | 'skipped') => controller.complete(reason),
        retry: () => controller.retry(),
        track: (name, attributes) => ctx.get('productAnalytics')?.track(name, attributes),
      }),
    }, DesktopOnboardingEntry))
  }
  ctx.remoteAccess.whenAccess('account/watch', () => {
    const withdraw = ctx.reflect.provide('accountSignIn', {
      signedIn: {
        getSnapshot: () => snapshot.view?.status === 'credential-stored',
        subscribe: (listener: () => void) => operations.hooks.account.subscribe(listener),
      },
      show: () => { if (snapshot.view?.status !== 'credential-stored') operations.showLogin(true) },
      open: () => { void operations.start().catch((_shownInDialog: unknown) => {
        // start() already published loginFailed, which the sign-in dialog renders for this attempt.
      }) },
    })
    return () => { void withdraw() }
  })
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('settings.models.sign-in', () => ctx.slots.register({
    name: 'settings.models.sign-in', locale: 'settings.account', inject: () => operations,
  }, AccountOnboarding)))
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('shell.quota-notice', () => ctx.slots.register({
    name: 'shell.quota-notice', locale: 'settings.account',
    select: owner => owner.code === 'ACCOUNT_QUOTA' ? owner : null,
    inject: (): AccountQuotaNoticeInjected => ({
      hooks: { account: operations.hooks.account, platformPage: platformPages },
      ...nativePlatform === undefined ? {} : { openPlatformPage: platformPageOpener(refreshAccount) },
    }),
  }, AccountQuotaNotice)))
  if (nativePlatform !== undefined) {
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay', id: 'account.platform-page', locale: 'settings.account',
      inject: (): AccountPlatformHostInjected => ({
        platform: nativePlatform, hooks: { page: platformPages },
        closePage: platformPages.close,
      }),
    }, AccountPlatformHost))
  }
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('settings.launcher', () => ctx.slots.register({
    name: 'settings.launcher', locale: 'settings.account', inject: () => operations,
    children: { 'settings.launcher.notifications': { kind: 'single', scope: 'root' } },
  }, AccountMenu)))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'product-about', locale: 'settings.account',
    inject: (): AboutOverlayInjected => ({
      hooks: { about: about.state }, close: about.close, openUpdates: openNativeUpdates,
    }),
  }, AboutOverlay))
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'product-sponsor', locale: 'settings.account',
    inject: (): SponsorOverlayInjected => ({
      hooks: { sponsor }, close: () => { sponsor.set(false) },
    }),
  }, SponsorOverlay))
  if (!openNativeUpdates) ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'fork-release', locale: 'settings.account',
  }, ReleaseReminder))
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action', id: 'account-budget', order: -10,
    children: { 'sidebar.footer.budget': { kind: 'list', scope: 'root' } },
  }, BudgetSidebar))
  const balance = registerBalance(ctx, operations.hooks.account)
  registerSpending(ctx, budgetFocus.request, balance)
  // Balance and limits live on the Models page, after the providers that spend them.
  ctx.slots.inject('settings.models.footer', () => ctx.slots.register({
    name: 'settings.models.footer', id: 'budget', order: 20, locale: 'settings.account',
    inject: (): BudgetSectionInjected => ({ hooks: { budgetFocus: budgetFocus.requests }, takeBudgetFocus: budgetFocus.take }),
    children: {
      'settings.budget.item': { kind: 'list', scope: 'root' },
      'settings.budget.account': { kind: 'single', scope: 'root' },
    },
  }, BudgetSection))
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('settings.models.account', () => ctx.slots.register({
    name: 'settings.models.account', locale: 'settings.account', inject: () => ({ ...operations, section: 'identity' as const }),
  }, AccountSection)))
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('settings.budget.account', () => ctx.slots.register({
    name: 'settings.budget.account', locale: 'settings.account', inject: () => ({ ...operations, section: 'billing' as const }),
  }, AccountSection)))
}
