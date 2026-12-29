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
        assertEquals(226, ultraNarrow.tabWidthDp)
        assertEquals(0.25f, ultraNarrow.leftSpacerWeight, 0.01f)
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
}
