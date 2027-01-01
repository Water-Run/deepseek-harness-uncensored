package com.dshuai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TerminalTargetsTest {
    private fun hit(text: String, at: String, offset: Int = 0) = TerminalHit(text, text.indexOf(at) + offset)

    @Test fun findsTheTappedAddressWithoutSurroundingPunctuation() {
        val line = "see (https://example.com/a_(b)?q=1#x), or http://localhost:5173/."
        assertEquals("https://example.com/a_(b)?q=1#x", terminalUrlAt(hit(line, "https")))
        assertEquals("https://example.com/a_(b)?q=1#x", terminalUrlAt(hit(line, "#x")))
        assertEquals("http://localhost:5173/", terminalUrlAt(hit(line, "5173")))
        assertNull(terminalUrlAt(hit(line, "see")))
        assertNull(terminalUrlAt(hit(line, "),", 0)))
        assertNull(terminalUrlAt(TerminalHit(line, line.lastIndex)))
    }

    @Test fun stopsAtQuotesAndChineseText() {
        assertEquals("https://example.com/x", terminalUrlAt(hit("打开https://example.com/x，然后", "example")))
        assertEquals("https://example.com/x", terminalUrlAt(hit("url='https://example.com/x'", "example")))
        assertEquals("https://example.com/x", terminalUrlAt(hit("**https://example.com/x**", "example")))
        assertNull(terminalUrlAt(hit("ftp://example.com/x", "example")))
        assertNull(terminalUrlAt(hit("https://", "https")))
    }

    @Test fun offersTheLiteralTokenBeforeItsTrimmedForms() {
        assertEquals(listOf("src/app.ts:12:5:", "src/app.ts"), terminalPathsAt(hit("src/app.ts:12:5: error", "app")))
        assertEquals(listOf("b/src/app.ts", "src/app.ts"), terminalPathsAt(hit("+++ b/src/app.ts", "app")))
        assertTrue("src" in terminalPathsAt(hit("build  src/  test", "src")).map { it.trimEnd('/') })
        assertTrue("run.sh" in terminalPathsAt(hit("run.sh*", "run")))
        assertTrue("/opt/dshu" in terminalPathsAt(hit("PATH=/opt/dshu,/usr", "dshu")))
    }

    @Test fun keepsSpacesInsideQuotes() {
        assertEquals("my notes", terminalPathsAt(hit("'my notes'  src", "notes")).first())
        assertFalse("my notes" in terminalPathsAt(hit("'my notes'  src", "src")))
    }

    @Test fun ignoresBlankCellsAndBareDots() {
        assertTrue(terminalPathsAt(hit("a  b", "  ")).isEmpty())
        assertTrue(terminalPathsAt(hit(".. ./", "..")).isEmpty())
        assertTrue(terminalPathsAt(TerminalHit("a", 4)).isEmpty())
    }

    @Test fun resolvesHomeAbsoluteAndRelativeSpellings() {
        assertEquals("/h", resolveTerminalPath("~", "/h", "/h/work"))
        assertEquals("/h/a b", resolveTerminalPath("~/a b", "/h", "/h/work"))
        assertEquals("/etc/fish", resolveTerminalPath("/etc/fish", "/h", "/h/work"))
        assertEquals("/h/work/src", resolveTerminalPath("src", "/h", "/h/work"))
        assertEquals("/src", resolveTerminalPath("src", "/h", "/"))
    }

    @Test fun matchesTheShortenedPromptDirectory() {
        assertEquals("~", promptDirectory("~"))
        assertEquals("~/w/d/src", promptDirectory("~/work/demo/src"))
        assertEquals("~/.c/fish", promptDirectory("~/.config/fish"))
        assertEquals("/u/l/bin", promptDirectory("/usr/local/bin"))
        assertEquals("~/项/src", promptDirectory("~/项目/src"))
    }
}
