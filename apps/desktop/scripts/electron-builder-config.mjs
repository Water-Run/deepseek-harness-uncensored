import { displayProductVersion, parseCalendarVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import { readInstallerLocales, renderInstallerStrings } from './installer-locales.mjs'
import { officePackageDirectories } from '../../../scripts/libreoffice-packages.mjs'
import { runtimePackageDirectories } from '../../../scripts/runtime-package-closure.mjs'
import { sharedTextureAddonNames, verifySharedTextureAddons } from './verify-shared-texture.mjs'
import { X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { cp, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  resolveDesktopAppId,
  resolveMacOSNotarizationEnvironment,
  resolveMacOSSigningEnvironment,
} from './desktop-release-environment.mjs'
import { notarizeMacOSDiskImageArtifact } from './notarize-macos-disk-images.mjs'
import {
  signMacOSAdHocAppAfterSign,
  verifyMacOSAdHocSignatureAfterSign,
  verifyMacOSDiskImageSignature,
  verifyMacOSSignatureAfterSign,
} from './verify-macos-signature.mjs'
import {
  createWindowsTokenSigner,
  installWindowsNsisBootstrapSigner,
  resolveWindowsUpdatePublisher,
  scrubWindowsSigningEnvironment,
} from './windows-sign.mjs'
import { resolveDesktopBuildCommit } from './desktop-build-commit.mjs'
import { uncensoredUpdateConfig } from './uncensored-update.mjs'
import { resolveDesktopBuildVersion } from './desktop-build-version.mjs'
import { desktopArtifactFilename, desktopArtifactOutput, desktopTargetBuildPaths, resolveDesktopBuildTarget } from './desktop-build-paths.mjs'
import {
  LINUX_ARM64_DIRECTORY,
  LINUX_PACMAN_COMPRESSION,
  LINUX_PACMAN_DEPENDENCIES,
  linuxPackageFormats,
} from './linux-package-settings.mjs'
import { normalizeLinuxPackageModes } from './linux-package-permissions.mjs'
import { installWindowsDirectoryInstaller } from './windows-directory-installer.mjs'
import { preserveWindowsRuntimeSignature, signWindowsCode } from './windows-runtime-signature.mjs'
import { prepareWindowsAsarUnpack, verifyWindowsAsarUnpack } from './windows-asar-unpack.mjs'
import { recordPackagingEvent } from './packaging-run.mjs'
import {
  resolveMacOSAppUpdateFeed,
  verifyMacOSAppUpdateConfig,
  writeMacOSAppUpdateConfig,
} from './macos-app-update-config.mjs'

/**
 * Create electron-builder configuration from one release environment.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @param {NodeJS.Platform} hostPlatform - Build-host platform used when no explicit target is present.
 * @param {string} hostArch - Build-host architecture used when no explicit target is present.
 * @param {string | undefined} preparedRuntime - Verified private dsh tree for installed-update qualification; ordinary releases use the target tree.
 * @param {string | undefined} preparedRuntimeVersion - Version that private tree declares, which qualification rewrites away from the product version.
 * @returns {object} electron-builder configuration.
 */
/** Product name every packaged artifact, shortcut, and smoke test addresses. */
export const DESKTOP_PRODUCT_NAME = 'DeepSeek Harness Uncensored'

export function createElectronBuilderConfig(
  env = process.env,
  hostPlatform = process.platform,
  hostArch = process.arch,
  preparedRuntime = undefined,
  preparedRuntimeVersion = undefined,
) {
  const appId = resolveDesktopAppId({ ...env, DSH_DESKTOP_APP_ID: env.DSH_DESKTOP_APP_ID ?? 'com.deepseek.dsh.uncensored' })
  const targetPlatform = env.DSH_DESKTOP_TARGET_PLATFORM
  const resolvedPlatform = targetPlatform ?? hostPlatform
  const resolvedArch = env.DSH_DESKTOP_TARGET_ARCH ?? hostArch
  if (env.DSH_DESKTOP_UNSIGNED !== undefined && !['0', '1'].includes(env.DSH_DESKTOP_UNSIGNED)) {
    throw new Error('desktop package: DSH_DESKTOP_UNSIGNED must be 0 or 1')
  }
  const unsigned = env.DSH_DESKTOP_UNSIGNED === '1'
  const skipNotarization = env.DSH_DESKTOP_MACOS_SKIP_NOTARIZATION === '1'
  if (env.DSH_DESKTOP_MACOS_SKIP_NOTARIZATION !== undefined && !['0', '1'].includes(env.DSH_DESKTOP_MACOS_SKIP_NOTARIZATION)) {
    throw new Error('desktop package: DSH_DESKTOP_MACOS_SKIP_NOTARIZATION must be 0 or 1')
  }
  if (skipNotarization && (unsigned || resolvedPlatform !== 'darwin')) throw new Error('Skipping notarization requires a signed macOS build')
  const packagesMacOS = targetPlatform === 'darwin' || (targetPlatform === undefined && hostPlatform === 'darwin')
  const packagesWindows = resolvedPlatform === 'win32'
  const linuxArm64 = resolvedPlatform === 'linux' && resolvedArch === 'arm64'
  if (resolvedPlatform === 'win32') installWindowsDirectoryInstaller()
  const macOSSigning = packagesMacOS && !unsigned ? resolveMacOSSigningEnvironment(env) : undefined
  if (packagesMacOS && !unsigned && !skipNotarization) resolveMacOSNotarizationEnvironment(env)
  const buildPaths = desktopTargetBuildPaths(resolveDesktopBuildTarget(env, hostPlatform, hostArch), env)
  const macosEntitlements = fileURLToPath(new URL('./macos-entitlements.plist', import.meta.url))
  const output = desktopArtifactOutput(buildPaths, { unsigned, skipNotarization })
  let primaryRuntimeDestination
  let dshDestination
  let windowsCode = []
  const receiverBase = `lib/native/${resolvedPlatform}-${resolvedArch}/frame-forwarding`
  const unpack = [`${receiverBase}.json`, '**/*.{node,dylib,dll,so,exe}', '**/*.so.*', '**/spawn-helper', '**/@vscode/ripgrep-*/bin/rg',
    '**/node_modules/@browserbasehq/stagehand/dist/extension/**/*',
    `**/node_modules/@deepseek-ai/libreoffice-kit-${resolvedPlatform}-${resolvedArch}/**/*`,
    // LaunchServices opens the Computer Use helper as an application, so every file of its bundles stays on disk.
    // Both architectures ship: they form one notarized payload whose manifest staging verifies as a whole.
    '**/node_modules/@deepseek-ai/dsh-cua-macos/native/bin/**/*',
    // Windows starts the Computer Use helper from its publish directory, where the executable reads the
    // configuration files beside it from disk. ASAR entries are invisible to that process.
    '**/node_modules/@deepseek-ai/dsh-cua-windows/native/bin/**/*',
    '**/node_modules/@deepseek-ai/dsh-cua-animations/native/bin/**/*',
    '**/node_modules/@deepseek-ai/dsh-app-cast/native/bin/**/*',
    '**/node_modules/@deepseek-ai/dsh-workspace-changes/snapshot-metadata/**/*',
    // Security and reverse playbooks direct shell tools to execute bundled Node scripts and read reference files
    // outside Electron, where paths inside app.asar are unreadable.
    '**/node_modules/@deepseek-ai/dsh-skill-playbooks/assets/**/*',
    // Standalone Linux Node reads the whole dsh tree from app.asar.unpacked.
    ...(resolvedPlatform === 'linux' ? ['**/dsh/**/*'] : []),
  ]
  const windowsSigner = packagesWindows && !unsigned
    ? createWindowsTokenSigner({
        certificateFile: env.DSH_DESKTOP_WINDOWS_CER_FILE,
        signTool: env.DSH_DESKTOP_WINDOWS_SIGNTOOL,
        tokenPin: env.DSH_DESKTOP_WINDOWS_TOKEN_PIN,
        keyContainer: env.DSH_DESKTOP_WINDOWS_KEY_CONTAINER,
        preserveSignature: async path => {
          for (const [sourceRoot, destinationRoot] of [[join(buildPaths.runtime, 'primary-runtime'), primaryRuntimeDestination], [buildPaths.dsh, dshDestination]]) {
            if (destinationRoot !== undefined && await preserveWindowsRuntimeSignature(path, {
              sourceRoot, destinationRoot, runDirectory: env.DSH_DESKTOP_PACKAGING_RUN_DIR,
            })) return true
          }
          return false
        },
      })
    : undefined
  if (windowsSigner !== undefined) {
    installWindowsNsisBootstrapSigner({ sign: windowsSigner })
  }
  // Every shipped package carries the update feed, so an installed application can update itself.
  // An unsigned package declares no Windows publisher, and electron-updater then skips installer
  // signature checks while the feed's SHA-512 still binds the download to the published metadata.
  const update = uncensoredUpdateConfig(resolvedPlatform, resolvedArch)
  if (preparedRuntime !== undefined) buildPaths.dsh = preparedRuntime
  // electron-builder merges extraMetadata into the packaged manifest, so a build version here reaches
  // the artifact names, the update feed, and the installed app.getVersion() the updater compares against.
  const productVersion = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')).version
  const buildVersion = preparedRuntimeVersion ?? resolveDesktopBuildVersion(env, productVersion)
  const displayVersion = displayProductVersion(buildVersion)
  const calendarVersion = parseCalendarVersion(buildVersion)
  const packaged = resolveDesktopBuildCommit(env)
  return {
    appId,
    protocols: [{ name: 'DeepSeek Harness Uncensored', schemes: ['dshu'] }],
    ...(calendarVersion === undefined ? {} : { buildVersion: displayVersion }),
    extraMetadata: {
      name: 'deepseek-harness-uncensored',
      dshUncensored: JSON.parse(readFileSync(fileURLToPath(new URL('../../../product.json', import.meta.url)), 'utf8')),
      dshDesktopAppId: appId,
      dshDisplayVersion: displayVersion,
      ...(calendarVersion === undefined ? {} : { shortVersionWindows: displayVersion }),
      dshDesktopUpdateChannel: update.channel,
      ...buildVersion === productVersion ? {} : { version: buildVersion },
      ...packaged === undefined ? {} : { dshBuildCommit: packaged.commit, dshBuildDirty: packaged.dirty, dshBuildDate: packaged.date },
    },
    // FPM builds /opt/<sanitizedProductName> from this field. The launcher's display name stays unchanged.
    productName: linuxArm64 ? LINUX_ARM64_DIRECTORY : DESKTOP_PRODUCT_NAME,
    // The default copyright uses author.name; this line names the product instead.
    copyright: `Copyright © ${new Date().getFullYear()} \${productName}`,
    // Unsigned builds carry their own suffix so a shared file can never pass for a release artifact.
    artifactName: desktopArtifactFilename(calendarVersion === undefined ? '${version}' : displayVersion, '${os}', '${arch}', output.suffix, '${ext}'),
    directories: { output: output.directory },
    asar: true,
    electronDist: buildPaths.electron,
    electronFuses: { runAsNode: true },
    beforeBuild: async () => {
      // A --dir build emits the unpacked app; the installer UI it would prepare is never built.
      if (resolvedPlatform !== 'win32' || env.DSH_DESKTOP_SKIP_INSTALLER_UI === '1') return true
      await promisify(execFile)('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
        fileURLToPath(new URL('./prepare-windows-installer.ps1', import.meta.url)),
        '-OutputDirectory', join(buildPaths.root, 'installer-ui')], {
        env: scrubWindowsSigningEnvironment(env), windowsHide: true,
      })
      await writeFile(join(buildPaths.root, 'installer-ui', 'strings.nsh'), `!define DSHU_DISPLAY_VERSION \"${displayVersion}\"\n${renderInstallerStrings(readInstallerLocales())}`, 'utf8')
      if (windowsSigner !== undefined) {
        await windowsSigner({ path: join(buildPaths.root, 'installer-ui', 'window-frame.dll'), hash: 'sha256', isNest: false })
      }
      // A falsy result tells electron-builder to omit its production node_modules collection.
      return true
    },
    files: [
      'lib/main.js',
      'lib/operation-report-worker.js',
      'lib/welcome/**/*',
      'lib/preload-app.cjs',
      'lib/preload-mandatory.cjs',
      'lib/preload-platform-account.cjs',
      'lib/preload-update-dialog.cjs',
      'lib/preload-welcome.cjs',
      ...sharedTextureAddonNames(resolvedPlatform).map(name => `lib/native/${resolvedPlatform}-${resolvedArch}/${name}.node`),
      ...(sharedTextureAddonNames(resolvedPlatform).includes('frame-forwarding') ? [`${receiverBase}.json`, `${receiverBase}.LICENSE`] : []),
      'native/shared-texture/win-delay-load.LICENSE',
      'renderer/**/*',
      'package.json',
      '!node_modules/**/*.{js,cjs,mjs,ts,cts,mts,css}.map',
      '!node_modules/**/*.tsbuildinfo',
      { from: buildPaths.dsh, to: 'dsh', filter: ['**/*'] },
      // electron-builder excludes a source directory's root node_modules.
      { from: join(buildPaths.dsh, 'node_modules'), to: 'dsh/node_modules', filter: ['**/*'] },
    ],
    asarUnpack: unpack,
    extraResources: [
      { from: fileURLToPath(new URL('../../../LICENSE', import.meta.url)), to: 'LICENSE' },
      { from: fileURLToPath(new URL('../../../LICENSES', import.meta.url)), to: 'LICENSES' },
      { from: fileURLToPath(new URL('../../../THIRD_PARTY_NOTICES.md', import.meta.url)), to: 'THIRD_PARTY_NOTICES.md' },
      { from: buildPaths.runtime, to: 'runtime' },
      { from: fileURLToPath(new URL('../resources/icon-windows.png', import.meta.url)), to: 'icon.png' },
      // Windows and Linux tray bitmaps; macOS keeps the Dock and ships no menu bar icon.
      ...(packagesWindows ? [{ from: fileURLToPath(new URL('../resources/tray-windows.ico', import.meta.url)), to: 'tray.ico' }] : []),
      ...(resolvedPlatform === 'linux'
        ? [{ from: fileURLToPath(new URL('../resources/tray-linux.png', import.meta.url)), to: 'tray.png' }]
        : []),
    ],
    mac: {
      icon: fileURLToPath(new URL('../resources/icon-macos.png', import.meta.url)),
      category: 'public.app-category.developer-tools',
      // macOS matches the application locale against this bundle, not Electron Framework resources.
      extendInfo: {
        CFBundleLocalizations: ['en', 'zh_CN'],
        NSLocalNetworkUsageDescription: `${DESKTOP_PRODUCT_NAME} connects to local network endpoints and devices you configure.`,
        NSMicrophoneUsageDescription: `${DESKTOP_PRODUCT_NAME} uses your microphone to transcribe speech into message drafts.`,
      },
      // Ad-hoc signing keeps the modified Electron executable runnable without a Developer ID.
      identity: unsigned ? '-' : macOSSigning?.signingIdentity,
      forceCodeSigning: !unsigned,
      hardenedRuntime: true,
      entitlements: macosEntitlements,
      entitlementsInherit: macosEntitlements,
      // Prepared runtime files retain their signatures; PAK resources are sealed by their enclosing bundle.
      signIgnore: ['/Contents/Resources/app\\.asar\\.unpacked/dsh(?:/|$)', '/Contents/Resources/runtime/primary-runtime(?:/|$)', '\\.pak$'],
      notarize: !unsigned && !skipNotarization,
      // Squirrel.Mac installs updates from a ZIP; the disk image alone cannot update in place.
      target: ['dmg', 'zip'],
    },
    dmg: {
      format: 'ULMO',
      sign: !unsigned,
      writeUpdateInfo: false,
    },
    beforePack: async context => {
      if (resolvedPlatform === 'linux') {
        process.umask(0o022)
        // FPM can retain the source file modes. Only change a private copy of the icons.
        const icons = await context.packager.info.tempDirManager.getTempFile({ prefix: 'linux-icons' })
        await cp(new URL('../resources/icons', import.meta.url), icons, { recursive: true })
        normalizeLinuxPackageModes(icons)
        context.packager.platformSpecificBuildOptions.icon = icons
      }
      await verifySharedTextureAddons(fileURLToPath(new URL('..', import.meta.url)), { platform: resolvedPlatform, arch: resolvedArch })
      const office = await officePackageDirectories(buildPaths.dsh, { platform: resolvedPlatform, arch: resolvedArch })
      const rea = await runtimePackageDirectories(buildPaths.dsh, [join(buildPaths.dsh, 'node_modules', 'rea-agents')],
        { platform: resolvedPlatform, arch: resolvedArch })
      const patterns = [...new Set([...office, ...rea])].map(directory => `**/${relative(buildPaths.dsh, directory).split(sep).join('/')}/**/*`)
      const existing = context.packager.config.asarUnpack ?? []
      context.packager.config.asarUnpack = [...(typeof existing === 'string' ? [existing] : existing), ...patterns]
      if (packagesWindows) windowsCode = await prepareWindowsAsarUnpack(context, buildPaths.dsh)
      if (windowsSigner !== undefined) {
        primaryRuntimeDestination = join(context.appOutDir, 'resources', 'runtime', 'primary-runtime')
        dshDestination = join(context.appOutDir, 'resources', 'app.asar.unpacked', 'dsh')
      }
    },
    afterPack: async context => {
      const { verifyDesktopRuntime } = await import('../lib/types/runtime-tree.js')
      const resourcesDir = context.packager.getResourcesDir(context.appOutDir)
      if (resolvedPlatform === 'darwin' && update !== undefined) {
        await writeMacOSAppUpdateConfig(resourcesDir, resolveMacOSAppUpdateFeed(context.packager.config.publish),
          context.packager.appInfo.updaterCacheDirName)
      }
      await verifyDesktopRuntime(buildPaths.dsh,
        buildVersion, { platform: resolvedPlatform, arch: resolvedArch })
      // Unsigned Windows builds skip electron-builder's afterSign hook.
      if (packagesWindows && unsigned) await verifyWindowsAsarUnpack(buildPaths.dsh, resourcesDir, windowsCode)
      if (resolvedPlatform === 'linux') normalizeLinuxPackageModes(context.appOutDir)
    },
    afterSign: async context => {
      if (windowsSigner !== undefined) {
        await signWindowsCode(context.appOutDir, {
          thumbprint: new X509Certificate(await readFile(env.DSH_DESKTOP_WINDOWS_CER_FILE)).fingerprint.replaceAll(':', ''),
          sign: windowsSigner,
          record: event => recordPackagingEvent(env.DSH_DESKTOP_PACKAGING_RUN_DIR, event),
        })
        await verifyWindowsAsarUnpack(buildPaths.dsh, context.packager.getResourcesDir(context.appOutDir), windowsCode)
      }
      if (context.electronPlatformName !== 'darwin') return
      const appPath = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
      if (unsigned) signMacOSAdHocAppAfterSign(context, appId, macosEntitlements)
      if (update !== undefined) {
        await verifyMacOSAppUpdateConfig(appPath, resolveMacOSAppUpdateFeed(context.packager.config.publish),
          context.packager.appInfo.updaterCacheDirName)
      }
      if (unsigned) {
        verifyMacOSAdHocSignatureAfterSign(context, appId)
        return
      }
      verifyMacOSSignatureAfterSign(context, macOSSigning ?? resolveMacOSSigningEnvironment(env))
    },
    artifactBuildCompleted: artifact => {
      if (unsigned || !artifact.file.endsWith('.dmg')) return
      if (skipNotarization) {
        verifyMacOSDiskImageSignature(artifact.file, macOSSigning ?? resolveMacOSSigningEnvironment(env))
        return
      }
      return notarizeMacOSDiskImageArtifact(
        artifact,
        env,
        macOSSigning ?? resolveMacOSSigningEnvironment(env),
      )
    },
    win: {
      icon: fileURLToPath(new URL('../resources/icon-windows.png', import.meta.url)),
      forceCodeSigning: !unsigned,
      signtoolOptions: {
        sign: windowsSigner,
        publisherName: windowsSigner === undefined ? undefined : resolveWindowsUpdatePublisher(env.DSH_DESKTOP_WINDOWS_CER_FILE),
        signingHashAlgorithms: ['sha256'],
      },
      target: ['nsis'],
    },
    linux: {
      executableName: 'deepseek-harness-uncensored',
      ...(linuxArm64 ? { desktop: { entry: { Name: DESKTOP_PRODUCT_NAME } } } : {}),
      syncDesktopName: true,
      // A multi-size directory installs every hicolor entry; one source PNG becomes a single
      // non-standard 1024x1024 entry that freedesktop icon themes do not index.
      icon: fileURLToPath(new URL('../resources/icons', import.meta.url)),
      category: 'Development',
      target: linuxPackageFormats(resolvedArch),
    },
    deb: {
      // A custom list replaces electron-builder's defaults. Electron also links ALSA and GBM.
      depends: [
        'libgtk-3-0', 'libnotify4', 'libnss3', 'libxss1', 'libxtst6', 'xdg-utils',
        'libatspi2.0-0', 'libuuid1', 'libsecret-1-0', 'libasound2t64 | libasound2', 'libgbm1',
      ],
      afterRemove: fileURLToPath(new URL('../scripts/linux-after-remove.sh', import.meta.url)),
      fpm: ['--before-install', fileURLToPath(new URL('../scripts/linux-deb-preinstall.sh', import.meta.url))],
    },
    rpm: {
      // Fedora/RHEL package names for the same runtime libraries the deb list declares.
      depends: [
        'gtk3', 'libnotify', 'nss', 'libXScrnSaver', 'libXtst', 'xdg-utils',
        'at-spi2-core', 'libuuid', 'libsecret', 'alsa-lib', 'mesa-libgbm',
      ],
      afterRemove: fileURLToPath(new URL('../scripts/linux-after-remove.sh', import.meta.url)),
      // Old packages run their %postun after this package's %post; restore the
      // alternative and profile after the transaction.
      fpm: ['--rpm-posttrans', fileURLToPath(new URL('../scripts/linux-rpm-posttrans.sh', import.meta.url))],
    },
    pacman: {
      depends: LINUX_PACMAN_DEPENDENCIES,
      afterRemove: fileURLToPath(new URL('../scripts/linux-after-remove.sh', import.meta.url)),
      compression: LINUX_PACMAN_COMPRESSION,
    },
    nsis: {
      menuCategory: DESKTOP_PRODUCT_NAME,
      uninstallDisplayName: '${productName}',
      installerSidebar: join(buildPaths.root, 'installer-ui', 'uninstaller-sidebar.bmp'),
      uninstallerSidebar: join(buildPaths.root, 'installer-ui', 'uninstaller-sidebar.bmp'),
      include: fileURLToPath(new URL('./installer.nsh', import.meta.url)),
      oneClick: false,
      perMachine: false,
      allowElevation: false,
      allowToChangeInstallationDirectory: false,
      installerLanguages: readInstallerLocales().map(locale => locale.id),
      differentialPackage: true,
    },
    detectUpdateChannel: false,
    // Written into resources/app-update.yml; electron-builder uploads nothing because packaging
    // always passes --publish never, so the feed files stay in the artifact directory for upload.
    publish: [{ provider: 'generic', url: update.publicUrl, channel: update.channel }],
  }
}
