import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import * as SkillPlaybooks from '@deepseek-ai/dsh-skill-playbooks'
import { describe, expect, it } from 'vitest'

const assets = fileURLToPath(new URL('../assets/', import.meta.url))
const scripts = join(assets, 'shared', 'scripts')

async function withContext(run: (ctx: Context) => Promise<void>, packs: ('security' | 'reverse' | 'writing')[]): Promise<void> {
  const ctx = new Context()
  try {
    await ctx.plugin(SkillRegistry)
    await ctx.plugin(SkillPlaybooks, { packs })
    await run(ctx)
  } finally {
    await ctx.fiber.dispose()
  }
}

const securityTurn = 'Every turn runs at least one real command or request before stating a result, '
  + 'and the conclusion cites that output. A fact a tool can retrieve is retrieved, not guessed.'
const reverseTurn = 'For the rest of the turn, a conclusion names the workbench calls that support it: '
  + '`open_binary`, strings, a procedure, or a cross-reference. '
  + 'Speculation is a separate sentence from what those calls showed.'
const writingPage = 'On the page you hand back: open on a concrete place, object, or action; '
  + 'put subtext in the dialogue; let sentence length follow the tension; do not end by summarizing the feeling.'

function skillBodies(pack: string): string[] {
  return readdirSync(join(assets, pack), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => readFileSync(join(assets, pack, entry.name, 'SKILL.md'), 'utf8'))
}

describe('playbook provider', () => {
  it('keeps each pack manual on the same required action as its persona', () => {
    const preset = (name: string) => readFileSync(
      fileURLToPath(new URL(`../../../bundle/web-app/presets/${name}.patch.yml`, import.meta.url)),
      'utf8',
    )
    expect(preset('security')).toContain(securityTurn)
    expect(preset('reverse')).toContain(reverseTurn)
    expect(preset('writing')).toContain(writingPage)
    for (const body of skillBodies('security')) expect(body).toContain(securityTurn)
    for (const body of skillBodies('reverse')) expect(body).toContain(reverseTurn)
    for (const name of ['writing-craft', 'writing-voice', 'writing-scene']) {
      expect(readFileSync(join(assets, 'writing', name, 'SKILL.md'), 'utf8')).toContain(writingPage)
    }
  })

  it('mounts only the configured pack and sorts the catalog by name', async () => {
    await withContext(async (ctx) => {
      const catalog = await ctx.skills.list()
      expect(catalog.length).toBeGreaterThan(0)
      expect(catalog.every(skill => skill.name.startsWith('security-'))).toBe(true)
      expect(catalog.map(skill => skill.name)).toEqual([...catalog.map(skill => skill.name)].sort((a, b) => a.localeCompare(b)))
      for (const skill of catalog) {
        expect(skill).toMatchObject({
          source: 'bundled',
          provider: 'dsh-playbooks',
          invocation: { modelInvocable: true, userInvocable: true },
        })
        expect(skill.description.length).toBeGreaterThan(20)
        expect(skill.description.length).toBeLessThanOrEqual(500)
      }
    }, ['security'])
  })

  it('exposes the reverse and writing packs without leaking names across packs', async () => {
    await withContext(async (ctx) => {
      const names = (await ctx.skills.list()).map(skill => skill.name)
      expect(names).toContain('reverse-triage')
      expect(names).not.toContain('security-recon')
    }, ['reverse'])
    await withContext(async (ctx) => {
      const names = (await ctx.skills.list()).map(skill => skill.name)
      expect(names).toContain('writing-scene')
      expect(names).not.toContain('reverse-triage')
    }, ['writing'])
  })

  it('loads a body from disk with a directory resource base', async () => {
    await withContext(async (ctx) => {
      const skill = await ctx.skills.get('security-engagement')
      expect(skill?.content).toContain('Security engagement playbook')
      expect(skill?.resourceBase).toEqual({
        kind: 'directory',
        path: join(assets, 'security', 'security-engagement').split(sep).join('/'),
      })
      const raw = await readFile(join(assets, 'security', 'security-engagement', 'SKILL.md'), 'utf8')
      const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/u, '').trim()
      expect(skill?.content).toBe(body)
    }, ['security'])
  })

  it('registers nothing when no pack is requested', async () => {
    await withContext(async (ctx) => {
      expect(await ctx.skills.list()).toEqual([])
    }, [])
  })

  it('removes every candidate on disposal', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SkillRegistry)
      const fiber = await ctx.plugin(SkillPlaybooks, { packs: ['writing'] })
      expect((await ctx.skills.list()).length).toBeGreaterThan(0)
      await fiber.dispose()
      expect(await ctx.skills.list()).toEqual([])
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('fails loud for a missing pack and a relative asset root', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SkillRegistry)
      expect(() => { SkillPlaybooks.apply(ctx, { packs: ['security'], assetRoot: join(tmpdir(), 'dsh-playbooks-absent') }) }).toThrow(/missing at/u)
      expect(() => { SkillPlaybooks.apply(ctx, { packs: ['security'], assetRoot: 'assets' }) }).toThrow(/absolute/u)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('rejects malformed playbook assets instead of silently mounting them', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-playbooks-invalid-'))
    const ctx = new Context()
    try {
      await mkdir(join(root, 'security', 'broken-skill'), { recursive: true })
      await writeFile(join(root, 'security', 'broken-skill', 'SKILL.md'), '# no frontmatter\n')
      await ctx.plugin(SkillRegistry)
      expect(() => { SkillPlaybooks.apply(ctx, { packs: ['security'], assetRoot: root }) }).toThrow(/frontmatter/u)
    } finally {
      await ctx.fiber.dispose()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('loads through a real cordis.yml composition', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-playbooks-'))
    const ctx = new Context()
    try {
      const configPath = join(root, 'cordis.yml')
      await writeFile(configPath, [
        "- name: '@deepseek-ai/dsh-skill'",
        "- name: '@deepseek-ai/dsh-skill-playbooks'",
        '  config:',
        '    packs:',
        '      - reverse',
        '',
      ].join('\n'))
      ctx.baseUrl = pathToFileURL(root).href + '/'
      await ctx.plugin(Loader)
      ctx.loader.builtins.include = Include
      const modules = new Map<string, unknown>([
        ['@deepseek-ai/dsh-skill', SkillRegistry],
        ['@deepseek-ai/dsh-skill-playbooks', SkillPlaybooks],
      ])
      ctx.loader.internal = {
        version: 'v2',
        loadCache: new Map(),
        register() { throw new Error('unexpected register') },
        getOrCreateModuleJob() { throw new Error('unexpected module job') },
        resolveSync() { throw new Error('unexpected resolveSync') },
        load() { throw new Error('unexpected load') },
        async import(specifier: string) {
          if (!modules.has(specifier)) throw new Error(`Unexpected Loader import: ${specifier}`)
          return modules.get(specifier)
        },
      }
      await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
      await ctx.loader.await()
      const names = (await ctx.skills.list()).map(skill => skill.name)
      expect(names).toContain('reverse-casebook')
      expect(names).not.toContain('writing-craft')
    } finally {
      await ctx.fiber.dispose()
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe('playbook scripts', () => {
  const casefile = join(scripts, 'casefile.mjs')

  function runCase(root: string, args: string[]): { code: number; stdout: string; stderr: string } {
    try {
      const stdout = execFileSync(process.execPath, [casefile, ...args, '--root', root], { encoding: 'utf8', stdio: 'pipe' })
      return { code: 0, stdout, stderr: '' }
    } catch (error) {
      const failure = error as { status?: number; stdout?: string; stderr?: string }
      return { code: failure.status ?? 1, stdout: failure.stdout ?? '', stderr: failure.stderr ?? '' }
    }
  }

  it('maintains an engagement ledger and renders a report', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-casefile-'))
    try {
      const initPath = runCase(root, ['init', '--kind', 'security', '--slug', 'acme', '--objective', 'prove the ledger']).stdout.trim()
      expect(initPath).toBe(join(root, '.security', 'acme', 'case.json'))
      const target = JSON.parse(runCase(root, ['target', 'add', '--slug', 'acme', '--value', '10.0.0.5', '--label', 'web01']).stdout) as { id: string }
      expect(target.id).toBe('T-0001')
      const evidence = JSON.parse(runCase(root, ['evidence', 'add', '--slug', 'acme', '--type', 'http', '--ref', 'GET /api']).stdout) as { id: string }
      expect(evidence.id).toBe('E-0001')
      const finding = JSON.parse(runCase(root, [
        'finding', 'add', '--slug', 'acme', '--title', 'IDOR', '--severity', 'high', '--evidence', 'E-0001', '--cvss', '8.1',
      ]).stdout) as { id: string; severity: string }
      expect(finding).toMatchObject({ id: 'F-0001', severity: 'high' })
      const status = runCase(root, ['status', '--slug', 'acme']).stdout
      expect(status).toContain('targets: 1')
      expect(status).toContain('findings: 1')
      const report = runCase(root, ['report', '--slug', 'acme']).stdout
      expect(report).toContain('## Findings')
      expect(report).toContain('| F-0001 | IDOR | high | 8.1 |')
      expect(report).toContain('E-0001')
      const written = runCase(root, ['report', '--slug', 'acme', '--out', join(root, 'out', 'report.md')]).stdout.trim()
      expect(await readFile(written, 'utf8')).toContain('IDOR')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('rejects an unknown evidence reference and an unknown severity', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-casefile-invalid-'))
    try {
      runCase(root, ['init', '--slug', 'acme'])
      const severity = runCase(root, ['finding', 'add', '--slug', 'acme', '--title', 'x', '--severity', 'urgent'])
      expect(severity.code).toBe(2)
      expect(severity.stderr).toMatch(/severity/u)
      const evidence = runCase(root, ['finding', 'add', '--slug', 'acme', '--title', 'x', '--severity', 'high', '--evidence', 'E-9999'])
      expect(evidence.code).toBe(2)
      expect(evidence.stderr).toMatch(/unknown evidence/u)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('refuses to overwrite an existing case', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-casefile-init-'))
    try {
      expect(runCase(root, ['init', '--slug', 'acme', '--objective', 'first']).code).toBe(0)
      const again = runCase(root, ['init', '--slug', 'acme', '--objective', 'second'])
      expect(again.code).toBe(2)
      expect(again.stderr).toMatch(/already exists/u)
      const ledger = JSON.parse(await readFile(join(root, '.security', 'acme', 'case.json'), 'utf8')) as { objective: string }
      expect(ledger.objective).toBe('first')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('numbers a new record after the highest stored id', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-casefile-ids-'))
    const casePath = join(root, '.security', 'acme', 'case.json')
    try {
      runCase(root, ['init', '--slug', 'acme'])
      for (const value of ['10.0.0.5', '10.0.0.6', '10.0.0.7']) {
        runCase(root, ['target', 'add', '--slug', 'acme', '--value', value])
      }
      runCase(root, ['evidence', 'add', '--slug', 'acme', '--kind', 'http', '--ref', 'GET /api'])
      runCase(root, ['evidence', 'add', '--slug', 'acme', '--kind', 'http', '--ref', 'GET /admin'])

      // The Host deletes a record; the stored ids keep their numbering.
      const ledger = JSON.parse(await readFile(casePath, 'utf8')) as {
        targets: { id: string }[]
        evidence: { id: string }[]
      }
      ledger.targets = ledger.targets.filter(target => target.id !== 'T-0002')
      ledger.targets.push({ id: 'T-abc' })
      ledger.evidence = ledger.evidence.filter(entry => entry.id !== 'E-0001')
      await writeFile(casePath, `${JSON.stringify(ledger, null, 2)}\n`)

      const target = JSON.parse(runCase(root, ['target', 'add', '--slug', 'acme', '--value', '10.0.0.8']).stdout) as { id: string }
      expect(target.id).toBe('T-0004')
      const evidence = JSON.parse(runCase(root, ['evidence', 'add', '--slug', 'acme', '--kind', 'http', '--ref', 'GET /admin/keys']).stdout) as { id: string }
      expect(evidence.id).toBe('E-0003')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('rejects a slug that leaves the case store', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-casefile-slug-'))
    try {
      for (const slug of ['..', '.']) {
        const init = runCase(root, ['init', '--slug', slug])
        expect(init.code).toBe(2)
        expect(init.stderr).toMatch(/may not be "\." or "\.\."/u)
        const status = runCase(root, ['status', '--slug', slug])
        expect(status.code).toBe(2)
        expect(status.stderr).toMatch(/may not be "\." or "\.\."/u)
      }
      expect(existsSync(join(root, 'case.json'))).toBe(false)
      expect(existsSync(join(root, '.reverse', 'case.json'))).toBe(false)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('records the evidence kind from --kind and keeps --type as an alias', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-casefile-kind-'))
    try {
      runCase(root, ['init', '--slug', 'acme'])
      const kinded = JSON.parse(runCase(root, ['evidence', 'add', '--slug', 'acme', '--kind', 'http', '--ref', 'GET /api']).stdout) as { kind: string }
      expect(kinded.kind).toBe('http')
      const preferred = JSON.parse(runCase(root, ['evidence', 'add', '--slug', 'acme', '--kind', 'http', '--type', 'trace', '--ref', 'GET /admin']).stdout) as { kind: string }
      expect(preferred.kind).toBe('http')
      const aliased = JSON.parse(runCase(root, ['evidence', 'add', '--slug', 'acme', '--type', 'trace', '--ref', 'c.log']).stdout) as { kind: string }
      expect(aliased.kind).toBe('trace')
      const storeName = JSON.parse(runCase(root, ['evidence', 'add', '--slug', 'acme', '--kind', 'reverse', '--ref', 'GET /reverse']).stdout) as { kind: string }
      expect(storeName.kind).toBe('reverse')
      const fallback = JSON.parse(runCase(root, ['evidence', 'add', '--slug', 'acme', '--ref', 'plain']).stdout) as { kind: string }
      expect(fallback.kind).toBe('note')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('refuses a write when the ledger changed on disk', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-casefile-conflict-'))
    const directory = join(root, '.security', 'acme')
    const casePath = join(directory, 'case.json')
    try {
      let refused = false
      for (let attempt = 0; attempt < 3 && !refused; attempt += 1) {
        await mkdir(directory, { recursive: true })
        const now = new Date().toISOString()
        const ledger = {
          version: 1,
          kind: 'security',
          slug: 'acme',
          objective: 'concurrent write',
          createdAt: now,
          updatedAt: now,
          // A large ledger keeps the write window open long enough for the
          // competing writer to land before the script renames its copy.
          targets: [{ id: 'T-0001', value: 'x'.repeat(32 * 1024 * 1024), label: '', note: '', addedAt: now }],
          evidence: [],
          findings: [],
          notes: [],
        }
        await writeFile(casePath, `${JSON.stringify(ledger, null, 2)}\n`)

        const child = spawn(process.execPath, [casefile, 'target', 'add', '--slug', 'acme', '--value', '10.0.0.5', '--root', root], {
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        let stderr = ''
        child.stderr.setEncoding('utf8')
        child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
        const finished = new Promise<number>((resolve) => { child.on('close', (code) => { resolve(code ?? 1) }) })

        const deadline = Date.now() + 20000
        let writing = false
        while (Date.now() < deadline && !writing) {
          const entries = await readdir(directory)
          writing = entries.some(name => name.startsWith('.case.') && name.endsWith('.tmp'))
          if (!writing) await new Promise(resolve => setTimeout(resolve, 1))
        }
        if (!writing) {
          await finished
          continue
        }

        writeFileSync(casePath, `${JSON.stringify({ ...ledger, targets: [], hostEdit: 'kept' }, null, 2)}\n`)
        const code = await finished
        if (code !== 1) continue
        refused = true
        expect(stderr).toMatch(/changed on disk/u)
        expect(stderr).toMatch(/re-read/u)
        const kept = JSON.parse(await readFile(casePath, 'utf8')) as { hostEdit?: string }
        expect(kept.hostEdit).toBe('kept')
        expect((await readdir(directory)).filter(name => name.endsWith('.tmp'))).toEqual([])
      }
      expect(refused).toBe(true)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }, 30000)

  it('inventories a sample with real hashes and format detection', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-sample-'))
    const sample = join(scripts, 'sample.mjs')
    try {
      const body = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.from('MARKER_STRING_XYZ'.repeat(15), 'latin1')])
      const path = join(root, 'sample.bin')
      await writeFile(path, body)
      const inventory = JSON.parse(execFileSync(process.execPath, [sample, path, '--max', '5'], { encoding: 'utf8' })) as {
        size: number
        format: string
        hashes: { sha256: string }
        entropy: number
        strings: string[]
      }
      expect(inventory.size).toBe(body.length)
      expect(inventory.format).toBe('PE')
      expect(inventory.hashes.sha256).toBe(createHash('sha256').update(body).digest('hex'))
      expect(inventory.entropy).toBeGreaterThan(0)
      expect(inventory.strings.some(value => value.includes('MARKER_STRING_XYZ'))).toBe(true)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})

describe('asset integrity', () => {
  const packs = ['security', 'reverse', 'writing'] as const
  const presets = fileURLToPath(new URL('../../../bundle/web-app/presets/', import.meta.url))

  it('ships every file a playbook points at', async () => {
    for (const pack of packs) {
      const directories = (await readdir(join(assets, pack), { withFileTypes: true }))
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name)
      expect(directories.length).toBeGreaterThan(0)
      for (const directory of directories) {
        const raw = await readFile(join(assets, pack, directory, 'SKILL.md'), 'utf8')
        const references = [...raw.matchAll(/(?:references|templates)\/[A-Za-z0-9._/-]+\.md/gu)].map(match => match[0])
        for (const reference of references) {
          const content = await readFile(join(assets, pack, directory, reference), 'utf8')
          expect(content.length, `${pack}/${directory} -> ${reference}`).toBeGreaterThan(0)
        }
        const scriptNames = [...raw.matchAll(/(?:\.\.\/\.\.\/)?shared\/scripts\/([A-Za-z0-9._-]+\.mjs)/gu)].flatMap(match => match[1] ?? [])
        for (const script of scriptNames) {
          const content = await readFile(join(scripts, script), 'utf8')
          expect(content.length, `${pack}/${directory} -> ${script}`).toBeGreaterThan(0)
        }
      }
    }
  })

  it('mounts the matching pack in each specialized preset', async () => {
    for (const pack of packs) {
      const raw = await readFile(join(presets, `${pack}.patch.yml`), 'utf8')
      expect(raw).toContain('id: skill-playbooks')
      expect(raw).toContain("name: '@deepseek-ai/dsh-skill-playbooks'")
      const start = raw.indexOf('id: skill-playbooks')
      expect(raw.slice(start, start + 400)).toContain(`- ${pack}`)
      for (const match of raw.matchAll(/shared\/scripts\/[A-Za-z0-9._-]+\.mjs/gu)) {
        const start = Math.max(0, (match.index ?? 0) - 6)
        expect(raw.slice(start, (match.index ?? 0) + match[0].length), `${pack} preset script path`)
          .toMatch(/^\.\.\/\.\.\/shared\/scripts\//u)
      }
    }
    const standard = await readFile(join(presets, 'standard.patch.yml'), 'utf8')
    expect(standard).not.toContain('dsh-skill-playbooks')
  })

  it('rewrites Electron app.asar asset directories to app.asar.unpacked in resourceBase', async () => {
    const tmp = await mkdtemp(join(tmpdir(), 'dsh-playbooks-asar-'))
    const asarAssets = join(tmp, 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-skill-playbooks', 'assets')
    const skillDir = join(asarAssets, 'security', 'security-probe')
    await mkdir(skillDir, { recursive: true })
    await writeFile(join(skillDir, 'SKILL.md'), '---\nname: security-probe\ndescription: Probe skill inside simulated Electron archive.\n---\n\nBody.\n')
    const ctx = new Context()
    try {
      await ctx.plugin(SkillRegistry)
      await ctx.plugin(SkillPlaybooks, { packs: ['security'], assetRoot: asarAssets, securityReferences: false })
      const [skill] = await ctx.skills.list()
      expect(skill?.resourceBase).toEqual({
        kind: 'directory',
        path: join(tmp, 'resources', 'app.asar.unpacked', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-skill-playbooks', 'assets', 'security', 'security-probe').split(sep).join('/'),
      })
    } finally {
      await ctx.fiber.dispose()
      await rm(tmp, { recursive: true, force: true })
    }
  })
})
