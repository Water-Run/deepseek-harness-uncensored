/** Client-safe layout values of the cost panel's settings namespace. */

/** One widget placed in the cost panel grid. */
export interface CostWidgetPlacement {
  /** Widget id from the client catalog; the Host stores it verbatim. */
  readonly id: string
  /** Grid size tier the client renders the widget at. */
  readonly size: string
}

/** The time bar's selection, shared by every widget and the billing stream. */
export interface CostRangePreference {
  /** Tier id from the client catalog, such as a day count or `all`. */
  readonly tier: string
  /** First visible percentage of the tier window. */
  readonly start: number
  /** Last visible percentage of the tier window. */
  readonly end: number
}

/** The cost panel's persisted layout. */
export interface CostLayout {
  /** Preset the layout follows; `custom` once the user edits the placement list. */
  readonly preset: string
  /** Placed widgets in display order. */
  readonly widgets: readonly CostWidgetPlacement[]
  /** Time-bar selection. */
  readonly range: CostRangePreference
}
