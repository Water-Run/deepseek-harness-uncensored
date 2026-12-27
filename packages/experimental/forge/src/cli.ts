/** Executable lookup shared by the host-side code review providers. */
import { extname, resolve } from 'node:path'
import { whichCommand } from 'which-command'

/**
 * Check for a missing command before execa would fall back to cmd.exe on Windows.
 * Use the configured command for launch, as lookup cannot guarantee a successful start.
 * @param command - executable name or path from provider settings.
 * @param env - child environment providing PATH and PATHEXT.
 * @param cwd - child directory for relative names and search paths.
 * @returns whether no executable matched the command.
 */
export async function missingWindowsCommand(command: string, env: Readonly<Record<string, string>>, cwd: string): Promise<boolean> {
  // Windows environment names compare without case; among several spellings the first in sort order is used.
  const keys = Object.keys(env).sort()
  const value = (name: string): string | undefined => {
    const key = keys.find(candidate => candidate.toUpperCase() === name)
    return key === undefined ? undefined : env[key]
  }
  const extension = extname(command)
  const extensions = value('PATHEXT')
  // A command that names its extension is tried under that extension first, also when `PATHEXT` does not list it.
  const pathExt = extension === '' ? extensions : `${extension};${extensions ?? ''}`
  const file = /[/\\:]/.test(command) ? resolve(cwd, command) : command
  const found = await whichCommand(file, { cwd, path: value('PATH') ?? '', ...pathExt === undefined ? {} : { pathExt } })
  return found === undefined
}
