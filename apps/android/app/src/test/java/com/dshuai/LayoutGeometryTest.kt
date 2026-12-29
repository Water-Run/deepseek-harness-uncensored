package com.dshuai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LayoutGeometryTest {
    @Test fun portraitHeaderKeepsTabsCenteredAndAdaptsUltraNarrowScreens() {
        val standard = headerLayoutSpec(
            availableWidthDp = 393,
            pageCount = 3,
            wide = false,
            compactLandscape = false,
            miniRail = false,
        )
        assertEquals(48, standard.railHeightDp)
        assertEquals(297, standard.tabWidthDp)
        assertEquals(44, standard.tabHeightDp)
        assertEquals(15.5f, standard.tabTextSizeSp, 0.01f)
        assertEquals(1f, standard.leftSpacerWeight, 0.01f)
        assertEquals(1f, standard.rightSpacerWeight, 0.01f)
        assertFalse(standard.showSideSplitButton)

        val compactPhone = headerLayoutSpec(
            availableWidthDp = 350,
            pageCount = 3,
            wide = false,
            compactLandscape = false,
            miniRail = false,
        )
        assertEquals(254, compactPhone.tabWidthDp)
        assertEquals(15f, compactPhone.tabTextSizeSp, 0.01f)

        val ultraNarrow = headerLayoutSpec(
            availableWidthDp = 290,
            pageCount = 3,
            wide = false,
            compactLandscape = false,
            miniRail = false,
        )
        assertEquals(202, ultraNarrow.tabWidthDp)
        assertEquals(1f, ultraNarrow.leftSpacerWeight, 0.01f)
        assertEquals(1f, ultraNarrow.rightSpacerWeight, 0.01f)
        assertEquals(40, ultraNarrow.actionButtonWidthDp)
        assertEquals(14.5f, ultraNarrow.tabTextSizeSp, 0.01f)

        val largeFont = headerLayoutSpec(
            availableWidthDp = 393,
            pageCount = 3,
            wide = false,
            compactLandscape = false,
            miniRail = false,
            fontScale = 1.3f,
        )
        assertEquals(14.5f, largeFont.tabTextSizeSp, 0.01f)
    }

    @Test fun landscapeMiniRailAndTabletHeadersMatchOrientationBudgets() {
        val phoneLandscape = headerLayoutSpec(
            availableWidthDp = 828,
            pageCount = 3,
            wide = false,
            compactLandscape = true,
            miniRail = false,
        )
        assertEquals(42, phoneLandscape.railHeightDp)
        assertEquals(312, phoneLandscape.tabWidthDp)
        assertEquals(40, phoneLandscape.tabHeightDp)
        assertEquals(15f, phoneLandscape.tabTextSizeSp, 0.01f)
        assertFalse(phoneLandscape.showSideSplitButton)

        val mini = headerLayoutSpec(
            availableWidthDp = 828,
            pageCount = 3,
            wide = false,
            compactLandscape = true,
            miniRail = true,
            fontScale = 1.2f,
        )
        assertEquals(132, mini.miniRailWidthDp)
        assertEquals(132, mini.tabWidthDp)
        assertEquals(42, mini.tabHeightDp)
        assertEquals(13f, mini.tabTextSizeSp, 0.01f)

        val singlePageMini = headerLayoutSpec(
            availableWidthDp = 828,
            pageCount = 1,
            wide = false,
            compactLandscape = true,
            miniRail = true,
        )
        assertEquals(52, singlePageMini.miniRailWidthDp)

        val tablet = headerLayoutSpec(
            availableWidthDp = 1024,
            pageCount = 3,
            wide = true,
            compactLandscape = false,
            miniRail = false,
        )
        assertEquals(48, tablet.railHeightDp)
        assertEquals(336, tablet.tabWidthDp)
        assertTrue(tablet.showSideSplitButton)
    }

    @Test fun filesChromeSwitchesBetweenFullCompactAndHiddenShortcuts() {
        val portrait = filesChromeSpec(ready = true, atHome = true, hasSelection = false, searching = false, heightDp = 760)
        assertEquals(FilesShortcutStyle.FULL, portrait.shortcutStyle)
        assertEquals(48, portrait.toolbarHeightDp)
        assertEquals(60, portrait.rowMinHeightDp)
        assertEquals(84, portrait.shortcutBarHeightDp)

        val phoneLandscape = filesChromeSpec(ready = true, atHome = true, hasSelection = false, searching = false, heightDp = 320)
        assertEquals(FilesShortcutStyle.COMPACT, phoneLandscape.shortcutStyle)
        assertEquals(44, phoneLandscape.toolbarHeightDp)
        assertEquals(50, phoneLandscape.rowMinHeightDp)
        assertEquals(48, phoneLandscape.shortcutBarHeightDp)

        val keyboardLandscape = filesChromeSpec(ready = true, atHome = true, hasSelection = false, searching = false, heightDp = 170)
        assertEquals(FilesShortcutStyle.HIDDEN, keyboardLandscape.shortcutStyle)
        assertEquals(40, keyboardLandscape.toolbarHeightDp)
        assertEquals(44, keyboardLandscape.rowMinHeightDp)
        assertEquals(34, keyboardLandscape.searchHeightDp)
        assertEquals(3, keyboardLandscape.searchVerticalPadDp)
        assertEquals(0, keyboardLandscape.shortcutBarHeightDp)

        assertEquals(
            FilesShortcutStyle.HIDDEN,
            filesShortcutStyle(ready = true, atHome = false, hasSelection = false, searching = false, heightDp = 760),
        )
        assertEquals(
            FilesShortcutStyle.HIDDEN,
            filesShortcutStyle(ready = true, atHome = true, hasSelection = true, searching = false, heightDp = 760),
        )
        assertEquals(
            FilesShortcutStyle.HIDDEN,
            filesShortcutStyle(ready = true, atHome = true, hasSelection = false, searching = true, heightDp = 760),
        )
    }

    @Test fun terminalChromeCompactsInPhoneLandscapeAndMovesKeysAsideWhenKeyboardOpens() {
        val portrait = terminalChromeSpec(widthDp = 393, heightDp = 760, hasSessions = true, hasCurrent = true)
        assertFalse(portrait.pinSidebar)
        assertFalse(portrait.hideHeader)
        assertFalse(portrait.sideKeys)
        assertEquals(52, portrait.headerHeightDp)
        assertEquals(42, portrait.keyHeightDp)
        assertEquals(5, portrait.keyVerticalMarginDp)
        assertEquals(8, portrait.terminalMarginDp)
        assertTrue(portrait.showWindowCount)
        assertEquals(56, portrait.drawerTitleHeightDp)

        val phoneLandscape = terminalChromeSpec(widthDp = 828, heightDp = 320, hasSessions = true, hasCurrent = true)
        assertFalse(phoneLandscape.pinSidebar)
        assertFalse(phoneLandscape.hideHeader)
        assertFalse(phoneLandscape.sideKeys)
        assertEquals(44, phoneLandscape.headerHeightDp)
        assertEquals(34, phoneLandscape.keyHeightDp)
        assertEquals(3, phoneLandscape.keyVerticalMarginDp)
        assertEquals(4, phoneLandscape.terminalMarginDp)
        assertEquals(44, phoneLandscape.drawerTitleHeightDp)

        val keyboardLandscape = terminalChromeSpec(widthDp = 696, heightDp = 150, hasSessions = true, hasCurrent = true)
        assertTrue(keyboardLandscape.hideHeader)
        assertTrue(keyboardLandscape.sideKeys)
        assertEquals(34, keyboardLandscape.keyHeightDp)
        assertEquals(3, keyboardLandscape.keyVerticalMarginDp)

        val tablet = terminalChromeSpec(widthDp = 1024, heightDp = 600, hasSessions = true, hasCurrent = true)
        assertTrue(tablet.pinSidebar)
        assertEquals(52, tablet.headerHeightDp)

        assertEquals(44, toolbarHeightDp(320))
        assertEquals(48, toolbarHeightDp(760))
    }

    @Test fun allAspectRatiosKeepSymmetricHeadersAndUsableContentWithoutClipping() {
        data class Viewport(val name: String, val w: Int, val h: Int, val compactLandscape: Boolean, val miniRail: Boolean)
        val viewports = listOf(
            // 16:9 classic phone
            Viewport("16:9 portrait", 360, 640, compactLandscape = false, miniRail = false),
            Viewport("16:9 landscape", 640, 360, compactLandscape = true, miniRail = false),
            Viewport("16:9 landscape+IME", 640, 140, compactLandscape = true, miniRail = true),
            Viewport("16:9 portrait+IME", 360, 300, compactLandscape = false, miniRail = false),
            // 20:9 mainstream phone (Xiaomi 13)
            Viewport("20:9 portrait", 393, 873, compactLandscape = false, miniRail = false),
            Viewport("20:9 landscape", 873, 393, compactLandscape = true, miniRail = false),
            Viewport("20:9 landscape+IME", 873, 165, compactLandscape = true, miniRail = true),
            // 21:9 tall phone
            Viewport("21:9 portrait", 360, 840, compactLandscape = false, miniRail = false),
            Viewport("21:9 landscape", 840, 360, compactLandscape = true, miniRail = false),
            Viewport("21:9 landscape+IME", 840, 145, compactLandscape = true, miniRail = true),
            // 23:9 cover screen & ultra-narrow split
            Viewport("23:9 cover portrait", 301, 772, compactLandscape = false, miniRail = false),
            Viewport("23:9 cover landscape+IME", 772, 125, compactLandscape = true, miniRail = true),
            Viewport("ultra-narrow 280dp", 280, 640, compactLandscape = false, miniRail = false),
            // Wide bar phone (阔直板 16:10 and 3:2)
            Viewport("widebar 16:10 portrait", 480, 771, compactLandscape = false, miniRail = false),
            Viewport("widebar 16:10 landscape+IME", 771, 230, compactLandscape = false, miniRail = false),
            Viewport("widebar 3:2 portrait", 524, 785, compactLandscape = false, miniRail = false),
            Viewport("widebar 3:2 landscape", 785, 524, compactLandscape = false, miniRail = false),
            // Foldable inner near-square & wide
            Viewport("foldable square", 700, 760, compactLandscape = false, miniRail = false),
            Viewport("foldable wide", 860, 740, compactLandscape = false, miniRail = false),
            // Tablet 16:10 (Xiaomi Pad 6 Pro)
            Viewport("tablet portrait", 720, 1152, compactLandscape = false, miniRail = false),
            Viewport("tablet landscape", 1152, 720, compactLandscape = false, miniRail = false),
            Viewport("tablet landscape+IME", 1152, 420, compactLandscape = false, miniRail = false),
        )
        for (fontScale in listOf(1.0f, 1.15f, 1.3f, 1.5f)) {
            for (vp in viewports) {
                val wide = !vp.compactLandscape && vp.w >= 840
                val header = headerLayoutSpec(vp.w, pageCount = 3, wide = wide, compactLandscape = vp.compactLandscape, miniRail = vp.miniRail, fontScale = fontScale)
                if (vp.miniRail) {
                    val miniHeight = 4 + header.tabHeightDp + 40 + 4
                    assertTrue("${vp.name} (scale=$fontScale): miniRail $miniHeight dp must fit in ${vp.h} dp", miniHeight <= vp.h)
                } else {
                    assertEquals("${vp.name}: spacers must stay symmetric", header.leftSpacerWeight, header.rightSpacerWeight, 0.001f)
                    val remainingPerSide = (vp.w - 8 - header.tabWidthDp) / 2
                    assertTrue(
                        "${vp.name} (scale=$fontScale): side slot $remainingPerSide dp < button ${header.actionButtonWidthDp} dp",
                        remainingPerSide >= header.actionButtonWidthDp,
                    )
                    assertTrue("${vp.name}: each tab >= 48dp", header.tabWidthDp >= 3 * 48)
                }

                val contentW = if (vp.miniRail) vp.w - header.miniRailWidthDp else vp.w
                val contentH = if (vp.miniRail) vp.h else vp.h - header.railHeightDp

                // Files with Search active must always leave room for at least one full row.
                val fspec = filesChromeSpec(ready = true, atHome = true, hasSelection = false, searching = true, heightDp = contentH)
                val searchOverhead = fspec.toolbarHeightDp + 1 + fspec.searchHeightDp + fspec.searchVerticalPadDp * 2 + 1
                assertTrue(
                    "${vp.name}: files list height ${contentH - searchOverhead} < row ${fspec.rowMinHeightDp}",
                    contentH - searchOverhead >= fspec.rowMinHeightDp || contentH < 130,
                )

                // Terminal must always retain positive terminal viewport width and height.
                val tspec = terminalChromeSpec(contentW, contentH, hasSessions = true, hasCurrent = true, fontScale = fontScale)
                val termW = contentW - (if (tspec.pinSidebar) 264 else 0) - (if (tspec.sideKeys) 193 else 0)
                val termH = contentH - (if (tspec.hideHeader) 0 else tspec.headerHeightDp + 1) -
                    (if (tspec.sideKeys) 0 else tspec.keyHeightDp + tspec.keyVerticalMarginDp * 2 + 1)
                assertTrue("${vp.name}: terminal width $termW dp too narrow", termW >= 220)
                assertTrue("${vp.name}: terminal height $termH dp too short", termH >= 80)
            }
        }
    }
}
