/** Stage desktop installers and the payloads needed by clients migrating from the older updater. */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { parseCalendarVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import { blockmaps, exactNames, feeds, installers, manifestSchema, verifyReleaseFeed } from './release-layout.ts'

async function verifyFile(directory: string, file: { name: string; bytes: number; sha256: string }): Promise<string> {
  const path = join(directory, file.name)
  const info = await lstat(path)
  if (!info.isFile() || info.size !== file.bytes) throw new Error(`GitHub release: unexpected file size for ${file.name}`)
  const sha256 = createHash('sha256'), sha512 = createHash('sha512')
  for await (const chunk of createReadStream(path)) { sha256.update(chunk as Buffer); sha512.update(chunk as Buffer) }
  if (sha256.digest('hex') !== file.sha256.toLowerCase()) throw new Error(`GitHub release: SHA-256 differs for ${file.name}`)
  return sha512.digest('base64')
}

async function readDraft(path: string): Promise<string> {
  const bytes = await readFile(path)
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch (cause) {
    throw new Error('GitHub release: save the release notes as UTF-8 in ' + path, { cause })
  }
  const markdown = text.replace(/\r\n?/gu, '\n').replace(/\n+$/u, '')
  if (!markdown.trim()) throw new Error('GitHub release: empty release notes in ' + path)
  if (/^<!-- dshu-installers-v1 /mu.test(markdown)) {
    throw new Error('GitHub release: remove the generated installer checksum list from ' + path)
  }
  return markdown
}

/**
 * Create a new upload directory from the desktop collector's receipt. Failed validation leaves no upload directory.
 * @param from - Collected files and RELEASE-MANIFEST.json.
 * @param out - New directory for one version's attachments, upload list and release notes.
 * @param bridge - Include the ZIP, both blockmaps and four feeds. Disable only for installer-only preview tests.
 * @param notesFile - Optional UTF-8 Markdown draft to place before the generated download table.
 */
export async function stageGithubRelease(from: string, out: string, bridge = true, notesFile?: string): Promise<void> {
  const source = resolve(from), destination = resolve(out)
  const manifest = manifestSchema.parse(JSON.parse(await readFile(join(source, 'RELEASE-MANIFEST.json'), 'utf8')))
  const version = parseCalendarVersion(manifest.version)
  if (!version || version.display !== manifest.version) throw new Error('GitHub release: expected the public calendar version')
  const name = (suffix: string): string => `DSHU-${version.display}-${suffix}`
  const extras = [name('mac-arm64.zip'), ...blockmaps.map(name)]
  exactNames(manifest.artifacts.map(file => file.name), installers.map(([suffix]) => name(suffix)), 'installers')
  if (bridge) {
    exactNames(manifest.auxiliary.map(file => file.name), extras, 'update payloads')
    exactNames(manifest.feeds.map(file => file.name), Object.keys(feeds), 'update indexes')
  }
  if (await lstat(destination).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return false
    throw error
  })) throw new Error(`GitHub release: choose a new output directory: ${destination}`)

  const notes = notesFile === undefined ? [] : [await readDraft(notesFile), '']
  await mkdir(dirname(destination), { recursive: true })
  const staging = await mkdtemp(join(dirname(destination), '.' + basename(destination) + '-'))
  try {
    const installDir = join(staging, 'installers'), updateDir = join(staging, 'updates')
    await mkdir(installDir)
    if (bridge) await mkdir(updateDir)
    const files = new Map<string, { size: number; sha512: string }>()
    const uploads: string[] = []
    for (const file of bridge ? [...manifest.artifacts, ...manifest.auxiliary] : manifest.artifacts) {
      const dir = extras.includes(file.name) ? updateDir : installDir
      await copyFile(join(source, file.name), join(dir, file.name))
      files.set(file.name, { size: file.bytes, sha512: await verifyFile(dir, file) })
    }
    const tag = 'v' + version.display
    const base = 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/' + tag + '/'
    notes.push('## 安装包', '', '| 系统 | 下载 |', '| --- | --- |')
    for (const [suffix, label] of installers) {
      const filename = name(suffix)
      uploads.push(`installers/${filename}`)
      notes.push(`| ${label} | [${filename}](${base}${filename}) |`)
    }
    if (bridge) uploads.push(...extras.map(filename => `updates/${filename}`))
    for (const index of bridge ? Object.keys(feeds) : []) {
      const path = join(updateDir, index)
      await copyFile(join(source, index), path)
      await verifyFile(updateDir, manifest.feeds.find(file => file.name === index)!)
      verifyReleaseFeed(version.display, index, await readFile(path, 'utf8'), files)
      uploads.push(`updates/${index}`)
    }
    notes.push('')
    if (notesFile === undefined) notes.push('升级前请备份资料目录，下载对应平台的安装包后覆盖安装。', '')
    const checksums = manifest.artifacts.map(file => ({
      name: file.name, size: file.bytes, sha256: file.sha256.toLowerCase(), sha512: files.get(file.name)!.sha512,
    }))
    notes.push('<details>', '<summary>校验下载（SHA-256）</summary>', '',
      '在下载目录计算所选文件的 SHA-256，与同名文件的摘要对照。', '',
      '- 在 Windows PowerShell 中运行 `Get-FileHash -Algorithm SHA256 文件名`',
      '- 在 macOS 终端运行 `shasum -a 256 文件名`',
      '- 在 Linux 终端运行 `sha256sum 文件名`', '',
      '```text', ...checksums.map(file => file.sha256 + '  ' + file.name), '```', '', '</details>', '')
    notes.push('<!-- dshu-installers-v1 ' + JSON.stringify(checksums) + ' -->', '')
    await writeFile(join(staging, 'release-notes.md'), notes.join('\n'))
    await writeFile(join(staging, 'upload-files.txt'), uploads.join('\n') + '\n')
    await rename(staging, destination)
  } finally { await rm(staging, { recursive: true, force: true }) }
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { values } = parseArgs({ args: process.argv.slice(process.argv[2] === '--' ? 3 : 2), options: {
    from: { type: 'string' }, out: { type: 'string' }, bridge: { type: 'boolean', default: true }, 'notes-file': { type: 'string' },
  } })
  if (!values.from || !values.out) throw new Error('Usage: stage-github-release --from <collected> --out <new directory> [--notes-file <draft.md>] [--bridge]')
  await stageGithubRelease(values.from, values.out, values.bridge, values['notes-file'])
}
