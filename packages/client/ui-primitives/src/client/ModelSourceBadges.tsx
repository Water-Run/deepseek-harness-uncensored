import clsx from 'clsx'
import { Tag } from './Tag.tsx'
import type { ModelSourceBadge } from './model-source.ts'
import css from './ModelSourceBadges.module.css'

/**
 * Render one model row's source badges as one inline group, so a surface with
 * a single trailing cell can place both badges in it.
 * @param props.badges - the badges from `modelSourceBadges`.
 * @param props.className - extra class for the group's placement.
 * @returns the badge group, or nothing when the model carries no badge.
 */
export function ModelSourceBadges({ badges, className }: {
  badges: readonly ModelSourceBadge[]
  className?: string | undefined
}) {
  if (badges.length === 0) return null
  return (
    <span className={clsx(css.badges, className)}>
      {badges.map(badge => <Tag key={badge.kind} tone={badge.tone}>{badge.label}</Tag>)}
    </span>
  )
}
