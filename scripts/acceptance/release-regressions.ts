/** Candidate regressions shared by desktop packaging, subagent startup and private data handling. */
import { parseArgs } from 'node:util'
import { resolvePwshPath } from '@deepseek-ai/dsh-pwsh-local'
import { pnpmCommand, runConcurrent } from '../release/process.ts'

const { values } = parseArgs({ options: { receipt: { type: 'string' } } })
const [pnpm, ...prefix] = pnpmCommand()
const run = (...args: string[]) => runConcurrent(pnpm, [...prefix, ...args])

// The session replay requires PowerShell. A missing executable would otherwise skip this case.
await runConcurrent(resolvePwshPath(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', 'exit 0'])
await run('exec', 'vitest', 'run',
  'scripts/runtime-package-closure.spec.ts', 'scripts/acceptance/privacy-negative-control.spec.ts',
  'apps/desktop/tests/windows-asar-unpack.spec.ts', 'apps/desktop/tests/linux-packaging.spec.ts',
  'apps/desktop/tests/cua-optional-package.spec.ts', 'packages/subagent/subagent/tests/out-of-process.spec.ts',
  'packages/subagent/subagent/tests/external-activation.spec.ts', 'packages/subagent/subagent/tests/external-lifecycle.spec.ts',
  'packages/guard/refusal-retry/tests/refusal-retry.spec.ts')
await run('exec', 'vitest', 'run', 'packages/subagent/subagent-acp/tests/subagent-acp.spec.ts', '-t', 'missing selected directory')
await run('run', 'test:snapshot', 'snapshots/session/headless.snapshot.ts', '-t', 'private-address-refusal')
await run('run', 'verify:privacy', ...(values.receipt ? ['--receipt', values.receipt] : []))
