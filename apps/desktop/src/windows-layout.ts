/** Shared geometry and platform selection for the custom desktop caption. */

/** Custom caption height in device-independent pixels. */
export const WINDOWS_TITLEBAR_HEIGHT = 40

/**
 * Whether a desktop platform uses the hidden title bar with the native window-controls overlay.
 * @param platform - Platform hosting the desktop process.
 * @returns True on Windows and Linux.
 */
export function usesCustomCaption(platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32' || platform === 'linux'
}
