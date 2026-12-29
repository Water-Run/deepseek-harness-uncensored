/** Check archive round trips and native toolchain preparation without modifying installed tools. */

import { execFile } from 'node:child_process'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** One tool the packaging run requires, and what went wrong with it. */
export interface DesktopToolchainProbeFailure {
  readonly tool: string
  readonly detail: string
}

async function probeTar(): Promise<string | undefined> {
  // GNU tar reads the colon in an absolute Windows path as a remote-host separator, which the
  // release scripts avoid by running beside the archive; this probe confirms the archive reader works there.
  const directory = await mkdtemp(join(tmpdir(), 'dsh-tar-probe-'))
  try {
    const member = join(directory, 'probe.txt')
    await writeFile(member, 'probe\n')
    const archive = join(directory, 'probe.tar.gz')
    await run('tar', ['-czf', basename(archive), basename(member)], { cwd: directory, windowsHide: true, timeout: 20_000 })
    const listed = await run('tar', ['-tzf', basename(archive)], { cwd: dirname(archive), windowsHide: true, timeout: 20_000 })
    if (!listed.stdout.includes('probe.txt')) return `tar listed ${JSON.stringify(listed.stdout)} instead of the archived member`
    return undefined
  }
  catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function probeBsdtar(environment: NodeJS.ProcessEnv): Promise<string | undefined> {
  try {
    const { stdout } = await run('bsdtar', ['--version'], { env: environment, windowsHide: true, timeout: 20_000 })
    if (!/\bbsdtar\b/iu.test(stdout)) return `bsdtar reported ${JSON.stringify(stdout.trim())}`
    return undefined
  } catch (error) {
    return 'Linux pacman packaging requires bsdtar for the .MTREE index (install libarchive-tools on Ubuntu). '
      + (error instanceof Error ? error.message : String(error))
  }
}

async function probeZstd(environment: NodeJS.ProcessEnv): Promise<string | undefined> {
  try {
    await run('zstd', ['--version'], { env: environment, windowsHide: true, timeout: 20_000 })
    return undefined
  } catch (error) {
    return 'Linux pacman packaging requires the zstd command on the build PATH. '
      + (error instanceof Error ? error.message : String(error))
  }
}

async function probeWindowsRuntimeToolchain(installation: string, environment: NodeJS.ProcessEnv): Promise<string | undefined> {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-msvc-probe-'))
  try {
    const project = join(directory, 'probe.vcxproj')
    await writeFile(project, `<?xml version="1.0" encoding="utf-8"?>
<Project DefaultTargets="PrepareForBuild" xmlns="http://schemas.microsoft.com/developer/msbuild/2003">
  <ItemGroup Label="ProjectConfigurations">
    <ProjectConfiguration Include="Release|x64">
      <Configuration>Release</Configuration><Platform>x64</Platform>
    </ProjectConfiguration>
  </ItemGroup>
  <Import Project="$(VCTargetsPath)\\Microsoft.Cpp.Default.props" />
  <PropertyGroup>
    <ConfigurationType>Application</ConfigurationType>
    <PlatformToolset>$(DefaultPlatformToolset)</PlatformToolset>
  </PropertyGroup>
  <Import Project="$(VCTargetsPath)\\Microsoft.Cpp.props" />
  <Import Project="$(VCTargetsPath)\\Microsoft.Cpp.targets" />
  <Target Name="DescribeToolchain" BeforeTargets="PrepareForBuild">
    <Message Importance="high" Text="DSHU toolchain: $(VCToolsVersion); SDK: $(WindowsTargetPlatformVersion)" />
  </Target>
</Project>
`)
    await run(join(installation, 'MSBuild/Current/Bin/MSBuild.exe'), [project,
      '/nologo', '/verbosity:minimal', '/nodeReuse:false', '/maxcpucount:1', '/target:PrepareForBuild',
      '/p:Configuration=Release;Platform=x64;SpectreMitigation=Spectre;CheckMSVCComponents=true',
    ], { cwd: directory, env: environment, windowsHide: true, timeout: 30_000, maxBuffer: 64 * 1024 })
    return undefined
  } catch (error) {
    const output = error instanceof Error && 'stdout' in error && typeof error.stdout === 'string' ? error.stdout.trim() : ''
    const reason = error instanceof Error ? error.message : String(error)
    return 'Windows native runtime preparation failed. Check the diagnostic below. For MSB8040, install matching x64 Spectre libraries '
      + `or select a complete toolset with VCToolsVersion (and MSVCPreviewEnabled=true for Preview).\n${reason}\n${output}`
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}

async function probeWindowsToolchain(environment: NodeJS.ProcessEnv): Promise<DesktopToolchainProbeFailure[]> {
  const failures: DesktopToolchainProbeFailure[] = []
  // The Windows helper targets .NET Framework 4.8 with C# 14. A runtime alone cannot publish it.
  const requirement = 'The Windows computer-use helper requires .NET SDK 10 or later on PATH.'
  try {
    const { stdout } = await run('dotnet', ['--version'], { env: environment, windowsHide: true, timeout: 30_000 })
    const version = stdout.trim()
    const major = /^(\d+)\.\d+\.\d+(?:-\S+)?$/u.exec(version)?.[1]
    if (major === undefined || Number(major) < 10) {
      failures.push({ tool: 'dotnet', detail: `${requirement} Selected SDK: ${JSON.stringify(version)}.` })
    }
  } catch (error) {
    failures.push({ tool: 'dotnet', detail: `${requirement} ${error instanceof Error ? error.message : String(error)}` })
  }
  const programFiles = environment['ProgramFiles(x86)']
  const vswhere = programFiles === undefined
    ? undefined
    : join(programFiles, 'Microsoft Visual Studio/Installer/vswhere.exe')
  if (vswhere === undefined) {
    failures.push({ tool: 'vswhere', detail: 'ProgramFiles(x86) is not set, so Visual Studio cannot be located' })
  }
  else {
    let installation: string
    try {
      const located = await run(vswhere, ['-latest', '-prerelease', '-products', '*',
        '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'],
      { env: environment, windowsHide: true, timeout: 30_000 })
      installation = located.stdout.trim()
    }
    catch (error) {
      failures.push({ tool: 'vswhere', detail: error instanceof Error ? error.message : String(error) })
      return failures
    }
    if (installation === '') {
      failures.push({ tool: 'vswhere', detail: 'Visual Studio C++ build tools are required for the Windows runtime and installer helpers' })
    } else {
      const native = await probeWindowsRuntimeToolchain(installation, environment)
      if (native !== undefined) failures.push({ tool: 'MSVC/Spectre', detail: native })
    }
  }
  return failures
}

async function probeLinuxMusl(environment: NodeJS.ProcessEnv): Promise<string | undefined> {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-musl-probe-'))
  try {
    const source = join(directory, 'probe.c')
    await writeFile(source, `#include <stdio.h>
#ifdef __GLIBC__
#error Expected musl development headers
#endif
int main(void) { return puts("musl preflight") < 0; }
`)
    for (const [name, flags] of [['probe', ['-static']], ['probe.so', ['-fPIC', '-shared', '-Wl,-z,defs']]] as const) {
      const output = join(directory, name)
      await run('musl-gcc', ['-std=c11', ...flags, '-o', output, source],
        { cwd: directory, env: environment, windowsHide: true, timeout: 20_000, maxBuffer: 64 * 1024 })
      const file = await stat(output)
      if (!file.isFile() || file.size === 0) throw new Error(`musl-gcc did not produce ${name}`)
    }
    return undefined
  } catch (error) {
    return 'Linux native packaging requires musl-gcc with static and shared linking. Check the musl development headers and libraries. '
      + (error instanceof Error ? error.message : String(error))
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}

/**
 * Probe archive access and the target's native toolchain before packaging.
 * @param platform - Target platform; a Windows target already requires a Windows build host.
 * @param environment - Packaging environment used for the native toolchain.
 * @returns Every failed probe; successful preparation does not replace compilation and packaged-runtime checks.
 */
export async function probeDesktopToolchain(
  platform: 'darwin' | 'win32' | 'linux',
  environment: NodeJS.ProcessEnv = process.env,
): Promise<readonly DesktopToolchainProbeFailure[]> {
  const failures: DesktopToolchainProbeFailure[] = []
  const tar = await probeTar()
  if (tar !== undefined) failures.push({ tool: 'tar', detail: tar })
  if (platform === 'win32') failures.push(...await probeWindowsToolchain(environment))
  if (platform === 'linux') {
    try { await run('cc', ['--version'], { env: environment, windowsHide: true, timeout: 20_000 }) }
    catch (error) {
      failures.push({ tool: 'cc', detail: 'Linux native packaging requires cc. Install the C compiler and musl development tools. '
        + (error instanceof Error ? error.message : String(error)) })
    }
    const musl = await probeLinuxMusl(environment)
    if (musl !== undefined) failures.push({ tool: 'musl-gcc', detail: musl })
    const bsdtar = await probeBsdtar(environment)
    if (bsdtar !== undefined) failures.push({ tool: 'bsdtar', detail: bsdtar })
    const zstd = await probeZstd(environment)
    if (zstd !== undefined) failures.push({ tool: 'zstd', detail: zstd })
  }
  return failures
}

/**
 * Probe the toolchain and fail with every problem the host has.
 * Windows directory and preparation-only builds also require the native runtime toolchain.
 * @param platform - Target platform; a Windows target already requires a Windows build host.
 * @param environment - Packaging environment used for the native toolchain.
 * @returns Resolves when every probe passes.
 */
export async function requireDesktopToolchain(
  platform: 'darwin' | 'win32' | 'linux',
  environment: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const failures = await probeDesktopToolchain(platform, environment)
  if (failures.length === 0) return
  throw new Error(`desktop package: the build host cannot run this packaging sequence:\n${
    failures.map(failure => `  ${failure.tool}: ${failure.detail}`).join('\n')}`)
}
