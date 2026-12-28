/**
 * A model draft keeps its identity and edit state through keyboard and pointer moves.
 * Only the handle can start a drag while the fields are open.
 */

import { useId, useLayoutEffect, useRef } from 'react'
import type { DragEvent, ReactNode } from 'react'
import {
  IconChevronDownOutlineRegular, IconChevronRightOutlineRegular, IconDragDotsFillRegular, IconTrashOutlineRegular,
  ModelSourceBadges, Switch, Tag, Tooltip, modelSourceBadges, modelSourceKind, useRowDragPreview,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { DeepSeekModelDraft, ModelFailureField } from './DeepSeekModelsEditor.tsx'
import type { ModelsKey } from './locales.ts'
import { ModelInputTypes } from './ModelInputTypes.tsx'
import { ModelReasoningEfforts } from './ModelReasoningEfforts.tsx'
import type { ModelRowOrder } from './useModelRows.ts'
import styles from './ModelsSection.module.css'

/** A capacity's editable text and adapter-specific inherited hint. */
interface CapacityInput {
  value: string
  placeholder: string
  onChange: (value: string) => void
  onBlur?: () => void
}

/** Built-in armor toggle for one third-party channel model row. */
export interface ModelArmorControl {
  /** Whether built-in armor is enabled for this model. */
  readonly enabled: boolean
  /** Disable toggling when the row has no model ID yet. */
  readonly disabled?: boolean
  /** Toggle built-in armor on or off for this model. */
  readonly onChange: (enabled: boolean) => void
}

/** Adapter-owned data and actions for one model row. */
interface ModelRowProps {
  model: DeepSeekModelDraft
  rowKey: number
  position: number
  order: ModelRowOrder
  inputField: 'inputModalities' | 'input'
  inputFallback?: readonly string[] | undefined
  inputLoading?: boolean
  /** Levels the row's `reasoningEfforts` may declare; absent or empty shows no reasoning control. */
  reasoningLevels?: readonly string[] | undefined
  /** Whether the route's protocol accepts only {@link reasoningLevels}, each sent under its own name. */
  reasoningLevelsOnly?: boolean | undefined
  /** Optional built-in armor switch, shown for third-party channel models. */
  armor?: ModelArmorControl | undefined
  expanded: boolean
  /** Whether this catalog belongs to a route outside DeepSeek's own service. */
  external: boolean
  /** The fields the card's last save refused that still fail, each with its message key. */
  failures: ReadonlyMap<ModelFailureField, ModelsKey>
  disabled: boolean
  t: (key: ModelsKey) => string
  contextWindow: CapacityInput
  maxTokens: CapacityInput
  onFieldChange: (field: 'id' | 'name', value: string | undefined) => void
  onIdBlur?: (value: string) => void
  onChange: (model: DeepSeekModelDraft) => void
  onToggle: () => void
  onRemove: () => void
}

function rowHalf(event: DragEvent<HTMLElement>): 'before' | 'after' {
  const rect = event.currentTarget.getBoundingClientRect()
  return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
}

/** A row's text field, or the empty string while unset or not a string. */
function textOf(model: DeepSeekModelDraft, field: 'id' | 'name'): string {
  const value = model[field]
  return typeof value === 'string' ? value : ''
}

/**
 * Render one model row, folded or unfolded.
 * @param props - drafted fields and their owning editor's actions.
 * @returns one expandable model entry.
 */
export function ModelRow(props: ModelRowProps): ReactNode {
  const { model, position, t, disabled, failures } = props
  const preview = useRowDragPreview(styles['modelDragPreview'] as string)
  const rowId = useId()
  /** The invalid state of one field's input, and the reason shown under it. */
  const refusal = (field: ModelFailureField): { input: { 'aria-invalid'?: true; 'aria-describedby'?: string }; reason: ReactNode } => {
    const key = failures.get(field)
    if (key === undefined) return { input: {}, reason: null }
    const id = `${rowId}-${field}`
    return { input: { 'aria-invalid': true, 'aria-describedby': id }, reason: <span id={id} className={styles['error']}>{t(key)}</span> }
  }
  const handle = useRef<HTMLButtonElement>(null)
  const focusAfterMove = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const button = focusAfterMove.current
    if (!button) return
    focusAfterMove.current = null
    button.focus({ preventScroll: true })
    button.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  }, [position])
  const draggable = !props.expanded && !disabled
  const startDrag = (event: DragEvent<HTMLDivElement>): void => {
    if (!draggable && event.target !== handle.current) return
    event.stopPropagation()
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-dsh-model-order', String(position))
    props.order.onStart()
    preview.start(event)
  }
  const modelField = (field: 'id' | 'name') => (
    <label className={`${styles['modelField']} ${field === 'name' ? styles['modelName'] : ''}`}>
      {field === 'name'
        ? <span className={`${styles['modelFieldLabel']} ${styles['modelNameLabel']}`}>{t('modelName')}</span>
        : null}
      <input
        className={styles['input']}
        type="text"
        value={textOf(model, field)}
        placeholder={t(field === 'id' ? 'modelId' : 'modelName')}
        aria-label={`${t(field === 'id' ? 'modelId' : 'modelName')} ${String(position)}`}
        disabled={disabled}
        {...refusal(field).input}
        onChange={(event) => {
          const value = event.target.value
          props.onFieldChange(field, field === 'name' && value === '' ? undefined : value)
        }}
        onBlur={field === 'id' ? event => props.onIdBlur?.(event.target.value) : undefined}
      />
      {refusal(field).reason}
    </label>
  )
  const id = textOf(model, 'id')
  const name = textOf(model, 'name')
  const sourceBadges = id.length === 0
    ? []
    : modelSourceBadges(modelSourceKind(id), props.external, {
      external: t('modelSourceExternal'),
      fenced: t('modelSourceFenced'),
      other: t('modelSourceOther'),
    })
  const showArmorOff = id.length > 0 && props.armor?.enabled === false
  return (
    <div
      className={styles['modelEntry']}
      data-row-key={props.rowKey}
      data-invalid={failures.size > 0 || undefined}
      data-dragging={props.order.dragging || undefined}
      data-drop-target={props.order.dragging ? undefined : props.order.target}
      draggable={draggable || undefined}
      onDragStart={disabled ? undefined : startDrag}
      onDragEnd={() => { if (preview.clear()) props.order.onEnd() }}
      onDragOver={(event) => {
        if (!props.order.canDrop) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        props.order.onOver(rowHalf(event))
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        props.order.onLeave()
      }}
      onDrop={(event) => {
        if (!props.order.canDrop) return
        event.preventDefault()
        props.order.onDrop(rowHalf(event))
      }}
    >
      <Tooltip label={t('reorderModelHelp')} portal>
        <button
          ref={handle}
          type="button"
          className={styles['modelGrip']}
          aria-label={`${t('reorderModel')} ${String(position)}`}
          aria-description={t('reorderModelHelp')}
          aria-keyshortcuts="ArrowUp ArrowDown"
          disabled={disabled}
          draggable={!disabled}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
            event.preventDefault()
            event.stopPropagation()
            if (props.order.onMove(event.key === 'ArrowUp' ? -1 : 1)) focusAfterMove.current = event.currentTarget
          }}
        >
          <IconDragDotsFillRegular size={14} />
        </button>
      </Tooltip>
      <div className={styles['modelRow']} data-expanded={props.expanded || undefined}>
        {props.expanded
          ? (
            <>
              {modelField('id')}
              {modelField('name')}
            </>
          )
          : (
            // A pointer shortcut for the button beside it, which is the control
            // keyboards and assistive technology unfold the row through.
            <div className={styles['modelSummary']} onClick={props.onToggle}>
              <span className={styles['modelSummaryId']} data-unnamed={id.length === 0 || undefined}>
                {id.length === 0 ? t('modelId') : id}
              </span>
              {/* The space separates the two values as text; the flex gap alone spaces them on screen. */}
              {name.length === 0 ? null : <>{' '}<span className={styles['modelSummaryName']}>{name}</span></>}
            </div>
          )}
        <button
          type="button"
          className={styles['iconButton']}
          aria-label={`${t('modelAdvanced')} ${String(position)}`}
          aria-expanded={props.expanded}
          title={t('modelAdvanced')}
          onClick={(event) => { event.currentTarget.focus(); props.onToggle() }}
        >
          {props.expanded ? <IconChevronDownOutlineRegular /> : <IconChevronRightOutlineRegular />}
        </button>
        <button
          type="button"
          className={`${styles['iconButton']} ${styles['iconButtonDanger']}`}
          aria-label={`${t('removeModel')} ${String(position)}`}
          title={t('removeModel')}
          disabled={disabled}
          onClick={props.onRemove}
        >
          <IconTrashOutlineRegular size={14} />
        </button>
        {props.expanded
          ? (
            <div className={styles['modelAdvanced']}>
              {(['contextWindow', 'maxTokens'] as const).map(field => (
                <label className={styles['modelField']} key={field}>
                  <span className={styles['modelFieldLabel']}>{t(field)}</span>
                  <input
                    className={styles['input']}
                    type="text"
                    inputMode="numeric"
                    value={props[field].value}
                    placeholder={props[field].placeholder}
                    aria-label={`${t(field)} ${String(position)}`}
                    disabled={disabled}
                    {...refusal(field).input}
                    onChange={(event) => { props[field].onChange(event.target.value) }}
                    onBlur={props[field].onBlur}
                  />
                  {refusal(field).reason}
                </label>
              ))}
              <ModelInputTypes
                model={model} field={props.inputField} position={position}
                fallback={props.inputFallback} disabled={disabled || props.inputLoading === true} t={t} onChange={props.onChange}
              />
              {props.armor !== undefined
                ? (
                  <div className={styles['modelArmor']}>
                    <span className={`${styles['modelFieldLabel']} ${styles['modelReasoningLabel']}`}>
                      {t('modelArmor')}
                      <Tooltip label={t('modelArmorHelpText')} side="right" delayMs={0} focusDelayMs={0} portal openOnClick>
                        <button type="button" className={styles['helpButton']} aria-label={t('modelArmorHelp')}>?</button>
                      </Tooltip>
                    </span>
                    <Switch
                      checked={props.armor.enabled}
                      label={`${t('modelArmor')} ${String(position)}`}
                      disabled={disabled || props.armor.disabled === true}
                      onChange={props.armor.onChange}
                    />
                  </div>
                )
                : null}
              {props.reasoningLevels !== undefined && props.reasoningLevels.length > 0
                ? (
                  <ModelReasoningEfforts
                    model={model} levels={props.reasoningLevels} levelsOnly={props.reasoningLevelsOnly === true}
                    position={position} disabled={disabled} t={t} onChange={props.onChange}
                  />
                )
                : null}
            </div>
          )
          : null}
      </div>
      {sourceBadges.length === 0 && !showArmorOff
        ? null
        : (
          // The entry's own grid keeps its right-hand columns free, so the
          // badges sit beside the row rather than squeezing its summary.
          <span className={styles['modelSourceBadges']}>
            {showArmorOff ? <Tag tone="neutral">{t('modelArmorOff')}</Tag> : null}
            <ModelSourceBadges badges={sourceBadges} />
          </span>
        )}
    </div>
  )
}
