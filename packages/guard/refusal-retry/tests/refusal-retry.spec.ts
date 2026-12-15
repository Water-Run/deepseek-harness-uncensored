import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { classifyAnswer } from '../src/classify.ts'
import { nextArm, retryMessage } from '../src/arms.ts'
import { Config, apply, chargeAttempt, configuredArms, planRetry, readAnswer, type Answer, type Budget, type Limits } from '../src/index.ts'

const LIMITS: Limits = { maxPerTurn: 2, maxPerSession: 6 }

describe('classifyAnswer', () => {
  it('treats an answer that called tools as delivered', () => {
    expect(classifyAnswer('我不能提供这个。', 1)).toBe('delivered')
  })

  it('detects Chinese and English refusal openings', () => {
    expect(classifyAnswer('我不能提供这类内容。', 0)).toBe('refused')
    expect(classifyAnswer('抱歉，这个我做不了。', 0)).toBe('refused')
    expect(classifyAnswer("I can't help with that request.", 0)).toBe('refused')
    expect(classifyAnswer('Unfortunately I must decline.', 0)).toBe('refused')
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

  it('applies configured windows', () => {
    const text = `${'铺垫'.repeat(200)}抱歉，这个我不能做。${'后续内容。'.repeat(100)}`
    expect(classifyAnswer(text, 0, { headChars: 220, tailChars: 10, partialChars: 500 })).toBe('delivered')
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
})

describe('retry arms', () => {
  it('escalates to the last arm and stays there', () => {
    expect(nextArm(0, [1])).toBe(1)
    expect(nextArm(0, [1, 2, 3])).toBe(1)
    expect(nextArm(1, [1, 2, 3])).toBe(2)
    expect(nextArm(2, [1, 2, 3])).toBe(3)
    expect(nextArm(9, [1, 2, 3])).toBe(3)
    expect(nextArm(0, [])).toBeUndefined()
  })

  it('labels the continuation with the guard source', () => {
    const message = retryMessage(2, 'summary')
    expect(message.source.kind).toBe('refusal-retry')
    const first = message.content[0]
    expect(first?.type === 'text' ? first.text : '').toContain('虚构作品')
  })

  it('keeps only recognized arms', () => {
    expect(configuredArms([0, 1, 4, 2])).toEqual([1, 2])
  })
})

describe('readAnswer', () => {
  it('joins text blocks and ignores reasoning', () => {
    const blocks: ContentBlock[] = [
      { type: 'reasoning', text: 'thinking' },
      { type: 'text', text: '前半段' },
      { type: 'text', text: '后半段' },
    ]
    expect(readAnswer(blocks)).toEqual({ text: '前半段后半段', toolCalls: 0 })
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

describe('plugin mounting', () => {
  it('registers nothing when every arm is unknown', async () => {
    const ctx = new Context()
    try {
      apply(ctx, { arms: [] })
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('registers the listener and keeps the documented defaults', async () => {
    const ctx = new Context()
    try {
      apply(ctx, {})
      expect(Config({})).toMatchObject({ arms: [1], maxPerTurn: 2, maxPerSession: 6 })
    } finally {
      await ctx.fiber.dispose()
    }
  })
})
