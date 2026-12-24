/** Vendored PayloadsAllTheThings knowledge text: lazy index, ranked search, and single-article reads. @module */
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** Vendored roots, named by the first segment of every article path. */
export const KNOWLEDGE_ROOTS = ['topics', 'methodology', 'guides'] as const

/** Characters of article text one search hit previews. */
export const SNIPPET_CHARS = 300

/** One indexed Markdown article. */
export interface Article {
  /** Root-relative POSIX path, for example `topics/SQL Injection/README.md`. */
  readonly path: string
  /** First level-one Markdown heading, or the file stem when the file has none. */
  readonly title: string
  /** Whole file text. */
  readonly text: string
  /** Lowercased file name. */
  readonly name: string
  /** Lowercased title. */
  readonly lowerTitle: string
  /** Lowercased full path for topic directory matching. */
  readonly lowerPath: string
  /** Lowercased text. */
  readonly haystack: string
}

/** One ranked search hit. */
export interface Hit {
  readonly path: string
  readonly title: string
  readonly score: number
  readonly snippet: string
}

/**
 * List regular Markdown files under an ordinary directory. A linked entry is a corpus configuration error.
 * @param directory - absolute directory to walk.
 * @returns the Markdown paths, sorted, relative to `directory`.
 */
export function listMarkdown(directory: string): string[] {
  if (!lstatSync(directory).isDirectory()) throw new Error(`PayloadsAllTheThings: expected a directory without a link at ${directory}`)
  const found: string[] = []
  const entries = readdirSync(directory, { withFileTypes: true }).sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    if (entry.isSymbolicLink()) throw new Error(`PayloadsAllTheThings: linked corpus entry at ${join(directory, entry.name)}`)
    if (entry.isDirectory()) {
      found.push(...listMarkdown(join(directory, entry.name)).map(path => `${entry.name}/${path}`))
      continue
    }
    if (entry.name.endsWith('.md')) {
      if (!entry.isFile()) throw new Error(`PayloadsAllTheThings: expected a regular article at ${join(directory, entry.name)}`)
      found.push(entry.name)
    }
  }
  return found.sort((left, right) => left.localeCompare(right))
}

function titleOf(text: string, relative: string): string {
  for (const line of text.split('\n', 20)) {
    if (line.startsWith('# ')) return line.slice(2).trim()
  }
  return relative.slice(relative.lastIndexOf('/') + 1).replace(/\.md$/u, '')
}

/**
 * Read every vendored article into one in-memory index.
 * @param assetRoot - absolute directory holding the vendored roots.
 * @returns one article per vendored Markdown file, in root and path order.
 */
export function loadArticles(assetRoot: string): Article[] {
  if (!lstatSync(assetRoot).isDirectory()) throw new Error(`PayloadsAllTheThings: expected a directory without a link at ${assetRoot}`)
  const articles: Article[] = []
  for (const root of KNOWLEDGE_ROOTS) {
    const directory = join(assetRoot, root)
    for (const relative of listMarkdown(directory)) {
      const text = readFileSync(join(directory, relative), 'utf8')
      const title = titleOf(text, relative)
      const path = `${root}/${relative}`
      articles.push({
        path,
        title,
        text,
        name: relative.slice(relative.lastIndexOf('/') + 1).toLowerCase(),
        lowerTitle: title.toLowerCase(),
        lowerPath: path.toLowerCase(),
        haystack: text.toLowerCase(),
      })
    }
  }
  return articles
}

/**
 * Count the non-overlapping occurrences of one lowercased term.
 * @param haystack - lowercased text to scan.
 * @param term - lowercased term to count.
 * @returns how many non-overlapping times `term` occurs in `haystack`.
 */
export function countOccurrences(haystack: string, term: string): number {
  let count = 0
  for (let at = haystack.indexOf(term); at >= 0; at = haystack.indexOf(term, at + term.length)) count += 1
  return count
}

/**
 * Rank the articles that contain every term: path/file-name and title matches outrank body matches,
 * ties break by path, and `scope` keeps only one root or one directory inside it.
 * @param articles - the indexed corpus.
 * @param terms - lowercased search terms; an article must match all of them.
 * @param scope - optional root or directory prefix, without a trailing slash.
 * @returns the matching hits, best first.
 */
export function rankArticles(articles: readonly Article[], terms: readonly string[], scope?: string): Hit[] {
  const hits: Hit[] = []
  for (const article of articles) {
    if (scope !== undefined && article.path !== scope && !article.path.startsWith(`${scope}/`)) continue
    let score = 0
    let matched = true
    for (const term of terms) {
      const inPath = article.lowerPath.includes(term)
      const inName = article.name.includes(term)
      const inTitle = article.lowerTitle.includes(term)
      const inText = countOccurrences(article.haystack, term)
      if (!inPath && !inName && !inTitle && inText === 0) {
        matched = false
        break
      }
      score += (inPath ? 6 : 0) + (inName ? 10 : 0) + (inTitle ? 8 : 0) + inText
    }
    if (!matched) continue
    hits.push({
      path: article.path,
      title: article.title,
      score,
      snippet: article.text.slice(0, SNIPPET_CHARS).replace(/\s+/gu, ' ').trim(),
    })
  }
  hits.sort((left, right) => right.score - left.score || left.path.localeCompare(right.path))
  return hits
}

/**
 * Normalize one root or directory prefix.
 * @param raw - caller-supplied scope.
 * @returns the normalized prefix, or undefined when it is absolute or escapes the vendored roots.
 */
export function normalizeScope(raw: string): string | undefined {
  const value = raw.trim().replaceAll('\\', '/').replace(/\/+$/u, '')
  if (value === '' || value.startsWith('/') || /^[A-Za-z]:/u.test(value)) return undefined
  if (value.split('/').some(segment => segment === '' || segment === '.' || segment === '..')) return undefined
  return value
}

/**
 * Normalize one article path.
 * @param raw - caller-supplied path.
 * @returns the normalized path, or undefined when it is not a vendored Markdown path.
 */
export function normalizeArticlePath(raw: string): string | undefined {
  const value = normalizeScope(raw)
  if (value === undefined || !value.endsWith('.md')) return undefined
  return value
}

/**
 * Find one indexed article by its exact path.
 * @param articles - the indexed corpus.
 * @param path - normalized root-relative path.
 * @returns the matching article, or undefined when the corpus has none.
 */
export function resolveArticle(articles: readonly Article[], path: string): Article | undefined {
  return articles.find(article => article.path === path)
}

/**
 * List the indexed paths whose path or file name contains the requested fragment.
 * @param articles - the indexed corpus.
 * @param path - the path a read failed to resolve.
 * @param limit - maximum suggestions returned.
 * @returns the closest paths in stable order.
 */
export function suggestArticles(articles: readonly Article[], path: string, limit: number): string[] {
  const stem = path.toLowerCase().slice(path.lastIndexOf('/') + 1)
  return articles
    .filter(article => article.lowerPath.includes(stem))
    .map(article => article.path)
    .sort((left, right) => left.localeCompare(right))
    .slice(0, limit)
}
