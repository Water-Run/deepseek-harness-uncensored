/** Native Setup film. The desktop welcome page has its own single-stream choreography. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { whalePath } from '../../../packages/client/ui-settings-models/src/client/ink-motion.ts'

/** One frame covers the 312 × 164 logical pixel stage in the left column. */
export const FRAME_WIDTH = 468
export const FRAME_HEIGHT = 246
/** The native player samples the film for 9.6 seconds, then holds its last pose. */
export const STORY_FRAMES = 288
/** Columns in the PNG atlas. */
export const STORY_COLUMNS = 12

interface Drop {
  hit: number
  angle: number
  radius: number
  rebound: boolean
  phase: number
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))
function ease(t: number, from: number, to: number): number {
  const x = clamp((t - from) / (to - from))
  return x * x * (3 - 2 * x)
}

/** Angles circle the stationary mark in a non-repeating order. */
const drops: Drop[] = Array.from({ length: 32 }, (_, i) => ({
  hit: [1.98, 3.94, 4.24, 4.61, 5.19, 5.47][i] ?? 6.14 + (i - 6) * .089,
  angle: [3.43, -.46, 3.01, 2.66, .65, -2.64][i] ?? i * 2.399963,
  radius: i === 0 ? .112 : .041 + .063 * (.5 + .5 * Math.sin(i * 12.41)),
  rebound: i === 0 || i === 1 || i === 3 || i === 4 || i === 7 || i === 10,
  phase: i * 4.73,
}))

/** The approach accelerates. The whale's kick sends the first attackers back out on a different arc. */
function position(drop: Drop, seconds: number) {
  const { hit, angle, phase, rebound } = drop
  const dx = Math.cos(angle), dy = Math.sin(angle)
  const distance = Math.min(1.52 / Math.abs(dx), .91 / Math.abs(dy))
  const speed = hit < 3 ? 1.6 : hit < 6 ? 1.12 : .79
  const approach = clamp(1 + (seconds - hit) / speed)
  const kick = hit < 3 ? 2.77 : hit < 6 ? 5.19 : hit + .16
  const retreat = rebound ? clamp((seconds - kick) / .84) : 0
  const strike = .48 / Math.max(Math.abs(dx), Math.abs(dy))
  const yieldIn = ease(seconds, hit, hit + .33) * (1 - retreat)
  const pull = rebound ? .11 * yieldIn : .08 * yieldIn + .22 * ease(seconds, Math.max(hit, 6.9), 8.77)
  const travel = distance + (strike - distance) * approach ** 1.65 - pull + 1.44 * (1 - (1 - retreat) ** 2)
  const bow = (.095 + .03 * Math.cos(phase)) * Math.sin(Math.PI * approach) * Math.sin(4 * approach + phase)
    + .31 * retreat * Math.cos(phase + 1) + .19 * retreat ** 2
  return { x: dx * travel - dy * bow, y: dy * travel + dx * bow }
}

/**
 * Return the deformed drop axes, location and tilt. Area stays constant through the
 * stretch and compression. Attached ink spreads only after impact.
 * @param index - Drop order, starting at zero.
 * @param seconds - Time from the first native paint.
 * @returns Current ellipse, or undefined outside its flight.
 */
export function installerDrop(index: number, seconds: number) {
  const drop = drops[index]
  if (!drop || seconds < drop.hit - 1.65) return
  const { hit, radius, phase, rebound } = drop
  const { x, y } = position(drop, seconds)
  const before = position(drop, seconds - .01), after = position(drop, seconds + .01)
  const vx = (after.x - before.x) / .02, vy = (after.y - before.y) / .02
  const speed = Math.hypot(vx, vy)
  const age = seconds - hit
  const compression = Math.exp(-Math.abs(age - .045) * 14)
  const wobble = Math.sin(19 * age + phase) * .065 * Math.exp(-Math.max(0, age) * 4)
  const stretch = Math.max(.55, 1 + .31 * Math.min(2.6, speed) - .58 * compression + wobble)
  const growth = rebound ? 0 : .58 * ease(age, 0, .86) + 1.03 * ease(seconds, 6.88, 8.6) * ease(age, 0, .48)
  const reach = radius * (1 + growth)
  const baseAngle = Math.atan2(vy - .06 * Math.sin(drop.angle), vx - .06 * Math.cos(drop.angle))
  return { x, y, long: reach * stretch, short: reach / stretch, tilt: baseAngle,
    attached: !rebound && age >= 0, ripeness: ease(age, 0, .33) }
}

const edge = 184
const pixels = FRAME_WIDTH * FRAME_HEIGHT
const channels = [0, 1, 2] as const
const graphiteTop = [28, 32, 43] as const
const graphiteBottom = [8, 10, 15] as const
const middle = FRAME_WIDTH / 2
const axis = FRAME_HEIGHT / 2

/** Blend nearby wet edges so colliding drops form one soft meniscus. */
function addDrop(field: Float32Array, drop: NonNullable<ReturnType<typeof installerDrop>>, scale = 1) {
  const cx = middle + drop.x * edge, cy = axis + drop.y * edge
  const a = drop.long * edge * scale, b = drop.short * edge * scale
  const radius = Math.ceil(Math.max(a, b) * 1.24 + (drop.attached ? 114 : 9))
  const c = Math.cos(drop.tilt), s = Math.sin(drop.tilt)
  const fromX = Math.max(0, Math.floor(cx - radius)), toX = Math.min(FRAME_WIDTH, Math.ceil(cx + radius))
  const fromY = Math.max(0, Math.floor(cy - radius)), toY = Math.min(FRAME_HEIGHT, Math.ceil(cy + radius))
  for (let y = fromY; y < toY; y++) {
    for (let x = fromX; x < toX; x++) {
      const u = ((x - cx) * c + (y - cy) * s) / a
      const v = (-(x - cx) * s + (y - cy) * c) / b
      const lobe = 1 + .13 * Math.max(-1, Math.min(u, 1))
      const d = (Math.sqrt(u * u + v * v / (lobe * lobe)) - 1) * Math.min(a, b)
      const offset = y * FRAME_WIDTH + x
      const previous = field[offset] ?? 256
      const wet = Math.max(0, 1 - Math.abs(previous - d) / 9)
      field[offset] = Math.min(previous, d) - 2.25 * wet * wet
    }
  }
}

function tileDistance(x: number, y: number) {
  const dx = Math.abs(x) - edge * (0.5 - 224 / 960)
  const dy = Math.abs(y) - edge * (0.5 - 224 / 960)
  return Math.min(0, Math.max(dx, dy)) + Math.sqrt(Math.max(0, dx) ** 2 + Math.max(0, dy) ** 2) - edge * 224 / 960
}

const tiles = Float32Array.from({ length: pixels }, (_, i) => tileDistance(
  (i % FRAME_WIDTH) + .5 - middle, Math.floor(i / FRAME_WIDTH) + .5 - axis,
))

async function renderPose(glyph: string, index: number) {
  const t = 9.6 * index / (STORY_FRAMES - 1)
  const path = whalePath(glyph, t)
  const image = `<svg xmlns="http://www.w3.org/2000/svg" width="${edge}" height="${edge}" viewBox="32 32 960 960">
    <path transform="translate(157 261) scale(32.5)" d="${path}" fill="white"/>
  </svg>`
  const whale = await sharp(Buffer.from(image)).ensureAlpha().extractChannel('alpha').raw().toBuffer()
  const out = Buffer.alloc(pixels * 4)
  const exterior = new Float32Array(pixels).fill(256)
  const interior = new Float32Array(pixels).fill(256)
  for (let i = 0; i < drops.length; i++) {
    const drop = installerDrop(i, t)
    if (!drop) continue
    if (!drop.attached || drop.ripeness < .99) addDrop(exterior, drop, drop.attached ? 1 - drop.ripeness : 1)
    addDrop(interior, drop)
  }
  const seal = ease(t, 8.08, 8.77)
  const fade = 1 - ease(t, 8.12, 8.71)
  for (let i = 0; i < pixels; i++) {
    const border = tiles[i] ?? 256
    const outside = exterior[i] ?? 256
    const cover = clamp(.5 - border)
    const free = clamp(.5 - outside) * fade
    if (!cover && !free) continue
    const x = i % FRAME_WIDTH - middle + edge / 2
    const y = Math.floor(i / FRAME_WIDTH) - axis + edge / 2
    const alpha = (whale[y * edge + x] ?? 0) / 255
    const depth = interior[i] ?? 256
    const stain = clamp(.5 - depth + seal * 39 + 260 * ease(t, 8.64, 8.8))
    const q = clamp((x + y) / (2 * edge))
    const paper = 255 - 16 * q
    const highlight = clamp(1 - Math.abs(outside + 1.9) / 1.7) * 37
    const bead = 10 + highlight + 14 * clamp(1 - Math.abs(outside) / 9)
    const rim = clamp(1.6 + border)
    const opacity = cover + free * (1 - cover)
    for (const k of channels) {
      const graphite = graphiteTop[k] * (1 - q) + graphiteBottom[k] * q
      const dry = (paper - 24 * rim) * (1 - alpha) + 9 * alpha
      const wet = (graphite + 19 * rim) * (1 - alpha) + 255 * alpha
      const tile = dry * (1 - stain) + wet * stain
      out[4 * i + k] = Math.round((tile * cover + bead * (1 - cover) * free) / opacity)
    }
    out[4 * i + 3] = Math.round(255 * opacity)
  }
  return sharp(out, { raw: { width: FRAME_WIDTH, height: FRAME_HEIGHT, channels: 4 } }).png().toBuffer()
}

/**
 * Render the individual collisions, merging drops and final takeover as a transparent PNG strip.
 * @param icon - DSHU's vector icon with the original whale silhouette.
 * @returns A frame grid with rows in playback order.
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
