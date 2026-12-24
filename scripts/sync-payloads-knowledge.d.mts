/**
 * Verify all packaged PayloadsAllTheThings knowledge assets against the trusted checkout and product identity.
 * @param directory - Source or materialized PayloadsAllTheThings package directory.
 * @param repository - Checkout supplying the expected lock and product metadata.
 * @returns Verified upstream commit, total upstream file count including the license, and per-root document counts.
 */
export function verifyPayloadsKnowledgeAssets(directory: string, repository?: string): {
  commit: string
  files: number
  counts: { topicsArticles: number; methodologyNotes: number; guideDocuments: number }
}
