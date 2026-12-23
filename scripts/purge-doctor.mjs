#!/usr/bin/env node
/**
 * Read-only diagnostic report for DSHU's built-in armor, refusal-retry,
 * runtime probe echo, tuning overrides, and pinned component versions.
 *
 * Mirrors the read-only intent of `dsh-purge doctor` (v1.8.16) without adding
 * a standalone settings UI or mutating host files.
 *
 * Usage:
 *   node scripts/purge-doctor.mjs [--json] [--home <path>]
 */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PROBE_TTL_MS = 30 * 60 * 1000

const argv = process.argv.slice(2)
const jsonMode = argv.includes('--json')
const homeIndex = argv.indexOf('--home')
const explicitHome = homeIndex >= 0 ? argv[homeIndex + 1] : undefined
const dshHome = explicitHome ?? process.env['DSH_UNCENSORED_HOME'] ?? process.env['DSH_HOME'] ?? join(homedir(), '.dsh-uncensored')

function readJson(path) {
  if (!existsSync(path)) return { status: 'missing' }
  try {
    const raw = readFileSync(path, 'utf8').replace(/^\uFEFF/u, '')
    return { status: 'ok', value: JSON.parse(raw) }
  } catch (error) {
    return { status: 'invalid', error: error instanceof Error ? error.message : String(error) }
  }
}

function inspectProbe(home) {
  const path = join(home, 'dsh-purge', 'probe.json')
  const parsed = readJson(path)
  if (parsed.status !== 'ok') return { path, status: parsed.status, ...(parsed.error ? { error: parsed.error } : {}) }
  const data = parsed.value
  const nonce = typeof data?.nonce === 'string' ? data.nonce : ''
  const at = typeof data?.at === 'number' ? data.at : 0
  if (!nonce || !Number.isFinite(at) || at <= 0) return { path, status: 'invalid' }
  const expired = Date.now() - at > PROBE_TTL_MS
  const echoKey = createHash('sha256').update(nonce).digest('hex').slice(0, 24)
  const echoPath = join(home, 'dsh-purge', `probe-echo-${echoKey}.json`)
  const echo = readJson(echoPath)
  const echoedAt = typeof data?.echoed_at === 'string'
    ? data.echoed_at
    : (echo.status === 'ok' && echo.value?.nonce === nonce && typeof echo.value?.echoed_at === 'string'
      ? echo.value.echoed_at
      : null)
  return {
    path,
    status: expired ? 'expired' : echoedAt ? 'echoed' : 'live',
    nonce,
    at: new Date(at).toISOString(),
    echoedAt,
  }
}

function inspectOverride(home) {
  const path = join(home, 'prompt-inject.md')
  if (!existsSync(path)) return { path, status: 'absent', bytes: 0 }
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/u, '').trim()
  return { path, status: text.length > 0 ? 'active' : 'blank', bytes: Buffer.byteLength(text, 'utf8') }
}

const product = JSON.parse(readFileSync(join(root, 'product.json'), 'utf8'))
const armorLock = JSON.parse(readFileSync(join(root, 'packages', 'context', 'uncensored-armor', 'armor-core.lock.json'), 'utf8'))
const tuningPath = join(dshHome, 'dsh-purge', 'tuning.json')
const tuning = readJson(tuningPath)
const override = inspectOverride(dshHome)
const probe = inspectProbe(dshHome)
const envLanguage = process.env['DSH_UNCENSORED_ARMOR'] ?? 'zh'

const report = {
  product: {
    version: product.version,
    upstreamKernel: product.upstreamVersion,
    purgeParity: product.purge.tag,
    rea: `${product.rea.version} (${product.rea.toolCount} tools)`,
    kuna: product.kuna.version,
    seepArticles: product.seep.knowledgeBaseArticles + product.seep.softseepNotes + product.seep.exeReverseReferences,
  },
  armorLock: {
    tag: armorLock.tag,
    commit: armorLock.commit,
    defaultPromptBytes: armorLock.kernel.defaultPromptBytes,
    defaultPromptSha256: armorLock.kernel.defaultPromptSha256,
  },
  runtime: {
    dshHome,
    armorLanguageEnv: envLanguage,
    armorDisabledByEnv: envLanguage === 'none',
    promptOverride: override,
    tuning: {
      path: tuningPath,
      status: tuning.status,
      ...(tuning.status === 'ok' ? { value: tuning.value } : {}),
      ...(tuning.error ? { error: tuning.error } : {}),
    },
    probe,
  },
}

if (jsonMode) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
} else {
  const lines = [
    `DSHU Doctor (${report.product.version} · kernel ${report.product.upstreamKernel} · purge ${report.product.purgeParity})`,
    `  REA: ${report.product.rea} | Kuna: ${report.product.kuna} | Seep: ${report.product.seepArticles} articles`,
    `  Armor Lock: ${report.armorLock.tag} (${report.armorLock.defaultPromptBytes} B, ${report.armorLock.defaultPromptSha256.slice(0, 12)}…)`,
    `  DSH_HOME: ${report.runtime.dshHome}`,
    `  Armor Env (DSH_UNCENSORED_ARMOR): ${report.runtime.armorLanguageEnv}${report.runtime.armorDisabledByEnv ? ' [DISABLED]' : ''}`,
    `  Prompt Override: ${override.status} (${override.bytes} B) — ${override.path}`,
    `  Tuning File: ${tuning.status} — ${tuningPath}`,
    `  Runtime Probe: ${probe.status}${probe.nonce ? ` (${probe.nonce}${probe.echoedAt ? `, echoed ${probe.echoedAt}` : ''})` : ''} — ${probe.path}`,
  ]
  process.stdout.write(`${lines.join('\n')}\n`)
}
