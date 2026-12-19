/** Desktop system tray: the always-present way back to a hidden window and the explicit quit entry. */

import { Menu, nativeImage, Tray } from 'electron'
import type { DesktopLocale } from './locale.ts'
import type { DesktopSessionItem } from '@deepseek-ai/dsh-api-session-controller/types'

/** Main-process actions the tray triggers; both run the same paths as the window and application menu. */
export interface DesktopTrayOptions {
  /** Tray bitmap rendered by `scripts/render-tray-icon.ts`: a multi-size ICO on Windows or a PNG on Linux. */
  readonly iconPath: string
  readonly locale: () => DesktopLocale
  /** Show and focus the primary window. */
  readonly open: () => void
  /** Request quit through the same confirmation as every other quit entry. */
  readonly quit: () => void
  readonly openSession?: (sessionId: DesktopSessionItem['sessionId']) => void
  /** Open this fork's repository; undefined omits the entry. */
  readonly repository?: () => void
  /** Open the upstream DSHU repository; undefined omits the entry. */
  readonly upstreamRepository?: () => void
}

/** Tray icon present for the whole run, not only while the window is hidden. */
export class DesktopTray {
  private tray: Tray | undefined
  private sessions: readonly DesktopSessionItem[] = []

  /** @param options - Icon path, locale reader, and the open and quit actions. */
  constructor(private readonly options: DesktopTrayOptions) {
    const tray = new Tray(nativeImage.createFromPath(options.iconPath))
    this.tray = tray
    tray.on('click', () => { options.open() })
    this.relabel()
  }

  /** @param sessions - Latest validated running-conversation roster. */
  setSessions(sessions: readonly DesktopSessionItem[]): void { this.sessions = sessions; this.relabel() }

  /** Rebuild the tooltip and context menu in the current locale. */
  relabel(): void {
    const tray = this.tray
    if (tray === undefined) return
    const { messages } = this.options.locale()
    tray.setToolTip(messages.aboutProduct)
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: messages.openApplication, click: () => { this.options.open() } },
      ...(this.options.openSession === undefined ? [] : [{
        label: messages.runningConversations, enabled: this.sessions.length > 0,
        submenu: this.sessions.map(item => ({ label: (item.title || messages.untitledConversation).replace(/&/gu, '&&').replace(/[\r\n\t]/gu, ' '),
          click: () => { this.options.openSession?.(item.sessionId) } })),
      }]),
      ...(this.options.repository === undefined ? [] : [{ label: messages.aboutRepository, click: this.options.repository }]),
      ...(this.options.upstreamRepository === undefined
        ? [] : [{ label: messages.aboutUpstreamRepository, click: this.options.upstreamRepository }]),
      { type: 'separator' },
      { label: messages.quitApplication, click: () => { this.options.quit() } },
    ]))
  }

  /** Remove the icon; called once the quit is confirmed so no dead icon outlives the process. */
  dispose(): void {
    const tray = this.tray
    this.tray = undefined
    tray?.destroy()
  }
}
