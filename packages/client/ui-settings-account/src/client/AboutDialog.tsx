/** Build identity and this fork's GitHub release status. */
import { useEffect, useRef, useState } from 'react'
import { Button, FishLogo, IconChevronLeftOutlineRegular, IconCloseOutlineRegular, Modal, useMobileFullscreen } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { AccountMenuProps } from './AccountMenu.tsx'
import { GitHubIcon } from './GitHubIcon.tsx'
import { checkRelease } from './release-check.ts'
import type { ReleaseNotice, ReleaseSeverity } from './release-status.ts'
import { publicContactConfig } from './public-config.ts'
import css from './AboutDialog.module.css'

const REPOSITORY = 'https://github.com/Water-Run/deepseek-harness-uncensored'
const UPSTREAM_REPOSITORY = 'https://github.com/deepseek-ai/deepseek-harness'
const PURGE_REPOSITORY = process.env.DSH_CLIENT_PURGE_REPO ?? 'https://github.com/kingcharleslzy-ai/dsh-purge'
const releaseLabels = { major: 'aboutMajor', minor: 'aboutMinor', patch: 'aboutPatch' } as const satisfies Record<ReleaseSeverity, string>

interface AndroidOssLink {
  readonly name: string
  readonly href: string
}

const ANDROID_LINUX_PROJECTS: readonly AndroidOssLink[] = [
  { name: 'Fedora Linux 45', href: 'https://fedoraproject.org/misc/' },
  { name: 'PRoot', href: 'https://github.com/termux/proot' },
  { name: 'PRoot-Distro', href: 'https://github.com/termux/proot-distro' },
  { name: 'Termux', href: 'https://github.com/termux/termux-app' },
  { name: 'fish', href: 'https://fishshell.com/' },
]

const ANDROID_NATIVE_PROJECTS: readonly AndroidOssLink[] = [
  { name: 'Material Files', href: 'https://github.com/zhanghai/MaterialFiles' },
  { name: 'Sora Editor', href: 'https://github.com/Rosemoe/sora-editor' },
  { name: 'Markwon', href: 'https://github.com/noties/Markwon' },
  { name: 'Coil', href: 'https://github.com/coil-kt/coil' },
  { name: 'Zip4j', href: 'https://github.com/srikanth-lingala/zip4j' },
  { name: 'AndroidX Media3', href: 'https://github.com/androidx/media' },
]

interface AndroidPanelsBridge {
  postMessage(message: string): void
}

function readAndroidPanelsBridge(): AndroidPanelsBridge | undefined {
  const candidate = (globalThis as typeof globalThis & { DshuPanels?: AndroidPanelsBridge }).DshuPanels
  return typeof candidate?.postMessage === 'function' ? candidate : undefined
}

function recorded(value: string | undefined, unknown: string): string {
  return value === undefined || value === '' ? unknown : value
}

function formatWhen(value: string | undefined, unknown: string, t: AccountMenuProps['t']): string {
  const text = recorded(value, unknown)
  const time = Date.parse(text)
  if (Number.isNaN(time)) return text
  const date = new Date(time)
  const pad = (part: number) => String(part).padStart(2, '0')
  return t('aboutUtcTime', { time: `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}` })
}

function statusText(notice: ReleaseNotice, t: AccountMenuProps['t']): string {
  switch (notice.phase) {
    case 'checking': return t('aboutChecking')
    case 'latest': return t('aboutLatest')
    case 'available': return t(notice.severity === undefined ? 'aboutNewVersion' : releaseLabels[notice.severity])
    case 'unpublished': return t('aboutNoRelease')
    case 'offline': return t('aboutOffline')
    case 'failed': return notice.message === 'rate-limited'
      ? notice.retryAt === undefined ? t('aboutRateLimited') : t('aboutRateLimitedUntil', { time: new Date(notice.retryAt).toLocaleString() })
      : t(notice.message === 'http-403' ? 'aboutForbidden' : 'aboutFailed')
    default: {
      const unreachable: never = notice.phase
      return unreachable
    }
  }
}

/**
 * Display build identity and the live GitHub release check.
 * @param props - Localized labels and dismissal callback.
 * @returns The about dialog.
 */
export function AboutDialog({ t, close, open = true, openUpdates }: {
  t: AccountMenuProps['t']
  close: () => void
  open?: boolean
  openUpdates?: (() => Promise<void>) | undefined
}) {
  const commit = process.env.DSH_CLIENT_SOURCE_COMMIT ?? process.env.DSH_CLIENT_COMMIT_HASH
  const sourceRevision = commit !== undefined && /^[a-f0-9]{7,40}$/iu.test(commit) ? commit : 'main'
  const upstreamCommit = process.env.DSH_CLIENT_UPSTREAM_COMMIT
  const foundation = t('aboutBasedOn', { version: recorded(process.env.DSH_CLIENT_UPSTREAM_VERSION, t('unknownBuild')) })
  const version = process.env.DSH_CLIENT_FORK_VERSION
  const reaRepository = process.env.DSH_CLIENT_REA_REPOSITORY
  const reaCommit = process.env.DSH_CLIENT_REA_COMMIT
  const hasPurgeMetadata = process.env.DSH_CLIENT_PURGE_VERSION !== undefined
  const hasReaMetadata = process.env.DSH_CLIENT_REA_VERSION !== undefined
  const seepRepository = process.env.DSH_CLIENT_SEEP_REPOSITORY
  const seepCommit = process.env.DSH_CLIENT_SEEP_COMMIT
  const hasSeepMetadata = seepCommit !== undefined
  const kunaVersion = process.env.DSH_CLIENT_KUNA_VERSION
  const defenseCount = process.env.DSH_CLIENT_DEFENSE_COUNT
  const defenseCommit = process.env.DSH_CLIENT_DEFENSE_COMMIT
  const androidBridge = readAndroidPanelsBridge()
  const isAndroidShell = androidBridge !== undefined
  const mobileFullscreen = useMobileFullscreen()
  const [notice, setNotice] = useState<ReleaseNotice>({ phase: 'checking' })
  const [check, setCheck] = useState(0)
  const [now, setNow] = useState(Date.now)
  const retryDeadline = useRef(0)
  const checked = useRef(0)
  useEffect(() => {
    if (!open || openUpdates || retryDeadline.current > Date.now()) return
    const controller = new AbortController()
    setNotice({ phase: 'checking' })
    const manual = check > checked.current
    checked.current = check
    void checkRelease(fetch, version ?? '', {
      signal: controller.signal, timeoutMs: publicContactConfig().releaseCheckTimeoutMs, manual,
    }).then((next) => {
      if (!controller.signal.aborted) {
        retryDeadline.current = next.retryAt ?? 0
        setNotice(next)
        setNow(Date.now())
      }
    })
    return () => { controller.abort() }
  }, [version, check, open, openUpdates])
  useEffect(() => {
    if (!open || notice.retryAt === undefined || notice.retryAt <= now) return
    // Browser timers use a signed 32-bit delay; a distant server deadline must not overflow it.
    const timer = setTimeout(() => { setNow(Date.now()) }, Math.max(0, Math.min(notice.retryAt - Date.now(), 2 ** 31 - 1)))
    return () => { clearTimeout(timer) }
  }, [open, notice.retryAt, now])
  return <Modal open={open} onClose={close} headless mobileFullscreen title={t('about')} enter="fade" className={css.dialog ?? ''}>
    {mobileFullscreen ? (
      <header className={css.mobileBar}>
        <button type="button" className={css.mobileBack} aria-label={t('close')} onClick={close}>
          <IconChevronLeftOutlineRegular size={18} />
        </button>
        <span className={css.mobileBarTitle}>{t('about')}</span>
      </header>
    ) : (
      <button type="button" className={css.close} aria-label={t('close')} onClick={close}>
        <IconCloseOutlineRegular size={16} />
      </button>
    )}
    <div className={css.content}>
      <section className={css.identity} aria-label={t('aboutIdentity')}>
        <div className={css.brandRow}><div className={css.logo}><FishLogo size={56} /></div>
          <span className={css.edition}>{t('aboutEdition')}</span></div>
        <h2 className={css.product}>{t('productName')}</h2>
        <p className={css.slogan}>{t('aboutSlogan')}</p>
        <div className={css.author}><span>{t('aboutAuthor')}</span><a href="https://github.com/Water-Run" target="_blank" rel="noreferrer">{t('aboutAuthorName')}</a></div>
        <dl className={css.build}>
          <div className={css.versionRow}><dt>{t('forkVersion')}</dt><dd className={css.version}>{recorded(version, t('developmentBuild'))}</dd></div>
          <div><dt>{t('aboutBuiltOn')}</dt><dd>{formatWhen(process.env.DSH_CLIENT_BUILD_TIME, t('unknownBuild'), t)}</dd></div>
          <div><dt>{t('aboutSectionSource')}</dt><dd className={css.commit}>{sourceRevision === 'main' ? t('unknownBuild') : <a href={`${REPOSITORY}/commit/${sourceRevision}`} target="_blank" rel="noreferrer">{sourceRevision.slice(0, 12)}</a>}{process.env.DSH_CLIENT_GIT_DIRTY === 'true' && <span className={css.modified}>{t('modifiedBuild')}</span>}</dd></div>
        </dl>
        <a className={css.github} href={REPOSITORY} target="_blank" rel="noreferrer"><GitHubIcon />{t('repository')}</a>
        <div className={css.update}>
          {openUpdates ? <>
            <Button size="sm" variant="outline" onClick={() => {
              void openUpdates().catch(() => { setNotice({ phase: 'failed' }) })
            }}>{t('aboutCheck')}</Button>
            {notice.phase === 'failed' && <p className={css.status} role="alert">{t('aboutFailed')}</p>}
          </> : <>
            <p className={css.status} data-phase={notice.phase} role="status"><span className={css.statusDot} aria-hidden="true" />{statusText(notice, t)}{notice.phase === 'available' && notice.version !== undefined ? ` · ${notice.version}` : ''}</p>
            <Button size="sm" variant="outline" disabled={notice.phase === 'checking' || (notice.retryAt !== undefined && notice.retryAt > now)} onClick={() => { setCheck(value => value + 1) }}>{t('aboutCheck')}</Button>
            {notice.url !== undefined && <a href={notice.url} target="_blank" rel="noreferrer">{t('aboutReadRelease')}</a>}
          </>}
        </div>
      </section>
      <div className={css.details}>
        <section className={css.foundationGroup}>
          <h3>{t('aboutFoundation')}</h3>
          <p className={css.foundation}>{upstreamCommit !== undefined && /^[a-f0-9]{40}$/u.test(upstreamCommit)
            ? <a href={`${UPSTREAM_REPOSITORY}/commit/${upstreamCommit}`} target="_blank" rel="noreferrer">{foundation}</a>
            : foundation}</p>
          <div className={css.licenses}>
            <a href={`${REPOSITORY}/blob/${sourceRevision}/LICENSE`} target="_blank" rel="noreferrer">{isAndroidShell ? t('aboutAndroidLicense') : t('licenseName')}</a>
            <a href={`${REPOSITORY}/blob/${sourceRevision}/THIRD_PARTY_NOTICES.md`} target="_blank" rel="noreferrer">{t('aboutThirdParty')}</a>
            {isAndroidShell && (
              <a href={`${REPOSITORY}/blob/${sourceRevision}/apps/android/NOTICES.md`} target="_blank" rel="noreferrer">{t('aboutAndroidNotices')}</a>
            )}
          </div>
          {isAndroidShell && (
            <div className={css.androidActions}>
              <Button size="sm" variant="outline" onClick={() => {
                androidBridge.postMessage(JSON.stringify({ action: 'about' }))
              }}>{t('aboutAndroidOfflineLicenses')}</Button>
            </div>
          )}
        </section>
        <div className={css.matrix}>
          {isAndroidShell && <section className={css.cell} data-android-oss="">
            <h3>{t('aboutAndroidLinux')}</h3>
            <div className={css.ossLinks}>
              {ANDROID_LINUX_PROJECTS.map(({ name, href }) => (
                <a key={name} href={href} target="_blank" rel="noreferrer">{name}</a>
              ))}
            </div>
            <p className={css.dependencyNote}>{t('aboutAndroidLinuxNote')}</p>
          </section>}
          {isAndroidShell && <section className={css.cell} data-android-oss="">
            <h3>{t('aboutAndroidNative')}</h3>
            <div className={css.ossLinks}>
              {ANDROID_NATIVE_PROJECTS.map(({ name, href }) => (
                <a key={name} href={href} target="_blank" rel="noreferrer">{name}</a>
              ))}
            </div>
            <p className={css.dependencyNote}>{t('aboutAndroidNativeNote')}</p>
          </section>}
          {hasPurgeMetadata && <section className={css.cell}>
            <h3>{t('aboutPurge')}</h3>
            <dl className={css.metadata}>
              <div className={css.primaryMeta}>
                <dt className={css.srOnly}>{t('purgeVersion')}</dt>
                <dd className={css.badge}>{recorded(process.env.DSH_CLIENT_PURGE_VERSION, t('unknownBuild'))}</dd>
                <dt className={css.srOnly}>{t('purgeCommit')}</dt>
                <dd className={css.commit}>{process.env.DSH_CLIENT_PURGE_COMMIT === undefined ? t('unknownBuild') : <a href={`${PURGE_REPOSITORY}/commit/${process.env.DSH_CLIENT_PURGE_COMMIT}`} target="_blank" rel="noreferrer">{process.env.DSH_CLIENT_PURGE_COMMIT.slice(0, 12)}</a>}</dd>
              </div>
              <div className={css.metaRow}>
                <dt className={css.srOnly}>{t('purgeDate')}</dt>
                <dd className={css.date}>{formatWhen(process.env.DSH_CLIENT_PURGE_DATE, t('unknownBuild'), t)}</dd>
              </div>
            </dl>
          </section>}
          {hasReaMetadata && <section className={css.cell}>
            <h3>{t('aboutRea')}</h3>
            <dl className={css.metadata}>
              <div className={css.primaryMeta}>
                <dt className={css.srOnly}>{t('aboutSectionVersion')}</dt>
                <dd className={css.dependencyHeading}><a href={reaRepository} target="_blank" rel="noreferrer">{t('aboutReaVersion', {
                  version: recorded(process.env.DSH_CLIENT_REA_VERSION, t('unknownBuild')),
                })}</a>{reaRepository !== undefined && <GitHubIcon />}</dd>
                <dt className={css.srOnly}>{t('buildCommit')}</dt>
                <dd className={css.commitSecondary}>{reaRepository === undefined || reaCommit === undefined ? t('unknownBuild')
                  : <a href={`${reaRepository}/commit/${reaCommit}`} target="_blank" rel="noreferrer">{reaCommit.slice(0, 12)}</a>}</dd>
              </div>
              <div className={css.metaRow}>
                <dt className={css.srOnly}>{t('commitDate')}</dt>
                <dd className={css.date}>{formatWhen(process.env.DSH_CLIENT_REA_DATE, t('unknownBuild'), t)}</dd>
              </div>
            </dl>
            <p className={css.dependencyNote}>{t('aboutReaEngines')}</p>
            {kunaVersion !== undefined && <p className={css.dependencyNote}>
              {t('aboutKuna')} <a href={process.env.DSH_CLIENT_KUNA_REPOSITORY} target="_blank" rel="noreferrer">{kunaVersion}</a>
              {' · '}{process.env.DSH_CLIENT_KUNA_LICENSE}
            </p>}
          </section>}
          {hasSeepMetadata && <section className={css.cell}>
            <h3>{t('aboutSeep')}</h3>
            <dl className={css.metadata}>
              <div className={css.primaryMeta}>
                <dt className={css.srOnly}>{t('buildCommit')}</dt>
                <dd className={css.commit}>{seepRepository === undefined ? t('unknownBuild')
                  : <a href={`${seepRepository}/commit/${seepCommit}`} target="_blank" rel="noreferrer">{seepCommit.slice(0, 12)}</a>}</dd>
              </div>
              <div className={css.metaRow}>
                <dt className={css.srOnly}>{t('commitDate')}</dt>
                <dd className={css.date}>{formatWhen(process.env.DSH_CLIENT_SEEP_DATE, t('unknownBuild'), t)}</dd>
              </div>
            </dl>
            <p className={css.dependencyNote}>{t('aboutSeepNote', {
              articles: recorded(process.env.DSH_CLIENT_SEEP_ARTICLES, t('unknownBuild')),
              notes: recorded(process.env.DSH_CLIENT_SEEP_NOTES, t('unknownBuild')),
              references: recorded(process.env.DSH_CLIENT_SEEP_REFERENCES, t('unknownBuild')),
            })}</p>
          </section>}
          {defenseCount !== undefined && defenseCommit !== undefined && <section className={css.cell}>
            <h3>{t('aboutDefenseLibrary')}</h3>
            <dl className={css.metadata}>
              <div className={css.primaryMeta}>
                <dt className={css.srOnly}>{t('buildCommit')}</dt>
                <dd className={css.commit} title={defenseCommit}>{process.env.DSH_CLIENT_DEFENSE_REPOSITORY === undefined
                  ? defenseCommit.slice(0, 12)
                  : <a href={`${process.env.DSH_CLIENT_DEFENSE_REPOSITORY}/commit/${defenseCommit}`} target="_blank" rel="noreferrer">{defenseCommit.slice(0, 12)}</a>}</dd>
              </div>
              {process.env.DSH_CLIENT_DEFENSE_DATE !== undefined && <div className={css.metaRow}>
                <dt className={css.srOnly}>{t('commitDate')}</dt>
                <dd className={css.date}>{formatWhen(process.env.DSH_CLIENT_DEFENSE_DATE, t('unknownBuild'), t)}</dd>
              </div>}
            </dl>
            <p className={css.dependencyNote}>{t('aboutDefenseScope', {
              topics: recorded(process.env.DSH_CLIENT_DEFENSE_TOPICS, t('unknownBuild')),
              methodology: recorded(process.env.DSH_CLIENT_DEFENSE_METHODOLOGY, t('unknownBuild')),
              guides: recorded(process.env.DSH_CLIENT_DEFENSE_GUIDES, t('unknownBuild')),
              count: defenseCount,
            })}</p>
          </section>}
        </div>
      </div>
    </div>
  </Modal>
}
