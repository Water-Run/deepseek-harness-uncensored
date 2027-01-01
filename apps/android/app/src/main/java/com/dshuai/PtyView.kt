package com.dshuai

import android.content.Context
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.text.Selection
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.ViewConfiguration
import android.view.inputmethod.BaseInputConnection
import android.view.inputmethod.CursorAnchorInfo
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
import android.view.inputmethod.TextAttribute
import android.widget.OverScroller
import androidx.annotation.RequiresApi
import androidx.core.graphics.ColorUtils
import com.termux.terminal.TerminalSession
import com.termux.terminal.TextStyle
import com.termux.view.TerminalView
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt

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
    private var currentTextSizePx = 0
    private var panX = 0f
    private val panScroller = OverScroller(context)
    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private var panVelocity: VelocityTracker? = null
    private var panDownX = 0f
    private var panDownY = 0f
    private var panLastX = 0f
    private var panCandidate = false
    private var panning = false
    private var scrollbarAlpha = 0f
    private var lastCursorCol = -1
    private var lastGridCols = -1
    private var lastGridRows = -1
    private val scrollbarPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val scrollbarRect = RectF()
    private val fadeScrollbar = Runnable {
        scrollbarAlpha = 0f
        invalidate()
    }
    private val flingPanRunnable = object : Runnable {
        override fun run() {
            if (!panScroller.computeScrollOffset()) return
            setPanX(panScroller.currX.toFloat(), showBar = true)
            if (!panScroller.isFinished) postOnAnimation(this)
        }
    }
    var minColumns: Int = 0
        set(value) {
            val clamped = value.coerceAtLeast(0)
            if (field == clamped) return
            field = clamped
            panScroller.abortAnimation()
            removeCallbacks(flingPanRunnable)
            updateSize()
        }
    var onGridSizeChanged: ((cols: Int, rows: Int) -> Unit)? = null
    var hasStickyModifier: () -> Boolean = { false }
    var textInput = false
        private set

    private val contentWidthPx: Float
        get() {
            val emu = mEmulator ?: return 0f
            val renderer = mRenderer ?: return 0f
            return emu.mColumns * renderer.fontWidth
        }

    val maxPanX: Float
        get() = (contentWidthPx - width).coerceAtLeast(0f)

    val isWidePanActive: Boolean
        get() = maxPanX > 1f

    init {
        importantForAutofill = IMPORTANT_FOR_AUTOFILL_NO
    }

    private fun showScrollbarTemporarily() {
        removeCallbacks(fadeScrollbar)
        scrollbarAlpha = 1f
        postDelayed(fadeScrollbar, 950L)
        invalidate()
    }

    private fun setPanX(next: Float, showBar: Boolean = true) {
        val clamped = clampTerminalPanX(next, contentWidthPx, width.toFloat())
        if (clamped != panX) {
            panX = clamped
            if (showBar) showScrollbarTemporarily() else invalidate()
        } else if (showBar && isWidePanActive) {
            showScrollbarTemporarily()
        }
    }

    private fun stopPanTracking() {
        panCandidate = false
        panning = false
        panVelocity?.recycle()
        panVelocity = null
    }

    private fun fontLineSpacingAndAscent(): Int {
        val size = currentTextSizePx
        if (size <= 0) return 0
        val metrics = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.MONOSPACE
            textSize = size.toFloat()
        }
        val lineSpacing = ceil(metrics.fontSpacing.toDouble()).toInt()
        val ascent = ceil(metrics.ascent().toDouble()).toInt()
        return lineSpacing + ascent
    }

    override fun setTextSize(textSize: Int) {
        currentTextSizePx = textSize
        super.setTextSize(textSize)
    }

    override fun updateSize() {
        val viewWidth = width
        val viewHeight = height
        val session = mTermSession
        val renderer = mRenderer
        if (viewWidth == 0 || viewHeight == 0 || session == null || renderer == null) return
        val targetCols = effectiveTerminalColumns(viewWidth, renderer.fontWidth, minColumns)
        val naturalCols = effectiveTerminalColumns(viewWidth, renderer.fontWidth, 0)
        if (mEmulator == null || targetCols <= naturalCols) {
            super.updateSize()
            if (mEmulator != null && targetCols > mEmulator.mColumns) {
                session.updateSize(targetCols, mEmulator.mRows, renderer.fontWidth.toInt(), renderer.fontLineSpacing)
                mEmulator = session.emulator
                mClient?.onEmulatorSet()
                invalidate()
            }
        } else {
            val lineSpacing = renderer.fontLineSpacing.coerceAtLeast(1)
            val newRows = maxOf(4, (viewHeight - fontLineSpacingAndAscent()) / lineSpacing)
            if (targetCols != mEmulator.mColumns || newRows != mEmulator.mRows) {
                session.updateSize(targetCols, newRows, renderer.fontWidth.toInt(), lineSpacing)
                mEmulator = session.emulator
                mClient?.onEmulatorSet()
                invalidate()
            }
        }
        panX = clampTerminalPanX(panX, contentWidthPx, viewWidth.toFloat())
        mEmulator?.let { emu ->
            if (emu.mColumns != lastGridCols || emu.mRows != lastGridRows) {
                lastGridCols = emu.mColumns
                lastGridRows = emu.mRows
                onGridSizeChanged?.invoke(emu.mColumns, emu.mRows)
            }
        }
    }

    override fun onScreenUpdated(skipScrolling: Boolean) {
        super.onScreenUpdated(skipScrolling)
        val emu = mEmulator ?: return
        val renderer = mRenderer ?: return
        val col = emu.cursorCol
        if (isWidePanActive && !panning && panScroller.isFinished && !emu.isAlternateBufferActive && col != lastCursorCol) {
            lastCursorCol = col
            val next = followCursorPanX(panX, col, renderer.fontWidth, contentWidthPx, width.toFloat())
            if (next != panX) {
                panX = next
                showScrollbarTemporarily()
            }
        } else {
            lastCursorCol = col
        }
    }

    override fun canScrollHorizontally(direction: Int): Boolean {
        val max = maxPanX
        if (max <= 1f) return false
        return if (direction > 0) panX < max - 1f else panX > 1f
    }

    override fun getColumnAndRow(event: MotionEvent, relativeToScroll: Boolean): IntArray {
        val base = super.getColumnAndRow(event, relativeToScroll)
        val renderer = mRenderer ?: return base
        val maxCol = ((mEmulator?.mColumns ?: 1) - 1).coerceAtLeast(0)
        base[0] = ((event.x + panX) / renderer.fontWidth).toInt().coerceIn(0, maxCol)
        return base
    }

    /**
     * The logical line under a tap, or null on empty space and while a full-screen program tracks the mouse,
     * because that program owns the tap.
     */
    fun hitAt(event: MotionEvent): TerminalHit? {
        val terminal = mEmulator ?: return null
        if (mRenderer == null || terminal.isMouseTrackingActive) return null
        if (event.x + panX >= contentWidthPx) return null
        val (column, row) = getColumnAndRow(event, true)
        val screen = terminal.screen
        val top = -screen.activeTranscriptRows
        val bottom = terminal.mRows - 1
        if (row !in top..bottom) return null
        var first = row
        while (first > top && row - first < MAX_WRAPPED_ROWS && screen.getLineWrap(first - 1)) first--
        var last = row
        while (last < bottom && last - row < MAX_WRAPPED_ROWS && screen.getLineWrap(last)) last++
        val text = StringBuilder()
        var index = 0
        for (current in first..last) {
            val line = screen.allocateFullLineIfNecessary(screen.externalToInternalRow(current))
            if (current == row) index = text.length + line.findStartOfColumn(column)
            text.append(line.mText, 0, line.spaceUsed)
        }
        if (index >= text.length || text[index].isWhitespace()) return null
        return TerminalHit(text.toString(), index, typing = terminal.cursorRow in first..last)
    }

    override fun getCursorX(x: Float): Int {
        val renderer = mRenderer ?: return super.getCursorX(x)
        return ((x + panX) / renderer.fontWidth).toInt()
    }

    override fun getPointX(cx: Int): Int =
        (super.getPointX(cx) - panX).roundToInt()

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!isWidePanActive || isSelectingText || event.isFromSource(InputDevice.SOURCE_MOUSE)) {
            if (panning || panCandidate) stopPanTracking()
            return super.onTouchEvent(event)
        }
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                panScroller.abortAnimation()
                removeCallbacks(flingPanRunnable)
                panDownX = event.x
                panDownY = event.y
                panLastX = event.x
                panCandidate = true
                panning = false
                panVelocity?.recycle()
                panVelocity = VelocityTracker.obtain().apply { addMovement(event) }
                return super.onTouchEvent(event)
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                // Multi-touch belongs to pinch-to-zoom; cancel horizontal pan immediately.
                stopPanTracking()
                return super.onTouchEvent(event)
            }
            MotionEvent.ACTION_MOVE -> {
                panVelocity?.addMovement(event)
                if (!panning && panCandidate) {
                    val dx = event.x - panDownX
                    val dy = event.y - panDownY
                    if (abs(dy) > touchSlop && abs(dy) > abs(dx) * 1.1f) {
                        panCandidate = false
                    } else if (abs(dx) > touchSlop && abs(dx) > abs(dy) * 1.15f) {
                        val direction = if (dx < 0f) 1 else -1
                        if (canScrollHorizontally(direction)) {
                            panning = true
                            parent?.requestDisallowInterceptTouchEvent(true)
                            val cancel = MotionEvent.obtain(event).apply { action = MotionEvent.ACTION_CANCEL }
                            try { super.onTouchEvent(cancel) } finally { cancel.recycle() }
                            setPanX(panX - (event.x - panLastX))
                            panLastX = event.x
                            return true
                        } else {
                            panCandidate = false
                        }
                    }
                }
                if (panning) {
                    setPanX(panX - (event.x - panLastX))
                    panLastX = event.x
                    return true
                }
                return super.onTouchEvent(event)
            }
            MotionEvent.ACTION_UP -> {
                if (panning) {
                    panVelocity?.addMovement(event)
                    val vc = ViewConfiguration.get(context)
                    panVelocity?.computeCurrentVelocity(1000, vc.scaledMaximumFlingVelocity.toFloat())
                    val vx = panVelocity?.xVelocity ?: 0f
                    stopPanTracking()
                    if (abs(vx) > vc.scaledMinimumFlingVelocity) {
                        panScroller.fling(panX.roundToInt(), 0, -vx.roundToInt(), 0, 0, maxPanX.roundToInt(), 0, 0)
                        postOnAnimation(flingPanRunnable)
                    }
                    return true
                }
                stopPanTracking()
                return super.onTouchEvent(event)
            }
            MotionEvent.ACTION_CANCEL -> {
                val wasPanning = panning
                stopPanTracking()
                return if (wasPanning) true else super.onTouchEvent(event)
            }
        }
        return super.onTouchEvent(event)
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
        if (mTermSession !== session) {
            panScroller.abortAnimation()
            removeCallbacks(flingPanRunnable)
            panX = 0f
            lastCursorCol = -1
            lastGridCols = -1
            lastGridRows = -1
            attachSession(session)
        }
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
        panScroller.abortAnimation()
        removeCallbacks(flingPanRunnable)
        removeCallbacks(fadeScrollbar)
        stopPanTracking()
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
        val terminal = mEmulator
        if (terminal != null && panX != 0f) {
            canvas.drawColor(terminal.mColors.mCurrentColors[TextStyle.COLOR_INDEX_BACKGROUND])
            canvas.save()
            canvas.translate(-panX, 0f)
            super.onDraw(canvas)
            canvas.restore()
        } else {
            super.onDraw(canvas)
        }
        if (terminal == null) return
        // A hardware IME can keep all preedit text in its own floating candidate window.
        if (cursorUpdates) notifyCursor()
        if (preedit.isNotEmpty() && width > 0) {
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
        if (isWidePanActive && scrollbarAlpha > 0f && width > 0 && height > 0) {
            val totalWidth = contentWidthPx
            val inset = context.dp(6).toFloat()
            val trackWidth = (width - inset * 2f).coerceAtLeast(1f)
            val thumbWidth = (trackWidth * (width / totalWidth)).coerceIn(context.dp(28).toFloat(), trackWidth)
            val ratio = (panX / maxPanX).coerceIn(0f, 1f)
            val thumbLeft = inset + (trackWidth - thumbWidth) * ratio
            val barHeight = context.dp(3).toFloat()
            val bottom = height - context.dp(2).toFloat()
            scrollbarRect.set(thumbLeft, bottom - barHeight, thumbLeft + thumbWidth, bottom)
            val fg = terminal.mColors.mCurrentColors[TextStyle.COLOR_INDEX_FOREGROUND]
            scrollbarPaint.color = ColorUtils.setAlphaComponent(fg, (scrollbarAlpha * 110f).roundToInt())
            canvas.drawRoundRect(scrollbarRect, barHeight / 2f, barHeight / 2f, scrollbarPaint)
        }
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

    private companion object {
        /** Bounds the joined line when a program prints megabytes without a newline. */
        const val MAX_WRAPPED_ROWS = 64
    }
}
