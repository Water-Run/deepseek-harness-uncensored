import type { MacOSSigningEnvironment } from './desktop-release-environment.mjs'

/** Entitlements the packaged Electron main bundle requires under Hardened Runtime. */
export const REQUIRED_MACOS_APP_ENTITLEMENTS: readonly string[]

/**
 * Format the identifier-based designated requirement expression for one bundle ID.
 * @param appId - Validated reverse-DNS bundle identifier.
 * @returns Code-signing requirement expression matching the bundle identifier.
 */
export function macOSIdentifierRequirement(appId: string): string

/**
 * Reject signature metadata that does not name the company release authority and team.
 * @param details - Output from `codesign --display --verbose=4`.
 * @param expected - Public release identity.
 */
export function assertMacOSSignatureDetails(details: string, expected: MacOSSigningEnvironment): void

/**
 * Require the signature properties Apple validates for executable runtime content.
 * @param details - Output from `codesign --display --verbose=4`.
 * @param expected - Public release identity.
 */
export function assertMacOSRuntimeSignatureDetails(details: string, expected: MacOSSigningEnvironment): void

/**
 * Require ad-hoc hardened-runtime metadata matching the expected bundle identifier.
 * @param details - Output from `codesign --display --verbose=4`.
 * @param appId - Expected reverse-DNS bundle identifier.
 */
export function assertMacOSAdHocSignatureDetails(details: string, appId: string): void

/**
 * Require a stable identifier-based designated requirement instead of a build-specific cdhash.
 * @param requirements - Output from `codesign --display --requirements -`.
 * @param appId - Expected reverse-DNS bundle identifier.
 */
export function assertMacOSDesignatedRequirement(requirements: string, appId: string): void

/**
 * Require the Electron main bundle entitlements needed to run V8 and native addons under Hardened Runtime.
 * @param entitlementsXml - Output from `codesign --display --entitlements - --xml`.
 * @param required - Entitlement keys that must be enabled with `<true/>`.
 */
export function assertMacOSAppEntitlements(entitlementsXml: string, required?: readonly string[]): void

/**
 * Sign one Mach-O file using the packaging-owned CSC_KEYCHAIN; missing setup rejects before signing.
 * @param path - Writable standalone Mach-O file.
 * @param identifier - Stable code-signing identifier derived from the release app ID and CAS digest.
 * @param expected - Public release identity.
 * @param entitlements - Optional entitlement plist for this executable.
 * @returns Resolves after codesign exits successfully.
 */
export function signMacOSRuntimeCode(
  path: string,
  identifier: string,
  expected: MacOSSigningEnvironment,
  entitlements?: string,
): Promise<void>

/**
 * Verify one Mach-O file embedded in the runtime tree.
 * @param path - Mach-O file to inspect.
 * @param expected - Public release identity.
 */
export function verifyMacOSRuntimeCode(path: string, expected: MacOSSigningEnvironment): void

/**
 * Verify the full application signature and its release owner.
 * @param appPath - Path to the packaged `.app` directory.
 * @param expected - Public release identity.
 */
export function verifyMacOSSignature(appPath: string, expected: MacOSSigningEnvironment): void

/**
 * Verify an independently distributed application's signature, ticket, and Gatekeeper acceptance.
 * @param appPath - Path to the stapled `.app` directory.
 * @param expected - Public release identity.
 */
export function verifyMacOSNotarizedApplication(appPath: string, expected: MacOSSigningEnvironment): void

/**
 * Verify the release identity, stapled ticket, and Gatekeeper acceptance of one disk image.
 * @param diskImagePath - Path to the packaged `.dmg` file.
 * @param expected - Public release identity.
 */
export function verifyMacOSDiskImage(
  diskImagePath: string,
  expected: MacOSSigningEnvironment,
): void

/** Electron-builder fields required to locate a signed macOS application. */
export interface MacOSAfterSignContext {
  readonly electronPlatformName: string
  readonly appOutDir: string
  readonly packager: {
    readonly appInfo: {
      readonly productFilename: string
    }
  }
}

/**
 * Verify that a packaged Electron application retains its required Hardened Runtime entitlements.
 * @param appPath - Path to the packaged `.app` directory.
 * @param required - Entitlement keys that must be enabled with `<true/>`.
 */
export function verifyMacOSAppEntitlements(appPath: string, required?: readonly string[]): void

/**
 * Re-sign only the outer ad-hoc application bundle with a stable identifier-based designated requirement
 * while preserving Hardened Runtime and its entitlements so Squirrel.Mac can validate cross-version updates.
 * @param appPath - Path to the packaged `.app` directory.
 * @param appId - Reverse-DNS bundle identifier sealed into the application.
 * @param entitlementsPath - Path to the macOS entitlements plist file.
 */
export function signMacOSAdHocApp(appPath: string, appId: string, entitlementsPath: string): void

/**
 * Verify an ad-hoc macOS application's deep signature, stable identifier requirement, and required entitlements.
 * @param appPath - Path to the packaged `.app` directory.
 * @param appId - Expected reverse-DNS bundle identifier.
 * @param requiredEntitlements - Entitlement keys that must remain enabled.
 */
export function verifyMacOSAdHocSignature(
  appPath: string,
  appId: string,
  requiredEntitlements?: readonly string[],
): void

/**
 * Verify the macOS application produced by electron-builder's signing phase.
 * @param context - electron-builder hook context.
 * @param expected - Public release identity.
 */
export function verifyMacOSSignatureAfterSign(
  context: MacOSAfterSignContext,
  expected: MacOSSigningEnvironment,
): void

/**
 * Re-sign an unsigned macOS build's outer `.app` with a stable identifier designated requirement.
 * @param context - electron-builder hook context.
 * @param appId - Reverse-DNS bundle identifier sealed into the application.
 * @param entitlementsPath - Path to the macOS entitlements plist file.
 */
export function signMacOSAdHocAppAfterSign(
  context: MacOSAfterSignContext,
  appId: string,
  entitlementsPath: string,
): void

/**
 * Verify an unsigned macOS build's ad-hoc signature, stable designated requirement, and entitlements.
 * @param context - electron-builder hook context.
 * @param appId - Reverse-DNS bundle identifier sealed into the application.
 */
export function verifyMacOSAdHocSignatureAfterSign(
  context: MacOSAfterSignContext,
  appId: string,
): void

/**
 * Verify a disk image's code signature and Developer ID without requiring a notarization ticket.
 * @param diskImagePath Path to the packaged `.dmg` file.
 * @param expected Public signing identity.
 */
export function verifyMacOSDiskImageSignature(diskImagePath: string, expected: MacOSSigningEnvironment): void
