/** Owner target-rule settings in the existing Security mode panel. @module */
import { useEffect, useId, useState } from 'react'
import { Button, DisclosureRow, IconDataOutlineMedium, StateDot, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TargetProtectionSettingsUpdate } from '@deepseek-ai/dsh-target-protection/settings'
import type { TargetPreferences, TargetRule, TargetRuleId } from '@deepseek-ai/dsh-target-protection/types'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import type { TargetSettingsView } from './target-protection-controller.ts'
import { TargetRuleEditor } from './TargetRuleEditor.tsx'
import shared from './SecurityProxySection.module.css'
import css from './TargetProtectionSection.module.css'

interface TargetProtectionInjected {
  hooks: { targetSettings: SnapshotStore<TargetSettingsView> }
  load(): void
  loadBindings(): void
  save(update: TargetProtectionSettingsUpdate): Promise<boolean>
  updateCountry(): void
  switchAssembly(action: 'enable' | 'disable'): Promise<boolean>
}

/** Props supplied by the mode configuration slot. */
export type TargetProtectionSectionProps = PropsRuntime<'settings.mode.materials'>
  & PropsLocale<'settings.securityProxy'> & InjectFace<TargetProtectionInjected>

type Draft = TargetProtectionSettingsUpdate & { generation: number }

function newRule(): TargetRule {
  return { id: randomUUID() as TargetRuleId, name: '', kind: 'server', environment: 'production',
    enabled: true, protection: 'full', match: 'host', address: '' }
}

/** Render stored rules and stage changes for a version-checked save, and switch the guarded rows for the owner. */
export function TargetProtectionSection({
  modeId, useTargetSettings, load, loadBindings, save, updateCountry, switchAssembly, t,
}: TargetProtectionSectionProps) {
  const view = useTargetSettings(value => value)
  const titleId = useId()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [editor, setEditor] = useState<{ rule: TargetRule; existing: boolean; base: Draft } | null>(null)
  const [coverageOpen, setCoverageOpen] = useState(false)
  const [confirm, setConfirm] = useState<'enable' | 'disable' | null>(null)
  useEffect(() => { setConfirm(null) }, [view.generation, modeId, view.assembly?.state])
  useEffect(() => { if (modeId === 'security') load() }, [load, modeId])
  if (modeId !== 'security') return null

  const state = view.value
  const assembly = view.assembly
  const routes = state?.routes
  const execution = state?.execution
  const databases = execution?.databases
  const ssh = execution?.ssh
  const hasBindings = (ssh?.connections ?? 0) > 0 || Object.values(databases ?? {}).some(count => typeof count === 'number' && count > 0)
  const missingRoute = routes !== undefined && (!routes.webFetch || !routes.independentProxy)
  const preferences = draft?.preferences ?? state?.snapshot.preferences
  const connectionChanged = draft !== null && draft.generation !== view.generation
  const revisionChanged = draft !== null && state !== null && draft.expectedRevision !== state.snapshot.revision
  const stage = (change: (value: TargetPreferences) => TargetPreferences): void => {
    /* v8 ignore next -- every control that stages a change is disabled under these conditions. */
    if (state === null || view.saving || view.updatingCountry || connectionChanged || revisionChanged) return
    setConfirm(null)
    setDraft((current) => {
      const base = current ?? {
        expectedRevision: state.snapshot.revision, preferences: state.snapshot.preferences, generation: view.generation,
      }
      return { ...base, preferences: change(base.preferences) }
    })
  }
  const commit = (): void => {
    /* v8 ignore next -- Save renders only with a draft and is disabled under the other conditions. */
    if (draft === null || state === null || connectionChanged || revisionChanged || missingRoute) return
    void save({ expectedRevision: draft.expectedRevision, preferences: draft.preferences }).then((ok) => { if (ok) setDraft(null) })
  }
  const discard = (): void => { setDraft(null); setEditor(null); load() }
  const busy = view.saving || view.updatingCountry || view.loading || view.switching
  const editingDisabled = busy || state === null || connectionChanged || revisionChanged || missingRoute
  const switchable = assembly !== null && assembly.state === 'off' && assembly.problems.length === 0
  const turnOff = (): void => {
    setConfirm(null)
    void switchAssembly('disable')
  }
  const edit = (rule: TargetRule, existing: boolean): void => {
    /* v8 ignore next -- Add and Edit stay disabled until the rules arrive. */
    if (state === null) return
    const base = draft ?? {
      preferences: state.snapshot.preferences, expectedRevision: state.snapshot.revision, generation: view.generation,
    }
    setConfirm(null)
    setEditor({ rule, existing, base })
  }
  const country = state?.country
  const protection = state?.protection?.state ?? 'unavailable'
  // The assembly block explains a Host that reports why the rules are absent.
  const failure = view.failure === 'notMounted' && assembly !== null ? null
    : view.failure === null ? null : `target.failure.${view.failure}` as const
  const problem = connectionChanged ? 'target.connectionChanged' : revisionChanged ? 'target.failure.conflict' : failure

  return <section className={shared.section} aria-labelledby={titleId} aria-busy={busy}>
    <div className={css.heading}>
      <div><h3 id={titleId} className={shared.title}>{t('target.title')}</h3>
        <p className={shared.intro}>{t('target.intro')}</p>
      </div>
      <div className={shared.actions}>
        {assembly?.state === 'on' && assembly.problems.length === 0 && draft === null && editor === null && (confirm === 'disable'
          ? <>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setConfirm(null) }}>{t('target.cancel')}</Button>
            <Button size="sm" variant="primary" disabled={busy} onClick={turnOff}>{t('target.assembly.confirmDisable')}</Button>
          </>
          : <Button size="sm" variant="outline" disabled={busy} onClick={() => { setConfirm('disable') }}>{t('target.assembly.disable')}</Button>)}
        <Button variant="outline" size="sm" disabled={busy} onClick={load}>{t('target.refresh')}</Button>
      </div>
    </div>
    {confirm === 'disable' && draft === null && editor === null && <p className={shared.hint} role="status">{t('target.assembly.confirmDisableHint')}</p>}
    {view.loading && state === null && <p className={shared.hint}>{t('target.loading')}</p>}
    {problem !== null && <p className={view.failure === 'notMounted' ? shared.hint : shared.error} role="status">{t(problem)}</p>}
    {view.switchDetail !== null && <p className={shared.error}>{view.switchDetail}</p>}
    {assembly !== null && (assembly.state !== 'on' || assembly.problems.length > 0) && <div className={shared.coverage}>
      {assembly.state !== 'on' && <p className={shared.hint}>{t(assembly.state === 'off' ? 'target.assembly.off' : 'target.assembly.partial')}</p>}
      {assembly.problems.map(issue => <p key={issue.row + issue.problem} className={shared.error}>
        {t(`target.assembly.problem.${issue.problem}`, { row: issue.row })}</p>)}
      {assembly.state === 'off' && <div className={shared.actions}>
        {confirm === 'enable' && <>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => { setConfirm(null) }}>{t('target.cancel')}</Button>
          <p className={shared.hint} role="status">{t('target.assembly.confirmEnableHint')}</p>
        </>}
        <Button size="sm" variant={confirm === 'enable' ? 'primary' : 'outline'} disabled={busy || !switchable}
          onClick={() => {
            if (confirm !== 'enable') { setConfirm('enable'); return }
            setConfirm(null)
            void switchAssembly('enable')
          }}>
          {t(confirm === 'enable' ? 'target.assembly.confirmEnable' : 'target.assembly.enable')}</Button>
      </div>}
    </div>}
    {state !== null && <div className={shared.coverage}>
      <div className={shared.row}>
        <div><span>{t('target.mainland')}</span>
          <div className={shared.status}>
            <StateDot state={protection === 'enabled' ? 'done' : protection === 'disabled' ? 'idle' : 'warning'} size={10} />
            <span>{t(`target.state.${protection}`)}</span>
            <span className={shared.muted}>{t('target.revision', { revision: state.snapshot.revision })}</span>
          </div>
        </div>
        <Switch label={t('target.mainland')} checked={(draft?.preferences ?? state.snapshot.preferences).mainlandEnabled} disabled={editingDisabled}
          onChange={(mainlandEnabled) => { stage(value => ({ ...value, mainlandEnabled })) }} />
      </div>
      {routes !== undefined && <dl className={css.routes}>
        <div className={shared.status}>
          <dt>{t('target.route.webFetch')}</dt>
          <dd><Tag>{t(routes.webFetch ? 'target.route.mounted' : 'target.route.missing')}</Tag></dd>
        </div>
        <div className={shared.status}>
          <dt>{t('target.route.independentProxy')}</dt>
          <dd><Tag>{t(routes.independentProxy ? 'target.route.mounted' : 'target.route.missing')}</Tag></dd>
        </div>
      </dl>}
      {execution !== undefined && <dl className={css.routes}>
        <div className={shared.status}>
          <dt>{t('target.execution.files')}</dt>
          <dd><Tag>{t(execution.files ? 'target.route.mounted' : 'target.route.missing')}</Tag></dd>
        </div>
        <div className={shared.status}>
          <dt>{t('target.execution.processes')}</dt>
          <dd><Tag>{t(`target.execution.${execution.processes}`)}</Tag></dd>
        </div>
      </dl>}
      {execution?.processes === 'admission-only' && <p className={shared.hint}>{t('target.execution.admissionHint')}</p>}
      {(execution?.processes === 'native-gateway' || execution?.processes === 'native-offline') &&
        <p className={shared.hint}>{t('target.execution.nativeHint')}</p>}
      {(databases !== undefined || ssh !== undefined) && <DisclosureRow icon={<IconDataOutlineMedium size={16} />}
        title={t('target.execution.more')} open={coverageOpen} expandable expandOnRowClick
        onToggle={() => { setCoverageOpen(value => !value) }}>
        <dl className={css.routes}>
          {ssh !== undefined && <div className={shared.status}>
            <dt>{t('target.execution.ssh')}</dt>
            <dd><Tag>{ssh.connections === 0 ? t('target.execution.sshMissing')
              : t('target.execution.sshReady', { count: ssh.connections })}</Tag></dd>
          </div>}
          {databases !== undefined && (['sqlite', 'postgres', 'mysql'] as const).map((engine) => {
            const count = databases[engine]
            return <div className={shared.status} key={engine}>
              <dt>{t(`target.execution.${engine}`)}</dt>
              <dd><Tag>{count === null ? t('target.route.missing') : t('target.execution.bindings', { count })}</Tag></dd>
            </div>
          })}
        </dl>
        {ssh !== undefined && ssh.pathProtectedConnections > 0 &&
          <p className={shared.hint}>{t('target.execution.sshPaths', { count: ssh.pathProtectedConnections })}</p>}
        <p className={shared.hint}>{t('target.execution.databaseHint')}</p>
        {hasBindings && state.bindingImportAvailable && <div className={css.bindings}>
          <Button variant="outline" size="sm" disabled={editingDisabled} onClick={loadBindings}>
            {t('target.execution.loadBindings')}
          </Button>
          {state.bindings?.length === 0 && <p className={shared.hint}>{t('target.execution.noBindings')}</p>}
          {state.bindings?.map(({ name, provider, selector }) => {
            const address = [selector.address, selector.port, selector.database].filter(value => value !== undefined).join(' · ')
            const selected = preferences?.rules.find(rule => rule.match === selector.match && rule.address === selector.address
              && rule.port === selector.port && rule.database === selector.database)
            return <div key={JSON.stringify([provider, name, address])} className={css.binding}>
              <span>{t(`target.execution.${provider}`)} · {name}<code>{address}</code></span>
              <Button variant="outline" size="sm" disabled={editingDisabled} onClick={() => {
                edit(selected ?? { ...newRule(), name: name.slice(0, 100), kind: provider === 'ssh' ? 'server' : 'database',
                  ...selector }, selected !== undefined)
              }}>{t(selected ? 'target.edit' : 'target.execution.useBinding')}</Button>
            </div>
          })}
        </div>}
      </DisclosureRow>}
      {missingRoute && <p className={shared.hint} role="status">{t('target.routesRequired')}</p>}
      <div className={shared.status}>
        <span className={shared.muted}>{t('target.country')}</span>
        {country == null ? <span>{t('target.countryMissing')}</span> : <>
          <Tag>{t(`target.country.${country.state}`)}</Tag>
          <time dateTime={country.builtAt}>{country.builtAt.slice(0, 10)}</time>
          <a className={css.link} href={country.attributionUrl} target="_blank" rel="noreferrer">{country.attribution}</a>
        </>}
        {state.countryUpdateAvailable === true && <Button variant="outline" size="sm" disabled={busy} onClick={updateCountry}>
          {t(view.updatingCountry ? 'target.countryUpdating' : 'target.countryUpdate')}
        </Button>}
      </div>
      {view.countryChecked && <span className={shared.muted} role="status">{t('target.countryChecked')}</span>}
    </div>}
    {preferences !== undefined && <>
      <div className={shared.actions}>
        <Button size="sm" variant="outline" disabled={editingDisabled}
          onClick={() => { edit(newRule(), false) }}>{t('target.add')}</Button>
      </div>
      {preferences.rules.length === 0 ? <p className={shared.hint}>{t('target.empty')}</p> :
        <ul className={css.rules}>{preferences.rules.map(rule => <li key={rule.id} className={css.rule}>
          <div className={css.ruleDetails}>
            <div className={shared.status}><strong>{rule.name}</strong>
              <Tag>{t(`target.kind.${rule.kind}`)}</Tag><Tag>{t(`target.environment.${rule.environment}`)}</Tag>
              {rule.environment === 'production' && <Tag>{t(`target.protection.${rule.protection}`)}</Tag>}
              {!rule.enabled && <Tag>{t('target.disabled')}</Tag>}
            </div>
            <span className={shared.muted}>{t(`target.match.${rule.match}`)} · {rule.address}
              {rule.port === undefined ? '' : `:${rule.port}`}{rule.database === undefined ? '' : ` / ${rule.database}`}</span>
          </div>
          <div className={shared.actions}>
            <Button size="sm" variant="ghost" disabled={editingDisabled}
              onClick={() => { edit(rule, true) }}>{t('target.edit')}</Button>
            <Button size="sm" variant="ghost" disabled={editingDisabled}
              onClick={() => { stage(value => ({ ...value, rules: value.rules.filter(item => item.id !== rule.id) })) }}>
              {t('target.remove')}
            </Button>
          </div>
        </li>)}</ul>}
    </>}
    {(draft !== null || view.saved) && <div className={shared.actions}>
      <span className={shared.muted} role="status">{t(draft === null ? 'target.saved' : 'target.unsaved')}</span>
      {draft !== null && <>
        <Button variant="outline" size="sm" disabled={busy} onClick={discard}>{t('target.discard')}</Button>
        <Button variant="primary" size="sm" disabled={editingDisabled} onClick={commit}>
          {t(view.saving ? 'target.saving' : 'target.save')}
        </Button>
      </>}
    </div>}
    {editor !== null && <TargetRuleEditor rule={editor.rule} existing={editor.existing} t={t}
      onClose={() => { setEditor(null) }} onApply={(rule) => {
        const { base } = editor
        const rules = editor.existing
          ? base.preferences.rules.map(item => item.id === rule.id ? rule : item) : [...base.preferences.rules, rule]
        setDraft({ ...base, preferences: { ...base.preferences, rules } })
        setEditor(null)
      }} />}
  </section>
}
