/** Workspace navigation configuration shared by the Host and Client faces; types only. */
import type { Volatile } from '@deepseek-ai/cordis'

/** Live Workspace navigation preferences; the browser receives every field through its synced Config. */
export interface WorkspaceNavigationConfig {
  /** Initial pause in milliseconds before repeating an incomplete search; later pauses double up to `searchRetryMaxMs`. */
  searchRetryMs: Volatile<number>
  /** Longest pause in milliseconds between repeated searches while the Host reports an incomplete result. */
  searchRetryMaxMs: Volatile<number>
}
