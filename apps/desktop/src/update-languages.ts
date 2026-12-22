/** Independent language preference for the sandboxed update window. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { en, zh, ja, es, fr, de, ru, pt, type DesktopMessages } from './locale.ts'

interface Language {
  name: string
  label: string
  follow: string
  limited: string
  messages: DesktopMessages
}

/** Native labels remain readable when another language is selected. */
export const updateLanguages: Readonly<Record<string, Language>> = {
  'zh-CN': { name: '中文', label: '更新窗口语言', follow: '跟随应用', limited: '更新服务暂时限制请求，下次可检查时间', messages: zh },
  en: { name: 'English', label: 'Update window language', follow: 'Follow app', limited: 'Update requests are limited. Retry after', messages: en },
  ja: { name: '日本語', label: '更新画面の言語', follow: 'アプリに合わせる', limited: '更新確認が制限されています。再試行できる時刻', messages: ja },
  es: { name: 'Español', label: 'Idioma de las actualizaciones', follow: 'Usar el de la aplicación', limited: 'Solicitudes limitadas. Reintentar a partir de', messages: es },
  fr: { name: 'Français', label: 'Langue des mises à jour', follow: 'Langue de l’application', limited: 'Requêtes limitées. Réessayez après', messages: fr },
  de: { name: 'Deutsch', label: 'Sprache für Updates', follow: 'Wie App', limited: 'Anfragen begrenzt. Erneut versuchen ab', messages: de },
  ru: { name: 'Русский', label: 'Язык окна обновлений', follow: 'Как в приложении', limited: 'Число запросов ограничено. Повторите после', messages: ru },
  pt: { name: 'Português', label: 'Idioma das atualizações', follow: 'Usar o da aplicação', limited: 'Pedidos limitados. Tente novamente após', messages: pt },
}

/** Local storage is independent of the application language and the download route. */
export class UpdateLanguage {
  private selected = ''

  /** @param userData - Electron profile, omitted by in-memory test windows. */
  constructor(private readonly userData?: string) {
    if (!userData) return
    try {
      const choice = readFileSync(join(userData, 'desktop', 'update-language'), 'utf8').trim()
      if (Object.hasOwn(updateLanguages, choice)) this.selected = choice
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('update language: using application language', error)
    }
  }

  /** Explicit selection, or empty to follow the active application language. */
  get value(): string { return this.selected }

  /**
   * Persist an explicit language or restore automatic selection.
   * @param value - Untrusted renderer preference.
   * @returns Whether the choice was accepted.
   */
  set(value: unknown): boolean {
    if (typeof value !== 'string' || (value !== '' && !Object.hasOwn(updateLanguages, value))) return false
    if (this.userData) {
      const directory = join(this.userData, 'desktop')
      mkdirSync(directory, { recursive: true, mode: 0o700 })
      writeFileSync(join(directory, 'update-language'), value + '\n', { mode: 0o600 })
    }
    this.selected = value
    return true
  }
}
