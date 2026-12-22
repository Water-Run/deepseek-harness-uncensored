// Run inside Electron as Node: export the installed resources named on the command line and report the result.
import { pathToFileURL } from 'node:url'

const [entry, resources, output] = process.argv.slice(2)
const { exportHeadless } = await import(pathToFileURL(entry).href)
try {
  process.stdout.write(`exported ${exportHeadless({ resources, output })}\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
}
