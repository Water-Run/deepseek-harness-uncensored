import { describe, expect, it } from 'vitest'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import { assessProductRows, flattenComposedEntries, PRODUCT_ROWS, type ProductRow } from './verify-dshu-product-rows.ts'

const armor: ProductRow = { bundle: 'packages/bundle/base', id: 'uncensored-armor', name: '@deepseek-ai/dsh-uncensored-armor' }
const entries = (
  ...rows: { id?: string; name?: string; disabled?: unknown; config?: unknown }[]
): EntryOptions[] => rows as unknown as EntryOptions[]

describe('shipped DSHU product rows', () => {
  it('accepts a composed row that loads the declared package', () => {
    expect(assessProductRows(entries({ id: 'x' }, { id: armor.id, name: armor.name }), [armor])).toEqual([])
  })
  it('reports a row the composition no longer mounts', () => {
    expect(assessProductRows(entries({ id: 'x', name: '@deepseek-ai/dsh-other' }), [armor]))
      .toEqual([{ row: armor.id, problem: 'missing', detail: `${armor.name} is not mounted in ${armor.bundle}` }])
  })
  it('reports a mounted row that is disabled', () => {
    expect(assessProductRows(entries({ id: armor.id, name: armor.name, disabled: true }), [armor]))
      .toMatchObject([{ row: armor.id, problem: 'disabled' }])
  })
  it('reports a row whose id now loads another package', () => {
    expect(assessProductRows(entries({ id: armor.id, name: '@deepseek-ai/dsh-something-else' }), [armor]))
      .toMatchObject([{ row: armor.id, problem: 'renamed' }])
  })
  it('finds a row an agent preset mounts, including inside a nested group', () => {
    const preset = entries({
      id: 'preset-reverse',
      name: '@deepseek-ai/dsh-agent-preset',
      config: {
        plugins: [
          { id: 'group', name: 'cordis:group', config: [{ id: armor.id, name: armor.name }] },
        ],
      },
    })
    expect(flattenComposedEntries(preset).map(entry => entry.id)).toEqual(['preset-reverse', 'group', armor.id])
    expect(assessProductRows(preset, [armor])).toEqual([])
  })
  it('expects the armor, refusal guard, prompt appends, REA engine, Seep and PayloadsAllTheThings knowledge, and playbooks layers', () => {
    expect(PRODUCT_ROWS.map(row => row.id))
      .toEqual(['uncensored-armor', 'refusal-retry', 'prompt-appends', 'rea', 'seep-knowledge', 'payloads-knowledge', 'skill-playbooks'])
  })
})
