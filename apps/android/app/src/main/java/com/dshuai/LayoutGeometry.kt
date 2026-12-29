package com.dshuai

/** Pure responsive geometry rules for Android portrait, compact landscape, mini-rail, and tablet layouts. */
internal data class HeaderLayoutSpec(
    val railHeightDp: Int,
    val miniRailWidthDp: Int,
    val tabWidthDp: Int,
    val tabHeightDp: Int,
    val tabTextSizeSp: Float,
    val actionButtonWidthDp: Int,
    val leftSpacerWeight: Float,
    val rightSpacerWeight: Float,
    val showSideSplitButton: Boolean,
)

/** Quick-access shortcut bar density for the Files panel home directory. */
internal enum class FilesShortcutStyle {
    FULL,
    COMPACT,
    HIDDEN,
}

/** Responsive chrome dimensions for the Files panel toolbar, shortcuts, and directory rows. */
internal data class FilesChromeSpec(
    val toolbarHeightDp: Int,
    val rowMinHeightDp: Int,
    val searchHeightDp: Int,
    val searchVerticalPadDp: Int,
    val shortcutStyle: FilesShortcutStyle,
    val shortcutBarHeightDp: Int,
)

/** Responsive chrome dimensions for the Terminal panel header, extra keys, margins, and drawer. */
internal data class TerminalChromeSpec(
    val pinSidebar: Boolean,
    val hideHeader: Boolean,
    val sideKeys: Boolean,
    val headerHeightDp: Int,
    val keyHeightDp: Int,
    val keyVerticalMarginDp: Int,
    val terminalMarginDp: Int,
    val showWindowCount: Boolean,
    val drawerTitleHeightDp: Int,
)

/**
 * Compute top-bar or side-rail sizing for the panel switcher.
 * Portrait centers tabs optically while keeping ultra-narrow windows legible; compact phone landscape
 * tightens vertical chrome; tablet widths reserve balanced room for the side-by-side toggle.
 */
internal fun headerLayoutSpec(
    availableWidthDp: Int,
    pageCount: Int,
    wide: Boolean,
    compactLandscape: Boolean,
    miniRail: Boolean,
    fontScale: Float = 1f,
): HeaderLayoutSpec {
    val count = pageCount.coerceAtLeast(1)
    if (miniRail) {
        val width = maxOf(52, 44 * count)
        return HeaderLayoutSpec(
            railHeightDp = 42,
            miniRailWidthDp = width,
            tabWidthDp = width,
            tabHeightDp = 42,
            tabTextSizeSp = if (fontScale > 1.15f) 13f else 14f,
            actionButtonWidthDp = 40,
            leftSpacerWeight = 0f,
            rightSpacerWeight = 0f,
            showSideSplitButton = false,
        )
    }
    if (wide) {
        val tabWidth = minOf((availableWidthDp - 240).coerceAtLeast(count * 72), 112 * count)
        return HeaderLayoutSpec(
            railHeightDp = 48,
            miniRailWidthDp = maxOf(52, 44 * count),
            tabWidthDp = tabWidth,
            tabHeightDp = 44,
            tabTextSizeSp = if (fontScale > 1.25f) 15f else 16f,
            actionButtonWidthDp = 44,
            leftSpacerWeight = 1f,
            rightSpacerWeight = 1f,
            showSideSplitButton = count > 1,
        )
    }
    if (compactLandscape) {
        val tabWidth = minOf((availableWidthDp - 96).coerceAtLeast(count * 52), 104 * count)
        return HeaderLayoutSpec(
            railHeightDp = 42,
            miniRailWidthDp = maxOf(52, 44 * count),
            tabWidthDp = tabWidth,
            tabHeightDp = 40,
            tabTextSizeSp = if (fontScale > 1.15f) 14f else 15f,
            actionButtonWidthDp = 40,
            leftSpacerWeight = 1f,
            rightSpacerWeight = 1f,
            showSideSplitButton = false,
        )
    }
    val ultraNarrow = availableWidthDp in 1..319
    val tabWidth = if (ultraNarrow) {
        minOf((availableWidthDp - 88).coerceAtLeast(count * 48), 96 * count)
    } else {
        minOf((availableWidthDp - 96).coerceAtLeast(0), 100 * count)
    }
    val textSize = when {
        ultraNarrow || fontScale > 1.2f -> 14.5f
        availableWidthDp in 1..359 -> 15f
        else -> 15.5f
    }
    val buttonWidth = if (availableWidthDp in 1..359) 40 else 44
    return HeaderLayoutSpec(
        railHeightDp = 48,
        miniRailWidthDp = maxOf(52, 44 * count),
        tabWidthDp = tabWidth,
        tabHeightDp = 44,
        tabTextSizeSp = textSize,
        actionButtonWidthDp = buttonWidth,
        leftSpacerWeight = 1f,
        rightSpacerWeight = 1f,
        showSideSplitButton = false,
    )
}

/**
 * Select the Files home shortcut presentation for the measured panel height.
 * Portrait and tablets use full cards, phone landscape switches to a compact single-row strip so
 * shortcuts remain reachable, and short keyboard-open viewports hide the strip completely.
 */
internal fun filesShortcutStyle(
    ready: Boolean,
    atHome: Boolean,
    hasSelection: Boolean,
    searching: Boolean,
    heightDp: Int,
): FilesShortcutStyle {
    if (!ready || !atHome || hasSelection || searching) return FilesShortcutStyle.HIDDEN
    return when {
        heightDp >= 440 -> FilesShortcutStyle.FULL
        heightDp >= 220 -> FilesShortcutStyle.COMPACT
        else -> FilesShortcutStyle.HIDDEN
    }
}

/** Compute toolbar, shortcut bar, and row heights for the Files panel. */
internal fun filesChromeSpec(
    ready: Boolean,
    atHome: Boolean,
    hasSelection: Boolean,
    searching: Boolean,
    heightDp: Int,
): FilesChromeSpec {
    val keyboardShort = heightDp in 1..219
    val compact = heightDp in 1..419
    val style = filesShortcutStyle(ready, atHome, hasSelection, searching, heightDp)
    val shortcutHeight = when (style) {
        FilesShortcutStyle.FULL -> 84
        FilesShortcutStyle.COMPACT -> 48
        FilesShortcutStyle.HIDDEN -> 0
    }
    return FilesChromeSpec(
        toolbarHeightDp = when {
            keyboardShort -> 40
            compact -> 44
            else -> 48
        },
        rowMinHeightDp = when {
            keyboardShort -> 44
            compact -> 50
            else -> 60
        },
        searchHeightDp = when {
            keyboardShort -> 34
            compact -> 38
            else -> 40
        },
        searchVerticalPadDp = when {
            keyboardShort -> 3
            compact -> 5
            else -> 6
        },
        shortcutStyle = style,
        shortcutBarHeightDp = shortcutHeight,
    )
}

/** Compute responsive header, key strip, terminal inset, and drawer sizing for TerminalPanel. */
internal fun terminalChromeSpec(
    widthDp: Int,
    heightDp: Int,
    hasSessions: Boolean,
    hasCurrent: Boolean,
    fontScale: Float = 1f,
): TerminalChromeSpec {
    val pinSidebar = hasSessions && widthDp >= 840 && heightDp >= 440
    val keyboardShort = heightDp < 180 && hasCurrent
    val hideHeader = !hasSessions || keyboardShort
    val sideKeys = keyboardShort && widthDp >= 424
    val compactLandscape = heightDp in 180..419
    return TerminalChromeSpec(
        pinSidebar = pinSidebar,
        hideHeader = hideHeader,
        sideKeys = sideKeys,
        headerHeightDp = if (compactLandscape) 44 else 52,
        keyHeightDp = if (compactLandscape || sideKeys) 34 else 42,
        keyVerticalMarginDp = if (compactLandscape || sideKeys) 3 else 5,
        terminalMarginDp = if (compactLandscape) 4 else 8,
        showWindowCount = widthDp - 232 >= (96f * fontScale),
        drawerTitleHeightDp = if (compactLandscape) 44 else 56,
    )
}

/** Compact toolbar height for auxiliary overlays such as Viewer and InAppBrowser. */
internal fun toolbarHeightDp(heightDp: Int): Int = if (heightDp in 1..419) 44 else 48
