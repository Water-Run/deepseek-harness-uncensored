/**
 * Verify all packaged knowledge assets against the trusted checkout and the product identity.
 * @param directory - Source or materialized Seep package directory.
 * @param repository - Checkout supplying the expected lock and product metadata.
 * @returns Verified upstream commit and file count, including licenses.
 */
export function verifySeepKnowledgeAssets(directory: string, repository?: string): { commit: string; files: number }
