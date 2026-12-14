/**
 * Render the Windows and Linux application icons from `resources/icon.svg`.
 *
 * The tray icon deliberately enlarges the whale for 16 px legibility; the
 * application icon must keep the artwork as drawn, so this renderer scans the
 * whole tile at each size instead. The committed `resources/icon-windows.ico`
 * and `resources/icons/<size>x<size>.png` files are the outputs; rerun
 * `pnpm run render:app-icon` in `apps/desktop` after changing the vector source.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { packIco } from './render-tray-icon.ts'

/** Edges bundled in the Windows ICO: taskbar, small tiles, and the large shell sizes. */
export const APP_ICON_SIZES = [16, 24, 32, 48, 64, 128, 256] as const

/** Edges installed into the Linux hicolor icon theme; every size is indexed by freedesktop hicolor. */
export const LINUX_APP_ICON_SIZES = [16, 24, 32, 48, 64, 128, 256, 512] as const

/** Vector source and committed outputs of the application icons. */
export const APP_ICON_PATHS = {
  source: fileURLToPath(new URL('../resources/icon.svg', import.meta.url)),
  output: fileURLToPath(new URL('../resources/icon-windows.ico', import.meta.url)),
  linuxDirectory: fileURLToPath(new URL('../resources/icons', import.meta.url)),
} as const

/** Coordinate space of the vector source; sharp's SVG density scales against it. */
const SOURCE_EDGE = 1024
const SOURCE_DENSITY = 72

/**
 * Rasterize the complete application tile at every requested edge length.
 * @param svg - vector source of the application icon.
 * @param sizes - edge lengths to emit, one bitmap each.
 * @returns one PNG bitmap per requested size, ready for {@link packIco}.
 */
export async function renderAppIconEntries(svg: Buffer, sizes: readonly number[] = APP_ICON_SIZES) {
  return Promise.all(sizes.map(async size => ({
    size,
    png: await sharp(svg, { density: SOURCE_DENSITY * size / SOURCE_EDGE }).resize(size, size).png().toBuffer(),
  })))
}

/** Render and write the committed icons. */
async function main(): Promise<void> {
  const svg = await readFile(APP_ICON_PATHS.source)
  const entries = await renderAppIconEntries(svg)
  await writeFile(APP_ICON_PATHS.output, packIco(entries))
  console.log(`wrote ${APP_ICON_PATHS.output}`)
  const linuxEntries = await renderAppIconEntries(svg, LINUX_APP_ICON_SIZES)
  await mkdir(APP_ICON_PATHS.linuxDirectory, { recursive: true })
  await Promise.all(linuxEntries.map(entry => writeFile(
    join(APP_ICON_PATHS.linuxDirectory, `${String(entry.size)}x${String(entry.size)}.png`), entry.png,
  )))
  console.log(`wrote ${APP_ICON_PATHS.linuxDirectory} with ${LINUX_APP_ICON_SIZES.map(size => `${String(size)}x${String(size)}.png`).join(', ')}`)
}

if (process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replace(/\\/gu, '/'))) {
  await main()
}
