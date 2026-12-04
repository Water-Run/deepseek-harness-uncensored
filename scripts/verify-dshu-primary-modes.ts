/** Check the fresh-install Web/Desktop preset declarations against the user-facing November 30 product roster. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import { assessPrimaryModes } from './dshu-primary-modes.ts'
import { loadCordisYaml, presetDefinitions } from './cordis-yaml.ts'

export { assessPrimaryModes } from './dshu-primary-modes.ts'

const manifest = z.object({ dsh: z.object({ bundle: z.object({ patch: z.array(z.string()) }) }) })

if (import.meta.main) {
  const root = resolve(import.meta.dirname, '../packages/bundle/web-app')
  const bundle = manifest.parse(JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')))
  const declarations = bundle.dsh.bundle.patch.flatMap(file =>
    presetDefinitions(loadCordisYaml(readFileSync(resolve(root, file), 'utf8'))))
  const result = assessPrimaryModes(declarations)
  console.log(JSON.stringify(result, null, 2))
  if (!result.matches) process.exitCode = 1
}
