package com.dshuai

import android.text.InputType
import android.view.KeyEvent
import android.view.inputmethod.EditorInfo

/**
 * Resolve `EditorInfo.inputType` for the terminal view.
 *
 * Command mode uses `TYPE_NULL` (Termux's standard raw-input contract): it never triggers OEM
 * secure password keyboards (such as HyperOS/MIUI's security IME triggered by
 * `TYPE_TEXT_VARIATION_VISIBLE_PASSWORD`), avoids illegal `MULTI_LINE + PASSWORD` combinations,
 * and disables predictive English autocorrect while still accepting committed UTF-8 text.
 * Text/IME mode uses normal single-line no-suggestions text input for full inline CJK composition.
 */
internal fun terminalInputType(textInput: Boolean): Int = if (textInput) {
    InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or InputType.TYPE_TEXT_VARIATION_NORMAL
} else {
    InputType.TYPE_NULL
}

/** Shared IME flags preventing fullscreen extract-UI takeovers in landscape or split panes. */
internal fun terminalImeOptions(): Int =
    EditorInfo.IME_FLAG_NO_FULLSCREEN or EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_ENTER_ACTION

/**
 * Pure state machine tracking `InputConnection` batch edits without dropping commits.
 *
 * `BaseInputConnection.beginBatchEdit()` returns `false` on Android; returning `false` while
 * incrementing a local depth counter causes IMEs (including MIUI/Sogou/Gboard) to skip
 * `endBatchEdit()`, permanently trapping subsequent `commitText()` calls. This guard always
 * acknowledges `beginBatchEdit()` with `true`, tracks nested depth safely, and forces immediate
 * flush on direct commits or `finishComposingText()`.
 */
internal class TerminalBatchGuard {
    var depth: Int = 0
        private set
    var dirty: Boolean = false
        private set

    fun begin(): Boolean {
        depth++
        return true
    }

    /** Decrement batch depth and report whether a deferred flush should now execute. */
    fun end(): Pair<Boolean, Boolean> {
        if (depth > 0) depth--
        val shouldFlush = depth == 0 && dirty
        if (shouldFlush) dirty = false
        return (depth > 0) to shouldFlush
    }

    /** Mark dirty when inside an active batch; returns true if the caller may flush immediately. */
    fun shouldFlushNow(): Boolean {
        if (depth > 0) {
            dirty = true
            return false
        }
        dirty = false
        return true
    }

    fun reset() {
        depth = 0
        dirty = false
    }
}

/** Pre-IME routing choice for a hardware key delivered to the focused terminal view. */
internal enum class TerminalPreImeAction {
    PASS_TO_IME,
    BYPASS_IME_TO_TERMINAL,
}

/** Terminal-local keyboard shortcuts handled before IME or PTY delivery. */
internal enum class TerminalShortcutAction {
    NONE,
    HIDE_WINDOWS,
    PREV_WINDOW,
    NEXT_WINDOW,
    NEW_WINDOW,
    CLOSE_WINDOW,
    TOGGLE_WINDOWS,
    COPY,
    PASTE,
    TOGGLE_TEXT_INPUT,
    ZOOM_IN,
    ZOOM_OUT,
    ZOOM_RESET,
}

internal const val TERMINAL_MIN_FONT_SP = 8f
internal const val TERMINAL_MAX_FONT_SP = 26f
internal const val TERMINAL_DEFAULT_FONT_SP = 14f

/** Clamp terminal font size (sp) across pinch-to-zoom, shortcuts, and menu presets. */
internal fun clampTerminalFontSp(sizeSp: Float): Float =
    sizeSp.coerceIn(TERMINAL_MIN_FONT_SP, TERMINAL_MAX_FONT_SP)

/**
 * Resolve effective PTY column count given viewport pixel width, single-cell font width, and an
 * optional minimum wide-canvas column count (`0` for viewport auto-fit; e.g. `80`, `100`, `120`).
 */
internal fun effectiveTerminalColumns(viewWidthPx: Int, fontWidthPx: Float, minColumns: Int): Int {
    val safeMin = minColumns.coerceAtLeast(0)
    if (viewWidthPx <= 0 || fontWidthPx <= 0f) return maxOf(4, safeMin)
    val natural = maxOf(4, (viewWidthPx / fontWidthPx).toInt())
    return maxOf(natural, safeMin)
}

/** Clamp horizontal pan offset inside `[0, max(0, contentWidth - viewWidth)]`. */
internal fun clampTerminalPanX(panX: Float, contentWidthPx: Float, viewWidthPx: Float): Float {
    val maxPan = (contentWidthPx - viewWidthPx).coerceAtLeast(0f)
    return panX.coerceIn(0f, maxPan)
}

/**
 * Keep the terminal typing cursor comfortably inside the visible viewport when horizontal wide-canvas
 * panning is active, without snapping unnecessarily while the cursor is already in view.
 */
internal fun followCursorPanX(
    currentPanX: Float,
    cursorCol: Int,
    fontWidthPx: Float,
    contentWidthPx: Float,
    viewWidthPx: Float,
): Float {
    if (contentWidthPx <= viewWidthPx || viewWidthPx <= 0f || fontWidthPx <= 0f) return 0f
    val clampedCurrent = clampTerminalPanX(currentPanX, contentWidthPx, viewWidthPx)
    val margin = minOf(fontWidthPx * 3f, viewWidthPx * 0.2f)
    val cursorLeft = cursorCol.coerceAtLeast(0) * fontWidthPx
    val cursorRight = cursorLeft + fontWidthPx
    val target = when {
        cursorLeft < clampedCurrent + margin -> cursorLeft - margin
        cursorRight > clampedCurrent + viewWidthPx - margin -> cursorRight - viewWidthPx + margin
        else -> clampedCurrent
    }
    return clampTerminalPanX(target, contentWidthPx, viewWidthPx)
}

/** Horizontal bounds for painting inline IME preedit text inside the terminal viewport. */
internal data class PreeditDrawBounds(
    val clipLeft: Float,
    val clipRight: Float,
    val textX: Float,
)

/** Committed prefix extracted from an IME buffer without leaking any active composing suffix. */
internal data class CommittedPrefixSplit(
    val committed: String,
    val consumeCount: Int,
)

private val IME_LANGUAGE_KEYS = setOf(
    KeyEvent.KEYCODE_LANGUAGE_SWITCH,
    KeyEvent.KEYCODE_SWITCH_CHARSET,
    KeyEvent.KEYCODE_ZENKAKU_HANKAKU,
    KeyEvent.KEYCODE_EISU,
    KeyEvent.KEYCODE_KANA,
    KeyEvent.KEYCODE_KATAKANA_HIRAGANA,
    KeyEvent.KEYCODE_MUHENKAN,
    KeyEvent.KEYCODE_HENKAN,
)

private val SYSTEM_ALT_KEYS = setOf(
    KeyEvent.KEYCODE_TAB,
    KeyEvent.KEYCODE_SPACE,
    KeyEvent.KEYCODE_BACK,
    KeyEvent.KEYCODE_HOME,
    KeyEvent.KEYCODE_APP_SWITCH,
    KeyEvent.KEYCODE_ESCAPE,
)

/**
 * Decide whether a hardware key event should bypass the active IME directly to the terminal PTY.
 *
 * Plain letters/punctuation, IME switch chords (`Ctrl+Space`, `Ctrl+Shift`, `Alt+Shift`, CJK switch
 * keys), Right-Alt/AltGr European compositions, and `Alt+Tab` stay with the IME or OS. Terminal
 * `Ctrl+<key>` chords (such as `Ctrl+C/D/Z/A/E/R/L/W/U`) and Left-`Alt+<key>` chords (such as
 * `Alt+B/F/D/./Enter/Backspace` when not composing) bypass the IME so Chinese/third-party IMEs
 * cannot swallow them into Pinyin candidates or Android text-editing actions.
 */
internal fun classifyTerminalPreImeKey(
    keyCode: Int,
    metaState: Int,
    isSystem: Boolean,
    isModifierKey: Boolean,
    composing: Boolean,
): TerminalPreImeAction {
    if (isSystem || isModifierKey || keyCode in IME_LANGUAGE_KEYS) {
        return TerminalPreImeAction.PASS_TO_IME
    }
    val metaPressed = (metaState and KeyEvent.META_META_ON) != 0
    if (metaPressed) return TerminalPreImeAction.PASS_TO_IME

    val ctrlPressed = (metaState and KeyEvent.META_CTRL_ON) != 0
    if (ctrlPressed) {
        if (keyCode == KeyEvent.KEYCODE_SPACE) return TerminalPreImeAction.PASS_TO_IME
        if (composing && keyCode == KeyEvent.KEYCODE_DEL) return TerminalPreImeAction.PASS_TO_IME
        return TerminalPreImeAction.BYPASS_IME_TO_TERMINAL
    }

    val leftAltPressed = (metaState and KeyEvent.META_ALT_LEFT_ON) != 0
    val rightAltPressed = (metaState and KeyEvent.META_ALT_RIGHT_ON) != 0
    if (leftAltPressed && !rightAltPressed && !composing && keyCode !in SYSTEM_ALT_KEYS) {
        return TerminalPreImeAction.BYPASS_IME_TO_TERMINAL
    }

    return TerminalPreImeAction.PASS_TO_IME
}

/**
 * When the user arms an on-screen sticky `Ctrl` or `Alt` key and then taps a single ASCII key on a
 * software keyboard (including Chinese IMEs that emit `setComposingText("c")` instead of
 * `commitText("c")`), commit that single ASCII key immediately so the control/meta sequence fires
 * instead of getting trapped inside Pinyin candidate composition.
 */
internal fun shouldCommitStickyModifiedComposing(
    text: CharSequence,
    currentPreedit: String,
    stickyModifierActive: Boolean,
): Boolean {
    if (!stickyModifierActive || currentPreedit.isNotEmpty() || text.length != 1) return false
    return text[0].code in 0x20..0x7E
}

/** Resolve terminal-scoped keyboard shortcuts (window cycling, drawer, copy/paste, IME toggle). */
internal fun resolveTerminalShortcut(
    keyCode: Int,
    ctrl: Boolean,
    alt: Boolean,
    shift: Boolean,
    drawerOpen: Boolean,
): TerminalShortcutAction {
    if (keyCode == KeyEvent.KEYCODE_ESCAPE && drawerOpen) return TerminalShortcutAction.HIDE_WINDOWS
    if (!ctrl || alt) return TerminalShortcutAction.NONE
    return when (keyCode) {
        KeyEvent.KEYCODE_TAB -> if (shift) TerminalShortcutAction.PREV_WINDOW else TerminalShortcutAction.NEXT_WINDOW
        KeyEvent.KEYCODE_PAGE_UP -> TerminalShortcutAction.PREV_WINDOW
        KeyEvent.KEYCODE_PAGE_DOWN -> TerminalShortcutAction.NEXT_WINDOW
        KeyEvent.KEYCODE_T -> if (shift) TerminalShortcutAction.NEW_WINDOW else TerminalShortcutAction.NONE
        KeyEvent.KEYCODE_W -> if (shift) TerminalShortcutAction.CLOSE_WINDOW else TerminalShortcutAction.NONE
        KeyEvent.KEYCODE_L -> if (shift) TerminalShortcutAction.TOGGLE_WINDOWS else TerminalShortcutAction.NONE
        KeyEvent.KEYCODE_C -> if (shift) TerminalShortcutAction.COPY else TerminalShortcutAction.NONE
        KeyEvent.KEYCODE_V -> if (shift) TerminalShortcutAction.PASTE else TerminalShortcutAction.NONE
        KeyEvent.KEYCODE_I -> if (shift) TerminalShortcutAction.TOGGLE_TEXT_INPUT else TerminalShortcutAction.NONE
        KeyEvent.KEYCODE_EQUALS, KeyEvent.KEYCODE_PLUS, KeyEvent.KEYCODE_NUMPAD_ADD -> TerminalShortcutAction.ZOOM_IN
        KeyEvent.KEYCODE_MINUS, KeyEvent.KEYCODE_NUMPAD_SUBTRACT -> TerminalShortcutAction.ZOOM_OUT
        KeyEvent.KEYCODE_0, KeyEvent.KEYCODE_NUMPAD_0 -> TerminalShortcutAction.ZOOM_RESET
        else -> TerminalShortcutAction.NONE
    }
}

/**
 * Clamp inline preedit drawing inside `[0, viewWidth]`. If the composing string is wider than the
 * viewport (such as long Pinyin on a narrow split or landscape-with-side-keys terminal), right-align
 * the tail inside the clip rect so the most recently typed characters stay visible.
 */
internal fun preeditDrawBounds(cursorX: Float, textWidth: Float, viewWidth: Float): PreeditDrawBounds {
    val safeWidth = viewWidth.coerceAtLeast(0f)
    if (textWidth <= 0f || safeWidth <= 0f) return PreeditDrawBounds(0f, 0f, 0f)
    if (textWidth >= safeWidth) {
        return PreeditDrawBounds(0f, safeWidth, safeWidth - textWidth)
    }
    val left = cursorX.coerceIn(0f, safeWidth - textWidth)
    return PreeditDrawBounds(left, left + textWidth, left)
}

/**
 * Split committed text from an IME buffer while leaving any active composing span untouched.
 * Multi-clause Chinese IMEs (such as Sogou, Baidu, and Gboard) can commit the leading phrase
 * inside a batch while keeping remaining Pinyin syllables composing at `[composingStart, composingEnd)`.
 */
internal fun splitCommittedPrefix(
    buffer: String,
    composingStart: Int,
    composingEnd: Int,
): CommittedPrefixSplit {
    if (buffer.isEmpty()) return CommittedPrefixSplit("", 0)
    if (composingStart < 0 || composingEnd <= composingStart) {
        return CommittedPrefixSplit(buffer, buffer.length)
    }
    val prefixLength = composingStart.coerceIn(0, buffer.length)
    if (prefixLength == 0) return CommittedPrefixSplit("", 0)
    return CommittedPrefixSplit(buffer.substring(0, prefixLength), prefixLength)
}
