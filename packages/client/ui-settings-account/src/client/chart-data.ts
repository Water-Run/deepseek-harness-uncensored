/** Shared indexed reads for chart samples, sorted charges and virtual rows. */

/**
 * Read a dense chart or list item at a caller-computed index, throwing on out-of-bounds access.
 * @param items - Dense data in the order used for the chart or list.
 * @param index - Zero-based position calculated by the caller.
 * @returns The item at that position.
 * @throws RangeError when the calculation points outside the data.
 */
export function atIndex<T>(items: readonly T[], index: number): T {
  const value = items[index]
  if (value === undefined) throw new RangeError(`Chart data index ${index} is out of range`)
  return value
}
