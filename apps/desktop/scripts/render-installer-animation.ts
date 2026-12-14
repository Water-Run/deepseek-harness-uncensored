/**
 * Frame generator for the installer's brand tile.
 *
 * The white DSH tile with its black whale is attacked by ink that pushes in from the outside. The
 * whale never moves: the story is the white around it holding the black off. Three times the ink
 * advances and is pushed back, each attempt reaching further than the last, and the fourth time it
 * is not repelled and closes in from every side. The strip ends on the black DSHU icon with a white
 * whale, drawn from the icon's own tile rectangle and gradient so the last frame is the application
 * icon itself.
 *
 * The progress page plays the strip as the installation advances, so the blackening follows the
 * installation; the welcome and finish pages show the last frame. {@link STORY_BREAKPOINTS} maps the
 * story onto installation progress and must stay in step with brand.h.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'

/** Source pixels per frame; the native pages draw one frame into the 104 logical pixel tile. */
export const TILE_FRAME = 208
/** Frames of the story strip; the last frame is the finished logo. */
export const STORY_FRAMES = 72
export const STORY_COLUMNS = 12

/**
 * Installation progress in percent paired with the story frame shown there. The native player
 * interpolates between these points, so the story never runs ahead of the installation.
 */
export const STORY_BREAKPOINTS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [2, 12],
  [94, 64],
  [100, 71],
]

interface TileGeometry {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly radius: number
}

interface TileArtwork {
  readonly glyph: string
  readonly transform: string
  readonly tile: TileGeometry
  readonly tileStroke: string
  readonly tileStrokeWidth: number
  readonly gradient: readonly [string, string]
}

interface InkBlob {
  readonly kind: 'seed' | 'drop'
  readonly x: number
  readonly y: number
  readonly rx: number
  readonly ry: number
  readonly rotate: number
}

interface Seed {
  readonly x: number
  readonly y: number
  readonly start: number
  readonly end: number
  readonly rx: number
  readonly ry: number
  readonly rotate: number
  /** Whether the seed accelerates into its final approach instead of creeping in. */
  readonly surge?: boolean
}

interface State {
  readonly frame: number
  readonly ink: readonly InkBlob[]
  /** 1 while the ink is still liquid, 0 once the tile has settled into the finished icon. */
  readonly decor: number
  readonly ring: number
  readonly shine: number
}

const VIEW = 1024
/** Centre of the glyph in the view, measured from the canonical icon transform. */
const WHALE_CENTER = { x: 533.35, y: 537.9 } as const
const INK = '#0f1115'
const PAPER = '#ffffff'
/** The white tile needs an edge of its own; the icon draws the black tile's edge. */
const PAPER_EDGE = '#d9dde5'
/** The soft edge ahead of the solid ink: stacked translucent layers read as a gradient. */
const BLEED_STEPS: readonly number[] = [52, 40, 29, 19, 10, 4]
const BLEED_OPACITY = 0.06
/** The ink sits above the white: a soft shadow under it and a lighter rim along its own edge. */
const SHADOW = { grow: 6, dx: 10, dy: 16, opacity: 0.2 } as const
const RIM = { grow: -12, opacity: 0.12 } as const
/** Ripples run outward from every ink source and across the ink's own surface. */
const RIPPLE_STEP = 0.11
/** Frame on which the last white on the whale's body is dyed. */
const DYE_END = 64

const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value))
const lerp = (from: number, to: number, time: number): number => from + (to - from) * time
const smooth = (time: number): number => {
  const value = clamp(time)
  return value * value * (3 - 2 * value)
}
const fixed = (value: number): string => value.toFixed(2)

/** The corners and edges are the first places the ink reaches. */
const OUTER_SEEDS: readonly Seed[] = [
  { x: 80, y: 80, start: -18, end: 34, rx: 380, ry: 350, rotate: 18 },
  { x: 430, y: 20, start: 3, end: 40, rx: 340, ry: 300, rotate: -24 },
  { x: 20, y: 470, start: 5, end: 42, rx: 300, ry: 340, rotate: 32 },
  { x: 990, y: 60, start: 12, end: 46, rx: 360, ry: 330, rotate: -14 },
  { x: 60, y: 985, start: 15, end: 48, rx: 340, ry: 360, rotate: 12 },
  { x: 1000, y: 500, start: 19, end: 50, rx: 300, ry: 320, rotate: -28 },
  { x: 540, y: 1000, start: 22, end: 52, rx: 340, ry: 300, rotate: 8 },
  { x: 975, y: 965, start: 26, end: 54, rx: 380, ry: 350, rotate: -20 },
]

/**
 * A ring of ink sources around the whale. Its radius is the distance to the whale's centre, so the
 * ring reaches the centre only on the last dyeing frame and the final white is the whale's body.
 */
const RING_RADIUS = 340
const RING_COUNT = 8
const RING_SEEDS: readonly Seed[] = Array.from({ length: RING_COUNT }, (_, index) => {
  const angle = ((index + 0.5) / RING_COUNT) * Math.PI * 2
  return {
    x: WHALE_CENTER.x + Math.cos(angle) * RING_RADIUS,
    y: WHALE_CENTER.y + Math.sin(angle) * RING_RADIUS,
    start: 24 + (index % 4) * 3,
    end: DYE_END,
    rx: RING_RADIUS + 4,
    ry: RING_RADIUS + 4,
    rotate: index * 22.5,
    surge: true,
  }
})

const SEEDS: readonly Seed[] = [...OUTER_SEEDS, ...RING_SEEDS]

/**
 * The repelled attempts. Each window lets the white push the ink back for a while; the windows end
 * before the dyeing frame, so the last advance is the one that is not repelled.
 */
const ATTEMPTS: ReadonlyArray<{ readonly from: number; readonly to: number; readonly depth: number }> = [
  { from: 6, to: 20, depth: 0.34 },
  { from: 22, to: 36, depth: 0.30 },
  { from: 38, to: 52, depth: 0.26 },
]

/**
 * Extract the tile and the glyph from the application icon so a change to the icon reaches every
 * frame and the finished frame stays the icon itself.
 * @param icon - Repository-owned application SVG.
 * @returns The glyph path, its transform and the tile rectangle with its edge and gradient.
 */
export function readTileArtwork(icon: Buffer): TileArtwork {
  const source = icon.toString('utf8')
  const glyph = /<path d="([^"]+)" transform="([^"]+)" fill="#fff"\/>/u.exec(source)
  if (!glyph?.[1] || !glyph[2]) throw new Error('installer animation: icon.svg no longer exposes the whale glyph path')
  const rectPattern = '<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)" '
    + 'rx="([\\d.]+)" fill="url\\(#tile\\)" stroke="(#[0-9a-fA-F]{6})" stroke-width="([\\d.]+)"\\/>'
  const rect = new RegExp(rectPattern, 'u').exec(source)
  if (!rect?.[6]) throw new Error('installer animation: icon.svg no longer exposes the tile rectangle')
  const stops = [...source.matchAll(/<stop[^>]*stop-color="(#[0-9a-fA-F]{6})"/gu)].map(match => match[1])
  if (stops.length !== 2 || !stops[0] || !stops[1]) throw new Error('installer animation: icon.svg no longer exposes a two-stop tile gradient')
  return {
    glyph: glyph[1],
    transform: glyph[2],
    tile: { x: Number(rect[1]), y: Number(rect[2]), width: Number(rect[3]), height: Number(rect[4]), radius: Number(rect[5]) },
    tileStroke: rect[6],
    tileStrokeWidth: Number(rect[7]),
    gradient: [stops[0], stops[1]],
  }
}

function seedGrowth(frame: number, seed: Seed): number {
  const progress = clamp((frame - seed.start) / (seed.end - seed.start))
  // The ink creeps, then floods; growth is deliberately not linear in time.
  return seed.surge
    ? 0.4 * Math.pow(progress, 1.4) + 0.6 * Math.pow(progress, 2.6)
    : 0.45 * Math.pow(progress, 1.5) + 0.55 * smooth(progress)
}

/** How much of its reach the ink keeps on a frame; the white wins it back between attempts. */
function resistance(frame: number): number {
  let kept = 1
  for (const attempt of ATTEMPTS) {
    const progress = (frame - attempt.from) / (attempt.to - attempt.from)
    if (progress <= 0 || progress >= 1) continue
    kept -= attempt.depth * Math.sin(Math.PI * progress)
  }
  return kept
}

function inkBlobs(frame: number): InkBlob[] {
  const kept = resistance(frame)
  const blobs: InkBlob[] = []
  SEEDS.forEach((seed, index) => {
    const growth = seedGrowth(frame, seed) * kept
    const rx = seed.rx * growth
    const ry = seed.ry * growth
    if (rx < 0.5 || ry < 0.5) return
    blobs.push({ kind: 'seed', x: seed.x, y: seed.y, rx, ry, rotate: seed.rotate })
    const radius = Math.min(rx, ry)
    if (radius < 12) return
    // Droplets run ahead of the front and are swallowed by it.
    for (let drop = 0; drop < 2; ++drop) {
      const angle = index * 1.7 + drop * 2.4 + seed.rotate * 0.02
      const distance = radius * (1.34 + 0.12 * drop)
      const size = radius * (0.15 - 0.03 * drop)
      blobs.push({
        kind: 'drop',
        x: seed.x + Math.cos(angle) * distance,
        y: seed.y + Math.sin(angle) * distance,
        rx: size,
        ry: size,
        rotate: 0,
      })
    }
  })
  return blobs
}

/**
 * The installation story as a function of the story frame.
 * @param frame - Frame index inside the strip.
 * @returns Every animated value the frame renderer needs.
 */
export function storyState(frame: number): State {
  const f = clamp(frame, 0, STORY_FRAMES - 1)
  return {
    frame: f,
    ink: inkBlobs(f),
    decor: 1 - smooth((f - (DYE_END - 10)) / 10),
    ring: clamp((f - DYE_END) / 6),
    shine: clamp((f - DYE_END - 3) / 4),
  }
}

function insideTile(tile: TileGeometry, x: number, y: number, margin: number): boolean {
  if (x < tile.x - margin || x > tile.x + tile.width + margin) return false
  if (y < tile.y - margin || y > tile.y + tile.height + margin) return false
  const inner = {
    left: tile.x + tile.radius,
    right: tile.x + tile.width - tile.radius,
    top: tile.y + tile.radius,
    bottom: tile.y + tile.height - tile.radius,
  }
  const dx = Math.max(inner.left - x, 0, x - inner.right)
  const dy = Math.max(inner.top - y, 0, y - inner.bottom)
  return dx * dx + dy * dy <= (tile.radius + margin) * (tile.radius + margin)
}

function insideBlob(blob: InkBlob, x: number, y: number): boolean {
  if (blob.rx <= 0 || blob.ry <= 0) return false
  const radians = (blob.rotate * Math.PI) / 180
  const dx = x - blob.x
  const dy = y - blob.y
  const localX = dx * Math.cos(radians) + dy * Math.sin(radians)
  const localY = -dx * Math.sin(radians) + dy * Math.cos(radians)
  return (localX / blob.rx) ** 2 + (localY / blob.ry) ** 2 <= 1
}

/**
 * Share of the tile the ink has taken, including the tile's own edge.
 * @param artwork - Tile geometry read from the application icon.
 * @param blobs - Ink blobs of one frame.
 * @returns A fraction between 0 and 1.
 */
export function inkCoverage(artwork: TileArtwork, blobs: readonly InkBlob[]): number {
  const steps = 96
  const margin = 2
  let total = 0
  let taken = 0
  for (let row = 0; row <= steps; ++row) {
    for (let column = 0; column <= steps; ++column) {
      const x = artwork.tile.x - margin + ((artwork.tile.width + 2 * margin) * column) / steps
      const y = artwork.tile.y - margin + ((artwork.tile.height + 2 * margin) * row) / steps
      if (!insideTile(artwork.tile, x, y, margin)) continue
      ++total
      if (blobs.some(blob => insideBlob(blob, x, y))) ++taken
    }
  }
  return total === 0 ? 0 : taken / total
}

/**
 * Fail the build when the story stops being an invasion that is repelled and then wins: the ink has
 * to be there from the first frame, the white has to push it back more than once, the whale's own
 * centre has to survive until the dyeing frame, and the finished frames have to be black.
 * @param artwork - Tile geometry read from the application icon.
 * @param states - Story states in frame order.
 */
export function assertStoryCoverage(artwork: TileArtwork, states: readonly State[]): void {
  const coverage = states.map(state => inkCoverage(artwork, state.ink))
  if (coverage[0] === undefined || coverage[0] <= 0.003) throw new Error('installer animation: the first frame shows no ink at all')
  const repelled = coverage.filter((value, index) => index > 0 && value < coverage[index - 1]!).length
  if (repelled < 3) throw new Error(`installer animation: the white only pushes back ${repelled} times`)
  coverage.forEach((value, index) => {
    if (index >= DYE_END && value < 1) {
      throw new Error(`installer animation: frame ${index} leaves white behind (coverage ${value.toFixed(3)})`)
    }
  })
  states.forEach((state, index) => {
    if (index >= DYE_END) return
    if (state.ink.some(blob => insideBlob(blob, WHALE_CENTER.x, WHALE_CENTER.y))) {
      throw new Error(`installer animation: frame ${index} already covers the whale's centre`)
    }
  })
}

function glyphMarkup(artwork: TileArtwork, fill: string): string {
  return `<path d="${artwork.glyph}" transform="${artwork.transform}" fill="${fill}"/>`
}

function blobMarkup(blob: InkBlob, grow: number, dx = 0, dy = 0): string {
  const x = blob.x + dx
  const y = blob.y + dy
  return `<ellipse cx="${fixed(x)}" cy="${fixed(y)}" rx="${fixed(Math.max(0, blob.rx + grow))}" ry="${fixed(Math.max(0, blob.ry + grow))}" transform="rotate(${fixed(blob.rotate)} ${fixed(x)} ${fixed(y)})"/>`
}

/**
 * Ripples around every ink source: dark ones run ahead of the front across the white, light ones
 * move across the ink's own surface.
 * @param state - Animated values for this frame.
 * @param surface - Whether the ripples belong to the ink surface instead of the white around it.
 * @returns Circle outlines that fade as they travel outwards.
 */
function rippleMarkup(state: State, surface: boolean): string {
  return state.ink.flatMap((blob, index) => {
    if (blob.kind !== 'seed') return []
    const radius = Math.min(blob.rx, blob.ry)
    if (radius < 18) return []
    return [0, 0.5].map((offset) => {
      const phase = (state.frame * RIPPLE_STEP + index * 0.37 + offset) % 1
      const reach = radius * (surface ? 0.5 + 0.42 * phase : 1.08 + 0.62 * phase)
      const opacity = (surface ? 0.14 : 0.3) * (1 - phase) * (1 - phase) * state.decor
      const width = lerp(surface ? 3 : 5, 1, phase)
      return `<circle cx="${fixed(blob.x)}" cy="${fixed(blob.y)}" r="${fixed(reach)}" fill="none" stroke="${surface ? PAPER : INK}" stroke-width="${fixed(width)}" stroke-opacity="${fixed(opacity)}"/>`
    })
  }).join('')
}

/**
 * Compose one frame as a standalone SVG document.
 * @param artwork - Tile and glyph read from the application icon.
 * @param state - Animated values for this frame.
 * @returns An SVG document with a 1024 unit view.
 */
export function frameSvg(artwork: TileArtwork, state: State): string {
  const tile = artwork.tile
  const rect = `x="${tile.x}" y="${tile.y}" width="${tile.width}" height="${tile.height}" rx="${tile.radius}"`
  const ink = state.ink.map(blob => blobMarkup(blob, 0)).join('')
  const core = state.ink.map(blob => blobMarkup(blob, RIM.grow)).join('')
  const shadow = state.ink.map(blob => blobMarkup(blob, SHADOW.grow, SHADOW.dx, SHADOW.dy)).join('')
  const bleed = BLEED_STEPS.map(grow =>
    `<g fill="${INK}" opacity="${fixed(BLEED_OPACITY * state.decor)}">${state.ink.map(blob => blobMarkup(blob, grow)).join('')}</g>`).join('')
  const ripples = rippleMarkup(state, false)
  const surface = rippleMarkup(state, true)
  const ring = state.ring > 0 && state.ring < 1
    ? `<circle cx="${fixed(WHALE_CENTER.x)}" cy="${fixed(WHALE_CENTER.y)}" r="${fixed(lerp(240, 780, 1 - (1 - state.ring) * (1 - state.ring)))}" fill="none" stroke="${PAPER}" stroke-width="${fixed(lerp(36, 2, state.ring))}" stroke-opacity="${fixed(0.6 * (1 - state.ring))}"/>`
    : ''
  const shine = state.shine > 0 && state.shine < 1
    ? `<rect x="${fixed(lerp(-320, 1100, state.shine))}" y="-200" width="180" height="1424" transform="rotate(24 512 512)" fill="${PAPER}" fill-opacity="0.16"/>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${VIEW}" height="${VIEW}" viewBox="0 0 ${VIEW} ${VIEW}">
<defs>
<linearGradient id="inkFill" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${artwork.gradient[0]}"/><stop offset="1" stop-color="${artwork.gradient[1]}"/></linearGradient>
<clipPath id="tileClip"><rect ${rect}/></clipPath>
<clipPath id="inkClip">${ink}</clipPath>
<clipPath id="coreClip">${core}</clipPath>
</defs>
<rect ${rect} fill="${PAPER}" stroke="${PAPER_EDGE}" stroke-width="${artwork.tileStrokeWidth}"/>
<g clip-path="url(#tileClip)">
${glyphMarkup(artwork, INK)}
<g fill="${INK}" opacity="${fixed(SHADOW.opacity * state.decor)}">${shadow}</g>
${bleed}
${ripples}
</g>
<g clip-path="url(#inkClip)"><rect ${rect} fill="url(#inkFill)" stroke="${artwork.tileStroke}" stroke-width="${artwork.tileStrokeWidth}"/></g>
<g clip-path="url(#tileClip)">
<g clip-path="url(#inkClip)">
<rect ${rect} fill="${PAPER}" fill-opacity="${fixed(RIM.opacity * state.decor)}"/>
<g clip-path="url(#coreClip)"><rect ${rect} fill="url(#inkFill)"/></g>
${surface}
${glyphMarkup(artwork, PAPER)}
</g>
${ring}${shine}
</g>
</svg>`
}

async function rasterize(svg: string, edge: number): Promise<Buffer> {
  return sharp(Buffer.from(svg), { density: (72 * edge) / VIEW }).resize(edge, edge).png().toBuffer()
}

async function strip(artwork: TileArtwork, states: readonly State[], columns: number): Promise<Buffer> {
  const rows = Math.ceil(states.length / columns)
  const frames = await Promise.all(states.map(state => rasterize(frameSvg(artwork, state), TILE_FRAME)))
  return sharp({
    create: { width: columns * TILE_FRAME, height: rows * TILE_FRAME, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite(frames.map((input, index) => ({
    input,
    left: (index % columns) * TILE_FRAME,
    top: Math.floor(index / columns) * TILE_FRAME,
  }))).png({ compressionLevel: 9 }).toBuffer()
}

/** Story states in frame order; the last state is the finished logo. */
export function storyStates(artwork: TileArtwork): State[] {
  const states = Array.from({ length: STORY_FRAMES }, (_, index) => storyState(index))
  assertStoryCoverage(artwork, states)
  return states
}

/**
 * Render the story strip the progress page plays as the installation advances.
 * @param icon - Repository-owned application SVG.
 * @returns A PNG grid of {@link STORY_FRAMES} frames; the last frame is the finished logo.
 */
export async function renderInstallerStory(icon: Buffer): Promise<Buffer> {
  const artwork = readTileArtwork(icon)
  return strip(artwork, storyStates(artwork), STORY_COLUMNS)
}

async function sheet(
  artwork: TileArtwork,
  states: readonly State[],
  columns: number,
  edge: number,
  label: (index: number) => string,
): Promise<Buffer> {
  const gap = 8
  const rows = Math.ceil(states.length / columns)
  const cell = edge + gap
  const frames = await Promise.all(states.map(state => rasterize(frameSvg(artwork, state), edge)))
  const labels = states.map((_, index) => {
    const left = (index % columns) * cell
    const top = Math.floor(index / columns) * cell
    return `<text x="${left + 4}" y="${top + edge + 18}" font-family="Segoe UI, Arial" font-size="15" fill="${INK}">${label(index)}</text>`
  }).join('')
  const backdrop = `<svg xmlns="http://www.w3.org/2000/svg" width="${columns * cell}" height="${rows * cell + 24}"><rect width="100%" height="100%" fill="#eef0f3"/>${labels}</svg>`
  return sharp(Buffer.from(backdrop))
    .composite(frames.map((input, index) => ({
      input,
      left: (index % columns) * cell,
      top: Math.floor(index / columns) * cell,
    })))
    .png()
    .toBuffer()
}

/** Write review sheets; the shipped strip comes from render-installer-brand.ts. */
async function main(): Promise<void> {
  const preview = process.argv.indexOf('--preview')
  const destination = preview >= 0 ? process.argv[preview + 1] : '.artifacts/installer-animation'
  if (!destination) throw new Error('installer animation: --preview requires a directory')
  const directory = resolve(destination)
  const { readFile } = await import('node:fs/promises')
  const artwork = readTileArtwork(await readFile(new URL('../resources/icon.svg', import.meta.url)))
  const story = Array.from({ length: STORY_FRAMES }, (_, index) => storyState(index))
  if (process.argv.includes('--report')) {
    story.forEach((state, index) => {
      process.stdout.write(`#${index} coverage ${inkCoverage(artwork, state.ink).toFixed(4)}\n`)
    })
  }
  assertStoryCoverage(artwork, story)
  const key = [0, 6, 12, 16, 20, 26, 30, 36, 42, 46, 52, 58, 62, 64, 66, 71]
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'storyboard.png'),
    await sheet(artwork, story, STORY_COLUMNS, 156, index => `#${index}`))
  await writeFile(resolve(directory, 'keyframes.png'),
    await sheet(artwork, key.map(index => story[index]!), 4, 320, index => `#${key[index]}`))
  console.log(`installer animation review sheets: ${directory}`)
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main()
