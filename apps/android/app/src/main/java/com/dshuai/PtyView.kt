package com.dshuai

import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.text.InputType
import android.text.Selection
import android.view.KeyEvent
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.CursorAnchorInfo
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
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
    var textInput = false
        private set

    init {
        importantForAutofill = IMPORTANT_FOR_AUTOFILL_NO
    }

    private fun abandon() {
        editor = null
        preedit = ""
        cursorUpdates = false
        lastAnchor = null
        invalidate()
    }

    fun connect(session: TerminalSession, useTextInput: Boolean) {
        if (mTermSession === session && textInput == useTextInput) return
        abandon()
        textInput = useTextInput
        if (mTermSession !== session) attachSession(session)
        if (hasFocus()) inputManager.restartInput(this)
    }

    val composing get() = preedit.isNotEmpty()

    override fun onFocusChanged(gainFocus: Boolean, direction: Int, previouslyFocusedRect: Rect?) {
        if (!gainFocus) abandon()
        super.onFocusChanged(gainFocus, direction, previouslyFocusedRect)
    }

    override fun onDetachedFromWindow() {
        abandon()
        super.onDetachedFromWindow()
    }

    override fun onCreateInputConnection(attrs: EditorInfo): InputConnection? {
        abandon()
        val session = mTermSession ?: return null
        val target = super.onCreateInputConnection(attrs) ?: return null
        // Keep the complete keystroke sequence in the IME. Intercepting only punctuation can
        // put flags ahead of pending letters when a hardware keyboard types quickly.
        val variation = if (textInput) InputType.TYPE_TEXT_VARIATION_NORMAL else InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
        attrs.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or variation
        attrs.imeOptions = EditorInfo.IME_FLAG_NO_FULLSCREEN or EditorInfo.IME_FLAG_NO_EXTRACT_UI or
            EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING or EditorInfo.IME_FLAG_NO_ENTER_ACTION
        attrs.initialSelStart = 0
        attrs.initialSelEnd = 0
        return Editor(session, target).also { editor = it }
    }

    private fun notifyCursor() {
        val terminal = mEmulator ?: return
        if (!isShown || !hasFocus()) return
        getLocationOnScreen(screenPosition)
        val matrix = Matrix().apply { setTranslate(screenPosition[0].toFloat(), screenPosition[1].toFloat()) }
        val row = getPointY(terminal.cursorRow).toFloat()
        val line = mRenderer.fontLineSpacing.toFloat()
        val offset = getPointX(terminal.cursorCol).toFloat()
        val info = CursorAnchorInfo.Builder().setMatrix(matrix)
            .setSelectionRange(preedit.length, preedit.length)
            .setInsertionMarkerLocation(offset, row, row + line * .8f, row + line, CursorAnchorInfo.FLAG_HAS_VISIBLE_REGION)
        if (preedit.isNotEmpty()) info.setComposingText(0, preedit)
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
        val position = (width - paint.measureText(preedit)).coerceAtMost(x)
        val end = (position + paint.measureText(preedit)).coerceAtMost(width.toFloat())
        paint.color = colors[TextStyle.COLOR_INDEX_BACKGROUND]
        canvas.drawRect(position, y, end, y + size, paint)
        paint.color = colors[TextStyle.COLOR_INDEX_CURSOR]
        canvas.drawText(preedit, position, y + size * .8f, paint)
        canvas.drawRect(position, y + size - context.dp(1), end, y + size, paint)
    }

    private inner class Editor(
        private val owner: TerminalSession,
        private val target: InputConnection,
    ) : BaseInputConnection(this@PtyView, true) {
        private val current get() = editor === this && owner === mTermSession && owner.isRunning &&
            this@PtyView.hasFocus() && this@PtyView.isShown

        private fun render() {
            val pending = editable ?: return
            preedit = pending.toString()
            val start = Selection.getSelectionStart(pending).coerceAtLeast(0)
            val end = Selection.getSelectionEnd(pending).coerceAtLeast(0)
            inputManager.updateSelection(this@PtyView, start, end, if (pending.isEmpty()) -1 else 0,
                if (pending.isEmpty()) -1 else pending.length)
            if (cursorUpdates) notifyCursor()
            invalidate()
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
            if (!super.setComposingText(text, cursor)) return false
            render()
            return true
        }

        private fun flush(): Boolean {
            val pending = editable ?: return false
            val value = pending.toString()
            pending.clear()
            Selection.setSelection(pending, 0)
            render()
            return value.isEmpty() || target.commitText(value, 1)
        }

        override fun commitText(text: CharSequence?, cursor: Int): Boolean {
            if (!current || text == null || !super.commitText(text, cursor)) return false
            return flush()
        }

        override fun finishComposingText(): Boolean {
            if (!current || !super.finishComposingText()) return false
            return flush()
        }

        override fun deleteSurroundingText(left: Int, right: Int): Boolean = delete(left, right, false)
        override fun deleteSurroundingTextInCodePoints(left: Int, right: Int): Boolean = delete(left, right, true)

        private fun delete(left: Int, right: Int, points: Boolean): Boolean {
            if (!current || left < 0 || right < 0) return false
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
            if (preedit.isNotEmpty()) return finishComposingText()
            press(KeyEvent.KEYCODE_ENTER)
            return true
        }

        override fun sendKeyEvent(event: KeyEvent): Boolean {
            if (!current) return false
            if (event.action == KeyEvent.ACTION_DOWN && preedit.isNotEmpty()) when (event.keyCode) {
                KeyEvent.KEYCODE_DEL -> return delete(1, 0, true)
                KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> return finishComposingText()
                KeyEvent.KEYCODE_ESCAPE -> return setComposingText("", 1)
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
