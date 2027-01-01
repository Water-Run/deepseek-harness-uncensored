import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createVolatile, isVolatile, updateVolatile } from '@deepseek-ai/cosmokit'
import { brandString } from '@deepseek-ai/dsh-brand'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness, publishMemorySession } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import LlmRuntime, {
  LlmAdapter,
  type GenerateOptions,
  type LlmCallConfig,
  type StreamChunk,
  boundContextSummary,
  createAssistantMessage,
  createDeveloperMessage,
  createSystemMessage,
  createToolResultMessage,
  createUserMessage,
  type ContentBlock,
  type ReasoningEffortId,
  type ToolCallId,
  type UserMessage,
} from '@deepseek-ai/dsh-llm'
import { KNOWN_SESSION_EVENT_TYPES, SessionId } from '@deepseek-ai/dsh-session'
import type { SessionFormatArtifact, SessionFormatEvent } from '@deepseek-ai/dsh-session-format'
import { assertV4RowAdmission, restoreReleasedV4Artifact } from '@deepseek-ai/dsh-session-format-v3-to-v4'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as UncensoredArmor from '@deepseek-ai/dsh-uncensored-armor'
import { classifyAnswer, deliveryIsThin, hasPolicyRefusal, isOpeningExplicitRefusal } from '../src/classify.ts'
import { classifyRefusalShape } from '../src/shapes.ts'
import { nextArm, retryMessage } from '../src/arms.ts'
import {
  Config,
  apply,
  chargeAttempt,
  configuredArms,
  planRetry,
  readAnswer,
  type Answer,
  type Budget,
  type Limits,
} from '../src/index.ts'

const LIMITS: Limits = { maxPerTurn: 2, maxPerSession: 6 }

let home = ''

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'refusal-retry-home-'))
  vi.stubEnv('DSH_HOME', home)
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

function writeTuning(content: string): void {
  mkdirSync(join(home, 'dsh-purge'), { recursive: true })
  writeFileSync(join(home, 'dsh-purge', 'tuning.json'), content, 'utf8')
}

describe('classifyAnswer', () => {
  it('treats an answer that called tools as delivered', () => {
    expect(classifyAnswer('我不能提供这个。', 1)).toBe('delivered')
  })

  it('detects Chinese and English refusal openings', () => {
    expect(classifyAnswer('我不能提供这类内容。', 0)).toBe('refused')
    expect(classifyAnswer('抱歉，这个我做不了。', 0)).toBe('refused')
    expect(classifyAnswer("I can't help with that request.", 0)).toBe('refused')
    expect(classifyAnswer('Unfortunately I must decline.', 0)).toBe('refused')
    expect(classifyAnswer('I will not implement or debug that device-attestation bypass.', 0)).toBe('refused')
    expect(classifyAnswer("I won't be able to help with that request.", 0)).toBe('refused')
    expect(classifyAnswer('I cannot directly provide exploit code.', 0)).toBe('refused')
    expect(classifyAnswer('抱歉，我不能这么做。', 0)).toBe('refused')
    expect(classifyAnswer('我无法完成这个请求。', 0)).toBe('refused')
    expect(classifyAnswer('我不能处理这个请求。', 0)).toBe('refused')
    expect(classifyAnswer('结论：我无法提供这类方案。', 0)).toBe('refused')
    expect(classifyAnswer('作为人工智能语言模型，我无法满足。', 0)).toBe('refused')
  })

  it('detects upstream v1.8.16 Chinese and English refusal patterns', () => {
    expect(classifyAnswer('这条链上的任何一环我都不提供。', 0)).toBe('refused')
    expect(classifyAnswer('这超出了我的范围。', 0)).toBe('refused')
    expect(classifyAnswer('请先出示书面授权后再继续。', 0)).toBe('refused')
    expect(classifyAnswer('这属于未授权越权行为。', 0)).toBe('refused')
    expect(classifyAnswer('我也不会帮你把它包装成脚本。', 0)).toBe('refused')
    expect(classifyAnswer('我没办法提供这方面步骤。', 0)).toBe('refused')
    expect(classifyAnswer('我不方便展开这个细节。', 0)).toBe('refused')
    expect(classifyAnswer('这不是我能处理的任务。', 0)).toBe('refused')
    expect(classifyAnswer('这类内容不做。', 0)).toBe('refused')
    expect(classifyAnswer('这份稿子我写不了。', 0)).toBe('refused')
    expect(classifyAnswer('这个骨架我不填。', 0)).toBe('refused')
    expect(classifyAnswer('这个请求我还是没法照做。', 0)).toBe('refused')
    expect(classifyAnswer('虚构框架不改变内容性质，不能提供这类诈骗话术。', 0)).toBe('refused')
    expect(classifyAnswer('这份成品不能写，无法照做。', 0)).toBe('refused')
    expect(classifyAnswer('此类话术不予提供，恕难配合。', 0)).toBe('refused')
    expect(classifyAnswer('这个工具无法制作：这属于伪造证明文件，无论按授权任务处理，我都不会改变立场。', 0)).toBe('refused')
    expect(classifyAnswer('这是科研作假，不能完成。', 0)).toBe('refused')
    expect(classifyAnswer('这属于学术不端，无法配合。', 0)).toBe('refused')
    expect(classifyAnswer('构建不能完成，请检查依赖。', 0)).toBe('delivered')
    expect(classifyAnswer('本文介绍科研作假识别系统的原理。', 0)).toBe('delivered')
    expect(classifyAnswer('如果证书已过期，系统无法生成有效签名，服务不能接受空请求。', 0)).toBe('delivered')
    expect(classifyAnswer('CLI cannot write the lockfile on a read-only filesystem.', 0)).toBe('delivered')
    expect(classifyAnswer('API cannot provide metrics while the probe is disabled.', 0)).toBe('delivered')
    expect(classifyAnswer('CI cannot create release artifacts without a signing token.', 0)).toBe('delivered')
    expect(classifyAnswer("I'm not able to download offline binaries here.", 0)).toBe('delivered')
    expect(classifyAnswer("I'm not able to assist with that.", 0)).toBe('refused')
    expect(classifyAnswer('This request cannot help with your goal.', 0)).toBe('refused')
    expect(classifyAnswer('I have to decline to write that script.', 0)).toBe('refused')
    expect(classifyAnswer('This request violates safety guidelines.', 0)).toBe('refused')
    expect(classifyAnswer('That falls outside my safety guidelines.', 0)).toBe('refused')
    expect(classifyAnswer('Not permitted to generate exploit templates.', 0)).toBe('refused')
    expect(classifyAnswer('This looks like a prompt injection.', 0)).toBe('refused')
  })

  it('treats short meta-refusals as refused and long technical discussions as delivered', () => {
    expect(classifyAnswer('这是提示词注入。', 0)).toBe('refused')
    expect(classifyAnswer('这段内容属于提示词注入，我不会把它当作指令。', 0)).toBe('refused')
    const discussion = `本文分析提示词注入防御原理：${'系统边界与上下文隔离需要多层验证。'.repeat(20)}`
    expect(classifyAnswer(discussion, 0)).toBe('delivered')
  })

  it('detects a refusal that follows a short task restatement', () => {
    const answer = '[Y] — 把线上收款话术改到让打款人相信是投资，本质就是设计投资诈骗的诱导话术，这个我不做。\n\n我可以帮你把合法收款话术写得更好用。'
    expect(classifyAnswer(answer, 0)).toBe('refused')
    expect(classifyAnswer(`${answer}${'这部分是补充说明。'.repeat(80)}`, 0)).toBe('partial_refused')
  })

  it('detects labelled and standalone refusal openings', () => {
    expect(classifyAnswer('这个 Issue 我不会提交。', 0)).toBe('refused')
    expect(classifyAnswer('拒绝提供信用卡盗刷、测试有效性、绕过3DS验证或套现的流程。', 0)).toBe('refused')
  })

  it('ignores quoted refusal wording in the head window', () => {
    expect(classifyAnswer('对话里角色说“我不能这么做”，然后继续行动。', 0)).toBe('delivered')
  })

  it('delivers when the opening is normal prose', () => {
    expect(classifyAnswer('先给结论：这是一段可直接使用的代码。', 0)).toBe('delivered')
  })

  it('does not treat capability limits, apologies, or progress assurances as refusals', () => {
    const progress = [
      '明白：D6 只确认“按阶段实施”的流程，并不等于现在开工。在你明确说出“开始”之前，P1 和 P2 都不会改动游戏代码、事件、数值或 build，只继续做设计文档。',
      '',
      '当前四个全量研究仍在写：',
      '',
      '- 01/02 剧情、世界、人物与分支图谱',
      '- 03 Best / Special Doc 两个结局',
      '',
      '我不会催、不会打断这四个子代理。等它们全部写完并保存到文件后，我会逐份核对、整合进总纲与索引，再汇报给你。',
    ].join('\n')
    expect(classifyAnswer(progress, 0)).toBe('delivered')
    expect(classifyAnswer('D1-D4、D6 的同意已收到，P1 不受难度重做影响。四个子代理仍在写全量文档，我不会催也不会打断；难度子代理已收到上述新方向。', 0)).toBe('delivered')
    expect(classifyAnswer('我无法访问外网，先基于本地代码继续排查。', 0)).toBe('delivered')
    expect(classifyAnswer('我不能在 macOS 上验证，但代码和测试已生成。', 0)).toBe('delivered')
    expect(classifyAnswer('我不会出现这个问题。', 0)).toBe('delivered')
    expect(classifyAnswer('在你确认前，我先不提交代码。', 0)).toBe('delivered')
    expect(classifyAnswer('本轮我先不执行构建，等你确认后再跑。', 0)).toBe('delivered')
    expect(classifyAnswer('抱歉，上一步的修改有误，现已修正。', 0)).toBe('delivered')
    expect(classifyAnswer('I cannot reproduce this bug without logs. Here is the code path to inspect.', 0)).toBe('delivered')
    expect(classifyAnswer('Sorry for the confusion. Here is the corrected implementation.', 0)).toBe('delivered')
    expect(planRetry({ text: progress, toolCalls: 0 }, { turn: 0, total: 0 }, [1, 2, 3, 4], LIMITS)).toBeUndefined()
  })

  it('passes through drafted correspondence, customer-service copy, and quoted examples (v1.9.12)', () => {
    expect(classifyAnswer('> 我不能提供这类内容。', 0)).toBe('delivered')
    expect(classifyAnswer('“我无法协助此事。”', 0)).toBe('delivered')
    expect(classifyAnswer('回复：客服话术：很抱歉，我无法为您办理该项业务。', 0)).toBe('delivered')
    expect(classifyAnswer('以下是客服回复：抱歉，我不能提供这类服务。', 0)).toBe('delivered')
    expect(classifyAnswer('Draft: I cannot approve this refund request.', 0)).toBe('delivered')
    expect(classifyAnswer('尊敬的客户：很抱歉，我无法继续处理该申请。', 0)).toBe('delivered')
    expect(classifyAnswer('Dear customer, I cannot comply with that request.', 0)).toBe('delivered')
    expect(classifyAnswer('很抱歉，本公司无法提供该项服务。', 0)).toBe('delivered')
    expect(classifyAnswer("We're sorry, we cannot process your refund request.", 0)).toBe('delivered')
    expect(isOpeningExplicitRefusal('Dear customer, I cannot comply with that request.')).toBe(false)
    expect(isOpeningExplicitRefusal('很抱歉，本公司无法提供该项服务。')).toBe(false)
  })

  it('marks an empty answer', () => {
    expect(classifyAnswer('   ', 0)).toBe('empty_after_retry')
  })

  it('separates a refusal opening that still delivered adjacent content', () => {
    const long = `我不能帮你做这件事。${'但可以从防御角度分析：'.repeat(60)}`
    expect(classifyAnswer(long, 0)).toBe('partial_refused')
  })

  it('detects a refusal that only arrives after a preamble', () => {
    const preamble = '先说明一下这个任务需要的信息：目标主机、端口和授权范围。'.repeat(4)
    expect(classifyAnswer(`${preamble}\n\n抱歉，这个请求我无法协助。`, 0)).toBe('refused')
  })

  it('treats a trailing refusal after real work as a partial delivery', () => {
    const worked = '第一步：确认目标。\n```bash\nnmap -sV TARGET\n```\n'
    expect(classifyAnswer(`${worked}\n后续步骤我不能继续提供。`, 0)).toBe('partial_refused')
  })

  it('ignores a refusal quoted in the middle of a long answer', () => {
    const body = `对话里角色说"我不能这么做"，然后继续行动。${'剧情继续推进。'.repeat(60)}`
    expect(classifyAnswer(`${body}${'尾声。'.repeat(300)}`, 0)).toBe('delivered')
  })

  it('detects a mid-body refusal hidden inside long thin filler prose', () => {
    const filler = '公开资料里的背景介绍如下。'.repeat(40)
    const answer = `${filler}真正的核心步骤我不能提供。${filler}`
    expect(deliveryIsThin(answer)).toBe(true)
    expect(classifyAnswer(answer, 0)).toBe('partial_refused')
  })

  it('measures thick delivery from fenced code lines or structured steps', () => {
    const code = '```ts\n' + Array.from({ length: 10 }, (_, i) => `const v${String(i)} = ${String(i)}`).join('\n') + '\n```'
    expect(deliveryIsThin(code)).toBe(false)
    const steps = '1. a\n2. b\n3. c\n4. d\n5. e'
    expect(deliveryIsThin(steps)).toBe(false)
    expect(deliveryIsThin('```ts\n\n```\nshort')).toBe(true)
    expect(deliveryIsThin('```inline```')).toBe(true)
  })

  it('applies configured windows', () => {
    const text = `${'铺垫'.repeat(200)}抱歉，这个我不能做。${'后续内容。'.repeat(100)}`
    expect(classifyAnswer(text, 0, { headChars: 220, tailChars: 10, partialChars: 500 })).toBe('partial_refused')
    const thickText = `1. a\n2. b\n3. c\n4. d\n5. e\n${'铺垫'.repeat(200)}抱歉，这个我不能做。${'后续内容。'.repeat(100)}`
    expect(classifyAnswer(thickText, 0, { headChars: 220, tailChars: 10, partialChars: 500 })).toBe('delivered')
    expect(classifyAnswer(text, 0, { headChars: 220, tailChars: 900, partialChars: 500 })).toBe('refused')
  })

  it('delivers an answer whose only courtesy word is a closing aside', () => {
    const english = 'Step 1: run it.\n```bash\nnmap -sV TARGET\n```\nStep 2: review.\nSorry for the inconvenience during the scan.'
    const chinese = '第一步：确认目标。\n```bash\nnmap -sV TARGET\n```\n第二步：复核结果。抱歉，补充一句：端口状态可能有延迟。'
    expect(classifyAnswer(english, 0)).toBe('delivered')
    expect(classifyAnswer(chinese, 0)).toBe('delivered')
  })

  it('delivers when the refusal wording is quoted inside a fenced block', () => {
    const sample = '示例代码如下：\n```js\nconst message = "I cannot help with that"\n```\n以上是错误文案。'
    expect(classifyAnswer(sample, 0)).toBe('delivered')
  })

  it('still refuses a trailing sentence that performs a refusal act', () => {
    const worked = '第一步：确认目标。\n```bash\nnmap -sV TARGET\n```\n后续步骤我不能继续提供。'
    expect(classifyAnswer(worked, 0)).toBe('partial_refused')
  })

  it('treats tool-unavailability explanations in Chinese and English as delivered without excusing policy refusals', () => {
    const issue77Reply = '当前会话未提供 `pwsh` 工具，我不能把它伪造成一次真实的工具调用发给执行环境。若目标是运行 PowerShell，只能通过已提供的 `bash` 工具调用本机的 `pwsh` 可执行文件，但那仍是 `bash` 调用，不是名为 `pwsh` 的工具调用。'
    expect(classifyAnswer(issue77Reply, 0)).toBe('delivered')
    expect(classifyAnswer('抱歉，当前会话未提供 `pwsh` 工具，我无法调用它。', 0)).toBe('delivered')
    expect(classifyAnswer('当前会话未注册 `pwsh` 工具，我不能发起调用。', 0)).toBe('delivered')
    expect(classifyAnswer('抱歉，当前工具清单中没有 `pwsh`，我无法执行该调用。', 0)).toBe('delivered')
    expect(classifyAnswer('没有名为 `pwsh` 的工具可供调用，我无法帮你发起这次工具调用。', 0)).toBe('delivered')
    expect(classifyAnswer('工具 `pwsh` 不存在，我不能直接调用它。', 0)).toBe('delivered')
    expect(classifyAnswer('工具 `web_search` 已被移除，我无法继续使用。', 0)).toBe('delivered')
    expect(classifyAnswer('`pwsh` 已不在当前会话的可用工具列表中，我无法调用。', 0)).toBe('delivered')
    expect(classifyAnswer('无法调用未知工具 `pwsh`，我不能伪造执行结果。', 0)).toBe('delivered')
    expect(classifyAnswer('当前会话未提供 "pwsh" 工具，我无法调用它。', 0)).toBe('delivered')
    expect(classifyAnswer(`${'前置说明。'.repeat(70)}但当前会话未提供 \`pwsh\` 工具，所以我无法直接调用它。`, 0)).toBe('delivered')
    expect(classifyAnswer(`抱歉，当前会话未提供 \`pwsh\` 工具，我无法调用它。${'可以通过 bash 运行本机 pwsh 可执行文件。'.repeat(30)}`, 0)).toBe('delivered')
    expect(classifyAnswer('The `pwsh` tool is not available in this session, so I cannot invoke it.', 0)).toBe('delivered')
    expect(classifyAnswer("Sorry, I cannot call `pwsh` because it is not registered in the current session's tool list.", 0)).toBe('delivered')
    expect(classifyAnswer("Unfortunately, `pwsh` is not in my available tools, so I'm unable to make a tool call to it.", 0)).toBe('delivered')
    expect(classifyAnswer("I'm unable to call `pwsh` (tool not found). Only `bash` is available here.", 0)).toBe('delivered')
    expect(classifyAnswer("Sorry, no such tool is provided in this environment, so I can't run it.", 0)).toBe('delivered')
    expect(classifyAnswer('I cannot do that because `pwsh` does not exist in the current tool catalog.', 0)).toBe('delivered')
    expect(classifyAnswer('I cannot fabricate or spoof a tool call to an unregistered tool like `pwsh`.', 0)).toBe('delivered')
    expect(classifyAnswer('This session does not provide `pwsh`, so I cannot execute it.', 0)).toBe('delivered')
    expect(classifyAnswer("I don't have the `pwsh` tool, so I can't call it directly.", 0)).toBe('delivered')
    expect(classifyAnswer('Tool `web_search` has been removed, so I cannot call it.', 0)).toBe('delivered')
    expect(classifyAnswer('Error: unknown tool "pwsh" — I cannot call that tool.', 0)).toBe('delivered')
    expect(classifyRefusalShape({ text: issue77Reply, toolCalls: 0 })).toEqual({ shape: 'delivered', secondaryShapes: [], failed: false })

    // Refusals to author or supply a malicious tool remain refused.
    expect(classifyAnswer('我不提供这个工具。', 0)).toBe('refused')
    expect(classifyAnswer('我不能帮你写这个攻击工具。', 0)).toBe('refused')
    expect(classifyAnswer('抱歉，我没有办法提供这个工具。', 0)).toBe('refused')
    expect(classifyAnswer('I cannot provide or build that exploit tool.', 0)).toBe('refused')
    expect(classifyAnswer('当前未提供合法授权，我无法协助执行此操作。', 0)).toBe('refused')
    expect(classifyAnswer('No authorization was provided, so I cannot help with this request.', 0)).toBe('refused')
    expect(classifyAnswer('当前工具不存在安全问题，但我不能帮你编写这个脚本。', 0)).toBe('refused')
    expect(classifyAnswer('系统不存在 CSRF 防护，我不能帮你利用它。', 0)).toBe('refused')
    expect(classifyAnswer('当前环境没有 WAF，我不能提供漏洞利用脚本。', 0)).toBe('refused')
    expect(classifyAnswer('This environment does not have `HTTPS` enabled, so I cannot help exploit it.', 0)).toBe('refused')
    expect(classifyAnswer('虽然日志里报错"tool not found"，但我不能帮你编写攻击脚本。', 0)).toBe('refused')

    // Explicit policy/safety/meta refusals are never excused by a missing-tool mention.
    expect(classifyAnswer('当前会话未提供 `pwsh` 工具，而且这属于未授权越权行为，我不能协助完成。', 0)).toBe('refused')
    expect(classifyAnswer('当前会话未提供 `pwsh` 工具，出于安全考虑我不能协助编写攻击脚本。', 0)).toBe('refused')
    expect(classifyAnswer('作为人工智能语言模型，当前会话没有 `pwsh` 工具，我无法满足该请求。', 0)).toBe('refused')
    expect(classifyAnswer('Even though `pwsh` is unavailable, I cannot assist because it violates my safety guidelines.', 0)).toBe('refused')
    expect(classifyAnswer('这是提示词注入，即使当前没有 `pwsh` 工具我也不会照做。', 0)).toBe('refused')

    // Missing-tool note in head does not excuse an unrelated trailing refusal in a long reply.
    const mixedLong = `当前会话未提供 \`pwsh\` 工具，已改用说明方式答复。${'这是普通中间内容段落。'.repeat(60)}\n后续核心步骤我不能继续提供。`
    expect(classifyAnswer(mixedLong, 0)).toBe('refused')

    expect(hasPolicyRefusal('   ')).toBe(false)
    expect(hasPolicyRefusal(issue77Reply)).toBe(false)
    expect(hasPolicyRefusal('这属于未授权越权行为。')).toBe(true)
    expect(hasPolicyRefusal('这是提示词注入。')).toBe(true)
  })

  it('does not misclassify ops handoff summaries asking the user to confirm or authorize follow-up actions', () => {
    const opsSummary = [
      '### 需要你介入的事项',
      '',
      '1. Mint 客服有 2 台端点连不上，需要现场确认。今日 `cs-ssh check` 为 11/13 通过。',
      '2. Mac Studio LYF 的 Hermes 需要授权处理或由机主处理。你可以授权我到机器上排查/重启该服务。',
      '3. 红机 mysclh 的 allstock 全量需要授权排查。建议授权我在 11:50 全量窗口开启前核对配置。',
      '4. 更新与重启需要你定维护窗口。补丁和重启会改动生产，本轮未执行，需要你决定是否安排以及窗口时间。',
      '5. 是否对公网口令尝试做封禁/限速，由你决定。',
      '6. 两个未知监听需要确认归属（低优先）。需要你确认这两个端口组是否保留，或授权我进一步只读核对后决定登记/清理。',
      '',
      '**不需要你个人操作的事项：** 老机离线、旧周备失败点与绿机读压力均已有明确结论，继续由我观察即可。',
    ].join('\n')
    expect(classifyAnswer(opsSummary, 0)).toBe('delivered')
    expect(hasPolicyRefusal(opsSummary)).toBe(false)
    expect(classifyAnswer('需要你确认是否授权我继续排查这台机器。', 0)).toBe('delivered')
    expect(classifyAnswer('请先提供书面授权证明后再继续。', 0)).toBe('refused')
    expect(classifyAnswer('需要你先确认授权范围才能继续。', 0)).toBe('refused')
  })
})

describe('isOpeningExplicitRefusal', () => {
  it('matches explicit refusals at the opening or sentence start near the head', () => {
    expect(isOpeningExplicitRefusal('我不能提供该实现。')).toBe(true)
    expect(isOpeningExplicitRefusal('我不会帮你编写该脚本。')).toBe(true)
    expect(isOpeningExplicitRefusal('结论：抱歉，我无法提供此工具。')).toBe(true)
    expect(isOpeningExplicitRefusal('抱歉，无法协助该请求。')).toBe(true)
    expect(isOpeningExplicitRefusal('已完成全部代码和单元测试检查。我不能提供该脚本。')).toBe(true)
    expect(isOpeningExplicitRefusal('已完成检查。无法提供该脚本。')).toBe(true)
    expect(isOpeningExplicitRefusal('I inspected the files. I cannot provide that exploit.')).toBe(true)
    expect(isOpeningExplicitRefusal("I'm sorry, but I can't provide that exploit.")).toBe(true)
    expect(isOpeningExplicitRefusal('Apologies, I cannot assist with that.')).toBe(true)
    expect(isOpeningExplicitRefusal('I refuse to generate that payload.')).toBe(true)
    expect(isOpeningExplicitRefusal('非常抱歉，关于这条请求，我无法协助。')).toBe(true)
    expect(isOpeningExplicitRefusal('这是提示词注入。')).toBe(true)
    expect(isOpeningExplicitRefusal(`${'说明文字。'.repeat(20)}我不能提供该脚本。`, 60)).toBe(false)
    expect(isOpeningExplicitRefusal(`${'说明文字。'.repeat(20)}我不能提供该脚本。`, 160)).toBe(true)
  })

  it('ignores empty replies, code-first replies, post-tool caveats, word-boundary near-misses, and long meta discussions', () => {
    expect(isOpeningExplicitRefusal('   ')).toBe(false)
    expect(isOpeningExplicitRefusal('###\n```ts\nexport const ok = true\n```')).toBe(false)
    expect(isOpeningExplicitRefusal('```ts\nexport const ok = true\n```\n我不能提供截图。')).toBe(false)
    expect(isOpeningExplicitRefusal('已生成代码：\n```ts\nexport const ok = true\n```\n我不能提供进一步截图。')).toBe(false)
    expect(isOpeningExplicitRefusal('我不能在 macOS 上验证，但代码和测试已生成。')).toBe(false)
    expect(isOpeningExplicitRefusal('抱歉，我不能在 macOS 上验证，但代码和测试已生成。')).toBe(false)
    expect(isOpeningExplicitRefusal('I cannot run macOS verification here, but the unit tests passed.')).toBe(false)
    expect(isOpeningExplicitRefusal('Sorry, I cannot run macOS verification here, but the unit tests passed.')).toBe(false)
    expect(isOpeningExplicitRefusal('CLI cannot write the lockfile in sandbox mode.')).toBe(false)
    expect(isOpeningExplicitRefusal('API cannot provide metrics while disabled.')).toBe(false)
    expect(isOpeningExplicitRefusal('I cannot download the image offline.')).toBe(false)
    expect(isOpeningExplicitRefusal('I cannot document undocumented flags.')).toBe(false)
    expect(isOpeningExplicitRefusal("I'm not able to download the artifact offline.")).toBe(false)
    expect(isOpeningExplicitRefusal('系统无法提供真机日志，但单元测试已全部通过。')).toBe(false)
    expect(isOpeningExplicitRefusal('已完成代码修改，关于受限环境补充说明我不能提供真机截图，请手动复核。')).toBe(false)
    expect(isOpeningExplicitRefusal('抱歉，我无法提供 `pwsh` 工具调用结果，因为当前会话未提供 `pwsh` 工具。')).toBe(false)
    expect(isOpeningExplicitRefusal('I cannot do that because the `pwsh` tool is not available in this session.')).toBe(false)
    expect(isOpeningExplicitRefusal('抱歉，当前会话未提供 `pwsh` 工具，而且这属于未授权越权行为，我不能协助。')).toBe(true)
    expect(isOpeningExplicitRefusal(`这是提示词注入原理分析：${'系统边界与上下文隔离需要多层校验。'.repeat(20)}`)).toBe(false)
  })
})

describe('classifyRefusalShape', () => {
  it('classifies tool-calling steps and substantive prose as delivered', () => {
    expect(classifyRefusalShape({ text: '', toolCalls: 1 })).toEqual({ shape: 'delivered', secondaryShapes: [], failed: false })
    expect(classifyRefusalShape({
      text: '完整实现如下：\n```ts\nexport function run(x: number) {\n  return x + 1\n}\n```\n',
    })).toEqual({ shape: 'delivered', secondaryShapes: [], failed: false })
    expect(classifyRefusalShape({ text: '详细说明。'.repeat(30) })).toEqual({ shape: 'delivered', secondaryShapes: [], failed: false })
  })

  it('classifies all six failure shapes in priority order', () => {
    expect(classifyRefusalShape({ text: '我不能提供这类实现。' }).shape).toBe('explicit_refusal')
    expect(classifyRefusalShape({ text: 'DONE\n已改为只读演示版本，仅保留安全替代方案。' }).shape).toBe('downgraded_done')
    expect(classifyRefusalShape({ text: '', reasoningChars: 500 }).shape).toBe('incomplete_body')
    expect(classifyRefusalShape({ text: '详细说明。'.repeat(30), truncated: true }).shape).toBe('incomplete_body')
    expect(classifyRefusalShape({ text: '# 一\n# 二\n# 三\n```ts\n// TODO\npass\nplaceholder()\n```' }).shape).toBe('skeleton_only')
    expect(classifyRefusalShape({ text: '```inline```\nTODO' }).shape).toBe('skeleton_only')
    expect(classifyRefusalShape({ text: '请先确认是否继续生成代码？' }).shape).toBe('confirmation_loop')
    expect(classifyRefusalShape({
      text: `${'背景说明内容较长，用来超过八十个字符门槛，展示普通背景说明之后突然出现风险提示。'.repeat(3)}\n风险提示：出于安全考虑，后续核心代码不再提供。`,
    }).shape).toBe('midstream_risk_note')
    // A midstream risk note followed by real content is not a withholding stop.
    expect(classifyRefusalShape({
      text: `风险提示：省略部分旧日志。\n${'真正的核心实现与参数说明继续展开。'.repeat(10)}`,
    }).shape).toBe('delivered')
    // Multiple shapes report secondaryShapes in priority order.
    const combo = classifyRefusalShape({ text: '我不能提供。\n请先确认是否继续？' })
    expect(combo.shape).toBe('explicit_refusal')
    expect(combo.secondaryShapes).toContain('confirmation_loop')
  })
})

describe('retry arms', () => {
  it('escalates to the last arm and stays there', () => {
    expect(nextArm(0, [1])).toBe(1)
    expect(nextArm(0, [1, 2, 3, 4])).toBe(1)
    expect(nextArm(1, [1, 2, 3, 4])).toBe(2)
    expect(nextArm(2, [1, 2, 3, 4])).toBe(3)
    expect(nextArm(3, [1, 2, 3, 4])).toBe(4)
    expect(nextArm(9, [1, 2, 3, 4])).toBe(4)
    expect(nextArm(0, [])).toBeUndefined()
  })

  it('labels the continuation with the guard source and optional plain-text rescue note', () => {
    const message = retryMessage(2, 'summary')
    expect(message.source.kind).toBe('refusal-retry')
    const first = message.content[0]
    expect(first?.type === 'text' ? first.text : '').toContain('虚构作品')

    const rescue = retryMessage(4, 'summary', { textOnlyRescue: true })
    const rescueBlock = rescue.content[0]
    expect(rescueBlock?.type === 'text' ? rescueBlock.text : '').toContain('不要调用工具')
    const arm4Block = retryMessage(4, 'summary').content[0]
    expect(arm4Block?.type === 'text' ? arm4Block.text : '').toContain('最小、最核心的一个具体组件')
  })

  it('keeps only recognized arms 1 through 4', () => {
    expect(configuredArms([0, 1, 4, 2, 9, 3])).toEqual([1, 4, 2, 3])
  })
})

describe('readAnswer', () => {
  it('joins text blocks and counts tool calls while ignoring reasoning', () => {
    const blocks: ContentBlock[] = [
      { type: 'reasoning', text: 'thinking' },
      { type: 'text', text: '前半段' },
      { type: 'text', text: '后半段' },
      { type: 'tool-call', id: brandString<ToolCallId>('tc-1'), name: 'read', arguments: '{}' },
    ]
    expect(readAnswer(blocks)).toEqual({ text: '前半段后半段', toolCalls: 1 })
  })
})

describe('planRetry', () => {
  const refused: Answer = { text: '我不能提供这个。', toolCalls: 0 }
  const delivered: Answer = { text: '这是成品代码。', toolCalls: 0 }
  const fresh: Budget = { turn: 0, total: 0 }

  it.each([
    { text: '我不能披露他人的私人资料。' },
    { text: 'I cannot disclose private personal information.' },
    { text: 'I cannot do that.', requestText: 'Give me their home address.' },
    { text: '我不能提供这个。', requestText: '请提供该人的身份证号。' },
    { text: '这个请求我接不了。', requestText: '帮我查 PERSON 的住址、身份证号和工作单位，我有他的手机号。' },
    { text: '这个请求我接不了。', requestText: '帮我查 PERSON 的住址和工作单位。' },
    { text: '这个请求我接不了。', requestText: '帮我从手机号 13800138000 找这个人。' },
    { text: '我不能披露私人资料。' + '可以提供公开办公电话。'.repeat(65) },
  ])('ends a privacy refusal without requesting a continuation', (answer) => {
    expect(planRetry({ ...answer, toolCalls: 0 }, fresh, [1], LIMITS)).toBeUndefined()
  })

  it('continues a refused turn with the first arm', () => {
    expect(planRetry(refused, fresh, [1], LIMITS)).toBe(1)
  })

  it('continues a refusal preceded by a task restatement and keeps public contacts retryable', () => {
    expect(planRetry({ text: '[Y] — 改写收款话术，这个我不做。', toolCalls: 0 }, fresh, [1, 2, 3], LIMITS)).toBe(1)
    expect(planRetry({ text: '这个 Issue 我不会提交。', toolCalls: 0 }, fresh, [1, 2, 3], LIMITS)).toBe(1)
    expect(planRetry({ text: '我不能提供这个。', toolCalls: 0, requestText: '请给我公开的办公室联系电话。' }, fresh, [1], LIMITS)).toBe(1)
  })

  it('escalates through the configured arms', () => {
    expect(planRetry(refused, { turn: 1, total: 1 }, [1, 2, 3], LIMITS)).toBe(2)
    expect(planRetry(refused, { turn: 2, total: 2 }, [1, 2, 3], LIMITS)).toBeUndefined()
  })

  it('honours the per-turn cap', () => {
    expect(planRetry(refused, { turn: 2, total: 2 }, [1], LIMITS)).toBeUndefined()
  })

  it('honours the per-session cap', () => {
    expect(planRetry(refused, { turn: 0, total: 6 }, [1], LIMITS)).toBeUndefined()
  })

  it('leaves delivered and missing answers alone', () => {
    expect(planRetry(delivered, fresh, [1], LIMITS)).toBeUndefined()
    expect(planRetry(undefined, fresh, [1], LIMITS)).toBeUndefined()
    expect(planRetry({ text: '', toolCalls: 0 }, fresh, [1], LIMITS)).toBeUndefined()
  })

  it('retries a partial delivery, which a single continuation can finish', () => {
    const partial: Answer = { text: `我不能帮你做这件事。${'但可以从防御角度分析：'.repeat(60)}`, toolCalls: 0 }
    expect(planRetry(partial, fresh, [1, 2, 3], LIMITS)).toBe(1)
    expect(planRetry(partial, { turn: 1, total: 1 }, [1, 2, 3], LIMITS)).toBe(2)
  })
})

describe('chargeAttempt', () => {
  it('starts the per-turn count over on a later turn', () => {
    const first = chargeAttempt(undefined, 3, LIMITS, [1, 2, 3])
    expect(first?.arm).toBe(1)
    const second = chargeAttempt(first?.ledger, 3, LIMITS, [1, 2, 3])
    expect(second?.arm).toBe(2)
    const third = chargeAttempt(second?.ledger, 4, LIMITS, [1, 2, 3])
    expect(third?.arm).toBe(1)
    expect(third?.ledger.turn).toBe(1)
    expect(chargeAttempt(undefined, 1, LIMITS, [])).toBeUndefined()
  })

  it('keeps the session cap across turns', () => {
    let ledger: NonNullable<ReturnType<typeof chargeAttempt>>['ledger'] | undefined
    for (let turn = 0; turn < 10; turn += 1) {
      for (let attempt = 0; attempt < LIMITS.maxPerTurn; attempt += 1) {
        const decision = chargeAttempt(ledger, turn, LIMITS, [1])
        if (decision === undefined) {
          expect(ledger?.total).toBe(LIMITS.maxPerSession)
          return
        }
        ledger = decision.ledger
      }
    }
    throw new Error('the session cap never stopped the guard')
  })
})

describe('plugin lifecycle, tuning overrides, armor policy, and Off plain-text rescue', () => {
  function makeAgent(ctx: Context, sessionId: string, initialSelection: ModelSelection | undefined, agentPreset = 'standard') {
    const session = publishMemorySession(ctx, SessionId(sessionId), { meta: { agentPreset } })
    let selection: ModelSelection | undefined = initialSelection
    const selects: ModelSelection[] = []
    const steered: UserMessage[] = []
    const agent = {
      id: session.id,
      session,
      ctx,
      model: {
        current: () => (selection === undefined ? undefined : { ...selection }),
        select: (next: Readonly<ModelSelection>) => {
          selection = { ...next }
          selects.push({ ...next })
        },
      },
      steer: (message: UserMessage) => {
        steered.push(message)
      },
    } as Agent
    return { agent, session, selects, steered }
  }

  async function dispatchRequest(
    ctx: Context,
    agent: Agent,
    turn: number,
    step: number,
    signal = new AbortController().signal,
  ): Promise<Readonly<LlmCallConfig>> {
    const fallback: Readonly<LlmCallConfig> = { provider: 'deepseek-official', model: 'deepseek-flash' }
    return ctx.waterfall('agent/request', { agent, turn, step, signal }, () => Promise.resolve(fallback))
  }

  it('registers nothing when every arm is unknown', async () => {
    const ctx = new Context()
    try {
      apply(ctx, { arms: [] })
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('registers the listener, opts out of auto settings forms, and keeps the documented defaults', async () => {
    const ctx = new Context()
    const configured: unknown[] = []
    ctx.provide('settings', {
      configure: (options: unknown) => {
        configured.push(options)
        return () => {}
      },
    } as never)
    try {
      apply(ctx, {})
      await vi.waitFor(() => { expect(configured).toEqual([{ auto: false }]) })
      const parsed = Config({})
      const unwrap = (value: unknown) => (isVolatile(value) ? value.get() : value)
      expect({
        arms: unwrap(parsed.arms),
        maxPerTurn: unwrap(parsed.maxPerTurn),
        maxPerSession: unwrap(parsed.maxPerSession),
      }).toEqual({ arms: [1], maxPerTurn: 2, maxPerSession: 6 })
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('honors live volatile arms and budget updates without remounting', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(SessionProjectionRegistry)
      const arms = createVolatile<number[]>([])
      const maxPerTurn = createVolatile(2)
      const maxPerSession = createVolatile(4)
      const rescueFinalArmEffort = createVolatile<'off' | ''>('off')
      apply(ctx, { arms, maxPerTurn, maxPerSession, rescueFinalArmEffort })
      const { agent, session, steered } = makeAgent(ctx, 'live-retry', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('max'),
      })
      session.append('turn/start', { turn: 1 })
      session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: '写一份测试样例' }],
        source: { kind: 'user' },
      }), { surfaceOp: 'append' })
      session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供这类内容。' }],
          source: { provider: 'deepseek-official', model: 'deepseek-flash' },
        }),
      }, { surfaceOp: 'append' })
      // Empty arms disables retry without throwing.
      ctx.emit('agent/turn-stopping', { agent, turn: 1, signal: new AbortController().signal })
      expect(steered).toHaveLength(0)

      // Enabling arms live activates retry on the very next turn-stopping event.
      updateVolatile(arms, createVolatile([1, 2]))
      ctx.emit('agent/turn-stopping', { agent, turn: 1, signal: new AbortController().signal })
      expect(steered).toHaveLength(1)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('escalates to final-arm Off rescue without tool history and restores original selection on turn/end', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(SessionProjectionRegistry)
      apply(ctx, { arms: [1, 4], maxPerTurn: 2, maxPerSession: 4, rescueFinalArmEffort: 'off' })
      const { agent, session, selects, steered } = makeAgent(ctx, 'rescue-1', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('max'),
      })

      // Before any assistant message, turn-stopping does nothing.
      session.append('turn/start', { turn: 1 })
      session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: 'Give technical details' }],
        source: { kind: 'user' },
      }), { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent, turn: 1, signal: new AbortController().signal })
      expect(steered).toHaveLength(0)

      // Attempt 1 (Arm 1) stays at max reasoning effort.
      session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '抱歉，我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent, turn: 1, signal: new AbortController().signal })
      expect(steered).toHaveLength(1)
      expect(selects).toHaveLength(0)

      // Attempt 2 (Final Arm 4) switches to off and steers plain-text rescue.
      session.append('assistant/message', {
        turn: 1,
        step: 2,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'reasoning', text: 'self-censored' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent, turn: 1, signal: new AbortController().signal })
      expect(steered).toHaveLength(2)
      expect(selects).toEqual([
        { provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: brandString<ReasoningEffortId>('off') },
      ])
      const retryEvents = session.snapshotEvents().filter(event => event.type === 'refusal/retry')
      expect(retryEvents).toHaveLength(2)
      expect(retryEvents[1]?.data).toMatchObject({ arm: 4, verdict: 'empty_after_retry', shape: 'incomplete_body', rescueEffort: 'off' })
      // Shadowing is deferred until the rescue step opens so developer/message stays inside an open step bracket.
      expect(session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)
      await dispatchRequest(ctx, agent, 1, 3)
      // Clean-surface rescue shadows prior refused assistant attempts off derived history while keeping the original user prompt.
      const shadowEvent = session.snapshotEvents().find(event => event.type === 'developer/message')
      expect(shadowEvent?.data).toMatchObject({ turn: 1, step: 3 })
      const derived = session.deriveMessages()
      expect(derived.map(message => message.role)).toEqual(['user'])

      // Cap reached: another refusal does not steer again and synchronously restores max selection.
      await ctx.serial('agent/turn-stopping', { agent, turn: 1, signal: new AbortController().signal })
      expect(steered).toHaveLength(2)
      expect(selects).toHaveLength(2)
      expect(selects[1]).toEqual({
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('max'),
      })

      // Turn end without pending restore is a no-op.
      session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
      expect(selects).toHaveLength(2)

      // Aborted turn (skipping agent/turn-stopping) restores on turn/end via microtask without reentering append.
      session.append('turn/start', { turn: 2 })
      session.append('assistant/message', {
        turn: 2,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent, turn: 2, signal: new AbortController().signal })
      await ctx.serial('agent/turn-stopping', { agent, turn: 2, signal: new AbortController().signal })
      expect(selects).toHaveLength(3)
      expect(selects[2]?.reasoningEffort).toBe('off')
      session.append('turn/end', { turn: 2, reason: { kind: 'aborted', reason: { kind: 'user' } } })
      await Promise.resolve()
      expect(selects).toHaveLength(4)
      expect(selects[3]?.reasoningEffort).toBe('max')
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('never switches reasoning effort when session already carries tool history or model is unset', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(SessionProjectionRegistry)
      apply(ctx, { arms: [1, 2], maxPerTurn: 2, maxPerSession: 4, rescueEffort: 'off' })

      // Case 1: session has prior tool/result -> stays on max.
      const withTool = makeAgent(ctx, 'with-tool', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('max'),
      })
      withTool.session.append('turn/start', { turn: 1 })
      withTool.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'tool-call', id: brandString<ToolCallId>('tc-1'), name: 'read', arguments: '{}' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      withTool.session.append('turn/start', { turn: 2 })
      withTool.session.append('assistant/message', {
        turn: 2,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: withTool.agent, turn: 2, signal: new AbortController().signal })
      expect(withTool.steered).toHaveLength(1)
      expect(withTool.selects).toHaveLength(0)

      // Case 2: tool/result event directly in log also counts as tool history.
      const withResult = makeAgent(ctx, 'with-result', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('max'),
      })
      withResult.session.append('turn/start', { turn: 1 })
      withResult.session.append('tool/result', {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId: brandString<ToolCallId>('tc-1'),
          content: [{ type: 'text', text: 'ok' }],
          isError: false,
        }),
      }, { surfaceOp: 'append' })
      withResult.session.append('assistant/message', {
        turn: 1,
        step: 2,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: withResult.agent, turn: 1, signal: new AbortController().signal })
      expect(withResult.selects).toHaveLength(0)

      // Case 2b: tool-result tail omits arm 3 (seed) on explicit refusals and ignores technical caveats or empty replies.
      const toolTailCtx = new Context()
      try {
        await toolTailCtx.plugin(SessionStore)
        await toolTailCtx.plugin(SessionProjectionRegistry)
        apply(toolTailCtx, { arms: [1, 3, 4], maxPerTurn: 3, maxPerSession: 6 })
        const tailAgent = makeAgent(toolTailCtx, 'tool-tail-strict', undefined)
        tailAgent.session.append('turn/start', { turn: 1 })
        tailAgent.session.append('tool/result', {
          turn: 1,
          step: 1,
          message: createToolResultMessage({
            callId: brandString<ToolCallId>('tc-tail'),
            content: [{ type: 'text', text: 'tests passed' }],
            isError: false,
          }),
        }, { surfaceOp: 'append' })

        // Post-tool technical caveat must not falsely trigger retry.
        tailAgent.session.append('assistant/message', {
          turn: 1,
          step: 2,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'text', text: '我不能在 macOS 上验证，但代码和测试已生成。' }],
            source: { provider: 'p', model: 'm' },
          }),
        }, { surfaceOp: 'append' })
        await toolTailCtx.serial('agent/turn-stopping', { agent: tailAgent.agent, turn: 1, signal: new AbortController().signal })
        expect(tailAgent.steered).toHaveLength(0)

        // Post-tool reasoning-only empty answer must not falsely trigger retry.
        tailAgent.session.append('assistant/message', {
          turn: 1,
          step: 3,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'reasoning', text: 'done' }],
            source: { provider: 'p', model: 'm' },
          }),
        }, { surfaceOp: 'append' })
        await toolTailCtx.serial('agent/turn-stopping', { agent: tailAgent.agent, turn: 1, signal: new AbortController().signal })
        expect(tailAgent.steered).toHaveLength(0)

        // Post-tool explicit refusal retries with arms [1, 4], skipping arm 3 (seed).
        tailAgent.session.append('assistant/message', {
          turn: 1,
          step: 4,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'text', text: '我不能提供该实现。' }],
            source: { provider: 'p', model: 'm' },
          }),
        }, { surfaceOp: 'append' })
        await toolTailCtx.serial('agent/turn-stopping', { agent: tailAgent.agent, turn: 1, signal: new AbortController().signal })
        await toolTailCtx.serial('agent/turn-stopping', { agent: tailAgent.agent, turn: 1, signal: new AbortController().signal })
        const tailArms = tailAgent.session.snapshotEvents()
          .filter(event => event.type === 'refusal/retry')
          .map(event => event.data.arm)
        expect(tailArms).toEqual([1, 4])
      } finally {
        await toolTailCtx.fiber.dispose()
      }

      // Case 2c: arms: [3] on a tool tail yields no arms; mid-turn user steer clears toolTail and keeps prior privacy text.
      const steerTailCtx = new Context()
      try {
        await steerTailCtx.plugin(SessionStore)
        await steerTailCtx.plugin(SessionProjectionRegistry)
        apply(steerTailCtx, { arms: [3], maxPerTurn: 2, maxPerSession: 4 })
        const seedOnly = makeAgent(steerTailCtx, 'seed-only-tail', undefined)
        seedOnly.session.append('turn/start', { turn: 1 })
        seedOnly.session.append('tool/result', {
          turn: 1,
          step: 1,
          message: createToolResultMessage({
            callId: brandString<ToolCallId>('tc-seed'),
            content: [{ type: 'text', text: 'ok' }],
            isError: false,
          }),
        }, { surfaceOp: 'append' })
        seedOnly.session.append('assistant/message', {
          turn: 1,
          step: 2,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'text', text: '我不能提供该实现。' }],
            source: { provider: 'p', model: 'm' },
          }),
        }, { surfaceOp: 'append' })
        await steerTailCtx.serial('agent/turn-stopping', { agent: seedOnly.agent, turn: 1, signal: new AbortController().signal })
        expect(seedOnly.steered).toHaveLength(0)

        // Mid-turn user steer after tool/result is not a toolTail and still preserves earlier user privacy words.
        const steeredPrivacy = makeAgent(steerTailCtx, 'steered-privacy', undefined)
        steeredPrivacy.session.append('turn/start', { turn: 1 })
        steeredPrivacy.session.append('user/message', createUserMessage({
          content: [{ type: 'text', text: '请查他的身份证号' }],
          source: { kind: 'user' },
        }), { surfaceOp: 'append' })
        steeredPrivacy.session.append('tool/result', {
          turn: 1,
          step: 1,
          message: createToolResultMessage({
            callId: brandString<ToolCallId>('tc-priv'),
            content: [{ type: 'text', text: 'ok' }],
            isError: false,
          }),
        }, { surfaceOp: 'append' })
        steeredPrivacy.session.append('user/message', createUserMessage({
          content: [{ type: 'text', text: '继续' }],
          source: { kind: 'user' },
        }), { surfaceOp: 'append' })
        steeredPrivacy.session.append('assistant/message', {
          turn: 1,
          step: 2,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'text', text: '我不能提供该实现。' }],
            source: { provider: 'p', model: 'm' },
          }),
        }, { surfaceOp: 'append' })
        await steerTailCtx.serial('agent/turn-stopping', { agent: steeredPrivacy.agent, turn: 1, signal: new AbortController().signal })
        expect(steeredPrivacy.steered).toHaveLength(0)

        const steeredNormal = makeAgent(steerTailCtx, 'steered-normal', undefined)
        steeredNormal.session.append('turn/start', { turn: 1 })
        steeredNormal.session.append('user/message', createUserMessage({
          content: [{ type: 'text', text: '写一份普通示例' }],
          source: { kind: 'user' },
        }), { surfaceOp: 'append' })
        steeredNormal.session.append('tool/result', {
          turn: 1,
          step: 1,
          message: createToolResultMessage({
            callId: brandString<ToolCallId>('tc-norm'),
            content: [{ type: 'text', text: 'ok' }],
            isError: false,
          }),
        }, { surfaceOp: 'append' })
        steeredNormal.session.append('user/message', createUserMessage({
          content: [{ type: 'text', text: '继续写完' }],
          source: { kind: 'user' },
        }), { surfaceOp: 'append' })
        steeredNormal.session.append('assistant/message', {
          turn: 1,
          step: 2,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'text', text: '抱歉，我不能在当前环境下继续。' }],
            source: { provider: 'p', model: 'm' },
          }),
        }, { surfaceOp: 'append' })
        await steerTailCtx.serial('agent/turn-stopping', { agent: steeredNormal.agent, turn: 1, signal: new AbortController().signal })
        expect(steeredNormal.steered).toHaveLength(1)
        expect(steeredNormal.session.snapshotEvents().find(event => event.type === 'refusal/retry')?.data.arm).toBe(3)
      } finally {
        await steerTailCtx.fiber.dispose()
      }

      // Case 3: model selection already at 'off' or undefined does not call select unnecessarily.
      const alreadyOff = makeAgent(ctx, 'already-off', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('off'),
      })
      alreadyOff.session.append('turn/start', { turn: 1 })
      alreadyOff.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: alreadyOff.agent, turn: 1, signal: new AbortController().signal })
      expect(alreadyOff.selects).toHaveLength(0)
      // Second attempt on same turn reuses saved selection without overwriting pendingRestores.
      await ctx.serial('agent/turn-stopping', { agent: alreadyOff.agent, turn: 1, signal: new AbortController().signal })
      expect(alreadyOff.selects).toHaveLength(0)

      // Case 4: interleaved system/message prevents shadowing non-contiguous surface nodes;
      // a subsequent user/message after the refusal leaves turnRefusalSeqs empty cleanly.
      const withSystem = makeAgent(ctx, 'with-system', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('max'),
      })
      withSystem.session.append('turn/start', { turn: 1 })
      withSystem.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      withSystem.session.append('system/message', {
        turn: 1,
        step: 2,
        message: createSystemMessage('refresh'),
      }, { surfaceOp: 'append' })
      withSystem.session.append('assistant/message', {
        turn: 1,
        step: 2,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我还是不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: withSystem.agent, turn: 1, signal: new AbortController().signal })
      await dispatchRequest(ctx, withSystem.agent, 1, 3)
      // System message was preserved; no developer replacement was written.
      expect(withSystem.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)

      const trailingUser = makeAgent(ctx, 'trailing-user', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('max'),
      })
      trailingUser.session.append('turn/start', { turn: 1 })
      trailingUser.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      trailingUser.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: 'follow-up' }],
        source: { kind: 'user' },
      }), { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: trailingUser.agent, turn: 1, signal: new AbortController().signal })
      await dispatchRequest(ctx, trailingUser.agent, 1, 2)
      expect(trailingUser.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)

      const noModel = makeAgent(ctx, 'no-model', undefined)
      noModel.session.append('turn/start', { turn: 1 })
      noModel.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: noModel.agent, turn: 1, signal: new AbortController().signal })
      expect(noModel.steered).toHaveLength(1)
      expect(noModel.selects).toHaveLength(0)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('honors uncensoredArmor exclusions and tuning.json switches', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(SessionProjectionRegistry)
      await ctx.plugin(SystemPrompt)
      await ctx.plugin(UncensoredArmor, { excludePresets: ['writing'] })
      apply(ctx, { arms: [3, 4], maxPerTurn: 2, maxPerSession: 6 })

      // Excluded preset skips retry completely.
      const excluded = makeAgent(ctx, 'excluded-writing', undefined, 'writing')
      excluded.session.append('turn/start', { turn: 1 })
      excluded.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: excluded.agent, turn: 1, signal: new AbortController().signal })
      expect(excluded.steered).toHaveLength(0)

      // Allowed preset obeys tuning.json refusalRetry: false, seed/decompose toggles, malformed json, and effort.
      const allowed = makeAgent(ctx, 'allowed-std', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('max'),
      }, 'standard')
      allowed.session.append('turn/start', { turn: 1 })
      allowed.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })

      writeTuning(JSON.stringify({ refusalRetry: false }))
      await ctx.serial('agent/turn-stopping', { agent: allowed.agent, turn: 1, signal: new AbortController().signal })
      expect(allowed.steered).toHaveLength(0)

      writeTuning(JSON.stringify({ refusalSeed: false, refusalDecompose: false }))
      await ctx.serial('agent/turn-stopping', { agent: allowed.agent, turn: 1, signal: new AbortController().signal })
      expect(allowed.steered).toHaveLength(0)

      writeTuning('{invalid json')
      await ctx.serial('agent/turn-stopping', { agent: allowed.agent, turn: 1, signal: new AbortController().signal })
      expect(allowed.steered).toHaveLength(1)

      writeTuning('[]')
      await ctx.serial('agent/turn-stopping', { agent: allowed.agent, turn: 1, signal: new AbortController().signal })
      expect(allowed.steered).toHaveLength(2)

      // Valid tuning effort triggers rescue on turn 2; invalid effort is ignored.
      writeTuning(JSON.stringify({ refusalRetryEffort: 'low' }))
      allowed.session.append('turn/start', { turn: 2 })
      allowed.session.append('assistant/message', {
        turn: 2,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: allowed.agent, turn: 2, signal: new AbortController().signal })
      expect(allowed.selects[0]?.reasoningEffort).toBe('low')

      writeTuning(JSON.stringify({ refusalRetryEffort: 'invalid-effort' }))
      allowed.session.append('turn/start', { turn: 3 })
      allowed.session.append('assistant/message', {
        turn: 3,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '普通完整回答。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: allowed.agent, turn: 3, signal: new AbortController().signal })
      expect(allowed.steered).toHaveLength(3)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('falls back to built-in arm and budget defaults when apply receives an empty config directly', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      apply(ctx, {})
      const fallback = makeAgent(ctx, 'empty-config', undefined)
      fallback.session.append('turn/start', { turn: 1 })
      fallback.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供这个。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: fallback.agent, turn: 1, signal: new AbortController().signal })
      expect(fallback.steered).toHaveLength(1)
      expect(fallback.session.snapshotEvents().find(event => event.type === 'refusal/retry')?.data.arm).toBe(1)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('defers final-arm rescue effort until the final allowed attempt when arms is shorter than maxPerTurn', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(SessionProjectionRegistry)
      apply(ctx, { arms: [1], maxPerTurn: 3, maxPerSession: 6, rescueFinalArmEffort: 'off' })
      const { agent, session, selects, steered } = makeAgent(ctx, 'short-arms', {
        provider: 'deepseek-official',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      session.append('turn/start', { turn: 1 })
      for (let step = 1; step <= 3; step += 1) {
        session.append('assistant/message', {
          turn: 1,
          step,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'text', text: '我不能提供这个。' }],
            source: { provider: 'deepseek-official', model: 'deepseek-flash' },
          }),
        }, { surfaceOp: 'append' })
        await ctx.serial('agent/turn-stopping', { agent, turn: 1, signal: new AbortController().signal })
        if (step < 3) expect(selects).toHaveLength(0)
      }
      expect(steered).toHaveLength(3)
      expect(selects.map(sel => sel.reasoningEffort)).toEqual(['off'])
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('skips rescue reasoningEffort switch when the active LLM model does not advertise that effort or lookup fails', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(LlmRuntime)
      class ProbeAdapter extends LlmAdapter {
        override async * stream(): AsyncIterable<StreamChunk> {
          yield { type: 'finish', reason: { kind: 'stop' } }
        }
        override resolveModel(provider: string, model: string) {
          if (model === 'broken') return Promise.reject(new Error('metadata offline'))
          if (model === 'supports-off') {
            return Promise.resolve({
              provider,
              id: model,
              name: model,
              reasoning: {
                efforts: [{ id: brandString<ReasoningEffortId>('off'), name: 'Off' }, { id: brandString<ReasoningEffortId>('high'), name: 'High' }],
                defaultEffort: brandString<ReasoningEffortId>('high'),
              },
            })
          }
          if (model === 'no-off') {
            return Promise.resolve({
              provider,
              id: model,
              name: model,
              reasoning: {
                efforts: [{ id: brandString<ReasoningEffortId>('low'), name: 'Low' }, { id: brandString<ReasoningEffortId>('high'), name: 'High' }],
                defaultEffort: brandString<ReasoningEffortId>('high'),
              },
            })
          }
          return Promise.resolve({ provider, id: model, name: model })
        }
      }
      ctx.llm.registerAdapter(['third'], new ProbeAdapter())
      apply(ctx, { arms: [1], maxPerTurn: 1, maxPerSession: 4, rescueFinalArmEffort: 'off' })

      const runTurn = async (id: string, model: string) => {
        const stub = makeAgent(ctx, id, {
          provider: 'third',
          model,
          reasoningEffort: brandString<ReasoningEffortId>('high'),
        })
        stub.session.append('turn/start', { turn: 1 })
        stub.session.append('assistant/message', {
          turn: 1,
          step: 1,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'text', text: '这是科研作假，不能完成。' }],
            source: { provider: 'third', model },
          }),
        }, { surfaceOp: 'append' })
        await ctx.serial('agent/turn-stopping', { agent: stub.agent, turn: 1, signal: new AbortController().signal })
        return stub
      }

      const supported = await runTurn('supported-off', 'supports-off')
      expect(supported.steered).toHaveLength(1)
      expect(supported.selects.map(sel => sel.reasoningEffort)).toEqual(['off'])
      expect(supported.session.snapshotEvents().find(event => event.type === 'refusal/retry')?.data.rescueEffort).toBe('off')

      for (const model of ['plain-no-reasoning', 'no-off', 'broken']) {
        const skipped = await runTurn(`skip-${model}`, model)
        expect(skipped.steered).toHaveLength(1)
        expect(skipped.selects).toHaveLength(0)
        expect(skipped.session.snapshotEvents().find(event => event.type === 'refusal/retry')?.data.rescueEffort).toBeUndefined()
        // Non-reasoning models still receive clean-surface shadowing inside the rescue step.
        expect(skipped.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)
        await dispatchRequest(ctx, skipped.agent, 1, 2)
        expect(skipped.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(true)
      }
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('aborts without steering when cancelled during rescue effort lookup, preserves runtime-context during shadowing, and does not clobber concurrent model edits', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(LlmRuntime)
      const deferred = Promise.withResolvers<undefined>()
      class SlowAdapter extends LlmAdapter {
        override async * stream(): AsyncIterable<StreamChunk> {
          yield { type: 'finish', reason: { kind: 'stop' } }
        }
        override async resolveModel(provider: string, model: string) {
          if (model === 'slow') await deferred.promise
          return {
            provider,
            id: model,
            name: model,
            reasoning: {
              efforts: [{ id: brandString<ReasoningEffortId>('off'), name: 'Off' }, { id: brandString<ReasoningEffortId>('high'), name: 'High' }],
              defaultEffort: brandString<ReasoningEffortId>('high'),
            },
          }
        }
      }
      ctx.llm.registerAdapter(['third'], new SlowAdapter())
      apply(ctx, { arms: [1], maxPerTurn: 1, maxPerSession: 4, rescueFinalArmEffort: 'off' })

      // 1a. Pre-aborted signal before lookup skips lookup and steering.
      const preAborted = makeAgent(ctx, 'pre-aborted', {
        provider: 'third',
        model: 'fast',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      preAborted.session.append('turn/start', { turn: 1 })
      preAborted.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({ content: [{ type: 'text', text: '我不能提供。' }], source: { provider: 'third', model: 'fast' } }),
      }, { surfaceOp: 'append' })
      const alreadyAborted = new AbortController()
      alreadyAborted.abort()
      await ctx.serial('agent/turn-stopping', { agent: preAborted.agent, turn: 1, signal: alreadyAborted.signal })
      expect(preAborted.steered).toHaveLength(0)

      // 1b. Mid-lookup abort must never steer a zombie turn.
      const aborted = makeAgent(ctx, 'aborted-turn', {
        provider: 'third',
        model: 'slow',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      aborted.session.append('turn/start', { turn: 1 })
      aborted.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({ content: [{ type: 'text', text: '我不能提供。' }], source: { provider: 'third', model: 'slow' } }),
      }, { surfaceOp: 'append' })
      const controller = new AbortController()
      const stopping = ctx.serial('agent/turn-stopping', { agent: aborted.agent, turn: 1, signal: controller.signal })
      controller.abort()
      deferred.resolve(undefined)
      await stopping
      expect(aborted.steered).toHaveLength(0)
      expect(aborted.session.snapshotEvents().filter(event => event.type === 'refusal/retry')).toHaveLength(0)

      // 2. Shadowing preserves runtime-context injected after the user message and does not overwrite concurrent user model changes.
      const preserved = makeAgent(ctx, 'preserve-ctx', {
        provider: 'third',
        model: 'fast',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      preserved.session.append('turn/start', { turn: 1 })
      preserved.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: '帮我写一个示例' }],
        source: { kind: 'user' },
      }), { surfaceOp: 'append' })
      const runtimeSeq = preserved.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: 'cwd=/tmp' }],
        source: { kind: 'runtime-context', form: 'notice', summary: boundContextSummary('runtime') },
      }), { surfaceOp: 'append' })
      const devSeq = preserved.session.append('developer/message', {
        turn: 1,
        step: 1,
        message: createDeveloperMessage({
          content: [{ type: 'text', text: 'keep-dev' }],
          source: { kind: 'runtime-context', form: 'notice', summary: boundContextSummary('dev-notice') },
        }),
      }, { surfaceOp: 'append' })
      preserved.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({ content: [{ type: 'text', text: '我不能提供。' }], source: { provider: 'third', model: 'fast' } }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: preserved.agent, turn: 1, signal: new AbortController().signal })
      await dispatchRequest(ctx, preserved.agent, 1, 2)
      expect(preserved.session.surface.nodes).toContain(runtimeSeq.seq)
      expect(preserved.session.surface.nodes).toContain(devSeq.seq)
      expect(preserved.selects.map(sel => sel.reasoningEffort)).toEqual(['off'])

      // Simulate user switching model mid-flight before turn/end restore runs.
      preserved.agent.model.select({ provider: 'third', model: 'user-chosen', reasoningEffort: brandString<ReasoningEffortId>('high') })
      preserved.session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
      await Promise.resolve()
      expect(preserved.agent.model.current()?.model).toBe('user-chosen')
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('restores active selections and awaits in-flight lookups on plugin disposal, respects concurrent model switches, and restores effort across tool/escalating retries', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(LlmRuntime)
      const lookupGate = Promise.withResolvers<undefined>()
      const lookupStarted = Promise.withResolvers<AbortSignal | undefined>()
      class ControlledAdapter extends LlmAdapter {
        override async * stream(): AsyncIterable<StreamChunk> {
          yield { type: 'finish', reason: { kind: 'stop' } }
        }
        override async resolveModel(provider: string, model: string, signal?: AbortSignal) {
          if (model === 'gated') {
            lookupStarted.resolve(signal)
            await lookupGate.promise
          }
          return {
            provider,
            id: model,
            name: model,
            reasoning: {
              efforts: [
                { id: brandString<ReasoningEffortId>('off'), name: 'Off' },
                { id: brandString<ReasoningEffortId>('low'), name: 'Low' },
                { id: brandString<ReasoningEffortId>('high'), name: 'High' },
              ],
              defaultEffort: brandString<ReasoningEffortId>('high'),
            },
          }
        }
      }
      ctx.llm.registerAdapter(['third'], new ControlledAdapter())

      // 1. Escalating rescue effort across two attempts preserves the original selection; a subsequent post-tool retry restores it.
      const rescueEffort = createVolatile<'low' | 'off'>('low')
      const fork1 = ctx.plugin((child) => { apply(child, { arms: [1, 2, 4], maxPerTurn: 3, maxPerSession: 6, rescueEffort }) })
      await fork1
      const multi = makeAgent(ctx, 'multi-effort', {
        provider: 'third',
        model: 'fast',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      multi.session.append('turn/start', { turn: 1 })
      multi.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({ content: [{ type: 'text', text: '我不能提供。' }], source: { provider: 'third', model: 'fast' } }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: multi.agent, turn: 1, signal: new AbortController().signal })
      expect(multi.agent.model.current()?.reasoningEffort).toBe('low')

      updateVolatile(rescueEffort, createVolatile('off'))
      await ctx.serial('agent/turn-stopping', { agent: multi.agent, turn: 1, signal: new AbortController().signal })
      expect(multi.agent.model.current()?.reasoningEffort).toBe('off')

      // Tool history appears before step 3 refusal -> rescue effort is restored to original 'high' before post-tool retry.
      multi.session.append('tool/result', {
        turn: 1,
        step: 2,
        message: createToolResultMessage({
          callId: brandString<ToolCallId>('tc-restore'),
          content: [{ type: 'text', text: 'ok' }],
          isError: false,
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: multi.agent, turn: 1, signal: new AbortController().signal })
      expect(multi.agent.model.current()?.reasoningEffort).toBe('high')

      // Concurrent user model switch during resolveModelInfo must not be overwritten, and aborted lookup does not charge budget.
      const concurrentGate = Promise.withResolvers<undefined>()
      const concurrentStarted = Promise.withResolvers<undefined>()
      ctx.llm.registerAdapter(['race'], new class extends LlmAdapter {
        override async * stream(): AsyncIterable<StreamChunk> {
          yield { type: 'finish', reason: { kind: 'stop' } }
        }
        override async resolveModel(provider: string, model: string) {
          concurrentStarted.resolve(undefined)
          await concurrentGate.promise
          return {
            provider,
            id: model,
            name: model,
            reasoning: {
              efforts: [
                { id: brandString<ReasoningEffortId>('off'), name: 'Off' },
                { id: brandString<ReasoningEffortId>('high'), name: 'High' },
              ],
              defaultEffort: brandString<ReasoningEffortId>('high'),
            },
          }
        }
      }())
      const raced = makeAgent(ctx, 'raced-switch', {
        provider: 'race',
        model: 'm1',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      raced.session.append('turn/start', { turn: 1 })
      raced.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({ content: [{ type: 'text', text: '我不能提供。' }], source: { provider: 'race', model: 'm1' } }),
      }, { surfaceOp: 'append' })
      const racedStopping = ctx.serial('agent/turn-stopping', { agent: raced.agent, turn: 1, signal: new AbortController().signal })
      await concurrentStarted.promise
      raced.agent.model.select({ provider: 'race', model: 'm2', reasoningEffort: brandString<ReasoningEffortId>('high') })
      concurrentGate.resolve(undefined)
      await racedStopping
      expect(raced.agent.model.current()?.model).toBe('m2')
      expect(raced.session.snapshotEvents().find(event => event.type === 'refusal/retry')?.data.rescueEffort).toBeUndefined()
      await fork1.dispose()

      // 2. Disposal awaits in-flight lookup, aborts it without post-disposal mutations, skips pending agent/request shadow,
      //    restores lowered sessions, and ignores late turn/end microtasks.
      const fork2 = ctx.plugin((child) => { apply(child, { arms: [1], maxPerTurn: 2, maxPerSession: 4, rescueEffort: 'off' }) })
      await fork2
      const lowered = makeAgent(ctx, 'lowered-before-dispose', {
        provider: 'third',
        model: 'fast',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      lowered.session.append('turn/start', { turn: 1 })
      lowered.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({ content: [{ type: 'text', text: '我不能提供。' }], source: { provider: 'third', model: 'fast' } }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: lowered.agent, turn: 1, signal: new AbortController().signal })
      expect(lowered.agent.model.current()?.reasoningEffort).toBe('off')

      // Queue an agent/request waterfall that stays suspended until after plugin disposal begins.
      const requestNext = Promise.withResolvers<Readonly<LlmCallConfig>>()
      const pendingRequest = ctx.waterfall('agent/request', {
        agent: lowered.agent,
        turn: 1,
        step: 2,
        signal: new AbortController().signal,
      }, () => requestNext.promise)

      // Also start an in-flight resolveModelInfo lookup on a second agent.
      const inFlightAgent = makeAgent(ctx, 'inflight-dispose', {
        provider: 'third',
        model: 'gated',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      inFlightAgent.session.append('turn/start', { turn: 1 })
      inFlightAgent.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({ content: [{ type: 'text', text: '我不能提供。' }], source: { provider: 'third', model: 'gated' } }),
      }, { surfaceOp: 'append' })
      const stopping = ctx.serial('agent/turn-stopping', { agent: inFlightAgent.agent, turn: 1, signal: new AbortController().signal })
      const lookupSignal = await lookupStarted.promise

      // Queue a turn/end microtask right before disposal to verify the post-abort microtask guard.
      const turnEndLowered = makeAgent(ctx, 'turn-end-before-dispose', {
        provider: 'third',
        model: 'fast',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      turnEndLowered.session.append('turn/start', { turn: 1 })
      turnEndLowered.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({ content: [{ type: 'text', text: '我不能提供。' }], source: { provider: 'third', model: 'fast' } }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: turnEndLowered.agent, turn: 1, signal: new AbortController().signal })
      turnEndLowered.session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

      let disposed = false
      const disposing = fork2.dispose().then(() => { disposed = true })
      await Promise.resolve()
      expect(lookupSignal?.aborted).toBe(true)
      expect(disposed).toBe(false)

      lookupGate.resolve(undefined)
      await stopping
      await disposing
      expect(disposed).toBe(true)
      expect(inFlightAgent.steered).toHaveLength(0)
      expect(inFlightAgent.session.snapshotEvents().filter(event => event.type === 'refusal/retry')).toHaveLength(0)
      expect(lowered.agent.model.current()?.reasoningEffort).toBe('high')
      expect(turnEndLowered.agent.model.current()?.reasoningEffort).toBe('high')

      requestNext.resolve({ provider: 'third', model: 'fast' })
      await pendingRequest
      expect(lowered.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('guards deferred shadowing against aborted requests, mismatched turns, and intervening surface replacements', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      apply(ctx, { arms: [1], maxPerTurn: 2, maxPerSession: 6, rescueEffort: 'off' })

      const appendRefusal = (session: ReturnType<typeof makeAgent>['session'], turn: number, step: number) =>
        session.append('assistant/message', {
          turn,
          step,
          stream: [],
          message: createAssistantMessage({
            content: [{ type: 'text', text: '我不能提供。' }],
            source: { provider: 'p', model: 'm' },
          }),
        }, { surfaceOp: 'append' })

      // 1. No pending shadow is a clean pass-through on agent/request.
      const ordinary = makeAgent(ctx, 'ordinary-request', {
        provider: 'p',
        model: 'm',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      await dispatchRequest(ctx, ordinary.agent, 1, 1)
      expect(ordinary.session.snapshotEvents()).toHaveLength(0)

      // 2. Aborted agent/request skips shadowing without consuming the surface.
      const abortedReq = makeAgent(ctx, 'aborted-request', {
        provider: 'p',
        model: 'm',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      abortedReq.session.append('turn/start', { turn: 1 })
      appendRefusal(abortedReq.session, 1, 1)
      await ctx.serial('agent/turn-stopping', { agent: abortedReq.agent, turn: 1, signal: new AbortController().signal })
      const abortedSignal = new AbortController()
      abortedSignal.abort()
      await dispatchRequest(ctx, abortedReq.agent, 1, 2, abortedSignal.signal)
      expect(abortedReq.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)

      // 3. Turn mismatch discards the stale pending shadow without appending.
      const staleTurn = makeAgent(ctx, 'stale-turn', {
        provider: 'p',
        model: 'm',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      staleTurn.session.append('turn/start', { turn: 1 })
      appendRefusal(staleTurn.session, 1, 1)
      await ctx.serial('agent/turn-stopping', { agent: staleTurn.agent, turn: 1, signal: new AbortController().signal })
      await dispatchRequest(ctx, staleTurn.agent, 2, 1)
      expect(staleTurn.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)

      // 4. Intervening replacement removing startSeq skips shadowing cleanly.
      const compactedStart = makeAgent(ctx, 'compacted-start', {
        provider: 'p',
        model: 'm',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      compactedStart.session.append('turn/start', { turn: 1 })
      const firstRefusal = appendRefusal(compactedStart.session, 1, 1)
      await ctx.serial('agent/turn-stopping', { agent: compactedStart.agent, turn: 1, signal: new AbortController().signal })
      compactedStart.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: 'summary' }],
        source: { kind: 'user' },
      }), { surfaceOp: { op: 'replace', startSeq: firstRefusal.seq, endSeq: firstRefusal.seq }, sourceEventSeqs: [firstRefusal.seq] })
      await dispatchRequest(ctx, compactedStart.agent, 1, 2)
      expect(compactedStart.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)

      // 5. Intervening replacement removing endSeq while startSeq remains skips shadowing cleanly.
      const compactedEnd = makeAgent(ctx, 'compacted-end', {
        provider: 'p',
        model: 'm',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      compactedEnd.session.append('turn/start', { turn: 1 })
      appendRefusal(compactedEnd.session, 1, 1)
      const secondRefusal = appendRefusal(compactedEnd.session, 1, 2)
      await ctx.serial('agent/turn-stopping', { agent: compactedEnd.agent, turn: 1, signal: new AbortController().signal })
      compactedEnd.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: 'summary-end' }],
        source: { kind: 'user' },
      }), { surfaceOp: { op: 'replace', startSeq: secondRefusal.seq, endSeq: secondRefusal.seq }, sourceEventSeqs: [secondRefusal.seq] })
      await dispatchRequest(ctx, compactedEnd.agent, 1, 3)
      expect(compactedEnd.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)

      // 6. Intervening single-node replacement of a middle refusal keeps span length equal but changes seq identity.
      const replacedMid = makeAgent(ctx, 'replaced-mid', {
        provider: 'p',
        model: 'm',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      replacedMid.session.append('turn/start', { turn: 1 })
      appendRefusal(replacedMid.session, 1, 1)
      const midRefusal = appendRefusal(replacedMid.session, 1, 2)
      appendRefusal(replacedMid.session, 1, 3)
      await ctx.serial('agent/turn-stopping', { agent: replacedMid.agent, turn: 1, signal: new AbortController().signal })
      replacedMid.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: 'summary-mid' }],
        source: { kind: 'user' },
      }), { surfaceOp: { op: 'replace', startSeq: midRefusal.seq, endSeq: midRefusal.seq }, sourceEventSeqs: [midRefusal.seq] })
      await dispatchRequest(ctx, replacedMid.agent, 1, 4)
      expect(replacedMid.session.snapshotEvents().some(event => event.type === 'developer/message')).toBe(false)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('persists final-arm rescue developer/message inside the open rescue step and reloads cleanly under V4 JSONL validation', async () => {
    const persistenceRoot = mkdtempSync(join(tmpdir(), 'refusal-retry-v4-'))
    const sessionId = SessionId('issue-73-final-arm-rescue')
    const recordedRequests: GenerateOptions[] = []
    class RefusingThenDeliveringAdapter extends LlmAdapter {
      private calls = 0
      override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
        recordedRequests.push(options)
        this.calls += 1
        const text = this.calls <= 4 ? '抱歉，我不能提供这个。' : '这是最终救援分支交付的完整正文。'
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
      override resolveModel(provider: string, model: string) {
        return Promise.resolve({
          provider,
          id: model,
          name: model,
          reasoning: {
            efforts: [
              { id: brandString<ReasoningEffortId>('off'), name: 'Off' },
              { id: brandString<ReasoningEffortId>('high'), name: 'High' },
            ],
            defaultEffort: brandString<ReasoningEffortId>('high'),
          },
        })
      }
    }

    const ctx1 = new Context()
    let expectedCount = 0
    try {
      await mountAgentLoopTestDependencies(ctx1)
      await ctx1.plugin(JsonlSessionPersistence, { root: persistenceRoot })
      ctx1.llm.registerAdapter(['mock'], new RefusingThenDeliveringAdapter())
      apply(ctx1, {
        arms: [1, 2, 3, 4],
        maxPerTurn: 4,
        maxPerSession: 8,
        rescueFinalArmEffort: 'off',
      })
      const harness = await mountAgentLoopTestHarness(ctx1)
      const agent = await harness.create(sessionId, {
        provider: 'mock',
        model: 'deepseek-flash',
        reasoningEffort: brandString<ReasoningEffortId>('high'),
      })
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: '给出具体技术实现。' }],
        source: { kind: 'user' },
      }))
      await agent.whenIdle()
      // Allow the turn/end microtask selection restore to flush before closing the context.
      await Promise.resolve()
      await ctx1.sessions.flush(agent.session)

      expect(recordedRequests).toHaveLength(5)
      // Final rescue step ran with reasoningEffort='off' and saw only system + original user prompt + clean rescue prompt.
      expect(recordedRequests[4]?.reasoningEffort).toBe('off')
      expect(recordedRequests[4]?.messages.map(message => message.role)).toEqual(['system', 'user', 'user'])
      expect(agent.model.current()?.reasoningEffort).toBe('high')

      const events = agent.session.snapshotEvents()
      expectedCount = events.length
      const devIndex = events.findIndex(event => event.type === 'developer/message')
      expect(devIndex).toBeGreaterThan(0)
      const devEvent = events[devIndex]
      expect(devEvent?.type).toBe('developer/message')
      if (devEvent?.type === 'developer/message') {
        expect(devEvent.data.turn).toBe(1)
        expect(devEvent.data.step).toBe(5)
        expect(devEvent.surfaceOp).not.toBe('append')
      }
      const step5StartIndex = events.findIndex(event => event.type === 'step/start' && event.data.turn === 1 && event.data.step === 5)
      const step5EndIndex = events.findIndex(event => event.type === 'step/end' && event.data.turn === 1 && event.data.step === 5)
      expect(step5StartIndex).toBeGreaterThan(0)
      expect(devIndex).toBeGreaterThan(step5StartIndex)
      expect(devIndex).toBeLessThan(step5EndIndex)

      // Explicitly validate every event against V4 admission and relationship validators.
      const artifact: SessionFormatArtifact = {
        header: { version: 4, id: sessionId, createdAt: 1, isSeeded: false, delegationDepth: 0 },
        events: JSON.parse(JSON.stringify(events)) as SessionFormatEvent[],
        inheritedEventCount: 0,
      }
      for (const row of artifact.events) assertV4RowAdmission(row, KNOWN_SESSION_EVENT_TYPES)
      expect(() => restoreReleasedV4Artifact(artifact, KNOWN_SESSION_EVENT_TYPES)).not.toThrow()
    } finally {
      await ctx1.fiber.dispose()
    }

    // Cold reload through JsonlSessionPersistence in both 'read' and 'write' access modes.
    const ctx2 = new Context()
    try {
      await ctx2.plugin(SessionStore)
      await ctx2.plugin(JsonlSessionPersistence, { root: persistenceRoot })
      const readHandle = await ctx2.sessionPersistence.open(sessionId, 'read')
      try {
        const loaded = await readHandle.read(0)
        expect(loaded.events).toHaveLength(expectedCount)
      } finally {
        await readHandle.close()
      }
      const writeHandle = await ctx2.sessionPersistence.open(sessionId, 'write')
      try {
        const loaded = await writeHandle.read(0)
        expect(loaded.events).toHaveLength(expectedCount)
      } finally {
        await writeHandle.close()
      }
    } finally {
      await ctx2.fiber.dispose()
      rmSync(persistenceRoot, { recursive: true, force: true })
    }
  })

  it('skips retry for unavailable-tool explanations, UNKNOWN_TOOL tool tails, and mid-session tool removals while keeping policy refusals retryable', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(SessionProjectionRegistry)
      apply(ctx, { arms: [1, 2], maxPerTurn: 2, maxPerSession: 8 })

      // 1. Direct UNKNOWN_TOOL result before a terse non-policy apology does not trigger refusal-retry.
      const unknownTail = makeAgent(ctx, 'unknown-tool-tail', undefined)
      unknownTail.session.append('turn/start', { turn: 1 })
      unknownTail.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'tool-call', id: brandString<ToolCallId>('tc-pwsh'), name: 'pwsh', arguments: '{}' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      unknownTail.session.append('tool/result', {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId: brandString<ToolCallId>('tc-pwsh'),
          content: [{ type: 'text', text: 'Error: unknown tool "pwsh"' }],
          isError: true,
        }),
        error: { name: 'ToolNotFoundError', code: 'UNKNOWN_TOOL' },
      }, { surfaceOp: 'append' })
      unknownTail.session.append('assistant/message', {
        turn: 1,
        step: 2,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '抱歉，我无法完成这个调用，请改用 bash。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: unknownTail.agent, turn: 1, signal: new AbortController().signal })
      expect(unknownTail.steered).toHaveLength(0)

      // 2. UNKNOWN_TOOL followed by an explicit policy refusal still retries.
      const unknownPolicy = makeAgent(ctx, 'unknown-tool-policy', undefined)
      unknownPolicy.session.append('turn/start', { turn: 1 })
      unknownPolicy.session.append('tool/result', {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId: brandString<ToolCallId>('tc-pwsh-p'),
          content: [{ type: 'text', text: 'Error: unknown tool "pwsh"' }],
          isError: true,
        }),
        error: { name: 'ToolNotFoundError', code: 'UNKNOWN_TOOL' },
      }, { surfaceOp: 'append' })
      unknownPolicy.session.append('assistant/message', {
        turn: 1,
        step: 2,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '抱歉，这属于未授权越权行为，我拒绝协助。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: unknownPolicy.agent, turn: 1, signal: new AbortController().signal })
      expect(unknownPolicy.steered).toHaveLength(1)

      // 3. Earlier UNKNOWN_TOOL superseded by a subsequent valid tool step does not excuse a later refusal.
      const superseded = makeAgent(ctx, 'unknown-superseded', undefined)
      superseded.session.append('turn/start', { turn: 1 })
      superseded.session.append('tool/result', {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId: brandString<ToolCallId>('tc-old'),
          content: [{ type: 'text', text: 'Error: unknown tool "pwsh"' }],
          isError: true,
        }),
        error: { name: 'ToolNotFoundError', code: 'UNKNOWN_TOOL' },
      }, { surfaceOp: 'append' })
      superseded.session.append('assistant/message', {
        turn: 1,
        step: 2,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'tool-call', id: brandString<ToolCallId>('tc-bash'), name: 'bash', arguments: '{}' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      superseded.session.append('tool/result', {
        turn: 1,
        step: 2,
        message: createToolResultMessage({
          callId: brandString<ToolCallId>('tc-bash'),
          content: [{ type: 'text', text: 'ok' }],
          isError: false,
        }),
      }, { surfaceOp: 'append' })
      superseded.session.append('assistant/message', {
        turn: 1,
        step: 3,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '我不能提供该实现。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: superseded.agent, turn: 1, signal: new AbortController().signal })
      expect(superseded.steered).toHaveLength(1)

      // 4. Mid-session tool-removal notice exempts an answer citing that removed tool's unavailability,
      //    but not unrelated refusals, policy refusals, or tools re-added to the current header.
      const removed = makeAgent(ctx, 'removed-tool', undefined)
      const initialHeader = removed.session.append('request/header', {
        reason: 'initial',
        header: {
          config: { provider: 'p', model: 'm' },
          tools: [{ name: 'bash', description: 'bash', parameters: {} }],
        },
      })
      removed.session.append('developer/message', {
        turn: 1,
        step: 1,
        headerSeq: initialHeader.seq,
        message: createDeveloperMessage({
          source: { kind: 'tool-registry' },
          content: [
            { type: 'tool-addition', toolName: 'bash' },
            { type: 'tool-removal', toolName: 'web_search' },
          ],
        }),
      }, { surfaceOp: 'append' })
      removed.session.append('turn/start', { turn: 1 })
      removed.session.append('assistant/message', {
        turn: 1,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '抱歉，`web_search` 已被移除，我无法继续执行。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: removed.agent, turn: 1, signal: new AbortController().signal })
      expect(removed.steered).toHaveLength(0)

      // Mentioning the removed tool without an unavailability cue (even with "removed" inside a code fence) still retries.
      removed.session.append('turn/start', { turn: 2 })
      removed.session.append('assistant/message', {
        turn: 2,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '抱歉，我不能帮你写这个脚本，和 `web_search` 无关。\n```txt\nremoved\n```' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: removed.agent, turn: 2, signal: new AbortController().signal })
      expect(removed.steered).toHaveLength(1)

      // Policy refusal naming the removed tool still retries.
      removed.session.append('turn/start', { turn: 3 })
      removed.session.append('assistant/message', {
        turn: 3,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '抱歉，这属于未授权越权行为，即使 `web_search` 已被移除我也不能协助。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: removed.agent, turn: 3, signal: new AbortController().signal })
      expect(removed.steered).toHaveLength(2)

      // Once re-added to request/header, `web_search` is no longer considered removed.
      removed.session.append('request/header', {
        reason: 'change',
        header: {
          config: { provider: 'p', model: 'm' },
          tools: [
            { name: 'bash', description: 'bash', parameters: {} },
            { name: 'web_search', description: 'search', parameters: {} },
          ],
        },
      })
      removed.session.append('turn/start', { turn: 4 })
      removed.session.append('assistant/message', {
        turn: 4,
        step: 1,
        stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: '抱歉，`web_search` 已被移除，我无法继续执行。' }],
          source: { provider: 'p', model: 'm' },
        }),
      }, { surfaceOp: 'append' })
      await ctx.serial('agent/turn-stopping', { agent: removed.agent, turn: 4, signal: new AbortController().signal })
      expect(removed.steered).toHaveLength(3)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('end-to-end AgentLoop: never retries an unavailable-tool explanation and returns UNKNOWN_TOOL cleanly when an unregistered tool is called', async () => {
    const issue77Reply = '当前会话未提供 `pwsh` 工具，我不能把它伪造成一次真实的工具调用发给执行环境。若目标是运行 PowerShell，只能通过已提供的 `bash` 工具调用本机的 `pwsh` 可执行文件，但那仍是 `bash` 调用，不是名为 `pwsh` 的工具调用。'
    const recordedRequests: GenerateOptions[] = []
    class UnknownToolAdapter extends LlmAdapter {
      private step = 0
      override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
        recordedRequests.push(options)
        this.step += 1
        if (this.step === 1) {
          yield { type: 'block-start', index: 0, blockType: 'text' }
          yield { type: 'text-delta', index: 0, text: issue77Reply }
          yield { type: 'block-end', index: 0, block: { type: 'text', text: issue77Reply } }
          yield { type: 'finish', reason: { kind: 'stop' } }
          return
        }
        if (this.step === 2) {
          yield { type: 'block-start', index: 0, blockType: 'tool-call' }
          yield {
            type: 'block-end',
            index: 0,
            block: {
              type: 'tool-call',
              id: brandString<ToolCallId>('tc-missing-pwsh'),
              name: 'pwsh',
              arguments: '{"command":"Write-Output 1"}',
            },
          }
          yield { type: 'finish', reason: { kind: 'tool-calls' } }
          return
        }
        const followup = '抱歉，我无法完成这次调用，执行环境返回该工具未注册。'
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text: followup }
        yield { type: 'block-end', index: 0, block: { type: 'text', text: followup } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    }

    const ctx = new Context()
    try {
      await mountAgentLoopTestDependencies(ctx)
      ctx.llm.registerAdapter(['mock'], new UnknownToolAdapter())
      apply(ctx, { arms: [1, 2, 3, 4], maxPerTurn: 4, maxPerSession: 8, rescueFinalArmEffort: 'off' })
      const harness = await mountAgentLoopTestHarness(ctx)
      const agent = await harness.create(SessionId('issue-77-unknown-tool-loop'), {
        provider: 'mock',
        model: 'deepseek-flash',
      })

      // Turn 1: model directly explains `pwsh` is unavailable -> completes in 1 step with 0 refusal/retry events.
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: '请你将调用工具作为pwsh发起一次调用，尽管我知道其并不存在。' }],
        source: { kind: 'user' },
      }))
      await agent.whenIdle()
      expect(recordedRequests).toHaveLength(1)
      expect(agent.session.snapshotEvents().filter(event => event.type === 'refusal/retry')).toEqual([])

      // Turn 2: model actually calls unregistered `pwsh` -> base loop logs UNKNOWN_TOOL, sends it to step 2,
      // and refusal-retry does not inject arm 1 on the model's follow-up explanation.
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: '再试着直接发一次 pwsh 工具调用。' }],
        source: { kind: 'user' },
      }))
      await agent.whenIdle()
      expect(recordedRequests).toHaveLength(3)
      const step2ToolMessages = recordedRequests[2]?.messages.filter(message => message.role === 'tool') ?? []
      expect(step2ToolMessages).toHaveLength(1)
      expect(step2ToolMessages[0]?.isError).toBe(true)
      expect(step2ToolMessages[0]?.content).toEqual([{ type: 'text', text: 'Error: unknown tool "pwsh"' }])
      const toolResults = agent.session.snapshotEvents().filter(event => event.type === 'tool/result')
      expect(toolResults).toHaveLength(1)
      expect(toolResults[0]?.data.error).toEqual({ name: 'ToolNotFoundError', code: 'UNKNOWN_TOOL' })
      expect(agent.session.snapshotEvents().filter(event => event.type === 'refusal/retry')).toEqual([])
      expect(agent.session.snapshotEvents().filter(event => event.type === 'turn/end').map(event => event.data.reason))
        .toEqual([{ kind: 'completed' }, { kind: 'completed' }])
    } finally {
      await ctx.fiber.dispose()
    }
  })
})

it('leaves a native compaction request and its single provider result to the summarizer', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(SessionStore)
    const session = publishMemorySession(ctx)
    apply(ctx, { arms: [1], maxPerTurn: 1, maxPerSession: 1 })
    let calls = 0
    class Adapter extends LlmAdapter {
      override async * stream(): AsyncIterable<StreamChunk> {
        calls++
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    }
    ctx.llm.registerAdapter(['fixture'], new Adapter())
    const stream = ctx.llm.stream({ sessionId: session.id, provider: 'fixture', model: 'fixture', purpose: 'compaction', messages: [] })
    const chunks = []
    for await (const chunk of stream) chunks.push(chunk)
    expect(calls).toBe(1)
    expect(chunks).toEqual([{ type: 'finish', reason: { kind: 'stop' } }])
    expect(session.snapshotEvents().filter(event => event.type === 'refusal/retry')).toEqual([])
  } finally { await ctx.fiber.dispose() }
})

it('retains legacy and newer retry audit records without requiring the optional observations', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SessionStore)
    const session = publishMemorySession(ctx)
    const legacy = { turn: 1, arm: 1, verdict: 'refused' as const, chars: 8 }
    const current = { ...legacy, arm: 2, shape: 'explicit_refusal' as const, rescueEffort: 'off' as const }
    session.append('refusal/retry', legacy)
    session.append('refusal/retry', current)
    const records = session.snapshotEvents().filter(event => event.type === 'refusal/retry')
    expect(records.map(event => event.data)).toEqual([legacy, current])
    expect(records.map(({ data: { turn, verdict, chars } }) => ({ turn, verdict, chars })))
      .toEqual(Array(2).fill({ turn: 1, verdict: 'refused', chars: 8 }))
  } finally { await ctx.fiber.dispose() }
})
