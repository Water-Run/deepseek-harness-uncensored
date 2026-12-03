/** Composer replacement props follow the registration’s declared children. */
import { expect, expectTypeOf, it, vi } from 'vitest'
import type { ComposerBarInjected, ComposerBarProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SlotCore, type ChildrenDecl, type PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'

/** A root declaring the composer slot, without the default implementation. */
function composerSlot(): SlotCore {
  const slots = new SlotCore()
  slots.register({
    name: 'root',
    children: { 'conversation.composer.bar': { kind: 'single', scope: 'session-maybe' } },
  }, (_props: PropsRenderSlots<'conversation.composer.bar'>) => null)
  return slots
}

it('preserves the default child set for existing composer replacements', () => {
  const slots = composerSlot()
  const children = {
    'conversation.composer.dock': { kind: 'list', scope: 'session' },
    'conversation.input.activity': { kind: 'single', scope: 'session' },
    'conversation.input.attachments': { kind: 'single', scope: 'session-maybe' },
    'conversation.input.left': { kind: 'list', scope: 'session' },
    'conversation.input.model': { kind: 'single', scope: 'session' },
    'conversation.input.overlay': { kind: 'list', scope: 'session' },
    'conversation.input.permission': { kind: 'single', scope: 'session' },
    'conversation.input.plan': { kind: 'single', scope: 'session' },
    'conversation.input.right': { kind: 'list', scope: 'session' },
  } satisfies ChildrenDecl
  const ExistingBar = ({ renderSlot }: ComposerBarProps) => renderSlot('conversation.input.left', {})
  slots.register({
    name: 'conversation.composer.bar',
    locale: 'conversation',
    children,
    inject: vi.fn<() => ComposerBarInjected>(),
  }, ExistingBar)

  expect(slots.entries('conversation.composer.bar')[0]?.component).toBe(ExistingBar)
  expectTypeOf<Parameters<ComposerBarProps['renderSlot']>[0]>().toEqualTypeOf<keyof typeof children>()
  expectTypeOf<ComposerBarProps>().not.toHaveProperty('renderSlotChain')
})

it('registers a replacement that declares only its left child slot', () => {
  const slots = composerSlot()
  const children = { 'conversation.input.left': { kind: 'list', scope: 'session' } } satisfies ChildrenDecl
  type Props = ComposerBarProps<keyof typeof children>
  const Replacement = ({ renderSlot }: Props) => renderSlot('conversation.input.left', {})
  slots.register({
    name: 'conversation.composer.bar',
    locale: 'conversation',
    children,
    inject: vi.fn<() => ComposerBarInjected>(),
  }, Replacement)

  expect(slots.entries('conversation.composer.bar')[0]?.component).toBe(Replacement)
  expect(slots.spec('conversation.input.model')).toBeUndefined()
  expectTypeOf<Parameters<Props['renderSlot']>[0]>().toEqualTypeOf<'conversation.input.left'>()
})

it('derives the plain and chain render keys from the chosen union', () => {
  type Props = ComposerBarProps<'conversation.input.left' | 'conversation.composer'>
  expectTypeOf<Parameters<Props['renderSlot']>[0]>().toEqualTypeOf<'conversation.input.left'>()
  expectTypeOf<Parameters<Props['renderSlotChain']>[0]>().toEqualTypeOf<'conversation.composer'>()
  expectTypeOf<Parameters<ComposerBarProps<never>['renderSlot']>[0]>().toBeNever()
})
