/** Boot the materialized target runtime without access to a user's Harness profile. */

import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { assessPrimaryModes } from '../../../scripts/dshu-primary-modes.ts'
import { readPrimaryRuntime, workspaceDependencyPaths } from '../../../packages/skill/tool-workspace-dependencies/src/index.ts'
import { DesktopHostProcess } from '../src/host-process.ts'
import { createPluginProfile } from '../src/project-manager.ts'
import { desktopHostNode } from '../src/runtime-resources.ts'
import type { DesktopRuntimeDescriptor } from '../src/runtime-tree.ts'
import { z } from 'zod'
import { displayProductVersion } from '@deepseek-ai/dsh-product-version/bootstrap'

const OFFICE_SKILLS = ['office', 'office-docx', 'office-pptx', 'office-xlsx']
/** Edge of the opaque PNG the attachment probe stores, in pixels. */
export const ATTACHMENT_PROBE_IMAGE_EDGE = 96
/** Edge of the model-request version the attachment probe derives, in pixels; below the source edge, so encoding runs. */
export const ATTACHMENT_PROBE_REQUEST_EDGE = 32
/** Verbatim file body the attachment probe stores and reads back. */
export const ATTACHMENT_PROBE_FILE_TEXT = 'desktop runtime attachment smoke\n'

/** Attachment round-trip facts the packaged smoke plugin reports. */
export interface AttachmentProbeResult {
  readonly image: {
    readonly mediaType: string
    readonly width: number
    readonly height: number
    readonly storedBytes: number
    readonly request: {
      readonly mediaType: string
      readonly width: number
      readonly height: number
      readonly depth: string
      readonly space: string
    }
  }
  readonly file: { readonly bytes: number; readonly text: string }
}

/**
 * Resolve the runtime directory the Host process reads.
 *
 * A packaged Linux application carries the dsh runtime unpacked beside `app.asar`,
 * because its Host runs under the bundled Node, which reads plain files only. The
 * prepared directory and every other target keep the directory they were given.
 * @param runtimeDir - Runtime directory as the assembled application names it.
 * @param platform - Target platform of the runtime being smoked.
 * @returns The directory whose files the Host process reads.
 */
export function hostRuntimeDirectory(runtimeDir: string, platform: NodeJS.Platform): string {
  const parent = dirname(runtimeDir)
  if (platform !== 'linux' || basename(parent) !== 'app.asar') return runtimeDir
  return join(dirname(parent), 'app.asar.unpacked', basename(runtimeDir))
}

/**
 * Require the packaged Host to normalize a PNG, derive a smaller model-request
 * version from it, and round-trip a verbatim file. Decoding and re-encoding run
 * in the Host's sharp, which is where the Linux Electron GLib conflict crashed
 * the process (Water-Run/deepseek-harness-uncensored#49).
 * @param result - Facts reported by the attachment probe route.
 * @throws Error naming the complete probe result when any step is missing or wrong.
 */
export function assertAttachmentProbe(result: AttachmentProbeResult): void {
  const { image, file } = result
  const bytes = Buffer.byteLength(ATTACHMENT_PROBE_FILE_TEXT)
  if (image.mediaType !== 'image/png' || image.width !== ATTACHMENT_PROBE_IMAGE_EDGE
    || image.height !== ATTACHMENT_PROBE_IMAGE_EDGE || image.storedBytes === 0
    || image.request.width !== ATTACHMENT_PROBE_REQUEST_EDGE || image.request.height !== ATTACHMENT_PROBE_REQUEST_EDGE
    || (image.request.mediaType !== 'image/jpeg' && image.request.mediaType !== 'image/webp')
    || image.request.depth !== 'uchar' || image.request.space !== 'srgb'
    || file.bytes !== bytes || file.text !== ATTACHMENT_PROBE_FILE_TEXT) {
    throw new Error(`desktop runtime: image or file attachment round-trip failed: ${JSON.stringify(result)}`)
  }
}

/**
 * Require each bundled Office skill to be listed and loaded with a nonempty body.
 * @param results - Host probe results; `bytes` is the loaded body length, 0 when unlisted or not loaded.
 * @throws Error listing every result when a bundled Office skill is missing or empty.
 */
export function assertOfficeSkillsLoadable(results: ReadonlyArray<{ readonly name: string; readonly bytes: number }>): void {
  if (!OFFICE_SKILLS.every(name => results.some(skill => skill.name === name && skill.bytes > 0))) {
    throw new Error(`desktop runtime: packaged Office skills are not loadable: ${JSON.stringify(results)}`)
  }
}

/**
 * Check CLI package operations, Host startup, its frontend, external plugins, packaged Office skill loading,
 * and real Office rendering, conversion, and recalculation.
 * @param root - Materialized dsh resources.
 * @param node - Prepared target Electron executable.
 * @param runtime - Verified resource descriptor.
 * @param environment - Credential-scrubbed build environment and private native cache.
 * @param resourcesRuntime - Bundled interpreters outside the application archive.
 * @returns Resolves after checks and teardown; rejects on a check or teardown failure.
 */
export async function smokeDesktopRuntime(
  root: string, node: string, runtime: DesktopRuntimeDescriptor, environment: NodeJS.ProcessEnv, resourcesRuntime: string,
): Promise<void> {
  const runtimeDir = hostRuntimeDirectory(root, runtime.platform)
  const home = mkdtempSync(join(tmpdir(), 'dsh-desktop-smoke-'))
  const userDirectory = join(home, 'user')
  const harnessHome = join(userDirectory, '.dsh-uncensored')
  const profile = join(harnessHome, 'profiles', 'desktop')
  const hostEnvironment = {
    ...Object.fromEntries(Object.entries(environment).filter(([name]) => !/^(?:npm|pnpm|corepack)_/iu.test(name))),
    DSH_HOME: harnessHome, DSH_UNCENSORED_HOME: harnessHome, DSH_DESKTOP_BOOT_TRACE: '1', HOME: userDirectory, USERPROFILE: userDirectory,
    XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home, XDG_STATE_HOME: home,
    APPDATA: home, LOCALAPPDATA: home,
    npm_config_userconfig: join(home, 'npmrc'),
    pnpm_config_store_dir: join(home, 'store'), pnpm_config_enable_global_virtual_store: 'false',
    pnpm_config_update_notifier: 'false',
  }
  const host = new DesktopHostProcess(desktopHostNode(runtime.platform, node, join(resourcesRuntime, 'primary-runtime')), runtimeDir, profile, {
    environment: hostEnvironment, primaryRuntime: join(resourcesRuntime, 'primary-runtime'),
    packageManager: { pnpm: join(resourcesRuntime, 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'), nodeBin: join(resourcesRuntime, 'bin') },
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    writeFileSync(join(home, 'npmrc'), '')
    createPluginProfile(profile)
    const pluginName = 'desktop-runtime-smoke-plugin'
    const plugin = join(home, pluginName)
    mkdirSync(plugin, { recursive: true })
    const installedName = 'desktop-installed-smoke-plugin'
    const installedPlugin = join(home, installedName)
    mkdirSync(installedPlugin)
    writeFileSync(join(installedPlugin, 'package.json'), JSON.stringify({
      name: installedName, version: '1.0.0', type: 'module', exports: './index.js', dsh: { bundle: { patch: './bundle.yml' } },
    }))
    writeFileSync(join(installedPlugin, 'index.js'), `
export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke-installed',
    handler(_request, response) { response.end('installed plugin ready') } }))
}
`)
    writeFileSync(join(installedPlugin, 'bundle.yml'), `- insert:\n    - id: ${installedName}\n      name: ${installedName}\n      inject: [webServer]\n`)
    appendFileSync(join(profile, 'pnpm-workspace.yaml'), 'offline: true\nupdateNotifier: false\n')
    const cli = join(runtimeDir, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
    const version = await promisify(execFile)(node, ['--expose-internals', cli, '--version'], {
      cwd: home, env: { ...hostEnvironment, ELECTRON_RUN_AS_NODE: '1' }, timeout: 30_000, windowsHide: true,
    })
    if (version.stdout.trim() !== displayProductVersion(runtime.release.version)) {
      throw new Error(`desktop runtime: CLI version ${version.stdout.trim()} differs from ${runtime.release.version}`)
    }
    const runCli = (args: string[]) => promisify(execFile)(node,
      ['--expose-internals', cli, 'plugin', '--profile', 'desktop', ...args],
      { cwd: home, env: { ...hostEnvironment, ELECTRON_RUN_AS_NODE: '1' }, timeout: 120_000, windowsHide: true })
    await runCli(['add', `file:${installedPlugin}`, '--offline', '--ignore-scripts'])
    const installedEntry = join(profile, 'node_modules', installedName, 'index.js')
    if (readFileSync(installedEntry, 'utf8') !== readFileSync(join(installedPlugin, 'index.js'), 'utf8')) {
      throw new Error('desktop runtime: CLI did not install the local plugin')
    }
    await runCli(['remove', installedName])
    if (existsSync(installedEntry)) throw new Error('desktop runtime: CLI did not remove the local plugin')
    console.log('desktop runtime: CLI offline plugin installation and removal passed')
    const primary = join(resourcesRuntime, 'primary-runtime')
    const primaryManifest = await readPrimaryRuntime(primary)
    if (primaryManifest.desktopVersion !== runtime.release.version) throw new Error('desktop runtime: primary payload version differs from the release')
    console.log(`desktop runtime: CLI and primary payload version ${displayProductVersion(runtime.release.version)} matched`)
    const dependencies = workspaceDependencyPaths(primary, primaryManifest)
    await promisify(execFile)(dependencies.python, ['-I', '-B',
      fileURLToPath(new URL('../tests/fixtures/office-conversion-inputs.py', import.meta.url)), home],
    { env: environment, timeout: 120_000, windowsHide: true })
    const inputs = ['docx', 'xlsx', 'pptx'].map(extension => ({ extension,
      bytes: readFileSync(join(home, `input.${extension}`)).toString('base64') }))
    const image = readFileSync(fileURLToPath(new URL('../tests/fixtures/smoke-image.png', import.meta.url))).toString('base64')
    const cordis = runtime.sharedPackages.find(entry => entry.name === '@deepseek-ai/cordis')
    if (cordis === undefined) throw new Error('desktop runtime: missing shared Cordis package')
    writeFileSync(join(plugin, 'package.json'), JSON.stringify({
      name: pluginName, version: '1.0.0', type: 'module', exports: './index.js',
      peerDependencies: { '@deepseek-ai/cordis': cordis.version }, dsh: { bundle: { patch: './bundle.yml' } },
    }))
    writeFileSync(join(plugin, 'index.js'), `
import { Context } from '@deepseek-ai/cordis'
import { DeepSeekHarness } from '@deepseek-ai/dsh-sdk-client'
import { inspect } from 'node:util'
import { readFile } from 'node:fs/promises'
export function apply(ctx) {
  if (!(ctx instanceof Context)) throw new Error('desktop runtime: external plugin loaded another Cordis instance')
  if (typeof DeepSeekHarness !== 'function') throw new Error('desktop runtime: external plugin cannot load the shared SDK client')
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke',
    handler(_request, response) { response.end('plugin route ready') } }))
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke-presets',
    async handler(_request, response) {
      try {
        const registered = await ctx.agentPresets.list()
        const selectable = await ctx.agentPresets.remoteExportList()
        response.end(JSON.stringify({ registered, selectable: selectable.presets }))
      }
      catch (error) { response.statusCode = 500; response.end(inspect(error, { depth: 5 })) }
    } }))
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke-distribution',
    handler(_request, response) {
      response.end(JSON.stringify({ nativeAnalysis: ctx.get('rea') !== undefined }))
    } }))
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke-attachments',
    async handler(_request, response) {
      try {
        const [ref] = await ctx.attachments.saveImages([{
          data: Buffer.from(${JSON.stringify(image)}, 'base64'), mediaType: 'image/png', name: 'smoke.png',
        }])
        const stored = await ctx.attachments.readImage(ref)
        const request = await ctx.attachments.readImageRequest(ref, {
          width: ${ATTACHMENT_PROBE_REQUEST_EDGE}, height: ${ATTACHMENT_PROBE_REQUEST_EDGE},
          maxImageBytes: 4 * 1024 * 1024, imageTargetBytes: 2 * 1024 * 1024,
        })
        const saved = await ctx.attachments.saveFile({ data: Buffer.from(${JSON.stringify(ATTACHMENT_PROBE_FILE_TEXT)}), name: 'smoke.txt' })
        const chunks = []
        for await (const chunk of ctx.attachments.readFileStream(saved)) chunks.push(Buffer.from(chunk))
        response.end(JSON.stringify({
          image: { mediaType: ref.mediaType, width: ref.width, height: ref.height, storedBytes: stored.data.byteLength,
            request: { mediaType: request.mediaType, width: request.width, height: request.height, depth: request.depth, space: request.space } },
          file: { bytes: saved.bytes, text: Buffer.concat(chunks).toString('utf8') },
        }))
      } catch (error) { response.statusCode = 500; response.end(inspect(error, { depth: 5 })) }
    } }))
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke-install',
    async handler(_request, response) {
      try {
        response.end(JSON.stringify(await ctx.pluginManager.installBundle(${JSON.stringify(installedPlugin)})))
      } catch (error) {
        response.statusCode = 500
        response.end(inspect(error, { depth: 5 }))
      }
    } }))
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke-skills',
    async handler(_request, response) {
      try {
        const names = ${JSON.stringify(OFFICE_SKILLS)}
        const listed = new Set((await ctx.skills.list()).map(skill => skill.name))
        const loaded = await Promise.all(names.map(async name => {
          const skill = listed.has(name) ? await ctx.skills.get(name) : undefined
          return { name, bytes: skill?.content.length ?? 0 }
        }))
        response.end(JSON.stringify(loaded))
      } catch (error) {
        response.statusCode = 500
        response.end(inspect(error, { depth: 5 }))
      }
    } }))
  for (const input of ${JSON.stringify(inputs)}) {
    ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke-office/' + input.extension,
      async handler(_request, response) {
        try {
          const bytes = Buffer.from(input.bytes, 'base64')
          const result = await ctx.officeKit.convert({ extension: input.extension, priority: 'foreground',
            source: { key: 'desktop-smoke-' + input.extension, version: 'fixture', bytes: bytes.length,
              async read() { return { bytes, version: 'fixture' } } } })
          response.end(Buffer.from(result.pdf))
        } catch (error) {
          response.statusCode = 500
          response.end(inspect(error, { depth: 5 }))
        }
      } }))
    ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/desktop-smoke-office-operations/' + input.extension,
      async handler(_request, response) {
        try {
          const bytes = Buffer.from(input.bytes, 'base64')
          const source = (operation) => ({ key: 'desktop-smoke-' + operation + '-' + input.extension, version: 'fixture', bytes: bytes.length,
            async read() { return { bytes, version: 'fixture' } } })
          const rendered = await ctx.officeKit.renderImages({ extension: input.extension, source: source('images'),
            maxImages: 4, maxPixels: 16777216, maxDimension: 8192, maxBytes: 64 * 1024 * 1024 })
          const format = { docx: 'odt', xlsx: 'ods', pptx: 'odp' }[input.extension]
          const converted = await ctx.officeKit.convertTo({ extension: input.extension, format,
            source: source('convert'), output: { owner: 'desktop-smoke', name: 'converted.' + format } })
          const recalculated = input.extension === 'xlsx'
            ? await ctx.officeKit.recalculate({ extension: 'xlsx', format: 'xlsx', source: source('recalculate'),
              output: { owner: 'desktop-smoke', name: 'recalculated.xlsx' } })
            : undefined
          response.end(JSON.stringify({
            images: rendered.images.map(image => Buffer.from(image.png.subarray(0, 8)).toString('hex')),
            converted: (await readFile(converted.path)).subarray(0, 4).toString('hex'),
            recalculated: recalculated === undefined ? null : (await readFile(recalculated.path)).subarray(0, 4).toString('hex'),
          }))
        } catch (error) {
          response.statusCode = 500
          response.end(inspect(error, { depth: 5 }))
        }
      } }))
  }
}
`)
    writeFileSync(join(plugin, 'bundle.yml'), '- insert:\n    - id: desktop-runtime-smoke-plugin\n      name: desktop-runtime-smoke-plugin\n      inject: [webServer, officeKit, skills, pluginManager, agentPresets, attachments]\n')
    cpSync(plugin, join(profile, 'node_modules', pluginName), { recursive: true })
    const manifest = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      dsh: { profile: { bundles: string[] } }
    }
    manifest.dependencies = { ...manifest.dependencies, [pluginName]: `file:${plugin}` }
    manifest.dsh.profile.bundles.push(pluginName)
    writeFileSync(join(profile, 'package.json'), JSON.stringify(manifest))
    writeFileSync(join(profile, 'cordis.patch.yml'), '- id: webserver\n  config:\n    host: 127.0.0.1\n    port: 0\n')
    const ready = await Promise.race([host.start(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => { reject(new Error(`desktop runtime: Host readiness exceeded 120 seconds${host.stderrTail() === '' ? '' : `: ${host.stderrTail()}`}`)) }, 120_000)
    })])
    clearTimeout(timer)
    const cookie = ready.authenticationCookie
    const response = await fetch(new URL('/', ready.url), { headers: { cookie } })
    if (response.status !== 200 || !(await response.text()).includes('<html')) {
      throw new Error('desktop runtime: packaged frontend smoke failed')
    }
    const pluginResponse = await fetch(new URL('/desktop-smoke', ready.url), { headers: { cookie } })
    if (!pluginResponse.ok || await pluginResponse.text() !== 'plugin route ready') {
      throw new Error(`desktop runtime: smoke plugin did not serve its readiness response (HTTP ${pluginResponse.status})`)
    }
    const presetResponse = await fetch(new URL('/desktop-smoke-presets', ready.url), { headers: { cookie }, signal: AbortSignal.timeout(30000) })
    if (!presetResponse.ok) throw new Error(`desktop runtime: preset inspection failed: ${await presetResponse.text()}`)
    const row = z.object({ id: z.string(), broken: z.string().optional() })
    const { registered: presets, selectable } = z.object({
      registered: z.array(row), selectable: z.array(row.extend({ order: z.number().optional(), isDefault: z.boolean() })),
    }).parse(await presetResponse.json())
    for (const id of ['ptc', 'minimal']) {
      const legacy = presets.find(mode => mode.id === id)
      if (!legacy || legacy.broken !== undefined || selectable.some(mode => mode.id === id)) {
        throw new Error(`desktop runtime: historical preset ${id} must be available for existing Sessions and hidden from new ones`)
      }
    }
    const modeReport = assessPrimaryModes(selectable)
    console.log('desktop runtime: selectable mode comparison', JSON.stringify(modeReport))
    const defaults = selectable.filter(mode => mode.isDefault)
    if (defaults.length !== 1 || defaults[0]?.id !== 'standard' || !modeReport.visible.includes('writing')
      || modeReport.unexpected.length || modeReport.unavailable.length) {
      const reasons = selectable.filter(mode => mode.broken !== undefined).map(mode => ({ id: mode.id, broken: mode.broken }))
      throw new Error(`desktop runtime: unexpected or unavailable selectable mode, or incorrect default: ${JSON.stringify({ modeReport, reasons })}`)
    }
    if (!modeReport.matches) throw new Error(`desktop runtime: incomplete DSHU product roster: ${JSON.stringify(modeReport)}`)
    const distribution = await fetch(new URL('/desktop-smoke-distribution', ready.url), { headers: { cookie }, signal: AbortSignal.timeout(30000) })
    if (!distribution.ok) throw new Error('desktop runtime: distribution inspection failed')
    z.object({ nativeAnalysis: z.literal(true) }).parse(await distribution.json())
    const attachments = await fetch(new URL('/desktop-smoke-attachments', ready.url), {
      headers: { cookie }, signal: AbortSignal.timeout(120_000),
    })
    if (!attachments.ok) throw new Error(`desktop runtime: attachment round-trip failed: ${await attachments.text()}`)
    const probe = z.object({
      image: z.object({ mediaType: z.string(), width: z.number(), height: z.number(), storedBytes: z.number(),
        request: z.object({ mediaType: z.string(), width: z.number(), height: z.number(), depth: z.string(), space: z.string() }) }),
      file: z.object({ bytes: z.number(), text: z.string() }),
    }).parse(await attachments.json())
    assertAttachmentProbe(probe)
    console.log('desktop runtime: image normalization, request image and file attachment round-trip passed')
    const installation = await fetch(new URL('/desktop-smoke-install', ready.url), {
      headers: { cookie }, signal: AbortSignal.timeout(120_000),
    })
    const installationResult = await installation.text()
    const installed = await fetch(new URL('/desktop-smoke-installed', ready.url), { headers: { cookie } })
    if (!installation.ok || !installed.ok || await installed.text() !== 'installed plugin ready') {
      throw new Error(`desktop runtime: bundled pnpm plugin installation failed: ${installationResult}`)
    }
    const skills = await fetch(new URL('/desktop-smoke-skills', ready.url), { headers: { cookie }, signal: AbortSignal.timeout(120_000) })
    if (!skills.ok) throw new Error(`desktop runtime: Office skill loading failed: ${await skills.text()}`)
    const loadedSkills = await skills.json() as { name: string; bytes: number }[]
    assertOfficeSkillsLoadable(loadedSkills)
    console.log('desktop runtime: packaged Office skills listed and loaded')
    for (const { extension } of inputs) {
      const converted = await fetch(new URL(`/desktop-smoke-office/${extension}`, ready.url), {
        headers: { cookie }, signal: AbortSignal.timeout(120_000),
      })
      if (!converted.ok) throw new Error(`desktop runtime: ${extension} conversion failed: ${await converted.text()}`)
      const pdf = Buffer.from(await converted.arrayBuffer())
      if (!/^%PDF-\d\.\d/u.test(pdf.subarray(0, 8).toString())
        || !pdf.subarray(-1024).toString().trimEnd().endsWith('%%EOF')) {
        throw new Error(`desktop runtime: invalid ${extension} PDF output`)
      }
    }
    for (const { extension } of inputs) {
      const operations = await fetch(new URL(`/desktop-smoke-office-operations/${extension}`, ready.url), {
        headers: { cookie }, signal: AbortSignal.timeout(240_000),
      })
      if (!operations.ok) throw new Error(`desktop runtime: ${extension} Office operations failed: ${await operations.text()}`)
      const result = await operations.json() as { images: string[]; converted: string; recalculated: string | null }
      // PNG images, then ZIP containers for OpenDocument and XLSX outputs.
      if (result.images.length === 0 || result.images.some(signature => signature !== '89504e470d0a1a0a')
        || result.converted !== '504b0304' || (extension === 'xlsx' ? result.recalculated !== '504b0304' : result.recalculated !== null)) {
        throw new Error(`desktop runtime: invalid ${extension} Office operation output: ${JSON.stringify(result)}`)
      }
    }
    console.log('desktop runtime: DOCX, XLSX, PPTX to PDF, image rendering, conversion, and recalculation passed')
  } finally {
    clearTimeout(timer)
    try { await host.stop() } finally {
      await rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 })
    }
  }
}
