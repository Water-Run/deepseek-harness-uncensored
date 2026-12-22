/** Build identity and this fork's GitHub release status. */
import { useEffect, useId, useRef, useState } from 'react'
import { Button, FishLogo, IconCloseOutlineRegular, Modal, SegmentedTabs } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { AccountMenuProps } from './AccountMenu.tsx'
import { GitHubIcon } from './GitHubIcon.tsx'
import { checkRelease } from './release-check.ts'
import type { ReleaseNotice, ReleaseSeverity } from './release-status.ts'
import { publicContactConfig } from './public-config.ts'
import css from './AboutDialog.module.css'

type AboutPage = 'overview' | 'build' | 'components'
const REPOSITORY = 'https://github.com/Water-Run/deepseek-harness-uncensored'
const UPSTREAM_REPOSITORY = 'https://github.com/deepseek-ai/deepseek-harness'
const PURGE_REPOSITORY = process.env.DSH_CLIENT_PURGE_REPO ?? 'https://github.com/kingcharleslzy-ai/dsh-purge'
const releaseLabels = { major: 'aboutMajor', minor: 'aboutMinor', patch: 'aboutPatch' } as const satisfies Record<ReleaseSeverity, string>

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
  const payloadsRepository = process.env.DSH_CLIENT_PAYLOADS_REPOSITORY
  const payloadsCommit = process.env.DSH_CLIENT_PAYLOADS_COMMIT
  const hasPayloadsMetadata = payloadsCommit !== undefined
  const [notice, setNotice] = useState<ReleaseNotice>({ phase: 'checking' })
  const tabsId = useId()
  const [page, select] = useState<AboutPage>('overview')
  const tab = (value: AboutPage, label: string) => ({ value, label, id: `${tabsId}-${value}`, panelId: `${tabsId}-${value}-body` })
  const items = [tab('overview', t('aboutOverview')), tab('build', t('aboutBuild')), tab('components', t('aboutComponents'))] as const
  const sources = [
    { label: t('aboutEdition'), sha: sourceRevision === 'main' ? undefined : sourceRevision, repo: REPOSITORY },
    { label: foundation, sha: upstreamCommit, repo: UPSTREAM_REPOSITORY },
    { label: t('aboutPurge'), sha: process.env.DSH_CLIENT_PURGE_COMMIT, repo: PURGE_REPOSITORY },
    { label: t('aboutRea'), sha: reaCommit, repo: reaRepository },
    { label: t('aboutSeep'), sha: seepCommit, repo: seepRepository },
    { label: t('aboutPayloads'), sha: payloadsCommit, repo: payloadsRepository },
  ]
  useEffect(() => { if (!open) select('overview') }, [open])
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
  return <Modal open={open} onClose={close} headless title={t('about')} enter="fade" className={css.dialog ?? ''}>
    <button type="button" className={css.close} aria-label={t('close')} onClick={close}>
      <IconCloseOutlineRegular size={16} />
    </button>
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
        <SegmentedTabs<AboutPage> items={items} label={t('about')} size="sm" className={css.pages}
          value={page} onChange={select} />
        <div role="tabpanel" tabIndex={0} id={`${tabsId}-${page}-body`} aria-labelledby={`${tabsId}-${page}`} className={css.page}>
          {page === 'overview' && <>
            <section className={css.foundationGroup}>
              <h3>{t('aboutFoundation')}</h3>
              <p className={css.foundation}>{upstreamCommit !== undefined && /^[a-f0-9]{40}$/u.test(upstreamCommit)
                ? <a href={`${UPSTREAM_REPOSITORY}/commit/${upstreamCommit}`} target="_blank" rel="noreferrer">{foundation}</a>
                : foundation}</p>
              <div className={css.licenses}>
                <a href={`${REPOSITORY}/blob/${sourceRevision}/LICENSE`} target="_blank" rel="noreferrer">{t('licenseName')}</a>
                <a href={`${REPOSITORY}/blob/${sourceRevision}/THIRD_PARTY_NOTICES.md`} target="_blank" rel="noreferrer">{t('aboutThirdParty')}</a>
              </div>
            </section>
            <div className={css.matrix}>
              <section className={css.cell}>
                <h3>{t('aboutSectionSource')}</h3>
                <dl className={css.metadata}>
                  <div className={css.primaryMeta}>
                    <dt className={css.srOnly}>{t('buildCommit')}</dt>
                    <dd className={css.commit}>{sourceRevision === 'main' ? t('unknownBuild') : <a href={`${REPOSITORY}/commit/${sourceRevision}`} target="_blank" rel="noreferrer">{sourceRevision.slice(0, 12)}</a>}{process.env.DSH_CLIENT_GIT_DIRTY === 'true' && <span className={css.modified}>{t('modifiedBuild')}</span>}</dd>
                  </div>
                  <div className={css.metaRow}>
                    <dt className={css.srOnly}>{t('commitDate')}</dt>
                    <dd className={css.date}>{formatWhen(process.env.DSH_CLIENT_COMMIT_DATE, t('unknownBuild'), t)}</dd>
                  </div>
                </dl>
              </section>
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
              </section>}
              {hasPayloadsMetadata && <section className={css.cell}>
                <h3>{t('aboutPayloads')}</h3>
                <dl className={css.metadata}>
                  <div className={css.primaryMeta}>
                    <dt className={css.srOnly}>{t('buildCommit')}</dt>
                    <dd className={css.commit}>{payloadsRepository === undefined ? t('unknownBuild')
                      : <a href={`${payloadsRepository}/commit/${payloadsCommit}`} target="_blank" rel="noreferrer">{payloadsCommit.slice(0, 12)}</a>}</dd>
                  </div>
                  <div className={css.metaRow}>
                    <dt className={css.srOnly}>{t('commitDate')}</dt>
                    <dd className={css.date}>{formatWhen(process.env.DSH_CLIENT_PAYLOADS_DATE, t('unknownBuild'), t)}</dd>
                  </div>
                </dl>
              </section>}
            </div>
          </>}
          {page === 'build' && <div className={css.sources}>
            {sources.map(({ label, sha, repo }) => sha && repo && /^[a-f0-9]{7,40}$/iu.test(sha) &&
            <section key={label} className={css.source}>
              <h3>{label}</h3>
              <a href={`${repo}/commit/${sha}`} target="_blank" rel="noreferrer" dir="ltr">{sha}</a>
            </section>)}
            {sourceRevision === 'main' && <p>{t('unknownBuild')}</p>}
          </div>}
          {page === 'components' && <div className={css.components}>
            {hasPurgeMetadata && <section>
              <h3><a href={PURGE_REPOSITORY} target="_blank" rel="noreferrer">{t('aboutPurge')}</a></h3>
              <p className={css.dependencyNote}>{t('aboutPurgeScope')}</p>
            </section>}
            {hasReaMetadata && <section>
              <h3><a href={reaRepository} target="_blank" rel="noreferrer">{t('aboutRea')}</a></h3>
              <p className={css.dependencyNote}>{t('aboutReaEngines')}</p>
            </section>}
            {hasSeepMetadata && <section>
              <h3><a href={seepRepository} target="_blank" rel="noreferrer">{t('aboutSeep')}</a></h3>
              <p className={css.dependencyNote}>{t('aboutSeepNote', {
                articles: recorded(process.env.DSH_CLIENT_SEEP_ARTICLES, t('unknownBuild')),
                notes: recorded(process.env.DSH_CLIENT_SEEP_NOTES, t('unknownBuild')),
                references: recorded(process.env.DSH_CLIENT_SEEP_REFERENCES, t('unknownBuild')),
              })}</p>
            </section>}
            {hasPayloadsMetadata && <section>
              <h3><a href={payloadsRepository} target="_blank" rel="noreferrer">{t('aboutPayloads')}</a></h3>
              <p className={css.dependencyNote}>{t('aboutPayloadsNote')}</p>
            </section>}
            <a className={css.notices} href={`${REPOSITORY}/blob/${sourceRevision}/THIRD_PARTY_NOTICES.md`}
              target="_blank" rel="noreferrer">{t('aboutThirdParty')}</a>
          </div>}
        </div>
      </div>
    </div>
  </Modal>
}
