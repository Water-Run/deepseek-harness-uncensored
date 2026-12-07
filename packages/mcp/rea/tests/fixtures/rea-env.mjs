/** Environment fixture: reports the engine variables this child received as its server version. No network or external engines. */
import { createInterface } from 'node:readline'
const lines = createInterface({ input: process.stdin })
lines.on('line', line => {
  const request = JSON.parse(line)
  if (request.id === undefined) return
  let result
  if (request.method === 'initialize') {
    const version = JSON.stringify({ kuna: process.env.REA_KUNA_COMMAND ?? null, provider: process.env.REA_ANALYSIS_PROVIDER ?? null })
    result = { protocolVersion: request.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'rea-env-fixture', version } }
  } else if (request.method === 'tools/list') result = { tools: [] }
  else result = {}
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\n')
})
