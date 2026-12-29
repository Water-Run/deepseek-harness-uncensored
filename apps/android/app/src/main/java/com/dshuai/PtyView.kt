package com.dshuai

import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.os.Build
import android.text.Selection
import android.view.KeyEvent
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.CursorAnchorInfo
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
import android.view.inputmethod.TextAttribute
import androidx.annotation.RequiresApi
import androidx.core.graphics.ColorUtils
import com.termux.terminal.TerminalSession
import com.termux.terminal.TextStyle
import com.termux.view.TerminalView

/** Keep preedit text in the current IME connection. Only commits reach the owning terminal. */
internal class PtyView(context: Context) : TerminalView(context, null) {
    private val inputManager get() = context.getSystemService(InputMethodManager::class.java)
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var editor: Editor? = null
    private var preedit = ""
    private var cursorUpdates = false
    private val screenPosition = IntArray(2)
    private var lastAnchor: CursorAnchorInfo? = null
    private val bypassedPreImeKeys = mutableSetOf<Int>()
    var hasStickyModifier: () -> Boolean = { false }
    var textInput = false
        private set

    init {
        importantForAutofill = IMPORTANT_FOR_AUTOFILL_NO
    }

    private fun clearPreeditVisuals() {
        preedit = ""
        cursorUpdates = false
        lastAnchor = null
        bypassedPreImeKeys.clear()
        editor?.clearPending()
        invalidate()
    }

    private fun abandon() {
        editor = null
        preedit = ""
        cursorUpdates = false
        lastAnchor = null
        bypassedPreImeKeys.clear()
        invalidate()
    }

    /** Commit active IME preedit straight to the PTY before firing a follow-up key such as Tab or a symbol. */
    fun commitComposing(): Boolean {
        if (preedit.isEmpty()) return false
        return editor?.commitAll() == true
    }

    /** Cancel active IME preedit cleanly and reset the IME's composing buffer. */
    fun cancelComposing(): Boolean {
        if (preedit.isEmpty()) return false
        preedit = ""
        lastAnchor = null
        editor?.clearPending()
        if (hasFocus()) {
            inputManager.updateSelection(this, 0, 0, -1, -1)
            inputManager.restartInput(this)
        }
        invalidate()
        return true
    }

    fun connect(session: TerminalSession, useTextInput: Boolean) {
        if (mTermSession === session && textInput == useTextInput) return
        abandon()
        textInput = useTextInput
        if (mTermSession !== session) attachSession(session)
        if (hasFocus() || isShown) inputManager.restartInput(this)
    }

    val composing get() = preedit.isNotEmpty()

    override fun onFocusChanged(gainFocus: Boolean, direction: Int, previouslyFocusedRect: Rect?) {
        // Clear stale composing paint on blur, but keep the active InputConnection alive until
        // Android closes it or switches sessions so transient toolbar taps never drop keystrokes.
        if (!gainFocus) clearPreeditVisuals()
        super.onFocusChanged(gainFocus, direction, previouslyFocusedRect)
    }

    override fun onDetachedFromWindow() {
        abandon()
        super.onDetachedFromWindow()
    }

    override fun onKeyPreIme(keyCode: Int, event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_UP && bypassedPreImeKeys.remove(keyCode)) {
            return onKeyUp(keyCode, event)
        }
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount > 0 && keyCode in bypassedPreImeKeys) {
            return onKeyDown(keyCode, event)
        }
        if (event.action == KeyEvent.ACTION_DOWN &&
            classifyTerminalPreImeKey(
                keyCode = keyCode,
                metaState = event.metaState,
                isSystem = event.isSystem,
                isModifierKey = KeyEvent.isModifierKey(keyCode),
                composing = composing,
            ) == TerminalPreImeAction.BYPASS_IME_TO_TERMINAL
        ) {
            if (composing) cancelComposing()
            bypassedPreImeKeys.add(keyCode)
            return onKeyDown(keyCode, event)
        }
        return super.onKeyPreIme(keyCode, event)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        // Bare modifier keys must not consume sticky on-screen modifiers or cancel active text selection.
        if (KeyEvent.isModifierKey(keyCode)) return false
        if (keyCode == KeyEvent.KEYCODE_ESCAPE) {
            if (cancelComposing()) return true
            if (isSelectingText) {
                stopTextSelectionMode()
                return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyMultiple(keyCode: Int, repeatCount: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_UNKNOWN) {
            val chars = event.characters
            if (!chars.isNullOrEmpty() && mTermSession?.isRunning == true) {
                if (isSelectingText) stopTextSelectionMode()
                mTermSession?.write(chars)
                return true
            }
        }
        return super.onKeyMultiple(keyCode, repeatCount, event)
    }

    override fun onCreateInputConnection(attrs: EditorInfo): InputConnection? {
        abandon()
        val session = mTermSession ?: return null
        val target = super.onCreateInputConnection(attrs) ?: return null
        attrs.inputType = terminalInputType(textInput)
        attrs.imeOptions = terminalImeOptions()
        attrs.initialSelStart = 0
        attrs.initialSelEnd = 0
        return Editor(session, target).also { editor = it }
    }

    private fun notifyCursor() {
        val terminal = mEmulator ?: return
        if (!isShown || !hasFocus() || width <= 0 || height <= 0) return
        getLocationOnScreen(screenPosition)
        val matrix = Matrix().apply { setTranslate(screenPosition[0].toFloat(), screenPosition[1].toFloat()) }
        val line = mRenderer.fontLineSpacing.toFloat().coerceAtLeast(1f)
        val row = getPointY(terminal.cursorRow).toFloat().coerceIn(0f, (height - line).coerceAtLeast(0f))
        val rawX = getPointX(terminal.cursorCol).toFloat()
        paint.textSize = line * .82f
        val preeditWidth = if (preedit.isEmpty()) 0f else paint.measureText(preedit)
        val bounds = preeditDrawBounds(rawX, preeditWidth, width.toFloat())
        val caretX = if (preedit.isEmpty()) rawX.coerceIn(0f, width.toFloat()) else bounds.clipRight
        val info = CursorAnchorInfo.Builder().setMatrix(matrix)
            .setSelectionRange(preedit.length, preedit.length)
            .setInsertionMarkerLocation(caretX, row, row + line * .8f, row + line, CursorAnchorInfo.FLAG_HAS_VISIBLE_REGION)
        if (preedit.isNotEmpty()) {
            info.setComposingText(0, preedit)
            var cursor = bounds.textX
            for (index in preedit.indices) {
                val advance = paint.measureText(preedit, index, index + 1)
                val left = cursor.coerceIn(bounds.clipLeft, bounds.clipRight)
                val right = (cursor + advance).coerceIn(left, bounds.clipRight)
                info.addCharacterBounds(index, left, row, right, row + line, CursorAnchorInfo.FLAG_HAS_VISIBLE_REGION)
                cursor += advance
            }
        }
        val anchor = info.build()
        if (lastAnchor == anchor) return
        lastAnchor = anchor
        inputManager.updateCursorAnchorInfo(this, anchor)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val terminal = mEmulator ?: return
        // A hardware IME can keep all preedit text in its own floating candidate window.
        if (cursorUpdates) notifyCursor()
        if (preedit.isEmpty() || width <= 0) return
        val size = mRenderer.fontLineSpacing.toFloat()
        val x = getPointX(terminal.cursorCol).toFloat()
        val y = getPointY(terminal.cursorRow).toFloat().coerceIn(0f, (height - size).coerceAtLeast(0f))
        paint.textSize = size * .82f
        val colors = terminal.mColors.mCurrentColors
        val bounds = preeditDrawBounds(x, paint.measureText(preedit), width.toFloat())
        canvas.save()
        canvas.clipRect(bounds.clipLeft, y, bounds.clipRight, y + size)
        paint.color = ColorUtils.blendARGB(colors[TextStyle.COLOR_INDEX_BACKGROUND], colors[TextStyle.COLOR_INDEX_CURSOR], 0.14f)
        canvas.drawRect(bounds.clipLeft, y, bounds.clipRight, y + size, paint)
        paint.color = colors[TextStyle.COLOR_INDEX_CURSOR]
        canvas.drawText(preedit, bounds.textX, y + size * .8f, paint)
        canvas.drawRect(bounds.clipLeft, y + size - context.dp(2), bounds.clipRight, y + size, paint)
        canvas.restore()
    }

    private inner class Editor(
        private val owner: TerminalSession,
        private val target: InputConnection,
    ) : BaseInputConnection(this@PtyView, true) {
        private val consumedComposingKeys = mutableSetOf<Int>()
        private val batch = TerminalBatchGuard()
        private val current get() = editor === this && owner === mTermSession && owner.isRunning &&
            mEmulator != null && this@PtyView.isAttachedToWindow

        private fun ensureFocused() {
            if (!this@PtyView.hasFocus() && this@PtyView.isShown) {
                this@PtyView.requestFocus()
            }
        }

        fun clearPending() {
            editable?.let {
                it.clear()
                Selection.setSelection(it, 0)
            }
            consumedComposingKeys.clear()
            batch.reset()
        }

        private fun flushRender() {
            val pending = editable ?: return
            preedit = pending.toString()
            val start = Selection.getSelectionStart(pending).coerceAtLeast(0)
            val end = Selection.getSelectionEnd(pending).coerceAtLeast(0)
            val composingStart = getComposingSpanStart(pending)
            val composingEnd = getComposingSpanEnd(pending)
            val reportCompStart = if (composingStart >= 0) composingStart else if (pending.isEmpty()) -1 else 0
            val reportCompEnd = if (composingEnd >= 0) composingEnd else if (pending.isEmpty()) -1 else pending.length
            inputManager.updateSelection(this@PtyView, start, end, reportCompStart, reportCompEnd)
            if (cursorUpdates) notifyCursor()
            invalidate()
        }

        private fun render() {
            val pending = editable ?: return
            preedit = pending.toString()
            if (!batch.shouldFlushNow()) {
                invalidate()
                return
            }
            flushRender()
        }

        override fun beginBatchEdit(): Boolean {
            if (!current) return false
            super.beginBatchEdit()
            return batch.begin()
        }

        fun commitAll(): Boolean {
            batch.reset()
            return finishComposingText()
        }

        override fun endBatchEdit(): Boolean {
            if (!current) return false
            super.endBatchEdit()
            val (stillInBatch, shouldFlush) = batch.end()
            if (shouldFlush) flushCommitted(force = true)
            return stillInBatch
        }

        override fun setSelection(start: Int, end: Int): Boolean {
            if (!current) return false
            if (!super.setSelection(start, end)) return false
            render()
            return true
        }

        @RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
        override fun replaceText(
            start: Int,
            end: Int,
            text: CharSequence,
            newCursorPosition: Int,
            textAttribute: TextAttribute?,
        ): Boolean {
            if (!current) return false
            ensureFocused()
            if (!super.replaceText(start, end, text, newCursorPosition, textAttribute)) return false
            return flushCommitted(force = !textInput)
        }

        override fun requestCursorUpdates(mode: Int): Boolean {
            if (!current) return false
            cursorUpdates = mode and InputConnection.CURSOR_UPDATE_MONITOR != 0
            if (mode and InputConnection.CURSOR_UPDATE_IMMEDIATE != 0) {
                lastAnchor = null
                notifyCursor()
            }
            return true
        }

        override fun requestCursorUpdates(mode: Int, filter: Int) = requestCursorUpdates(mode)

        override fun setComposingText(text: CharSequence?, cursor: Int): Boolean {
            if (!current || text == null) return false
            ensureFocused()
            if (shouldCommitStickyModifiedComposing(text, preedit, hasStickyModifier())) {
                clearPending()
                preedit = ""
                val sent = target.commitText(text, 1)
                inputManager.updateSelection(this@PtyView, 0, 0, -1, -1)
                inputManager.restartInput(this@PtyView)
                invalidate()
                return sent
            }
            if (!super.setComposingText(text, cursor)) return false
            render()
            return true
        }

        override fun setComposingRegion(start: Int, end: Int): Boolean {
            if (!current) return false
            if (!super.setComposingRegion(start, end)) return false
            render()
            return true
        }

        private fun flushCommitted(force: Boolean = false): Boolean {
            val pending = editable ?: return false
            if (!force && !batch.shouldFlushNow()) {
                preedit = pending.toString()
                invalidate()
                return true
            }
            if (force) batch.reset()
            val split = splitCommittedPrefix(
                pending.toString(),
                getComposingSpanStart(pending),
                getComposingSpanEnd(pending),
            )
            if (split.consumeCount > 0) {
                pending.delete(0, split.consumeCount)
                if (pending.isEmpty()) Selection.setSelection(pending, 0)
            }
            flushRender()
            return split.committed.isEmpty() || target.commitText(split.committed, 1)
        }

        override fun commitText(text: CharSequence?, cursor: Int): Boolean {
            if (!current || text == null) return false
            ensureFocused()
            // Fast path: in command mode (or with an armed sticky Ctrl/Alt modifier and no active
            // preedit), deliver committed text straight to the PTY so an unbalanced IME batch can
            // never swallow keystrokes.
            if (preedit.isEmpty() && (!textInput || hasStickyModifier()) && text.isNotEmpty()) {
                clearPending()
                preedit = ""
                val sent = target.commitText(text, 1)
                inputManager.updateSelection(this@PtyView, 0, 0, -1, -1)
                invalidate()
                return sent
            }
            if (!super.commitText(text, cursor)) return false
            return flushCommitted(force = false)
        }

        override fun finishComposingText(): Boolean {
            if (!current || !super.finishComposingText()) return false
            return flushCommitted(force = true)
        }

        override fun deleteSurroundingText(left: Int, right: Int): Boolean = delete(left, right, false)
        override fun deleteSurroundingTextInCodePoints(left: Int, right: Int): Boolean = delete(left, right, true)

        private fun delete(left: Int, right: Int, points: Boolean): Boolean {
            if (!current || left < 0 || right < 0) return false
            ensureFocused()
            val pending = editable ?: return false
            if (pending.isNotEmpty()) {
                val caret = Selection.getSelectionEnd(pending).coerceIn(0, pending.length)
                val start = if (points) Character.offsetByCodePoints(pending, caret,
                    -minOf(left, Character.codePointCount(pending, 0, caret))) else (caret - left).coerceAtLeast(0)
                val end = if (points) Character.offsetByCodePoints(pending, caret,
                    minOf(right, Character.codePointCount(pending, caret, pending.length)))
                    else caret + minOf(right, pending.length - caret)
                pending.delete(start, end)
                render()
                return true
            }
            // Some keyboards request the entire surrounding buffer with MAX_VALUE.
            if (left > 4096 || right > 4096) return false
            repeat(left) { press(KeyEvent.KEYCODE_DEL) }
            repeat(right) { press(KeyEvent.KEYCODE_FORWARD_DEL) }
            return true
        }

        private fun press(key: Int) {
            this@PtyView.onKeyDown(key, KeyEvent(KeyEvent.ACTION_DOWN, key))
            this@PtyView.onKeyUp(key, KeyEvent(KeyEvent.ACTION_UP, key))
        }

        override fun performEditorAction(action: Int): Boolean {
            if (!current) return false
            ensureFocused()
            if (preedit.isNotEmpty()) return finishComposingText()
            press(KeyEvent.KEYCODE_ENTER)
            return true
        }

        override fun sendKeyEvent(event: KeyEvent): Boolean {
            if (!current) return false
            ensureFocused()
            if (event.action == KeyEvent.ACTION_MULTIPLE && event.keyCode == KeyEvent.KEYCODE_UNKNOWN) {
                val chars = event.characters
                if (!chars.isNullOrEmpty()) {
                    if (preedit.isNotEmpty()) finishComposingText()
                    return target.commitText(chars, 1)
                }
            }
            if (event.action == KeyEvent.ACTION_UP && consumedComposingKeys.remove(event.keyCode)) {
                return true
            }
            if (event.action == KeyEvent.ACTION_DOWN && preedit.isNotEmpty()) when (event.keyCode) {
                KeyEvent.KEYCODE_DEL -> {
                    consumedComposingKeys.add(event.keyCode)
                    return delete(1, 0, true)
                }
                KeyEvent.KEYCODE_FORWARD_DEL -> {
                    consumedComposingKeys.add(event.keyCode)
                    return delete(0, 1, true)
                }
                KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                    consumedComposingKeys.add(event.keyCode)
                    return finishComposingText()
                }
                KeyEvent.KEYCODE_ESCAPE -> {
                    consumedComposingKeys.add(event.keyCode)
                    return setComposingText("", 1)
                }
                KeyEvent.KEYCODE_TAB -> {
                    finishComposingText()
                }
            }
            return this@PtyView.dispatchKeyEvent(event)
        }

        override fun closeConnection() {
            if (editor === this) abandon()
            super.closeConnection()
            target.closeConnection()
        }
    }
}
