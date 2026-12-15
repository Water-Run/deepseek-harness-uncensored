/** Exercise the shipped libvips binary in the same runtime as the attachment service. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'

if (process.platform === 'linux') assert.equal(process.versions.electron, undefined, 'Linux sharp requires standalone Node')
const requireRuntime = createRequire(join(process.argv[2], 'package.json'))
const sharp = requireRuntime('sharp')
const pixel = Buffer.from([17, 103, 231])
const png = await sharp(pixel, { raw: { width: 1, height: 1, channels: 3 } }).png().toBuffer()
const decoded = await sharp(png).raw().toBuffer({ resolveWithObject: true })
assert.equal(decoded.info.width, 1)
assert.equal(decoded.info.height, 1)
assert.equal(decoded.info.channels, 3)
assert.deepEqual(decoded.data, pixel)
