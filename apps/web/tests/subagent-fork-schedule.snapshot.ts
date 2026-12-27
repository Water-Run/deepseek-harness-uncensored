/** Web forks keep the parent prompt, reject scheduling and distinguish direct human messages. */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SubagentPromptRequestId } from '@deepseek-ai/dsh-subagent'
import { createUserMessage, type ContentBlock } from '@deepseek-ai/dsh-llm'
import { parseSessionLog, prepareSessionSnapshotFixtureForComparison } from '@deepseek-ai/dsh-llm-replay'
import type { Session } from '@deepseek-ai/dsh-session'
import {
  fixtureContext, normalizeSessionSnapshots, normalizedSystemPrompts, normalizedToolSchemas,
  formatSystemPromptSnapshot, parseToolSchemasSnapshot, redactSessionSnapshotIds, refreshFixtureReplacements,
  scrubSessionSnapshot, stabilizeFixtureMessageIds, stabilizeRefreshLog, tokenizeSessionFixtureCwd, writerSnapshotName,
} from '@deepseek-ai/dsh-session-snapshot'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-schedule'
import type {} from '@deepseek-ai/dsh-subagent'
import {
  fixtureUserPrompts, launchWebScaffold, normalizeWebSessionVolatiles, rawSessionLog, readPersistedEvents,
  selectedSessionFixture, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { REPO_ROOT } from './support.ts'

const DIR = fileURLToPath(new URL('../../../snapshots/web/subagent-fork-schedule', import.meta.url))
const PIN = join(DIR, '../fresh-round-trip')
const HUMAN_DIR = join(DIR, '../subagent-human-message')
const PERMISSIONS = fileURLToPath(new URL('./fixtures/legacy-minimal-permissions.overlay.yml', import.meta.url))
const MODE = webSnapshotMode()

it.skipIf(MODE === 'record')('replays inherited schedule tools and refusals in a seeded Web fork', async () => {
  const paths = await Promise.all(['session.v4.jsonl', 'session.1.v4.jsonl']
    .map(file => selectedSessionFixture(join(DIR, file))))
  const inputs = await Promise.all(paths.map(path => readFile(path, 'utf8')))
  const scaffold = await launchWebScaffold({
    extraOverlayPath: PERMISSIONS,
    replayFixture: paths[0]!, replayChildFixtures: [paths[1]!], compareReplaySession: false,
    replayOverride: join(DIR, 'replay.override.json'),
  })
  try {
    const sessions: Session[] = []
    scaffold.ctx.on('session/created', (session) => { sessions.push(session) })
    const { sessionId } = await scaffold.ctx.sessionController.create({ cwd: scaffold.workspaceCwd })
    const parent = scaffold.ctx.agents.get(sessionId)
    if (parent === undefined) throw new Error('created parent has no Agent')
    const prompt = fixtureUserPrompts(inputs[0]!)[0]
    if (prompt === undefined) throw new Error('parent fixture has no user prompt')
    parent.followup(createUserMessage({ content: [{ type: 'text', text: prompt }], source: { kind: 'user' } }))
    await parent.whenIdle()

    const childPrompt = fixtureChildInputs(inputs[1]!)[0]
    if (childPrompt === undefined) throw new Error('child fixture has no delegated task')
    const activation = await scaffold.ctx.subagents.startActivation({
      provider: 'fork', label: 'Check child reminder refusal', delivery: 'caller',
      signal: new AbortController().signal,
      parent, prompt: childPrompt,
    })
    try {
      await activation.result
    } finally {
      await activation.dispose()
    }
    await scaffold.ctx.sessions.flush(parent.session)
    expect(sessions).toHaveLength(2)
    const child = sessions[1]!
    expect(child.header).toMatchObject({ parentSession: parent.id, isSeeded: true, agentPreset: 'standard' })
    expect(child.inheritedEventCount).toBeGreaterThan(0)
    const parentHeader = parent.session.requestHeader()
    if (parentHeader?.tools === undefined) throw new Error('Parent request has no tool schemas')
    expect(parentHeader.tools.some(tool => tool.name === 'read_side_context')).toBe(true)
    const childTools = parentHeader.tools.filter(tool => tool.name !== 'read_side_context')
    const inheritedHeader = child.snapshotEvents().slice(0, child.inheritedEventCount)
      .findLast(event => event.type === 'request/header')
    expect(inheritedHeader).toMatchObject({ data: { header: parentHeader } })
    expect(child.requestHeader()).toEqual({ ...parentHeader, tools: childTools })

    const ownEvents = child.snapshotEvents().slice(child.inheritedEventCount)
    expect(ownEvents.some(event => event.type === 'agent-preset/selected')).toBe(false)
    const results = ownEvents.filter(event => event.type === 'tool/result')
    expect(ownEvents.filter(event => event.type === 'tool/call').map(event => event.data.name))
      .toEqual(['schedule_create', 'schedule_list', 'schedule_view', 'schedule_edit', 'schedule_edit'])
    expect(results.map(event => event.data.message.content)).toEqual(Array.from({ length: 5 }, () => [
      { type: 'text', text: '{"code":"subagent_session","message":"A delegated subagent cannot use scheduled tasks."}' },
    ]))
    expect((await scaffold.ctx.schedule.list({ active: true })).items).toEqual([])

    await assertSubagentSessions(scaffold, sessions, DIR)
  } finally {
    await scaffold.close()
  }
})

it.skipIf(MODE === 'record')('distinguishes the delegated task from a direct human message after a Web subagent cold resume', async () => {
  const paths = await Promise.all(['session.v4.jsonl', 'session.1.v4.jsonl']
    .map(file => selectedSessionFixture(join(HUMAN_DIR, file))))
  const recorded = await Promise.all(paths.map(path => readFile(path, 'utf8')))
  const scaffold = await launchWebScaffold({
    extraOverlayPath: PERMISSIONS,
    replayFixture: paths[0]!, replayChildFixtures: [paths[1]!], compareReplaySession: false,
  })
  try {
    const { sessionId } = await scaffold.ctx.sessionController.create({ cwd: scaffold.workspaceCwd })
    const parent = scaffold.ctx.agents.get(sessionId)!
    parent.followup(createUserMessage({
      content: [{ type: 'text', text: fixtureUserPrompts(recorded[0]!)[0]! }],
      source: { kind: 'user', rpcId: brandString<SubagentPromptRequestId>('root-question') },
    }))
    await parent.whenIdle()
    let child: Session | undefined
    scaffold.ctx.on('subagent/start', (info) => { child = scaffold.ctx.agents.get(info.id)!.session })
    const inputs = fixtureChildInputs(recorded[1]!)
    const activation = await scaffold.ctx.subagents.startActivation({
      provider: 'fork', label: 'Identify direct human messages', delivery: 'caller',
      parent, prompt: inputs[0]!, signal: new AbortController().signal,
    })
    try {
      await activation.result
    } finally {
      await activation.dispose()
    }
    expect(scaffold.ctx.agents.get(activation.childId)).toBeUndefined()
    const settled = Promise.withResolvers<undefined>()
    scaffold.ctx.on('subagent/end', (info) => {
      if (info.id === activation.childId) settled.resolve(undefined)
    })
    const content = inputs[1]!.map((block) => {
      if (block.type !== 'text') throw new Error('human fixture input must be text')
      return block
    })
    const receipt = await scaffold.ctx.subagents.prompt({
      childSessionId: activation.childId,
      requestId: brandString<SubagentPromptRequestId>('human-question'), delivery: 'steer', content,
    }, new AbortController().signal)
    await settled.promise
    await parent.whenIdle()
    await scaffold.ctx.sessions.flush(parent.session)
    if (child === undefined) throw new Error('subagent start did not expose its Session')
    const received = child.deriveMessages().find(message => message.id === receipt.messageId)
    expect(received).toMatchObject({
      source: { kind: 'user', rpcId: 'human-question' },
      content,
    })
    await assertSubagentSessions(scaffold, [parent.session, child], HUMAN_DIR)
  } finally {
    await scaffold.close()
  }
})

/** Check the original tool visibility, the child's restricted headers and both current writer logs. */
async function assertSubagentSessions(scaffold: WebScaffold, sessions: Session[], dir: string): Promise<void> {
  const outputs = sessions.map((_, index) => join(dir, writerSnapshotName(index)))
  let expected = await Promise.all(outputs.map(path => readFile(path, 'utf8')))
  for (const session of sessions) {
    const events = session.snapshotEvents()
    expect(await readPersistedEvents(scaffold, session.id)).toEqual(events)
    expect(events.findLast(event => event.type === 'sandbox/mode')).toMatchObject({ data: { mode: 'workspace-write' } })
  }
  const raw = sessions.map(session => normalizeWebSessionVolatiles(rawSessionLog(session), scaffold.workspaceCwd))
  const context = { sessionIds: sessions.map(session => String(session.id)), cwd: scaffold.workspaceCwd }
  const schemas = parseToolSchemasSnapshot(await readFile(join(PIN, 'tool-schemas.expected.json'), 'utf8'))
  const childSchemaPin = schemas.initial.filter(tool => typeof tool !== 'object' || tool === null
    || !('name' in tool) || tool.name !== 'read_side_context')
  const promptPin = await readFile(join(PIN, 'system-prompt.expected.md'), 'utf8')
  for (const [sessionIndex, log] of raw.entries()) {
    const headers = normalizedToolSchemas(log, context)
    expect(headers.length).toBeGreaterThan(0)
    for (const [headerIndex, tools] of headers.entries()) {
      expect(tools).toEqual(sessionIndex === 1 && headerIndex > 0 ? childSchemaPin : schemas.initial)
    }
    const prompts = normalizedSystemPrompts(log, context)
    expect(prompts).toHaveLength(1)
    const formatted = formatSystemPromptSnapshot(prompts[0]!.split(REPO_ROOT).join('{{sourceRoot}}')
      .split(scaffold.baseUrl).join('{{webUrl}}'))
    expect(formatted).toBe(promptPin)
  }
  if (MODE === 'refresh') {
    const replacements = refreshFixtureReplacements(raw.map((content, index) => ({
      id: sessions[index]!.id, createdAt: sessions[index]!.header.createdAt, content,
    })), expected)
    expected = redactSessionSnapshotIds(stabilizeFixtureMessageIds(raw.map((log, index) =>
      tokenizeSessionFixtureCwd(scrubSessionSnapshot(stabilizeRefreshLog(
        prepareSessionSnapshotFixtureForComparison(log), expected[index]!, replacements, context,
      ))).split(scaffold.harnessHome).join('{{harnessHome}}')), expected))
    await Promise.all(expected.map((log, index) => writeFile(
      outputs[index]!, log,
    )))
  }
  expect(normalizeSessionSnapshots(raw, context))
    .toEqual(normalizeSessionSnapshots(expected, fixtureContext(expected[0]!)))
}

/** Read the child's admitted inputs, removing the parent prefix when recreating its initial task. */
function fixtureChildInputs(log: string): ContentBlock[][] {
  const events = parseSessionLog(log)
  const start = events.findLastIndex(event => event.type === 'subagent/descriptor')
  return events.slice(start + 1).flatMap(event => event.type === 'agent/inbox/spliced'
    ? event.data.inserted.map(message => message.source.kind === 'agent-message'
      ? message.content.slice(1)
      : [...message.content])
    : [])
}
