/**
 * The menu search field's layout as CSS text. CSS Modules resolve to class-name
 * maps in the component suites, so a stylesheet that reaches into the field
 * keeps every DOM assertion passing while the input collapses on screen: the
 * menu used to carry `.search > span { width: 100% }`, which matched the
 * leading magnifier's `<span>` with `(0,1,1)` specificity and outranked
 * `.leading`'s `(0,1,0)`, so the icon took the whole row and the input — the
 * flex remainder — measured zero width.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const fieldCss = readFileSync(fileURLToPath(new URL('../src/client/SearchField.module.css', import.meta.url)), 'utf8')
const menuCss = readFileSync(fileURLToPath(new URL('../src/client/Menu.module.css', import.meta.url)), 'utf8')

/** Declarations of the `.`-prefixed rule for one class, in source order. */
function declarations(css: string, className: string): string {
  const rule = new RegExp(`\\.${className}\\s*\\{([^}]*)\\}`).exec(css)
  if (rule === null) throw new Error(`stylesheet has no .${className} rule`)
  return rule[1] ?? ''
}

/** Every selector in a stylesheet, with comments and at-rule preludes skipped. */
function selectors(css: string): string[] {
  return [...css.replaceAll(/\/\*[\s\S]*?\*\//gu, '').matchAll(/([^{}]+)\{/gu)]
    .map(match => (match[1] ?? '').trim())
    .filter(prelude => prelude.length > 0 && !prelude.startsWith('@'))
    .flatMap(prelude => prelude.split(','))
    .map(selector => selector.trim())
}

describe('menu search field', () => {
  it('owns its own box: the hosting menu styles no descendant of the field', () => {
    // Any selector starting at the field root and descending would outrank the
    // field's own class selectors; the field root is where host styling stops.
    expect(selectors(menuCss).filter(selector => /\.search\b/u.test(selector))).toEqual([])
  })

  it('keeps the magnifier at its icon width so the input keeps the rest of the row', () => {
    expect(declarations(fieldCss, 'field')).toMatch(/width:\s*100%;/u)
    expect(declarations(fieldCss, 'leading')).toMatch(/width:\s*14px;/u)
    const input = declarations(fieldCss, 'input')
    expect(input).toMatch(/flex:\s*1;/u)
    expect(input).toMatch(/width:\s*0;/u)
    expect(input).toMatch(/min-width:\s*0;/u)
  })

  it('let the rows region shrink so the viewport scrolls under the pinned footer', () => {
    // The search field and footer are fixed-size items; the rows wrapper is the
    // one that gives way, which needs both a flex basis and a zero floor.
    const rows = declarations(menuCss, 'searchRows')
    expect(rows).toMatch(/flex:\s*1 1 auto;/u)
    expect(rows).toMatch(/min-height:\s*0;/u)
    expect(menuCss).toMatch(/\.scrollable \.viewport \{[^}]*overflow-y: auto/u)
  })
})
