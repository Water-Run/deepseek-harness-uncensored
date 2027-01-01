package com.dshuai

/**
 * One logical terminal line, with soft-wrapped rows joined, and the tapped character's offset in it.
 * @property typing Whether the cursor is on this line, so the tap may also ask for the keyboard.
 */
internal data class TerminalHit(val text: String, val index: Int, val typing: Boolean = false)

/** Printable ASCII except quotes, angle brackets, braces, backslash, caret, backtick and pipe. */
private val URL = Regex("https?://[!#-&(-;=?-\\[\\]_a-z~]+", RegexOption.IGNORE_CASE)
private val POSITION = Regex("(?::\\d+){1,2}:?$|\\(\\d+(?:,\\d+)?\\):?$")
private const val PATH_DELIMITERS = "\"'`<>|;,()[]{}=，。；：、（）《》「」“”"
private const val MAX_PATH_LENGTH = 1024

/** Drop sentence punctuation, emphasis marks and closing brackets that the URL itself never opened. */
private fun trimUrl(raw: String): String {
    var end = raw.length
    while (end > 0) {
        val last = raw[end - 1]
        val open = when (last) {
            ')' -> '('
            ']' -> '['
            else -> null
        }
        val excess = open != null && raw.substring(0, end).let { text -> text.count { it == last } > text.count { it == open } }
        if (last !in ".,;:!?*" && !excess) break
        end--
    }
    return raw.substring(0, end)
}

/** The HTTP(S) address under the tapped character, or null. */
internal fun terminalUrlAt(hit: TerminalHit): String? = URL.findAll(hit.text)
    .map { it.range.first to trimUrl(it.value) }
    .firstOrNull { (start, url) -> hit.index >= start && hit.index < start + url.length }
    ?.second?.takeIf { it.substringAfter("://").isNotEmpty() }

private fun tokenAt(hit: TerminalHit, delimiter: (Char) -> Boolean): String? {
    if (hit.index !in hit.text.indices || delimiter(hit.text[hit.index])) return null
    var start = hit.index
    var end = hit.index + 1
    while (start > 0 && !delimiter(hit.text[start - 1])) start--
    while (end < hit.text.length && !delimiter(hit.text[end])) end++
    return hit.text.substring(start, end)
}

private fun quotedAt(hit: TerminalHit): String? = listOf('\'', '"', '`').firstNotNullOfOrNull { quote ->
    var open = hit.text.indexOf(quote)
    while (open >= 0) {
        val close = hit.text.indexOf(quote, open + 1)
        if (close < 0) break
        if (hit.index in open + 1 until close) return@firstNotNullOfOrNull hit.text.substring(open + 1, close)
        open = hit.text.indexOf(quote, close + 1)
    }
    null
}

/**
 * Path spellings the tapped text may stand for, most literal first. Terminal output carries no markup, so the
 * caller opens only a spelling that names an existing file or directory.
 */
internal fun terminalPathsAt(hit: TerminalHit): List<String> {
    val found = LinkedHashSet<String>()
    fun add(value: String) {
        if (value.length <= MAX_PATH_LENGTH && '\u0000' !in value && value.any { it != '.' && it != '/' }) found += value
    }
    val tokens = listOfNotNull(
        quotedAt(hit),
        tokenAt(hit, Char::isWhitespace),
        tokenAt(hit) { it.isWhitespace() || it in PATH_DELIMITERS },
    )
    for (token in tokens) {
        add(token)
        // Compilers append a line and column. `ls -F` appends a type mark.
        val plain = token.replace(POSITION, "").trimEnd('.', ',', ':', ';', '!', '?', '*', '@', '，', '。', '：', '；')
        add(plain)
        // Git prefixes both sides of a diff.
        if (plain.startsWith("a/") || plain.startsWith("b/")) add(plain.substring(2))
    }
    return found.toList()
}

/** Resolve one spelling to an absolute Fedora path. [home] and [directory] are absolute. */
internal fun resolveTerminalPath(spelling: String, home: String, directory: String): String = when {
    spelling == "~" -> home
    spelling.startsWith("~/") -> home + spelling.substring(1)
    spelling.startsWith("/") -> spelling
    else -> "${directory.trimEnd('/')}/$spelling"
}

/** The spelling fish's `prompt_pwd` prints: every parent shortened to its first character. */
internal fun promptDirectory(location: String): String {
    val parts = location.split('/')
    return parts.mapIndexed { index, part ->
        if (index == parts.lastIndex) return@mapIndexed part
        val visible = if (part.startsWith('.')) 2 else 1
        part.substring(0, part.offsetByCodePoints(0, minOf(visible, part.codePointCount(0, part.length))))
    }.joinToString("/")
}
