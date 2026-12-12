/** Compare a GitHub releases/latest API response on stdin with the staged installers. */
import { json } from 'node:stream/consumers'
import { verifyPublicInstallers } from '../../../apps/desktop/scripts/verify-public-installers.ts'

const [directory, ...extra] = process.argv.slice(2)
if (!directory || extra.length) throw new Error('Pass the directory produced by deliver:github and pipe the GitHub releases/latest JSON response to stdin.')

const release = await json(process.stdin)
for (const file of await verifyPublicInstallers(directory, release)) {
  console.log('%s  %d  %s', release.tag_name, file.size, file.name)
}
