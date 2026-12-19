/** Desktop-specific selection of workspace and runtime-only dependency patches. */

/** A patch shared with the workspace, excluded from runtime installation, or supplied only to Desktop. */
export type DesktopRuntimePatch =
  | { scope: 'shared'; reason: string }
  | { scope: 'workspace-only'; reason: string }
  | { scope: 'runtime-only'; path: string; reason: string }

/** Every workspace patch requires an explicit Desktop decision; runtime-only entries may add or replace a patch. */
export const DESKTOP_RUNTIME_PATCHES: Readonly<Record<string, DesktopRuntimePatch>> = {
  '@botiverse/oar@0.67.0': { scope: 'workspace-only', reason: 'Patched OAR adapters are embedded in the provider bundle.' },
  '@earendil-works/pi-ai@1.8.0': { scope: 'shared', reason: 'Runtime providers need Gemini tool-call signatures replayed over Chat Completions.' },
  '@electron/osx-sign@1.3.3': { scope: 'workspace-only', reason: 'Signing executes on the build host.' },
  '@fortune-sheet/core@1.0.4': { scope: 'workspace-only', reason: 'Patched spreadsheet code is embedded in the client bundle.' },
  '@fortune-sheet/react@1.0.4': { scope: 'workspace-only', reason: 'Patched spreadsheet code is embedded in the client bundle.' },
  '@yao-pkg/pkg@6.21.0': { scope: 'workspace-only', reason: 'The executable packer executes on the build host.' },
  'app-builder-lib@26.17.0': { scope: 'workspace-only', reason: 'DMG format validation executes on the build host.' },
  'exceljs@4.4.0': { scope: 'workspace-only', reason: 'The patched parser is embedded in the client bundle and worker.' },
  'lexical@0.49.0': { scope: 'workspace-only', reason: 'The patched editor is embedded in the client bundle.' },
  'mdast-util-gfm-autolink-literal@2.0.1': { scope: 'shared', reason: 'The bundled IM adapters parse GFM links on the Host.' },
  'micromark-extension-gfm-autolink-literal@2.1.0': { scope: 'shared', reason: 'The IM Markdown plugin tokenizes GFM links on the Host.' },
  'node-pty@1.2.0-beta.15': { scope: 'shared', reason: 'Runtime terminals need helper resolution, Windows worker cleanup and a rebuilt long-path ConPTY loader.' },
  'rea-agents@7.2.0': { scope: 'shared', reason: 'Initialize empty Windows spawn sessions before cleanup, resume owned paused targets before detach, and admit the Kuna provider on Windows.' },
  'ws@8.21.3': { scope: 'shared', reason: 'Frames without a payload must not write a zero-length segment: writev() fails with EFAULT where the empty-buffer address is outside the user address space (39-bit arm64), which drops every Gateway WebSocket after one heartbeat.' },
}

/** Reviewed Desktop dependency constraints, independent of patch selection. */
export const DESKTOP_RUNTIME_DEPENDENCY_OVERRIDES: Readonly<Record<string, string>> = {
  '@microsoft/mxc-sdk@1.0.1>node-pty': '1.2.0-beta.15',
  // REA 7.2.0 declares optional frida@17.31.1, which hits the Windows attach-exit EBUSY leak.
  'rea-agents>frida': '17.23.2',
  // The provider declares ^1.8.0; its patch is qualified against 1.8.0.
  '@earendil-works/pi-ai@^1.8.0': '1.8.0',
  // Match the workspace security pins so the Desktop runtime lockfile resolves identically.
  'undici@^6': '6.29.1',
  'undici@^7': '7.30.2',
  'undici@^8': '8.12.4',
}
