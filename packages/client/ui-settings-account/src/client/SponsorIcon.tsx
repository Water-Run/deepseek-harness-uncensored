/** Restrained outline heart glyph on the shared 16px menu grid for the Sponsor entry. */
import type { IconProps } from '@deepseek-ai/dsh-client-ui-primitives/client'

/**
 * Render the monochrome Sponsor menu glyph inheriting the menu foreground color.
 * @param props - Shared icon size and optional CSS class.
 * @returns Decorative outline heart SVG.
 */
export function SponsorIcon({ size = 16, className }: IconProps) {
  return <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
    <path
      d="M8 13.3C4.8 11 2.25 8.75 2.25 5.85A3.1 3.1 0 0 1 8 4.25a3.1 3.1 0 0 1 5.75 1.6C13.75 8.75 11.2 11 8 13.3Z"
      stroke="currentColor"
      strokeWidth="1.3"
      vectorEffect="non-scaling-stroke"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
}
