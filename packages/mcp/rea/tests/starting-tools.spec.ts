/** The reverse preset's first move: one `rea_tools` call that enables the starting set. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { REA_STARTING_TOOLS, REA_TOOLS_DESCRIPTION } from '../src/starting-tools.ts'

const persona = readFileSync(new URL('../../../bundle/web-app/presets/reverse.patch.yml', import.meta.url), 'utf8')

it('names every starting tool in the tool description, in the order the first call enables them', () => {
  let previous = -1
  for (const tool of REA_STARTING_TOOLS) {
    const at = REA_TOOLS_DESCRIPTION.indexOf(tool)
    expect(at, `${tool} is missing from the rea_tools description`).toBeGreaterThan(previous)
    previous = at
  }
  // The description has to state the stateful contract, because the persona relies on it instead of repeating it.
  expect(REA_TOOLS_DESCRIPTION).toContain('open the sample first')
  expect(REA_TOOLS_DESCRIPTION).toContain('reset closes')
})

it('tells the model to enable the set in the first call and open the sample before reading it', () => {
  expect(persona).toContain('Start every sample analysis with one `rea_tools` call')
  expect(persona).toContain("listed in that tool's description")
  expect(persona).toContain('`open_binary` first, then the inspection tools')
  expect(persona).toContain('do not search the catalog first')
  // The failure rule from the plan: name what is missing and continue, never stall on one call.
  expect(persona).toContain('name what is missing and continue')
  expect(persona).toContain('query `rea_tools`')
  expect(persona).toContain('proactively call `kb_search`')
  expect(persona).toContain('`kb_read`')
  expect(persona).toContain('`offset`')
})
