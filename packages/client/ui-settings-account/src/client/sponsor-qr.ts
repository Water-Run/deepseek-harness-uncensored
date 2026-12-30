/** Precomputed Version 2 QR matrix and SVG path for the DSHU voluntary sponsorship page. @module */

/** Canonical voluntary sponsorship destination. */
export const SPONSOR_URL = 'https://ifdian.net/a/WaterRun'

/** Concise host and path label shown beside the QR code and in copy notices. */
export const SPONSOR_DISPLAY_URL = 'ifdian.net/a/WaterRun'

/** Quiet-zone modules rendered around the 25×25 QR symbol. */
export const SPONSOR_QR_QUIET_ZONE = 2

/**
 * Version 2 (25×25, ECC level L) QR module matrix encoding {@link SPONSOR_URL}.
 * `#` marks a dark module and `.` marks a light module.
 */
export const SPONSOR_QR_ROWS: readonly string[] = [
  '#######.##..##.##.#######',
  '#.....#.###.##..#.#.....#',
  '#.###.#.#.#.#..#..#.###.#',
  '#.###.#.##...#.##.#.###.#',
  '#.###.#....#..###.#.###.#',
  '#.....#.#.........#.....#',
  '#######.#.#.#.#.#.#######',
  '.........#.##.#..........',
  '##..###........#...#.####',
  '..##.....###.####...##.#.',
  '#.#######..#...##..#.##..',
  '.###......#...#..##.#.##.',
  '##..###...#...##.###.####',
  '#.##...##.....##....#..#.',
  '....#.##..##.####..####..',
  '..###..##.....#..#.##.##.',
  '##.#..#.#....#.########..',
  '........####.#..#...#....',
  '#######....####.#.#.#....',
  '#.....#.#..##.#.#...###..',
  '#.###.#.#...#...########.',
  '#.###.#..#.#.###.###..###',
  '#.###.#..#.#...####..#.#.',
  '#.....#.##.##.##.#######.',
  '#######.###....#.##...###',
]

/** Total SVG viewBox width and height including quiet zone on all four sides. */
export const SPONSOR_QR_VIEWBOX = SPONSOR_QR_ROWS.length + SPONSOR_QR_QUIET_ZONE * 2

/**
 * Convert a QR module grid into a single SVG path coalescing horizontal dark runs.
 * @param rows - Equal-length rows of `#` (dark) and `.` (light) modules.
 * @param quietZone - Module margin offset added to each coordinate.
 * @returns SVG `d` attribute string drawing every dark module.
 */
export function sponsorQrPath(rows: readonly string[] = SPONSOR_QR_ROWS, quietZone = SPONSOR_QR_QUIET_ZONE): string {
  const segments: string[] = []
  for (const [rowIndex, row] of rows.entries()) {
    let col = 0
    while (col < row.length) {
      if (row[col] !== '#') {
        col++
        continue
      }
      const start = col
      while (col < row.length && row[col] === '#') col++
      const width = col - start
      segments.push(`M${start + quietZone} ${rowIndex + quietZone}h${width}v1h-${width}z`)
    }
  }
  return segments.join('')
}

/** Precomputed SVG path for {@link SPONSOR_QR_ROWS} with {@link SPONSOR_QR_QUIET_ZONE}. */
export const SPONSOR_QR_PATH = sponsorQrPath()
