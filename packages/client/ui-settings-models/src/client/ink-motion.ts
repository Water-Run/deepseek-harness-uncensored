/** Timeline and fluid geometry in normalized DSHU mark coordinates. */
function ease(t: number, start: number, end: number): number {
  const x = Math.min(1, Math.max(0, (t - start) / (end - start)))
  return x * x * (3 - 2 * x)
}

/**
 * Resolve the stream at elapsed wall time so a slow frame cannot delay entry or skip the finish.
 * @param t - Seconds since the first paint.
 * @returns Inlet position and thickness, retained fill, recoil, and backdrop shade.
 */
export function inkState(t: number): {
  fill: number
  reach: number
  retreat: number
  pressure: number
  shade: number
  letter: number
  takeover: number
  anticipation: number
  impact: boolean
} {
  const first = pulse(t, 2.65, 3.31, 4.18)
  const second = pulse(t, 5.13, 5.84, 6.63)
  const fill = .31 * ease(t, 1.95, 2.85) - .22 * ease(t, 2.88, 3.55)
    + .58 * ease(t, 4.03, 5.31) - .29 * ease(t, 5.36, 6.13)
    + .7 * ease(t, 6.42, 8.64)
  const pressure = .062 + .023 * ease(t, 3.58, 4.37) + .04 * ease(t, 6, 7.42)
  const flow = (1 - .62 * first - .38 * second) * (1 - ease(t, 8.27, 8.84))
  const reach = ease(t, .56, 2.04)
  const tint = .11 * ease(t, 2.83, 3.62) + .19 * ease(t, 5.29, 6.17) + .18 * ease(t, 7.2, 8.68)
  const takeover = ease(t, 8.76, 9.04)
  const anticipation = pulse(t, 8.34, 8.77, 8.98)
  const shade = tint + (1 - tint) * takeover
  const letter = .17 * ease(t, 2.23, 3.67) + .26 * ease(t, 4.47, 5.98)
    + .41 * ease(t, 6.51, 8.67) + .16 * takeover
  return { fill, reach, retreat: .36 * first + .19 * second, pressure: pressure * flow, shade, letter, takeover, anticipation,
    impact: t >= 9.04 }
}

/** Normalized geometry for the first-run page’s single stream. */
export interface InkGeometry {
  /** Exterior current and highlights, in tile-width units. */
  stream: string
  threads: string[]
  /** The rising surface, including the inlet inside the mark. */
  pool: string
  /** Off-centre splash particles around a collision. */
  spray: Array<{ x: number; y: number; radius: number }>
}

const point = (x: number, y: number) => x.toFixed(4) + ' ' + y.toFixed(4)

/**
 * Draw one liquid stream anchored at the outer edge of the picture. Its width pulses
 * travel towards the whale, with short reflected crests when the tile pushes back.
 * @param t - Elapsed seconds.
 * @param left - Visible left border relative to the centre of a unit-width tile.
 * @returns Paths for a single, unclipped current and a clipped pool.
 */
export function inkGeometry(t: number, left: number): InkGeometry {
  const s = inkState(t)
  const end = -.455 - s.retreat
  const nose = left + (end - left) * s.reach
  const top: string[] = []
  const base: string[] = []
  const threads = [[], [], [], []] as string[][]
  const count = Math.min(640, Math.ceil((nose - left) * 72))
  if (count > 1 && s.pressure > .001) {
    for (let i = 0; i <= count; i++) {
      const x = left + (nose - left) * i / count
      const u = end - x
      const distance = Math.min(1, u / 1.25)
      const phase = u * 4.3 + 5 * t
      const fold = Math.cos(phase) + .43 * Math.sin(1.8 * phase - u) + .16 * Math.sin(3.7 * phase)
      const ripple = .012 * Math.sin(2.9 * phase) + .008 * Math.cos(6.4 * phase)
      const y = -.18 - .48 * (1 - Math.exp(-1.32 * u))
        + distance * (.13 * Math.sin(2.3 * u + 2.26 * t) + .041 * fold + ripple)
      const width = s.pressure * (.84 + .22 * fold + .045 * Math.sin(5 * phase)
        + .5 * Math.exp(-9 * u)) * Math.min(1, Math.sqrt(Math.max(0, nose - x) / .033))
      top.push(point(x, y - width))
      base.push(point(x, y + width))
      for (const [k, thread] of threads.entries()) {
        const offset = .21 * Math.sin(phase + k) + .24 * Math.sin(.45 * phase + 2.3 * k)
        thread.push(point(x, y + width * (.51 * (k - 1.5) + offset)))
      }
    }
  }
  const spray: InkGeometry['spray'] = []
  for (const at of [1.98, 2.94, 4.08, 5.43, 6.49]) {
    const age = t - at
    if (age < 0 || age >= .86) continue
    for (let k = 0; k < 17; k++) {
      const phase = 17.73 * k + at
      const v = .32 + .91 * Math.abs(Math.cos(phase))
      const r = (.004 + .012 * Math.abs(Math.sin(phase))) * ease(age, 0, .065) * (1 - ease(age, .18, .86))
      spray.push({ x: -.5 - v * age, y: -.18 - 1.2 * Math.sin(phase) * age + 1.36 * age * age, radius: r })
    }
  }
  const level = .5 - s.fill
  const amplitude = Math.min(1, s.fill * 16, Math.max(0, 1 - s.fill) * 7)
  let pool = 'M-.54 .55'
  for (let i = 0; i <= 92; i++) {
    const x = i / 92
    const wave = .033 * Math.sin(8 * x - t * 5.3) + .018 * Math.sin(13 * x + t * 4.1)
      + .008 * Math.cos(21 * x - t * 7.7) + s.retreat * (x - .5) * .35
    pool += 'L' + point(x - .5, level + amplitude * (wave - .086 * Math.exp(-18 * (x - .19) ** 2)))
  }
  pool += 'L.54 .55Z'
  // Both the mouth and the falling column pinch off before the current breaks contact.
  const feed = ease(t, 1.91, 2.11) * (1 - ease(s.retreat, 0, .057)) * ease(level, -.29, -.1)
  if (feed > 0) {
    const jet = s.pressure * feed
    const bottom = -.18 + (Math.min(.55, level + .14) + .18) * Math.sqrt(feed)
    const bend = .032 * Math.sin(t * 6.2)
    const center = -.55 + (.29 + bend) * feed
    pool += 'M' + point(-.55, -.18 - jet) + 'C' + point(center + .04 * feed, -.18 - jet)
      + ' ' + point(center, bottom - jet) + ' ' + point(center + 1.57 * jet, bottom)
      + 'L' + point(center - 1.8 * jet, bottom) + 'C' + point(center - jet, bottom - jet)
      + ' ' + point(center - jet, -.18 + jet) + ' ' + point(-.55, -.18 + jet) + 'Z'
  }
  return {
    stream: top.length ? 'M' + top.join('L') + 'L' + base.reverse().join('L') + 'Z' : '',
    threads: top.length ? threads.map(line => 'M' + line.join('L')) : [],
    pool, spray,
  }
}

/** Body, tail stock, flukes and pectoral fin in the shared 23.16 × 17.04 whale artwork. */
interface Pose {
  x: number
  y: number
  pitch: number
  spine: number
  flukes: number
  fin: number
}

function pulse(t: number, start: number, peak: number, end: number): number {
  return ease(t, start, peak) - ease(t, peak, end)
}

/** A kick starts at the body and reaches the flukes after the head has already turned. */
function whalePose(t: number): Pose {
  const wake = pulse(t, .24, 1.62, 2.11)
  const recoil = pulse(t, 1.87, 2.28, 2.92) + .85 * pulse(t, 3.91, 4.46, 5.22)
  const strike = pulse(t, 2.39, 2.99, 3.82) + .78 * pulse(t, 4.66, 5.46, 6.26)
  const sink = pulse(t, 6.34, 6.97, 7.68) + .6 * pulse(t, 7.51, 8.18, 8.94)
  const last = pulse(t, 6.97, 7.48, 8.02)
  const swim = pulse(t, .12, 1.7, 8.73)
  // A rising cadence reaches the tail later than the head. At submersion the kick dies away.
  const effort = (at: number) => {
    const u = Math.max(0, at - 3.8)
    const strength = ease(at, 3.8, 7.55) * (1 - ease(at, 7.61, 8.59))
    return strength * Math.sin(5.8 * u + 1.55 * u * u)
  }
  const struggle = effort(t)
  const surface = pulse(t, 4.45, 5.29, 6.2) + 1.6 * pulse(t, 6.29, 7.47, 8.18)
  const drift = pulse(t, 7.7, 8.38, 8.87)
  const breakFree = pulse(t, 7.97, 8.25, 8.48)
  const seized = pulse(t, 8.23, 8.57, 8.84)
  const beat = (at: number) =>
    pulse(at, 1.68, 2.2, 2.54) - pulse(at, 2.26, 2.68, 3.04)
    + pulse(at, 2.75, 3.21, 3.79) - .54 * pulse(at, 3.3, 3.81, 4.35)
    + .87 * pulse(at, 4.01, 4.51, 4.86) - pulse(at, 4.53, 5.13, 5.49)
    + .82 * pulse(at, 5.14, 5.67, 6.26) - .73 * pulse(at, 5.87, 6.34, 6.92)
    + .73 * pulse(at, 6.46, 7.03, 7.53) - .65 * pulse(at, 7.09, 7.6, 8.08)
    + .36 * pulse(at, 7.81, 8.28, 8.73)
  return {
    x: -.64 * wake + 1.45 * recoil - 2.2 * strike + 1.15 * sink - .75 * last + .47 * struggle - 1.02 * breakFree + .72 * seized,
    y: -.65 * wake + 1.2 * recoil - 1.36 * strike + 1.27 * sink - .65 * last + .3 * swim * Math.sin(5 * t)
      - 1.18 * surface - .75 * struggle + 1.15 * drift - 1.65 * breakFree + .78 * seized,
    pitch: 8 * wake - 14 * recoil + 15 * strike - 9 * sink + 9 * last + 7.3 * struggle - 9 * drift + 19 * breakFree - 11 * seized,
    spine: 17 * beat(t - .06) + 4.2 * Math.sin(t * 5.3) * swim + 14 * effort(t - .056) + 14 * breakFree - 8 * seized,
    flukes: 28 * beat(t - .21) + 7.5 * Math.sin(t * 5.3 - .8) * swim + 28 * effort(t - .119),
    fin: 25 * (recoil - strike) + 8 * swim * Math.sin(t * 6) + 22 * effort(t - .09),
  }
}

/**
 * Pose the original cubic control points, keeping the eye and belly on the body.
 * @param glyph - Original whale outline, in absolute SVG coordinates.
 * @param t - Seconds since the first frame.
 * @param strength - Fraction of the pose applied to the silhouette as the installer comes to rest.
 * @returns One outline for both sides of the waterline.
 */
export function whalePath(glyph: string, t: number, strength = 1): string {
  if (strength === 0 || t <= .12 || t >= 8.94) return glyph
  const pose = whalePose(t)
  const radians = Math.PI / 180
  const zoom = 1 - .095 * Math.min(1, Math.abs(pose.pitch) / 14 + Math.abs(pose.spine) / 55)
  const c = zoom * Math.cos(pose.pitch * radians), s = zoom * Math.sin(pose.pitch * radians)
  let contour = 0
  return glyph.replace(/M|(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/gu, (part, a: string, b: string) => {
    if (part === 'M') {
      contour++
      return part
    }
    const px = Number(a), py = Number(b)
    let x = px, y = py
    const rotate = (cx: number, cy: number, degrees: number) => {
      const u = x - cx, v = y - cy, angle = degrees * radians
      x = cx + u * Math.cos(angle) - v * Math.sin(angle)
      y = cy + u * Math.sin(angle) + v * Math.cos(angle)
    }
    if (contour === 1) {
      const tail = ease(px, 12.6, 17.7) * (1 - ease(py, 6, 11))
      rotate(18.3, 5.75, pose.flukes * tail * (1 - ease(py, 3.4, 6.2)))
      rotate(15.4, 9.15, pose.spine * tail)
      rotate(14.75, 14.4, pose.fin * ease(px, 14.7, 17.9) * ease(py, 12.9, 14.2))
    }
    const u = x - 11.58, v = y - 8.52
    const delay = contour === 1 ? ease(px, 13, 18) * (1 - ease(py, 5, 11)) : 0
    const gain = strength + .62 * delay * strength * (1 - strength)
    return point(px + gain * (11.58 + pose.x + u * c - v * s - px), py + gain * (8.52 + pose.y + u * s + v * c - py))
  })
}
