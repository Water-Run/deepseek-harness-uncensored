/** Author the native installer film from the geometry used by the first-run page. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { inkGeometry, inkState, whalePath } from '../../../packages/client/ui-settings-models/src/client/ink-motion.ts'

/** Frame dimensions at 150% of the left column's logical size. */
export const FRAME_WIDTH = 468
export const FRAME_HEIGHT = 246
/** The last frame is held while Setup finishes its filesystem work. */
export const STORY_FRAMES = 288
/** Columns in the lossless PNG atlas. */
export const STORY_COLUMNS = 12

function frameSvg(glyphPath: string, frame: number): string {
  const seconds = 9.6 * frame / (STORY_FRAMES - 1)
  const { takeover, anticipation, fill } = inkState(seconds)
  const settle = Math.max(0, (seconds - 9.04) / .56)
  const zoom = 1 - .10 * anticipation + .175 * takeover * (1 - settle) ** 3
  const pose = whalePath(glyphPath, seconds)
  const { stream, threads, spray, pool } = inkGeometry(seconds, -1.45)
  const ink = '#090909'
  const glyph = (color: string) =>
    `<path transform="scale(${1 / 960}) translate(-355 -251) scale(32.5)" d="${pose}" fill="${color}"/>`
  const current = stream ? `<path d="${stream}" fill="${ink}"/><g clip-path="url(#jet)">${threads.map(d =>
    `<path d="${d}" fill="none" stroke="white" stroke-width=".0036" opacity=".34"/>`).join('')}</g>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${FRAME_WIDTH}" height="${FRAME_HEIGHT}" viewBox="0 0 312 164">
    <defs>
      <linearGradient id="enamel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#e9ebed"/></linearGradient>
      <linearGradient id="ink" x1="0" y1="0" x2="1" y2="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(-.5 -.5)"><stop stop-color="#1c202b"/><stop offset="1" stop-color="#080a0f"/></linearGradient>
      <clipPath id="jet"><path d="${stream}"/></clipPath>
      <clipPath id="tile"><rect x="-.5" y="-.5" width="1" height="1" rx=".233"/></clipPath>
      <clipPath id="wet"><path d="${pool}"/></clipPath>
    </defs>
    <g transform="translate(156 82) scale(118)">
      ${current}
      ${spray.map(drop => `<circle cx="${drop.x}" cy="${drop.y}" r="${drop.radius}" fill="${ink}"/>`).join('')}
      <g transform="scale(${zoom})">
        <rect x="-.5" y="-.5" width="1" height="1" rx=".233" stroke="${fill > .98 ? '#303644' : '#d6d8db'}" stroke-width=".004" fill="url(#enamel)"/>
        <g clip-path="url(#tile)">
          ${glyph(ink)}
          <path d="${pool}" fill="url(#ink)"/>
          <g clip-path="url(#wet)">${glyph('white')}</g>
        </g>
      </g>
    </g>
  </svg>`
}

/**
 * Render the stream, the two rebounds and the last surge as a transparent PNG strip.
 * @param icon - DSHU's vector icon with the original whale silhouette.
 * @returns A frame grid with rows in playback order.
 */
export async function renderInstallerStory(icon: Buffer): Promise<Buffer> {
  const glyph = /<path d="([^"]+)" transform="[^"]+" fill="#fff"\/>/u.exec(icon.toString('utf8'))?.[1]
  if (!glyph) throw new Error('Missing whale silhouette in the application icon')
  const frames = await Promise.all(Array.from({ length: STORY_FRAMES }, async (_, index) => ({
    input: await sharp(Buffer.from(frameSvg(glyph, index))).png().toBuffer(),
    left: index % STORY_COLUMNS * FRAME_WIDTH,
    top: Math.floor(index / STORY_COLUMNS) * FRAME_HEIGHT,
  })))
  return sharp({ create: {
    width: STORY_COLUMNS * FRAME_WIDTH, height: Math.ceil(STORY_FRAMES / STORY_COLUMNS) * FRAME_HEIGHT,
    channels: 4, background: '#00000000',
  } }).composite(frames).png({ compressionLevel: 9 }).toBuffer()
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const icon = await readFile(new URL('../resources/icon.svg', import.meta.url))
  const index = process.argv.indexOf('--preview')
  const output = index < 0 ? '.artifacts/installer-animation' : process.argv[index + 1]
  if (!output) throw new Error('installer animation: --preview requires a directory')
  const directory = resolve(output)
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'tile-story.png'), await renderInstallerStory(icon))
}
