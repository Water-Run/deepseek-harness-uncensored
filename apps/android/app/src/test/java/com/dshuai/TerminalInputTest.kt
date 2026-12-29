package com.dshuai

import android.text.InputType
import android.view.KeyEvent
import android.view.inputmethod.EditorInfo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TerminalInputTest {
    @Test fun terminalInputTypeNeverRequestsPasswordOrSecureKeyboard() {
        val cmdType = terminalInputType(textInput = false)
        val imeType = terminalInputType(textInput = true)
        assertEquals(InputType.TYPE_NULL, cmdType)
        val passwordVariations = setOf(
            InputType.TYPE_TEXT_VARIATION_PASSWORD,
            InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
            InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
            InputType.TYPE_NUMBER_VARIATION_PASSWORD,
        )
        for (type in listOf(cmdType, imeType)) {
            val variation = type and InputType.TYPE_MASK_VARIATION
            assertFalse("Terminal inputType=$type must never request password/secure keyboard", variation in passwordVariations)
            assertEquals("Terminal inputType must not combine MULTI_LINE", 0, type and InputType.TYPE_TEXT_FLAG_MULTI_LINE)
        }
        assertEquals(InputType.TYPE_CLASS_TEXT, imeType and InputType.TYPE_MASK_CLASS)
        assertTrue((imeType and InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS) != 0)
        val opts = terminalImeOptions()
        assertTrue((opts and EditorInfo.IME_FLAG_NO_FULLSCREEN) != 0)
        assertTrue((opts and EditorInfo.IME_FLAG_NO_EXTRACT_UI) != 0)
    }

    @Test fun batchGuardAlwaysAcknowledgesBeginAndFlushesOnOuterEndOrReset() {
        val guard = TerminalBatchGuard()
        assertTrue(guard.shouldFlushNow())
        assertTrue("beginBatchEdit MUST return true so IMEs pair endBatchEdit", guard.begin())
        assertEquals(1, guard.depth)
        assertFalse(guard.shouldFlushNow())
        assertTrue(guard.dirty)
        // Nested batch from BaseInputConnection.commitText inside an IME batch
        assertTrue(guard.begin())
        assertEquals(2, guard.depth)
        assertEquals(true to false, guard.end())
        assertEquals(1, guard.depth)
        // Outer endBatchEdit flushes accumulated commit
        assertEquals(false to true, guard.end())
        assertEquals(0, guard.depth)
        assertFalse(guard.dirty)
        // Extra defensive endBatchEdit stays clamped at 0
        assertEquals(false to false, guard.end())
        // Reset clears leaked depth from a buggy ROM IME
        guard.begin()
        guard.shouldFlushNow()
        guard.reset()
        assertEquals(0, guard.depth)
        assertTrue(guard.shouldFlushNow())
    }

    @Test fun preImePassesPlainKeysAndImeSwitchesToIme() {
        val plainKeys = listOf(
            KeyEvent.KEYCODE_A,
            KeyEvent.KEYCODE_Z,
            KeyEvent.KEYCODE_0,
            KeyEvent.KEYCODE_MINUS,
            KeyEvent.KEYCODE_PERIOD,
            KeyEvent.KEYCODE_SLASH,
            KeyEvent.KEYCODE_SPACE,
            KeyEvent.KEYCODE_ENTER,
            KeyEvent.KEYCODE_DEL,
            KeyEvent.KEYCODE_TAB,
            KeyEvent.KEYCODE_ESCAPE,
            KeyEvent.KEYCODE_DPAD_LEFT,
            KeyEvent.KEYCODE_DPAD_UP,
        )
        for (composing in listOf(false, true)) {
            for (key in plainKeys) {
                assertEquals(
                    "Plain key $key (composing=$composing) must go through IME",
                    TerminalPreImeAction.PASS_TO_IME,
                    classifyTerminalPreImeKey(key, metaState = 0, isSystem = false, isModifierKey = false, composing = composing),
                )
            }
            // Ctrl+Space must remain available to the IME to toggle languages.
            assertEquals(
                TerminalPreImeAction.PASS_TO_IME,
                classifyTerminalPreImeKey(
                    KeyEvent.KEYCODE_SPACE,
                    metaState = KeyEvent.META_CTRL_ON or KeyEvent.META_CTRL_LEFT_ON,
                    isSystem = false,
                    isModifierKey = false,
                    composing = composing,
                ),
            )
            // Bare modifier presses (including Ctrl+Shift / Alt+Shift) stay with the IME.
            for (modKey in listOf(KeyEvent.KEYCODE_SHIFT_LEFT, KeyEvent.KEYCODE_CTRL_LEFT, KeyEvent.KEYCODE_ALT_LEFT)) {
                assertEquals(
                    TerminalPreImeAction.PASS_TO_IME,
                    classifyTerminalPreImeKey(
                        modKey,
                        metaState = KeyEvent.META_CTRL_ON or KeyEvent.META_SHIFT_ON,
                        isSystem = false,
                        isModifierKey = true,
                        composing = composing,
                    ),
                )
            }
            // Dedicated CJK/language switch keys stay with the IME.
            for (langKey in listOf(
                KeyEvent.KEYCODE_LANGUAGE_SWITCH,
                KeyEvent.KEYCODE_SWITCH_CHARSET,
                KeyEvent.KEYCODE_ZENKAKU_HANKAKU,
                KeyEvent.KEYCODE_KATAKANA_HIRAGANA,
            )) {
                assertEquals(
                    TerminalPreImeAction.PASS_TO_IME,
                    classifyTerminalPreImeKey(
                        langKey,
                        metaState = KeyEvent.META_CTRL_ON,
                        isSystem = false,
                        isModifierKey = false,
                        composing = composing,
                    ),
                )
            }
            // Right Alt (AltGr) composes international punctuation and must stay with the IME.
            assertEquals(
                TerminalPreImeAction.PASS_TO_IME,
                classifyTerminalPreImeKey(
                    KeyEvent.KEYCODE_Q,
                    metaState = KeyEvent.META_ALT_ON or KeyEvent.META_ALT_RIGHT_ON,
                    isSystem = false,
                    isModifierKey = false,
                    composing = composing,
                ),
            )
            // OS Alt+Tab and Meta chords must never be intercepted.
            assertEquals(
                TerminalPreImeAction.PASS_TO_IME,
                classifyTerminalPreImeKey(
                    KeyEvent.KEYCODE_TAB,
                    metaState = KeyEvent.META_ALT_ON or KeyEvent.META_ALT_LEFT_ON,
                    isSystem = false,
                    isModifierKey = false,
                    composing = composing,
                ),
            )
            assertEquals(
                TerminalPreImeAction.PASS_TO_IME,
                classifyTerminalPreImeKey(
                    KeyEvent.KEYCODE_C,
                    metaState = KeyEvent.META_CTRL_ON or KeyEvent.META_META_ON,
                    isSystem = false,
                    isModifierKey = false,
                    composing = composing,
                ),
            )
        }
    }

    @Test fun preImeBypassesChineseImeForTerminalCtrlAndLeftAltChords() {
        val ctrlMeta = KeyEvent.META_CTRL_ON or KeyEvent.META_CTRL_LEFT_ON
        val ctrlKeys = listOf(
            KeyEvent.KEYCODE_A,
            KeyEvent.KEYCODE_C,
            KeyEvent.KEYCODE_D,
            KeyEvent.KEYCODE_E,
            KeyEvent.KEYCODE_K,
            KeyEvent.KEYCODE_L,
            KeyEvent.KEYCODE_R,
            KeyEvent.KEYCODE_U,
            KeyEvent.KEYCODE_W,
            KeyEvent.KEYCODE_Z,
            KeyEvent.KEYCODE_LEFT_BRACKET,
            KeyEvent.KEYCODE_BACKSLASH,
            KeyEvent.KEYCODE_SLASH,
            KeyEvent.KEYCODE_DPAD_LEFT,
        )
        for (composing in listOf(false, true)) {
            for (key in ctrlKeys) {
                assertEquals(
                    "Ctrl+$key (composing=$composing) must reach PTY directly",
                    TerminalPreImeAction.BYPASS_IME_TO_TERMINAL,
                    classifyTerminalPreImeKey(key, ctrlMeta, isSystem = false, isModifierKey = false, composing = composing),
                )
            }
        }
        // Ctrl+Backspace lets the IME edit preedit while composing, and bypasses directly when idle.
        assertEquals(
            TerminalPreImeAction.PASS_TO_IME,
            classifyTerminalPreImeKey(KeyEvent.KEYCODE_DEL, ctrlMeta, isSystem = false, isModifierKey = false, composing = true),
        )
        assertEquals(
            TerminalPreImeAction.BYPASS_IME_TO_TERMINAL,
            classifyTerminalPreImeKey(KeyEvent.KEYCODE_DEL, ctrlMeta, isSystem = false, isModifierKey = false, composing = false),
        )

        // Left-Alt shell editing chords bypass IME when idle, and defer while composing.
        val leftAltMeta = KeyEvent.META_ALT_ON or KeyEvent.META_ALT_LEFT_ON
        for (key in listOf(KeyEvent.KEYCODE_B, KeyEvent.KEYCODE_F, KeyEvent.KEYCODE_D, KeyEvent.KEYCODE_PERIOD, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_DEL)) {
            assertEquals(
                TerminalPreImeAction.BYPASS_IME_TO_TERMINAL,
                classifyTerminalPreImeKey(key, leftAltMeta, isSystem = false, isModifierKey = false, composing = false),
            )
            assertEquals(
                TerminalPreImeAction.PASS_TO_IME,
                classifyTerminalPreImeKey(key, leftAltMeta, isSystem = false, isModifierKey = false, composing = true),
            )
        }
    }

    @Test fun stickyModifierCommitsSingleAsciiComposingTextImmediately() {
        for (ch in listOf("c", "d", "l", "r", "z", "b", "f", " ", "/", "_", "[")) {
            assertTrue(
                "Sticky modifier + single ASCII '$ch' must fire immediately",
                shouldCommitStickyModifiedComposing(ch, currentPreedit = "", stickyModifierActive = true),
            )
        }
        assertFalse(shouldCommitStickyModifiedComposing("c", currentPreedit = "", stickyModifierActive = false))
        assertFalse(shouldCommitStickyModifiedComposing("c", currentPreedit = "ni", stickyModifierActive = true))
        assertFalse(shouldCommitStickyModifiedComposing("cd", currentPreedit = "", stickyModifierActive = true))
        assertFalse(shouldCommitStickyModifiedComposing("", currentPreedit = "", stickyModifierActive = true))
        assertFalse(shouldCommitStickyModifiedComposing("你", currentPreedit = "", stickyModifierActive = true))
    }

    @Test fun terminalShortcutsResolveWindowCopyPasteAndImeActionsWithoutStealingCtrlC() {
        assertEquals(
            TerminalShortcutAction.HIDE_WINDOWS,
            resolveTerminalShortcut(KeyEvent.KEYCODE_ESCAPE, ctrl = false, alt = false, shift = false, drawerOpen = true),
        )
        assertEquals(
            TerminalShortcutAction.NONE,
            resolveTerminalShortcut(KeyEvent.KEYCODE_ESCAPE, ctrl = false, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.NEXT_WINDOW,
            resolveTerminalShortcut(KeyEvent.KEYCODE_TAB, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.PREV_WINDOW,
            resolveTerminalShortcut(KeyEvent.KEYCODE_TAB, ctrl = true, alt = false, shift = true, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.PREV_WINDOW,
            resolveTerminalShortcut(KeyEvent.KEYCODE_PAGE_UP, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.NEXT_WINDOW,
            resolveTerminalShortcut(KeyEvent.KEYCODE_PAGE_DOWN, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.NEW_WINDOW,
            resolveTerminalShortcut(KeyEvent.KEYCODE_T, ctrl = true, alt = false, shift = true, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.CLOSE_WINDOW,
            resolveTerminalShortcut(KeyEvent.KEYCODE_W, ctrl = true, alt = false, shift = true, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.TOGGLE_WINDOWS,
            resolveTerminalShortcut(KeyEvent.KEYCODE_L, ctrl = true, alt = false, shift = true, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.COPY,
            resolveTerminalShortcut(KeyEvent.KEYCODE_C, ctrl = true, alt = false, shift = true, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.PASTE,
            resolveTerminalShortcut(KeyEvent.KEYCODE_V, ctrl = true, alt = false, shift = true, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.TOGGLE_TEXT_INPUT,
            resolveTerminalShortcut(KeyEvent.KEYCODE_I, ctrl = true, alt = false, shift = true, drawerOpen = false),
        )
        // Plain Ctrl+C (no Shift) must NEVER be captured as Copy; it sends SIGINT to the shell.
        assertEquals(
            TerminalShortcutAction.NONE,
            resolveTerminalShortcut(KeyEvent.KEYCODE_C, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        // Ctrl+Alt chords belong to activity panel switching, not TerminalPanel.
        assertEquals(
            TerminalShortcutAction.NONE,
            resolveTerminalShortcut(KeyEvent.KEYCODE_T, ctrl = true, alt = true, shift = true, drawerOpen = false),
        )
    }

    @Test fun preeditBoundsStayInsideNarrowAndWideViewports() {
        val normal = preeditDrawBounds(cursorX = 40f, textWidth = 60f, viewWidth = 300f)
        assertEquals(40f, normal.clipLeft, 0.01f)
        assertEquals(100f, normal.clipRight, 0.01f)
        assertEquals(40f, normal.textX, 0.01f)

        val rightEdge = preeditDrawBounds(cursorX = 270f, textWidth = 60f, viewWidth = 300f)
        assertEquals(240f, rightEdge.clipLeft, 0.01f)
        assertEquals(300f, rightEdge.clipRight, 0.01f)
        assertEquals(240f, rightEdge.textX, 0.01f)

        // Long Pinyin wider than a narrow split viewport keeps the tail visible inside [0, viewWidth].
        val overflow = preeditDrawBounds(cursorX = 120f, textWidth = 420f, viewWidth = 280f)
        assertEquals(0f, overflow.clipLeft, 0.01f)
        assertEquals(280f, overflow.clipRight, 0.01f)
        assertEquals(-140f, overflow.textX, 0.01f)
    }

    @Test fun splitCommittedPrefixFlushesOnlyCommittedTextBeforeActiveComposingSpan() {
        assertEquals(CommittedPrefixSplit("", 0), splitCommittedPrefix("", -1, -1))
        assertEquals(CommittedPrefixSplit("你好", 2), splitCommittedPrefix("你好", -1, -1))
        assertEquals(CommittedPrefixSplit("", 0), splitCommittedPrefix("nihao", 0, 5))
        // Multi-clause Pinyin batch commit: leading "你好" is flushed to PTY while "shijie" stays composing.
        assertEquals(CommittedPrefixSplit("你好", 2), splitCommittedPrefix("你好shijie", 2, 8))
    }

    @Test fun terminalZoomShortcutsAndFontClampingStayBounded() {
        assertEquals(
            TerminalShortcutAction.ZOOM_IN,
            resolveTerminalShortcut(KeyEvent.KEYCODE_EQUALS, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.ZOOM_IN,
            resolveTerminalShortcut(KeyEvent.KEYCODE_PLUS, ctrl = true, alt = false, shift = true, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.ZOOM_IN,
            resolveTerminalShortcut(KeyEvent.KEYCODE_NUMPAD_ADD, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.ZOOM_OUT,
            resolveTerminalShortcut(KeyEvent.KEYCODE_MINUS, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.ZOOM_OUT,
            resolveTerminalShortcut(KeyEvent.KEYCODE_NUMPAD_SUBTRACT, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(
            TerminalShortcutAction.ZOOM_RESET,
            resolveTerminalShortcut(KeyEvent.KEYCODE_0, ctrl = true, alt = false, shift = false, drawerOpen = false),
        )
        assertEquals(TERMINAL_MIN_FONT_SP, clampTerminalFontSp(4f), 0.01f)
        assertEquals(12.5f, clampTerminalFontSp(12.5f), 0.01f)
        assertEquals(TERMINAL_MAX_FONT_SP, clampTerminalFontSp(40f), 0.01f)
    }

    @Test fun wideCanvasColumnsPanClampingAndCursorFollowBehaveDeterministically() {
        // Portrait phone (~390px wide, 8.5px cell -> 45 natural cols) forced to 80 cols.
        assertEquals(45, effectiveTerminalColumns(viewWidthPx = 390, fontWidthPx = 8.5f, minColumns = 0))
        assertEquals(80, effectiveTerminalColumns(viewWidthPx = 390, fontWidthPx = 8.5f, minColumns = 80))
        // Wide tablet (~1000px wide, 8.5px cell -> 117 natural cols) keeps natural width above 80.
        assertEquals(117, effectiveTerminalColumns(viewWidthPx = 1000, fontWidthPx = 8.5f, minColumns = 80))
        assertEquals(120, effectiveTerminalColumns(viewWidthPx = 1000, fontWidthPx = 8.5f, minColumns = 120))

        // Horizontal pan clamps to [0, contentWidth - viewWidth].
        assertEquals(0f, clampTerminalPanX(-40f, contentWidthPx = 680f, viewWidthPx = 390f), 0.01f)
        assertEquals(120f, clampTerminalPanX(120f, contentWidthPx = 680f, viewWidthPx = 390f), 0.01f)
        assertEquals(290f, clampTerminalPanX(500f, contentWidthPx = 680f, viewWidthPx = 390f), 0.01f)
        assertEquals(0f, clampTerminalPanX(50f, contentWidthPx = 300f, viewWidthPx = 390f), 0.01f)

        // Cursor follow stays still while inside the comfort margin and pans smoothly when crossing edges.
        assertEquals(
            0f,
            followCursorPanX(currentPanX = 0f, cursorCol = 10, fontWidthPx = 10f, contentWidthPx = 800f, viewWidthPx = 400f),
            0.01f,
        )
        // Cursor reaches column 39 (x = 390..400, margin = 30): pan right to 30px so 3 cells remain ahead.
        assertEquals(
            30f,
            followCursorPanX(currentPanX = 0f, cursorCol = 39, fontWidthPx = 10f, contentWidthPx = 800f, viewWidthPx = 400f),
            0.01f,
        )
        // Moving cursor back to column 2 while panned at 200px brings viewport back to 0px.
        assertEquals(
            0f,
            followCursorPanX(currentPanX = 200f, cursorCol = 2, fontWidthPx = 10f, contentWidthPx = 800f, viewWidthPx = 400f),
            0.01f,
        )
    }
}
