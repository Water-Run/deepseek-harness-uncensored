/** Timeline and fluid geometry in normalized DSHU mark coordinates. */
function ease(t: number, start: number, end: number): number {
  const x = Math.min(1, Math.max(0, (t - start) / (end - start)))
  return x * x * (3 - 2 * x)
}

/**
 * Resolve the stream at elapsed wall time so a slow frame cannot delay entry or skip the finish.
 * @param t - Seconds since the first paint.
 * @returns Inlet position and thickness, retained fill, displacement, and backdrop shade.
 */
export function inkState(t: number) {
  const pulse = (start: number, peak: number, end: number) => ease(t, start, peak) - ease(t, peak, end)
  const first = pulse(2.45, 3.16, 4.08)
  const second = pulse(4.95, 5.7, 6.48)
  const shock = (at: number) => {
    const age = Math.max(0, t - at)
    return Math.sin(14 * age) * Math.exp(-4 * age)
  }
  const displacement = .058 * shock(1.97) + .082 * shock(4.02) + .099 * shock(6.42)
    - .05 * first - .027 * second
  const fill = .31 * ease(t, 1.95, 2.85) - .22 * ease(t, 2.88, 3.55)
    + .58 * ease(t, 4.03, 5.31) - .29 * ease(t, 5.36, 6.13)
    + .7 * ease(t, 6.42, 8.64)
  const pressure = .062 + .023 * ease(t, 3.58, 4.37) + .04 * ease(t, 6, 7.42)
  const flow = (1 - .62 * first - .38 * second) * (1 - ease(t, 8.27, 8.84))
  const reach = ease(t, .56, 2.04)
  const shade = .096 * ease(t, 2.83, 3.62) + .192 * ease(t, 5.29, 6.17) + .23 * ease(t, 7.2, 8.68)
  return { displacement, fill, reach, retreat: .36 * first + .19 * second, pressure: pressure * flow, shade,
    impact: t >= 9.04 }
}

/** A shared, normalized water surface for the desktop installer and the browser canvas. */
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
  const end = -.455 + s.displacement - s.retreat
  const nose = left + (end - left) * s.reach
  const top: string[] = []
  const base: string[] = []
  const threads = [[], [], [], []] as string[][]
  const count = Math.ceil((nose - left) * 60)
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
  for (const at of [1.98, 4.03, 6.43]) {
    const age = t - at
    if (age < 0 || age >= .86) continue
    for (let k = 0; k < 17; k++) {
      const phase = 17.73 * k + at
      const v = .32 + .91 * Math.abs(Math.cos(phase))
      const r = (.006 + .016 * Math.abs(Math.sin(phase))) * (1 - age)
      spray.push({ x: -.5 - v * age, y: -.18 - 1.2 * Math.sin(phase) * age + 1.36 * age * age, radius: r })
    }
  }
  const level = .5 - s.fill
  const amplitude = Math.min(1, s.fill * 16, Math.max(0, 1 - s.fill) * 7)
  let pool = 'M-.54 .55'
  for (let i = 0; i <= 92; i++) {
    const x = i / 92
    const wave = .033 * Math.sin(8 * x - t * 5.3) + .018 * Math.sin(13 * x + t * 4.1)
      + .008 * Math.cos(21 * x - t * 7.7) + s.displacement * (x - .5) * 2
    pool += 'L' + point(x - .5, level + amplitude * (wave - .086 * Math.exp(-18 * (x - .19) ** 2)))
  }
  pool += 'L.54 .55Z'
  if (t >= 1.95 && s.retreat < .08 && level > -.32) {
    const jet = s.pressure * Math.max(0, 1 - s.retreat / .08)
    const bottom = Math.min(.54, level + .15, -.18 + 4 * Math.max(0, t - 1.95))
    const bend = .028 * Math.sin(t * 9)
    pool += 'M' + point(-.55, -.18 - jet) + 'C' + point(-.21 + bend, -.21 - jet)
      + ' ' + point(-.19, bottom - .09) + ' ' + point(-.06, bottom)
      + 'L' + point(-.48, bottom) + 'C' + point(-.33, bottom - .12)
      + ' ' + point(-.36, -.18 + jet) + ' ' + point(-.55, -.18 + jet) + 'Z'
  }
  return {
    stream: top.length ? 'M' + top.join('L') + 'L' + base.reverse().join('L') + 'Z' : '',
    threads: top.length ? threads.map(line => 'M' + line.join('L')) : [],
    pool, spray,
  }
}
