/** First-run motion. Static markup remains available on devices without an animated canvas. */
import { FISH_LOGO_PATH, FISH_LOGO_VIEWBOX } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { inkGeometry, inkState } from './ink-motion.ts'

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
  const glyph = new Path2D(FISH_LOGO_PATH)
  const box = new Path2D()
  box.roundRect(-.5, -.5, 1, 1, .233)
  let left = 0, edge = 0, x = 0, y = 0, id = 0, start: number | undefined
  const resize = () => {
    const scene = canvas.getBoundingClientRect()
    const icon = tile.getBoundingClientRect()
    const scale = Math.min(devicePixelRatio, 2)
    canvas.width = Math.max(1, Math.round(scene.width * scale))
    canvas.height = Math.max(1, Math.round(scene.height * scale))
    edge = Math.max(1, icon.width * scale)
    x = (icon.left - scene.left) * scale + edge / 2
    y = (icon.top - scene.top) * scale + edge / 2
    left = -x / edge - .15
  }
  const observer = new ResizeObserver(resize)
  const stop = () => {
    cancelAnimationFrame(id)
    observer.disconnect()
    motion.removeEventListener('change', stop)
    stage.removeAttribute('data-filling')
    stage.style.removeProperty('--shade')
  }
  const fish = (color: string) => {
    const size = .77 / FISH_LOGO_VIEWBOX.width
    g.save()
    g.translate(-.385, -size * FISH_LOGO_VIEWBOX.height / 2)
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
    stage.style.setProperty('--shade', s.shade.toFixed(3))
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
    g.translate(s.displacement, 0)
    g.rotate(-s.displacement * .65)
    g.scale(1 - s.displacement * .72, 1 + s.displacement * .48)
    g.fillStyle = '#fff'
    g.fill(box)
    g.lineWidth = .006
    g.strokeStyle = '#dedede'
    g.stroke(box)
    g.clip(box)
    fish('#090909')
    const water = new Path2D(geometry.pool)
    g.fillStyle = '#090909'
    g.fill(water)
    g.clip(water)
    fish('#fff')
    g.restore()
    id = requestAnimationFrame(draw)
  }
  stage.setAttribute('data-filling', '')
  resize()
  observer.observe(canvas)
  observer.observe(tile)
  motion.addEventListener('change', stop)
  draw(performance.now())
  return stop
}
