/** First-run motion. Static markup remains available on devices without an animated canvas. */
import { FISH_LOGO_PATH } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { inkGeometry, inkState, whalePath } from './ink-motion.ts'

/**
 * Animate only the inlet and mark. All controls stay in the DOM and accept input throughout.
 * @param canvas - Transparent layer inside the scrollable introduction.
 * @param tile - Responsive logo used for size and motion-free presentation.
 * @returns Cleanup for animation, observers and user motion preferences.
 */
export function playInk(canvas: HTMLCanvasElement, tile: HTMLElement): () => void {
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)')
  if (!motion.matches) return () => {}
  const g = canvas.getContext('2d')
  const stage = canvas.parentElement
  if (!g || !stage) return () => {}
  const box = new Path2D()
  box.roundRect(-.5, -.5, 1, 1, .233)
  let left = 0, edge = 0, x = 0, y = 0, id = 0, start: number | undefined
  let measure = true
  const resize = () => {
    const scene = canvas.getBoundingClientRect()
    const icon = tile.getBoundingClientRect()
    const scale = Math.min(devicePixelRatio, 2)
    const width = Math.max(1, Math.round(scene.width * scale))
    const height = Math.max(1, Math.round(scene.height * scale))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    measure = false
    edge = Math.max(1, icon.width * scale)
    x = (icon.left - scene.left) * scale + edge / 2
    y = (icon.top - scene.top) * scale + edge / 2
    left = -x / edge - .15
    stage.style.setProperty('--axis', `${y / scale}px`)
  }
  // Changing canvas dimensions clears it. Measure and paint in the same frame.
  const observer = new ResizeObserver(() => { measure = true })
  const stop = () => {
    cancelAnimationFrame(id)
    observer.disconnect()
    motion.removeEventListener('change', stop)
    stage.removeAttribute('data-filling')
    for (const key of ['--shade', '--letter', '--offset', '--cover', '--polarity', '--axis', '--front', '--load']) stage.style.removeProperty(key)
  }
  const fish = (glyph: Path2D, color: string) => {
    const size = 32.5 / 960
    g.save()
    g.translate(-355 / 960, -251 / 960)
    g.scale(size, size)
    g.fillStyle = color
    g.fill(glyph)
    g.restore()
  }
  const draw = (now: number) => {
    start ??= now
    const t = Math.max(0, (now - start) / 1000)
    const s = inkState(t)
    if (s.impact) {
      stop()
      stage.setAttribute('data-landed', '')
      return
    }
    if (measure) resize()
    stage.style.setProperty('--shade', s.shade.toFixed(4))
    stage.style.setProperty('--letter', s.letter.toFixed(4))
    stage.style.setProperty('--offset', ((1 - s.letter) * 12.8).toFixed(3) + '%')
    stage.style.setProperty('--cover', ((1 - s.letter) * 100).toFixed(2) + '%')
    // Crossing 50% inversion would flatten both the button and its text to the same gray.
    stage.style.setProperty('--polarity', s.takeover < .19 ? '0' : '1')
    stage.style.setProperty('--front', (116 * s.takeover - 15).toFixed(2) + '%')
    stage.style.setProperty('--load', (1 - .11 * s.anticipation + .235 * s.takeover).toFixed(4))
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.setTransform(edge, 0, 0, edge, x, y)
    g.fillStyle = '#090909'
    const geometry = inkGeometry(t, left)
    if (geometry.stream) {
      const current = new Path2D(geometry.stream)
      g.fill(current)
      g.save()
      g.clip(current)
      g.strokeStyle = 'rgba(255,255,255,.34)'
      g.lineWidth = .0036
      for (const thread of geometry.threads) g.stroke(new Path2D(thread))
      g.restore()
    }
    for (const drop of geometry.spray) {
      g.beginPath()
      g.arc(drop.x, drop.y, drop.radius, 0, Math.PI * 2)
      g.fill()
    }
    g.save()
    const glyph = new Path2D(whalePath(FISH_LOGO_PATH, t))
    const enamel = g.createLinearGradient(-.28, -.51, .25, .54)
    enamel.addColorStop(0, '#ffffff')
    enamel.addColorStop(.56, '#fbfbfb')
    enamel.addColorStop(1, '#e6e8ea')
    g.fillStyle = enamel
    g.fill(box)
    g.lineWidth = .006
    g.strokeStyle = s.fill > .98 ? '#303644' : 'rgba(80,86,94,.24)'
    g.stroke(box)
    g.clip(box)
    fish(glyph, '#090909')
    const water = new Path2D(geometry.pool)
    const black = g.createLinearGradient(-.5, -.5, .5, .5)
    black.addColorStop(0, '#1c202b')
    black.addColorStop(1, '#080a0f')
    g.fillStyle = black
    g.fill(water)
    g.clip(water)
    fish(glyph, '#fff')
    g.restore()
    id = requestAnimationFrame(draw)
  }
  stage.setAttribute('data-filling', '')
  observer.observe(canvas)
  observer.observe(tile)
  motion.addEventListener('change', stop)
  id = requestAnimationFrame(draw)
  return stop
}
