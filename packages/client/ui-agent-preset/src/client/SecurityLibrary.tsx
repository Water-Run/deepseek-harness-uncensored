/** Offline, read-only excerpts and remediation notes in the built-in Security guide. */
import { useMemo, useState } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import corpus from './security-references.json' with { type: 'json' }
import css from './SecurityLibrary.module.css'

/**
 * Search the reviewed text locally without changing the selected mode or session.
 * @param props - Guide translations for the current language.
 * @returns Search controls, matching topics, source revision and license.
 */
export function SecurityLibrary({ t }: { t: TranslateNS<'settings.agentPreset'> }) {
  const [query, setQuery] = useState('')
  const index = useMemo(() => new TextSearchIndex(corpus.entries, entry => ({
    fuzzy: [entry.topic, entry.zh.title, entry.keywords],
    substring: [entry.excerpt, entry.zh.fix, entry.zh.verify, entry.en.fix, entry.en.verify],
  })), [])
  const results = index.search(query)
  return (
    <div className={css.library}>
      <h3>{t('libraryTitle')}</h3>
      <p>{t('libraryIntro')}</p>
      <div className={css.search}>
        <input type="search" value={query} onChange={(event) => { setQuery(event.currentTarget.value) }}
          aria-label={t('librarySearch')} placeholder={t('librarySearch')} />
        <span role="status">{t('libraryCount', { shown: results.length, total: corpus.entries.length })}</span>
      </div>
      {results.length === 0 && <p>{t('libraryEmpty')}</p>}
      {results.map(entry => (
        <details key={entry.topic} className={css.article}>
          <summary>{t('libraryText', { chinese: entry.zh.title, english: entry.topic })}</summary>
          <blockquote lang="en">{entry.excerpt}</blockquote>
          <div className={css.source}>{t('libraryLine', { topic: entry.topic, line: entry.line })}</div>
          <h4>{t('libraryFix')}</h4>
          <p>{t('libraryText', { chinese: entry.zh.fix, english: entry.en.fix })}</p>
          <h4>{t('libraryCheck')}</h4>
          <p>{t('libraryText', { chinese: entry.zh.verify, english: entry.en.verify })}</p>
        </details>
      ))}
      <details className={css.article}>
        <summary>{t('librarySource')}</summary>
        <div className={css.source}>{corpus.project} · {corpus.revision}</div>
        <p className={css.license} lang="en">{corpus.license}</p>
      </details>
    </div>
  )
}
