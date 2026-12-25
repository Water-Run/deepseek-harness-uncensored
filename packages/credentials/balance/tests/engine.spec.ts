import { afterEach, expect, it, vi } from 'vitest'
import { BalanceEngine, balanceStorageKey, cleanSamples, platformBalanceKey, retainSamples } from '../src/engine.ts'
import type { AccountUserId } from '@deepseek-ai/dsh-deepseek-account/types'
import type { BalanceIdentity } from '../src/engine.ts'
import type { BalanceSample } from '../src/types.ts'

const client = { version: '0.2.1-rc.2', locale: 'zh-CN', timezoneOffsetSeconds: 28800 }
const engines: BalanceEngine[] = []
afterEach(async () => { await Promise.all(engines.splice(0).map(engine => engine.close())) })

function setup(seed: readonly BalanceSample[] = [], displayLimit = 3) {
  const rows = new Map<string, readonly BalanceSample[]>([['one', seed]])
  const identity: BalanceIdentity = { key: 'one', account: 'api-key', current: vi.fn(async () => true),
    query: vi.fn(async () => [{ currency: 'CNY' as const, toppedUp: '23.50', granted: '5' }]) }
  const identify = vi.fn<() => Promise<BalanceIdentity | null>>(async () => identity)
  const write = vi.fn(async (key: string, value: readonly BalanceSample[]) => { rows.set(key, value) })
  const engine = new BalanceEngine({ identify, read: key => rows.get(key), write,
    limit: 5, displayLimit, timeoutMs: 1000, now: () => 100,
    retention: () => ({ mode: 'off', count: 2000, days: 30 }) })
  engines.push(engine)
  return { engine, rows, identity, identify, write }
}

it('isolates history by session when the platform profile is unavailable', () => {
  const session = { origin: 'https://example.test', token: 'test-token', userId: null }
  const key = platformBalanceKey(session)
  expect(key).toBe(balanceStorageKey('session:https://example.test:test-token'))
  expect(platformBalanceKey({ ...session, token: 'other' })).not.toBe(key)
  expect(platformBalanceKey({ ...session, origin: 'https://other.test' })).not.toBe(key)
})

it('preserves the account history key across token changes once the profile is known', () => {
  const session = { origin: 'https://example.test', token: 'first', userId: 'user' as AccountUserId }
  const key = platformBalanceKey(session)
  expect(key).toBe(balanceStorageKey('account:https://example.test:user'))
  expect(platformBalanceKey({ ...session, token: 'second' })).toBe(key)
})

it('stores actual API samples and reads local history without another API query', async () => {
  const b = setup()
  const fresh = await b.engine.read(client, 'api')
  expect(fresh).toMatchObject({ status: 'ready', account: 'api-key', sampleCount: 1 })
  expect(fresh.samples[0]?.wallets).toEqual([{ currency: 'CNY', toppedUp: '23.50', granted: '5' }])
  const local = await b.engine.read(client, 'local')
  expect(local.samples).toEqual(fresh.samples)
  expect(b.identity.query).toHaveBeenCalledOnce()
  expect(b.identify).toHaveBeenLastCalledWith(client, false)
})

it('retains the previous reading on network or persistence failure', async () => {
  const prior = [{ time: 1, wallets: [{ currency: 'CNY' as const, toppedUp: '20', granted: '3' }] }]
  const b = setup(prior)
  vi.mocked(b.identity.query).mockRejectedValueOnce(new Error('offline'))
  expect(await b.engine.read(client, 'api')).toMatchObject({ status: 'unavailable', samples: prior, error: 'request' })
  b.write.mockRejectedValueOnce(new Error('disk full'))
  expect(await b.engine.read(client, 'api')).toMatchObject({ status: 'unavailable', samples: prior, error: 'storage' })
})

it('drops an in-flight sample after the credential generation changes', async () => {
  const b = setup()
  vi.mocked(b.identity.current).mockResolvedValue(false)
  expect(await b.engine.read(client, 'api')).toMatchObject({ status: 'unavailable', account: null, samples: [], error: 'changed' })
  expect(b.write).not.toHaveBeenCalled()
})

it('bounds retained history and transport samples while retaining the first and last observations', async () => {
  const prior = Array.from({ length: 5 }, (_, time) => ({ time, wallets: [{ currency: 'CNY' as const, toppedUp: '30', granted: '0' }] }))
  const b = setup(prior)
  const result = await b.engine.read(client, 'api')
  expect(b.rows.get('one')).toHaveLength(5)
  expect(result.sampleCount).toBe(5)
  expect(result.samples.map(sample => sample.time)).toEqual([1, 3, 100])
})

it.each([['0.5', 12], ['15', 360]] as const)('includes the exact %s-day cutoff before sampling', async (view, hours) => {
  const cutoff = 1_700_000_000_000
  const latest = cutoff + hours * 3_600_000
  const samples = [cutoff - 1, cutoff, cutoff + 1, latest - 1, latest].map(time => ({
    time, wallets: [{ currency: 'CNY' as const, toppedUp: '42', granted: '0' }],
  }))
  const { engine } = setup(samples, 3)
  const sidebar = await engine.read(client, 'local', view)
  expect(sidebar.sampleCount).toBe(5)
  expect(sidebar.windowSampleCount).toBe(4)
  expect(sidebar.samples).toHaveLength(3)
  expect(sidebar.samples[0]?.time).toBe(cutoff)
  expect(sidebar.samples.at(-1)?.time).toBe(latest)
  expect((await engine.read(client, 'local', 'history')).samples).toEqual(samples)
})

it('preserves the preceding baseline observation when a sparse sidebar window has only one sample', async () => {
  const baseline = 1_700_000_000_000
  const latest = baseline + 14 * 3_600_000
  const samples: BalanceSample[] = [
    { time: baseline - 3_600_000, wallets: [{ currency: 'CNY', toppedUp: '60', granted: '0' }] },
    { time: baseline, wallets: [{ currency: 'CNY', toppedUp: '50', granted: '0' }] },
    { time: latest, wallets: [{ currency: 'CNY', toppedUp: '48.50', granted: '0' }] },
  ]
  const { engine } = setup(samples, 5)
  const sidebar = await engine.read(client, 'local', '0.5')
  expect(sidebar.sampleCount).toBe(3)
  expect(sidebar.windowSampleCount).toBe(2)
  expect(sidebar.samples.map(sample => sample.time)).toEqual([baseline, latest])
  const cleared = await engine.clear(client, { mode: 'count', keep: 2 }, '0.5')
  expect(cleared.windowSampleCount).toBe(2)
  expect(cleared.samples.map(sample => sample.time)).toEqual([baseline, latest])
})

it('compares exact decimals including scientific notation and negative values without float drift', async () => {
  const samples: BalanceSample[] = [
    { time: 1, wallets: [{ currency: 'CNY', toppedUp: '9007199254740992', granted: '0' }] },
    { time: 2, wallets: [{ currency: 'CNY', toppedUp: '9007199254740992', granted: '1' }] },
    { time: 3, wallets: [{ currency: 'CNY', toppedUp: '-1e-6', granted: '0E-16' }] },
    { time: 4, wallets: [{ currency: 'CNY', toppedUp: '0', granted: '0' }] },
    { time: 5, wallets: [{ currency: 'USD', toppedUp: '10', granted: '0' }] },
  ]
  const { engine } = setup(samples, 4)
  const local = await engine.read(client, 'local')
  expect(local.samples.map(sample => sample.time)).toEqual([1, 3, 4, 5])
  const precisionSamples: BalanceSample[] = [
    { time: 1, wallets: [{ currency: 'CNY', toppedUp: '9007199254740992', granted: '0' }] },
    { time: 2, wallets: [{ currency: 'CNY', toppedUp: '9007199254740992', granted: '0' }] },
    { time: 3, wallets: [{ currency: 'CNY', toppedUp: '9007199254740992', granted: '1' }] },
    { time: 4, wallets: [{ currency: 'CNY', toppedUp: '9007199254740992', granted: '0' }] },
    { time: 5, wallets: [{ currency: 'CNY', toppedUp: '9007199254740992', granted: '0' }] },
  ]
  const exact = setup(precisionSamples, 4)
  expect((await exact.engine.read(client, 'local')).samples.map(sample => sample.time)).toEqual([1, 2, 3, 5])
})

it('delivers every retained observation in settings and bounds the sidebar by time before downsampling', async () => {
  const samples = spaced(12)
  const { engine } = setup(samples, 3)
  expect((await engine.read(client, 'local', 'history')).samples).toEqual(samples)
  expect((await engine.read(client, 'local', '1')).samples).toEqual(samples.slice(-2))
  const week = await engine.read(client, 'local', '7')
  expect(week.samples[0]).toEqual(samples[4])
  expect(week.samples).toHaveLength(3)
  expect((await engine.read(client, 'local', '30')).samples[0]).toEqual(samples[0])
})

it('keeps the most recent complete rise when the snapshot cannot fit every rise', async () => {
  const amounts = ['63.889919', '63.889912', '63.889913', '63.889900', '63.889901', '63.889899']
  const samples = amounts.map((toppedUp, time) => ({ time, wallets: [{ currency: 'USD' as const, toppedUp, granted: '0' }] }))
  const b = setup(samples, 4)
  const local = await b.engine.read(client, 'local')
  expect(local.sampleCount).toBe(6)
  expect(local.samples).toEqual([samples[0], samples[3], samples[4], samples[5]])
  expect(b.rows.get('one')).toBe(samples)
  expect(b.write).not.toHaveBeenCalled()
})

it('waits for an admitted query during disposal and prevents its late write', async () => {
  const b = setup()
  const query = Promise.withResolvers<Awaited<ReturnType<BalanceIdentity['query']>>>()
  vi.mocked(b.identity.query).mockReturnValue(query.promise)
  const request = b.engine.read(client, 'api')
  try {
    await vi.waitFor(() => { expect(b.identity.query).toHaveBeenCalledOnce() })
    let closed = false
    const closing = b.engine.close().then(() => { closed = true })
    await Promise.resolve()
    expect(closed).toBe(false)
    query.resolve([{ currency: 'CNY', toppedUp: '12', granted: '1' }])
    await closing
    expect((await request).status).toBe('unavailable')
    expect(b.write).not.toHaveBeenCalled()
  } finally { query.resolve([]); await request }
})

it('uses opaque, identity-specific storage keys', () => {
  expect(balanceStorageKey('private-secret')).toMatch(/^[0-9a-f]{64}$/u)
  expect(balanceStorageKey('one')).not.toBe(balanceStorageKey('two'))
})

const DAY = 86_400_000
const wallets = [{ currency: 'CNY' as const, toppedUp: '10', granted: '0' }]
const spaced = (count: number): readonly BalanceSample[] =>
  Array.from({ length: count }, (_value, index) => ({ time: index * DAY, wallets }))

it('applies automatic retention by count, by age, or not at all', () => {
  const samples = spaced(6)
  expect(retainSamples(samples, { mode: 'off', count: 2, days: 2 }, 6 * DAY)).toEqual(samples)
  expect(retainSamples(samples, { mode: 'count', count: 2, days: 2 }, 6 * DAY).map(sample => sample.time)).toEqual([4 * DAY, 5 * DAY])
  expect(retainSamples(samples, { mode: 'age', count: 2, days: 2 }, 6 * DAY).map(sample => sample.time)).toEqual([4 * DAY, 5 * DAY])
  expect(retainSamples(samples, { mode: 'age', count: 2, days: 1 }, 100 * DAY).map(sample => sample.time)).toEqual([5 * DAY])
})

it('cleans stored samples by age, by count, or completely', () => {
  const samples = spaced(4)
  expect(cleanSamples(samples, { mode: 'all' }, 4 * DAY)).toEqual([])
  expect(cleanSamples(samples, { mode: 'count', keep: 2 }, 4 * DAY).map(sample => sample.time)).toEqual([2 * DAY, 3 * DAY])
  expect(cleanSamples(samples, { mode: 'age', days: 2 }, 4 * DAY).map(sample => sample.time)).toEqual([2 * DAY, 3 * DAY])
  expect(cleanSamples(samples, { mode: 'age', days: 1 }, 100 * DAY).map(sample => sample.time)).toEqual([3 * DAY])
})

it('writes the cleaned history and reports it as a local snapshot', async () => {
  const prior = spaced(4)
  const b = setup(prior)
  const cleared = await b.engine.clear(client, { mode: 'count', keep: 2 })
  expect(b.rows.get('one')?.map(sample => sample.time)).toEqual([2 * DAY, 3 * DAY])
  expect(cleared).toMatchObject({ status: 'ready', source: 'local', account: 'api-key', sampleCount: 2 })
  const emptied = await b.engine.clear(client, { mode: 'all' })
  expect(b.rows.get('one')).toEqual([])
  expect(emptied).toMatchObject({ status: 'empty', sampleCount: 0 })
})

it('reports a cleanup against a signed-out account without touching storage', async () => {
  const b = setup(spaced(2))
  b.identify.mockResolvedValueOnce(null)
  expect(await b.engine.clear(client, { mode: 'all' })).toMatchObject({ status: 'signed-out', sampleCount: 0 })
  expect(b.write).not.toHaveBeenCalled()
})

it('leaves both histories untouched when the account switches while cleanup is queued', async () => {
  const first = spaced(4), second = spaced(2)
  const b = setup(first)
  b.rows.set('two', second)
  const entered = Promise.withResolvers<undefined>()
  const finish = Promise.withResolvers<BalanceSample['wallets']>()
  vi.mocked(b.identity.query).mockImplementation(() => { entered.resolve(undefined); return finish.promise })
  const sampling = b.engine.read(client, 'api')
  try {
    await entered.promise
    const clearing = b.engine.clear(client, { mode: 'all' })
    vi.mocked(b.identity.current).mockResolvedValue(false)
    b.identify.mockResolvedValue({ ...b.identity, key: 'two', current: async () => true })
    finish.resolve(wallets)
    await sampling
    const result = await clearing
    expect(b.rows.get('two')).toEqual(second)
    expect(b.rows.get('one')).toEqual(first)
    expect(b.write).not.toHaveBeenCalled()
    expect(result).toMatchObject({ status: 'unavailable', account: null, samples: [], error: 'changed' })
  } finally { finish.resolve(wallets); await sampling }
})

it('rejects cleanup tags from another account or Host and keeps the original tag across reads', async () => {
  const b = setup(spaced(4))
  const first = await b.engine.read(client, 'local')
  expect(first.historyTag).toMatch(/^[0-9a-f]{64}$/u)
  expect(first.historyTag).not.toBe(balanceStorageKey('one'))
  const freshHost = setup(spaced(2))
  expect((await freshHost.engine.clear(client, { mode: 'all' }, 'history', first.historyTag)).error).toBe('changed')
  expect(freshHost.write).not.toHaveBeenCalled()
  b.rows.set('two', spaced(2))
  b.identify.mockResolvedValueOnce({ ...b.identity, key: 'two' })
  expect((await b.engine.clear(client, { mode: 'all' }, 'history', first.historyTag)).error).toBe('changed')
  b.identify.mockResolvedValueOnce(null)
  expect((await b.engine.clear(client, { mode: 'all' }, 'history', first.historyTag)).error).toBe('changed')
  expect(b.write).not.toHaveBeenCalled()
  expect((await b.engine.read(client, 'local')).historyTag).toBe(first.historyTag)
  expect((await b.engine.clear(client, { mode: 'all' }, 'history', first.historyTag)).status).toBe('empty')
  expect(b.rows.get('two')).toEqual(spaced(2))
})

it('withholds a cached reading when a failed provider request outlives its account', async () => {
  const b = setup(spaced(2))
  vi.mocked(b.identity.query).mockRejectedValue(new Error('connection closed'))
  vi.mocked(b.identity.current).mockRejectedValue(new Error('signed out'))
  const result = await b.engine.read(client, 'api')
  expect(result).toMatchObject({ status: 'unavailable', samples: [], account: null, error: 'changed' })
  expect(result.historyTag).toBeUndefined()
  expect(b.write).not.toHaveBeenCalled()
})

it('acknowledges a committed cleanup without disclosing the previous account after a switch', async () => {
  const b = setup(spaced(3))
  const before = await b.engine.read(client, 'local')
  const entered = Promise.withResolvers<undefined>(), finish = Promise.withResolvers<undefined>()
  b.rows.set('two', spaced(2))
  b.write.mockImplementationOnce(async (key, samples) => {
    entered.resolve(undefined)
    await finish.promise
    b.rows.set(key, samples)
  })
  const clearing = b.engine.clear(client, { mode: 'count', keep: 1 }, 'history', before.historyTag)
  try {
    await entered.promise
    vi.mocked(b.identity.current).mockResolvedValue(false)
    finish.resolve(undefined)
    const result = await clearing
    expect(result).toMatchObject({ cleanupApplied: true, status: 'unavailable', error: 'changed', account: null, samples: [] })
    expect(result.historyTag).toBeUndefined()
    expect(b.rows.get('one')).toEqual(spaced(3).slice(-1))
    expect(b.rows.get('two')).toEqual(spaced(2))
  } finally { finish.resolve(undefined); await clearing }
})

it('handles plus-prefixed, padded, and malformed decimal amounts during downsampling without throwing', async () => {
  const samples = [
    { time: 1_000, wallets: [{ currency: 'CNY' as const, total: '10.00', granted: '.50', toppedUp: '9.50' }] },
    { time: 2_000, wallets: [{ currency: 'CNY' as const, total: '9.00', granted: 'NaN', toppedUp: '1e5000' }] },
    { time: 2_500, wallets: [{ currency: 'CNY' as const, total: '9.00', granted: '-1.00', toppedUp: '10.00' }] },
    { time: 3_000, wallets: [{ currency: 'CNY' as const, total: '15.00', granted: ' +5.00 ', toppedUp: '+10.00' }] },
    { time: 4_000, wallets: [{ currency: 'CNY' as const, total: '15.50', granted: '5.50', toppedUp: '10.00' }] },
    { time: 5_000, wallets: [{ currency: 'CNY' as const, total: '14.00', granted: '4.00', toppedUp: '10.00' }] },
  ]
  const b = setup(samples, 4)
  const snapshot = await b.engine.read(client, 'local')
  expect(snapshot.status).toBe('ready')
  expect(snapshot.samples.some(sample => sample.time === 4_000)).toBe(true)
})
