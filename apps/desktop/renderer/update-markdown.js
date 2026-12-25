/** Release notes arrive as untrusted text: build nodes from them and never parse markup. */
(function (global) {
  const INLINE = /(`+)([^\n]*?)\1|\*\*([^\n]+?)\*\*|__([^\n]+?)__|\*([^*\n]+?)\*|_([^_\n]+?)_|\[([^\]\n]*)\]\(([^)\s]+)\)|\\([\\`*_{}[\]()#+-.!>])/g
  const FENCE = /^\s*(`{3,}|~{3,})\s*\S*\s*$/
  const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/
  const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/
  const QUOTE = /^\s*>\s?(.*)$/
  const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/

  function element(tag, text) {
    const node = global.document.createElement(tag)
    if (text !== undefined) node.textContent = text
    return node
  }

  function wrapped(tag, text) {
    const node = element(tag)
    inline(node, text)
    return node
  }

  /** One line of inline runs; the caller owns soft breaks. */
  function runs(parent, text) {
    let index = 0
    for (const match of text.matchAll(INLINE)) {
      if (match.index > index) parent.append(text.slice(index, match.index))
      const [, fence, code, strong, strongUnderscore, emphasis, emphasisUnderscore, label, url, escaped] = match
      if (fence !== undefined) parent.append(element('code', code))
      else if (strong !== undefined) parent.append(wrapped('strong', strong))
      else if (strongUnderscore !== undefined) parent.append(wrapped('strong', strongUnderscore))
      else if (emphasis !== undefined) parent.append(wrapped('em', emphasis))
      else if (emphasisUnderscore !== undefined) parent.append(wrapped('em', emphasisUnderscore))
      else if (url !== undefined) {
        // Links stay inert: the shell owns every external navigation.
        const link = element('span', label === '' ? url : label)
        link.className = 'md-link'
        parent.append(link)
        if (label !== '') {
          const target = element('span', ' ' + url)
          target.className = 'md-url'
          parent.append(target)
        }
      } else parent.append(escaped)
      index = match.index + match[0].length
    }
    if (index < text.length) parent.append(text.slice(index))
  }

  function inline(parent, text) {
    const lines = text.split('\n')
    for (const [position, line] of lines.entries()) {
      if (position > 0) parent.append(element('br'))
      runs(parent, line)
    }
  }

  function blockStart(line) {
    return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line)
  }

  function readList(container, lines, start) {
    const stack = []
    let root = null
    let index = start
    while (index < lines.length) {
      const match = ITEM.exec(lines[index])
      if (match === null) break
      const indent = match[1].replace(/\t/g, '  ').length
      const ordered = /^\d/u.test(match[2])
      while (stack.length > 0 && stack[stack.length - 1].indent > indent) stack.pop()
      const top = stack[stack.length - 1]
      const item = element('li')
      inline(item, match[3])
      if (top === undefined) {
        if (root !== null) break
        const list = element(ordered ? 'ol' : 'ul')
        list.append(item)
        root = list
        stack.push({ indent, list })
      } else if (indent > top.indent) {
        const list = element(ordered ? 'ol' : 'ul')
        list.append(item)
        top.list.lastElementChild.append(list)
        stack.push({ indent, list })
      } else top.list.append(item)
      index++
    }
    container.append(root)
    return index
  }

  function isOmittedTitle(text, omit) {
    if (omit === undefined) return false
    const normalized = text.trim().toLowerCase()
    const target = omit.trim().toLowerCase()
    return normalized === target || normalized === 'v' + target || normalized === 'dshu ' + target || normalized === 'dshu v' + target
  }

  /** @param container - Element replaced with rendered blocks. @param source - Untrusted Markdown. @param omit - Leading heading text already shown elsewhere. */
  function blocks(container, source, omit) {
    const lines = source.replace(/\r\n?/g, '\n').split('\n')
    let emitted = false
    let index = 0
    while (index < lines.length) {
      const line = lines[index]
      if (line.trim() === '') { index++; continue }
      const fence = FENCE.exec(line)
      if (fence !== null) {
        const marker = fence[1][0]
        const closing = new RegExp('^\\s*' + marker + '{' + String(fence[1].length) + ',}\\s*$')
        const body = []
        index++
        while (index < lines.length && !closing.test(lines[index])) body.push(lines[index++])
        index++
        const pre = element('pre')
        pre.append(element('code', body.join('\n')))
        container.append(pre)
        emitted = true
        continue
      }
      const heading = HEADING.exec(line)
      if (heading !== null) {
        const node = element('h' + heading[1].length)
        inline(node, heading[2])
        index++
        if (!emitted && isOmittedTitle(node.textContent, omit)) continue
        container.append(node)
        emitted = true
        continue
      }
      if (RULE.test(line)) { container.append(element('hr')); index++; emitted = true; continue }
      if (QUOTE.test(line)) {
        const quote = element('blockquote')
        const text = []
        while (index < lines.length && QUOTE.test(lines[index])) text.push(QUOTE.exec(lines[index++])[1])
        inline(quote, text.join('\n'))
        container.append(quote)
        emitted = true
        continue
      }
      if (ITEM.test(line)) { index = readList(container, lines, index); emitted = true; continue }
      const paragraph = element('p')
      const text = []
      while (index < lines.length && lines[index].trim() !== '' && !blockStart(lines[index])) text.push(lines[index++])
      inline(paragraph, text.join('\n'))
      if (!emitted && text.length === 1 && isOmittedTitle(paragraph.textContent, omit)) continue
      container.append(paragraph)
      emitted = true
    }
  }

  function render(container, source, omit) {
    container.replaceChildren()
    if (typeof source === 'string' && source !== '') blocks(container, source, omit)
  }

  global.dshuMarkdown = { render }
})(globalThis)
