/** Sign runtime code and verify that packaged macOS artifacts carry the expected release or ad-hoc identity. */

import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { resolveMacOSSigningEnvironment } from './desktop-release-environment.mjs'
import { loadDesktopPackageEnvironment } from './desktop-package-environment.mjs'

/** Entitlements the packaged Electron main bundle requires under Hardened Runtime. */
export const REQUIRED_MACOS_APP_ENTITLEMENTS = Object.freeze([
  'com.apple.security.cs.allow-jit',
  'com.apple.security.cs.allow-unsigned-executable-memory',
  'com.apple.security.cs.disable-library-validation',
  'com.apple.security.device.audio-input',
])

const REVERSE_DNS_APP_ID = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u

function validateAppId(appId) {
  if (typeof appId !== 'string' || !REVERSE_DNS_APP_ID.test(appId)) {
    throw new Error(`desktop macOS signing: invalid bundle identifier ${JSON.stringify(appId)}`)
  }
  return appId
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

/**
 * Format the identifier-based designated requirement expression for one bundle ID.
 * @param {string} appId - Validated reverse-DNS bundle identifier.
 * @returns {string} Code-signing requirement expression matching the bundle identifier.
 */
export function macOSIdentifierRequirement(appId) {
  return `identifier "${validateAppId(appId)}"`
}

/**
 * Reject signature metadata that does not name the company release authority and team.
 * @param {string} details - Output from `codesign --display --verbose=4`.
 * @param {{ signingIdentity: string, teamId: string }} expected - Public release identity.
 * @returns {void}
 */
export function assertMacOSSignatureDetails(details, expected) {
  const fields = new Set(details.split(/\r?\n/u).map(line => line.trim()))
  const expectedAuthority = `Authority=Developer ID Application: ${expected.signingIdentity}`
  const expectedTeam = `TeamIdentifier=${expected.teamId}`
  const missing = [expectedAuthority, expectedTeam].filter(field => !fields.has(field))
  if (missing.length > 0) {
    throw new Error(`desktop macOS signing: signature does not match the release identity; missing ${missing.join(', ')}`)
  }
}

/**
 * Require the signature properties Apple validates for executable runtime content.
 * @param {string} details - Output from `codesign --display --verbose=4`.
 * @param {{ signingIdentity: string, teamId: string }} expected - Public release identity.
 * @returns {void}
 */
export function assertMacOSRuntimeSignatureDetails(details, expected) {
  assertMacOSSignatureDetails(details, expected)
  const fields = details.split(/\r?\n/u).map(line => line.trim())
  if (!fields.some(line => /^Timestamp=.+/u.test(line))) {
    throw new Error('desktop macOS signing: runtime signature has no secure timestamp')
  }
  if (!fields.some(line => /\bflags=0x[0-9a-f]+\(runtime\)(?:\s|$)/iu.test(line))) {
    throw new Error('desktop macOS signing: runtime signature does not enable hardened runtime')
  }
}

/**
 * Require ad-hoc hardened-runtime metadata matching the expected bundle identifier.
 * @param {string} details - Output from `codesign --display --verbose=4`.
 * @param {string} appId - Expected reverse-DNS bundle identifier.
 * @returns {void}
 */
export function assertMacOSAdHocSignatureDetails(details, appId) {
  const expectedId = validateAppId(appId)
  const fields = details.split(/\r?\n/u).map(line => line.trim())
  const missing = [`Identifier=${expectedId}`, 'Signature=adhoc'].filter(field => !fields.includes(field))
  if (missing.length > 0) {
    throw new Error(`desktop macOS signing: ad-hoc signature does not match expected metadata; missing ${missing.join(', ')}`)
  }
  if (!fields.some(line => /\bflags=0x[0-9a-f]+\([^)]*\bruntime\b[^)]*\)(?:\s|$)/iu.test(line))) {
    throw new Error('desktop macOS signing: ad-hoc signature does not enable hardened runtime')
  }
}

/**
 * Require a stable identifier-based designated requirement instead of a build-specific cdhash.
 * @param {string} requirements - Output from `codesign --display --requirements -`.
 * @param {string} appId - Expected reverse-DNS bundle identifier.
 * @returns {void}
 */
export function assertMacOSDesignatedRequirement(requirements, appId) {
  const expected = macOSIdentifierRequirement(appId)
  const match = requirements
    .split(/\r?\n/u)
    .map(line => /^designated\s*=>\s*(.+)$/u.exec(line.trim()))
    .find(entry => entry !== null)
  if (match === undefined || match[1] === undefined) {
    throw new Error('desktop macOS signing: application has no designated requirement')
  }
  const actual = match[1].trim()
  if (actual !== expected) {
    throw new Error(`desktop macOS signing: designated requirement must be ${expected}; received ${actual}`)
  }
}

/**
 * Require the Electron main bundle entitlements needed to run V8 and native addons under Hardened Runtime.
 * @param {string} entitlementsXml - Output from `codesign --display --entitlements - --xml`.
 * @param {readonly string[]} required - Entitlement keys that must be enabled with `<true/>`.
 * @returns {void}
 */
export function assertMacOSAppEntitlements(entitlementsXml, required = REQUIRED_MACOS_APP_ENTITLEMENTS) {
  const dict = /<dict>([\s\S]*?)<\/dict>/u.exec(entitlementsXml)?.[1] ?? ''
  const missing = required.filter(key => !new RegExp(`<key>\\s*${escapeRegExp(key)}\\s*</key>\\s*<true\\s*/>`, 'u').test(dict))
  if (missing.length > 0) {
    throw new Error(`desktop macOS signing: application is missing required entitlements: ${missing.join(', ')}`)
  }
}

/**
 * Execute one Apple release tool and return its diagnostic streams.
 * @param {string} command - Absolute executable path.
 * @param {readonly string[]} args - Tool arguments.
 * @param {string} label - Stable diagnostic name.
 * @returns {string} Combined stdout and stderr.
 */
function runAppleCommand(command, args, label) {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  if (result.error !== undefined) {
    throw new Error(`desktop macOS signing: could not execute ${label}: ${result.error.message}`)
  }
  if (result.signal !== null) {
    throw new Error(`desktop macOS signing: ${label} was terminated by ${result.signal}`)
  }
  if (result.status !== 0) {
    const diagnostic = `${result.stdout}${result.stderr}`.trim()
    throw new Error(`desktop macOS signing: ${label} exited with ${String(result.status)}${diagnostic === '' ? '' : `: ${diagnostic}`}`)
  }
  return `${result.stdout}${result.stderr}`
}

/**
 * Execute one Apple release tool without blocking other independent runtime signers.
 * @param {string} command - Absolute executable path.
 * @param {readonly string[]} args - Tool arguments.
 * @param {string} label - Stable diagnostic name.
 * @returns {Promise<string>} Combined stdout and stderr after process exit.
 */
function runAppleCommandAsync(command, args, label) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let spawnError
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.once('error', error => { spawnError = error })
    child.once('close', (code, signal) => {
      if (spawnError !== undefined) {
        reject(new Error(`desktop macOS signing: could not execute ${label}: ${spawnError.message}`))
        return
      }
      if (signal !== null) {
        reject(new Error(`desktop macOS signing: ${label} was terminated by ${signal}`))
        return
      }
      if (code !== 0) {
        const diagnostic = `${stdout}${stderr}`.trim()
        reject(new Error(`desktop macOS signing: ${label} exited with ${String(code)}${diagnostic === '' ? '' : `: ${diagnostic}`}`))
        return
      }
      resolvePromise(`${stdout}${stderr}`)
    })
  })
}

/**
 * Execute Apple's code-signing tool and return its diagnostic streams.
 * @param {readonly string[]} args - Arguments passed to `/usr/bin/codesign`.
 * @returns {string} Combined stdout and stderr.
 */
function runCodeSign(args) {
  return runAppleCommand('/usr/bin/codesign', args, 'codesign')
}

/**
 * Sign one Mach-O file using the packaging-owned CSC_KEYCHAIN; missing setup rejects before signing.
 * @param {string} path - Writable standalone Mach-O file.
 * @param {string} identifier - Stable code-signing identifier derived from the release app ID and CAS digest.
 * @param {{ signingIdentity: string, teamId: string }} expected - Public release identity.
 * @param {string | undefined} entitlements - Optional entitlement plist for this executable.
 * @returns {Promise<void>} Resolves after codesign exits successfully.
 */
export async function signMacOSRuntimeCode(path, identifier, expected, entitlements) {
  const keychain = process.env.CSC_KEYCHAIN
  if (!keychain) throw new Error('desktop macOS signing: run through the package command to prepare the signing keychain')
  await runAppleCommandAsync('/usr/bin/codesign', [
    '--force',
    '--sign', expected.signingIdentity,
    '--keychain', keychain,
    '--identifier', identifier,
    '--timestamp',
    '--options', 'runtime',
    ...(entitlements === undefined ? [] : ['--entitlements', entitlements]),
    path,
  ], 'codesign')
}

/**
 * Verify one Mach-O file embedded in the runtime tree.
 * @param {string} path - Mach-O file to inspect.
 * @param {{ signingIdentity: string, teamId: string }} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSRuntimeCode(path, expected) {
  runCodeSign(['--verify', '--strict', '--verbose=2', path])
  const details = runCodeSign(['--display', '--verbose=4', path])
  assertMacOSRuntimeSignatureDetails(details, expected)
}

/**
 * Verify the full application signature and its release owner.
 * @param {string} appPath - Path to the packaged `.app` directory.
 * @param {{ signingIdentity: string, teamId: string }} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSSignature(appPath, expected) {
  runCodeSign(['--verify', '--deep', '--strict', '--verbose=2', appPath])
  const details = runCodeSign(['--display', '--verbose=4', appPath])
  assertMacOSSignatureDetails(details, expected)
}

/**
 * Verify an independently distributed application's signature, ticket, and Gatekeeper acceptance.
 * @param {string} appPath - Path to the stapled `.app` directory.
 * @param {{ signingIdentity: string, teamId: string }} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSNotarizedApplication(appPath, expected) {
  verifyMacOSSignature(appPath, expected)
  runAppleCommand('/usr/bin/xcrun', ['stapler', 'validate', appPath], 'stapler validate')
  runAppleCommand('/usr/sbin/spctl', ['--assess', '--type', 'execute', '--verbose=4', appPath], 'spctl')
}

/**
 * Verify the release identity, stapled ticket, and Gatekeeper acceptance of one disk image.
 * @param {string} diskImagePath - Path to the packaged `.dmg` file.
 * @param {{ signingIdentity: string, teamId: string }} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSDiskImage(diskImagePath, expected) {
  verifyMacOSDiskImageSignature(diskImagePath, expected)
  runAppleCommand('/usr/bin/xcrun', ['stapler', 'validate', diskImagePath], 'stapler validate')
  runAppleCommand('/usr/sbin/spctl', ['--assess', '--type', 'install', '--verbose=4', diskImagePath], 'spctl')
}

/**
 * Verify that a packaged Electron application retains its required Hardened Runtime entitlements.
 * @param {string} appPath - Path to the packaged `.app` directory.
 * @param {readonly string[]} required - Entitlement keys that must be enabled with `<true/>`.
 * @returns {void}
 */
export function verifyMacOSAppEntitlements(appPath, required = REQUIRED_MACOS_APP_ENTITLEMENTS) {
  const entitlementsXml = runCodeSign(['--display', '--entitlements', '-', '--xml', appPath])
  assertMacOSAppEntitlements(entitlementsXml, required)
}

/**
 * Re-sign only the outer ad-hoc application bundle with a stable identifier-based designated requirement
 * while preserving Hardened Runtime and its entitlements so Squirrel.Mac can validate cross-version updates.
 * @param {string} appPath - Path to the packaged `.app` directory.
 * @param {string} appId - Reverse-DNS bundle identifier sealed into the application.
 * @param {string} entitlementsPath - Path to the macOS entitlements plist file.
 * @returns {void}
 */
export function signMacOSAdHocApp(appPath, appId, entitlementsPath) {
  if (typeof entitlementsPath !== 'string' || entitlementsPath.trim() === '') {
    throw new Error('desktop macOS signing: entitlements path is required for ad-hoc signing')
  }
  const requirement = `=designated => ${macOSIdentifierRequirement(appId)}`
  runCodeSign([
    '--force',
    '--sign', '-',
    '--options', 'runtime',
    '--entitlements', entitlementsPath,
    '--requirements', requirement,
    appPath,
  ])
}

/**
 * Verify an ad-hoc macOS application's deep signature, stable identifier requirement, and required entitlements.
 * @param {string} appPath - Path to the packaged `.app` directory.
 * @param {string} appId - Expected reverse-DNS bundle identifier.
 * @param {readonly string[]} requiredEntitlements - Entitlement keys that must remain enabled.
 * @returns {void}
 */
export function verifyMacOSAdHocSignature(appPath, appId, requiredEntitlements = REQUIRED_MACOS_APP_ENTITLEMENTS) {
  const requirement = macOSIdentifierRequirement(appId)
  runCodeSign(['--verify', '--deep', '--strict', '--verbose=2', appPath])
  runCodeSign(['--verify', '--strict', '-R', `=${requirement}`, appPath])
  const details = runCodeSign(['--display', '--verbose=4', appPath])
  assertMacOSAdHocSignatureDetails(details, appId)
  const requirements = runCodeSign(['--display', '--requirements', '-', appPath])
  assertMacOSDesignatedRequirement(requirements, appId)
  verifyMacOSAppEntitlements(appPath, requiredEntitlements)
}

/**
 * Verify the macOS application produced by electron-builder's signing phase.
 * @param {{ electronPlatformName: string, appOutDir: string, packager: { appInfo: { productFilename: string } } }} context - electron-builder hook context.
 * @param {{ signingIdentity: string, teamId: string }} expected - Public release identity.
 * @returns {void}
 */
export function verifyMacOSSignatureAfterSign(context, expected) {
  if (context.electronPlatformName !== 'darwin') return
  const appPath = resolve(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  verifyMacOSSignature(appPath, expected)
  verifyMacOSAppEntitlements(appPath)
  process.stdout.write(`desktop macOS signing: verified Developer ID Application: ${expected.signingIdentity} (${expected.teamId})\n`)
}

/**
 * Re-sign an unsigned macOS build's outer `.app` with a stable identifier designated requirement.
 * @param {{ electronPlatformName: string, appOutDir: string, packager: { appInfo: { productFilename: string } } }} context - electron-builder hook context.
 * @param {string} appId - Reverse-DNS bundle identifier sealed into the application.
 * @param {string} entitlementsPath - Path to the macOS entitlements plist file.
 * @returns {void}
 */
export function signMacOSAdHocAppAfterSign(context, appId, entitlementsPath) {
  if (context.electronPlatformName !== 'darwin') return
  const appPath = resolve(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  signMacOSAdHocApp(appPath, appId, entitlementsPath)
}

/**
 * Verify an unsigned macOS build's ad-hoc signature, stable designated requirement, and entitlements.
 * @param {{ electronPlatformName: string, appOutDir: string, packager: { appInfo: { productFilename: string } } }} context - electron-builder hook context.
 * @param {string} appId - Reverse-DNS bundle identifier sealed into the application.
 * @returns {void}
 */
export function verifyMacOSAdHocSignatureAfterSign(context, appId) {
  if (context.electronPlatformName !== 'darwin') return
  const appPath = resolve(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  verifyMacOSAdHocSignature(appPath, appId)
  process.stdout.write(`desktop macOS signing: verified ad-hoc signature with stable identifier requirement (${appId})\n`)
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  const cliArgs = process.argv[2] === '--' ? process.argv.slice(3) : process.argv.slice(2)
  const appPath = cliArgs[0]
  if (appPath === undefined || cliArgs.length !== 1) {
    throw new Error('usage: node scripts/verify-macos-signature.mjs <path-to-app>')
  }
  const expected = resolveMacOSSigningEnvironment(loadDesktopPackageEnvironment('darwin'))
  verifyMacOSSignature(resolve(appPath), expected)
  process.stdout.write(`desktop macOS signing: verified Developer ID Application: ${expected.signingIdentity} (${expected.teamId})\n`)
}

/**
 * Verify a disk image's code signature and Developer ID without requiring a notarization ticket.
 * @param {string} diskImagePath Path to the packaged `.dmg` file.
 * @param {{ signingIdentity: string, teamId: string }} expected Public signing identity.
 * @returns {void}
 */
export function verifyMacOSDiskImageSignature(diskImagePath, expected) {
  runCodeSign(['--verify', '--strict', '--verbose=2', diskImagePath])
  const details = runCodeSign(['--display', '--verbose=4', diskImagePath])
  assertMacOSSignatureDetails(details, expected)
}
