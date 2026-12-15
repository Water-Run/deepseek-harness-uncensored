/** Paired whale poses for the native installation progress page. The desktop welcome page has its own single-stream choreography. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { whalePath } from '../../../packages/client/ui-settings-models/src/client/ink-motion.ts'

/** Each whale pose includes four transparent pixels on each edge for bicubic sampling. */
export const FRAME_WIDTH = 192
/** Height of a square pose in the PNG grid. */
export const FRAME_HEIGHT = 192
/** The first half holds light poses. The second half mirrors them in dark ink, with the original logo at both ends. */
export const STORY_FRAMES = 288
/** Columns in the PNG atlas. */
export const STORY_COLUMNS = 12

const edge = 184
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const pixels = FRAME_WIDTH * FRAME_HEIGHT
const channels = [0, 1, 2] as const
const graphiteTop = [28, 32, 43] as const
const graphiteBottom = [8, 10, 15] as const
const middle = FRAME_WIDTH / 2
const axis = FRAME_HEIGHT / 2

function tileDistance(x: number, y: number) {
  const dx = Math.abs(x) - edge * (0.5 - 224 / 960)
  const dy = Math.abs(y) - edge * (0.5 - 224 / 960)
  return Math.min(0, Math.max(dx, dy)) + Math.sqrt(Math.max(0, dx) ** 2 + Math.max(0, dy) ** 2) - edge * 224 / 960
}

const tiles = Float32Array.from({ length: pixels }, (_, i) => tileDistance(
  (i % FRAME_WIDTH) + .5 - middle, Math.floor(i / FRAME_WIDTH) + .5 - axis,
))

async function renderPose(glyph: string, index: number) {
  const dark = index >= STORY_FRAMES / 2
  const pose = dark ? STORY_FRAMES - 1 - index : index
  // Each motion has its own path back to the exact resting silhouette.
  const gestures = [2.99, 2.28, 5.46, 7.48]
  const steps = STORY_FRAMES / (2 * gestures.length)
  const path = whalePath(glyph, gestures[Math.floor(pose / steps)]!, (pose % steps) / (steps - 1))
  const image = `<svg xmlns="http://www.w3.org/2000/svg" width="${edge}" height="${edge}" viewBox="32 32 960 960">
    <path transform="translate(157 261) scale(32.5)" d="${path}" fill="white"/>
  </svg>`
  const whale = await sharp(Buffer.from(image)).ensureAlpha().extractChannel('alpha').raw().toBuffer()
  const out = Buffer.alloc(pixels * 4)
  for (let i = 0; i < pixels; i++) {
    const border = tiles[i] ?? 256
    const cover = clamp(.5 - border)
    if (!cover) continue
    const x = i % FRAME_WIDTH - middle + edge / 2
    const y = Math.floor(i / FRAME_WIDTH) - axis + edge / 2
    const alpha = (whale[y * edge + x] ?? 0) / 255
    const q = clamp((x + y) / (2 * edge))
    const rim = clamp(1.6 + border)
    for (const k of channels) {
      const paper = dark ? graphiteTop[k] * (1 - q) + graphiteBottom[k] * q + 19 * rim : 255 - 16 * q - 24 * rim
      out[4 * i + k] = Math.round(paper * (1 - alpha) + (dark ? 255 : 9) * alpha)
    }
    out[4 * i + 3] = Math.round(255 * cover)
  }
  return sharp(out, { raw: { width: FRAME_WIDTH, height: FRAME_HEIGHT, channels: 4 } }).png().toBuffer()
}

/**
 * Render matching light and dark poses for the native ink mask.
 * @param icon - DSHU's vector icon with the original whale silhouette.
 * @returns The two pose banks in a transparent PNG grid.
 */
export async function renderInstallerStory(icon: Buffer): Promise<Buffer> {
  const glyph = /<path d="([^"]+)" transform="[^"]+" fill="#fff"\/>/u.exec(icon.toString('utf8'))?.[1]
  if (!glyph) throw new Error('Missing whale silhouette in the application icon')
  const frames = await Promise.all(Array.from({ length: STORY_FRAMES }, async (_, index) => ({
    input: await renderPose(glyph, index),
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
