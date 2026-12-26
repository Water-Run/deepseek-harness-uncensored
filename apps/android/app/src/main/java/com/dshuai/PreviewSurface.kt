package com.dshuai

import android.content.Context
import android.view.GestureDetector
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.widget.FrameLayout
import android.widget.ImageView
import kotlin.math.abs

/** Images and PDF pages share a fixed touch area, independent of image zoom and translation. */
internal class PreviewSurface(
    context: Context,
    private val label: String,
    private val move: (Int) -> Unit,
) : FrameLayout(context) {
    val image = ImageView(context).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
    private var factor = 1f
    private val zoom = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScale(detector: ScaleGestureDetector): Boolean {
            scale(factor * detector.scaleFactor)
            return true
        }
    })
    private val gestures = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent) = true
        override fun onDoubleTap(e: MotionEvent) = performClick()
        override fun onScroll(e1: MotionEvent?, e2: MotionEvent, dx: Float, dy: Float): Boolean {
            if (factor <= 1f || zoom.isInProgress) return false
            pan(dx, dy)
            return true
        }
        override fun onFling(e1: MotionEvent?, e2: MotionEvent, vx: Float, vy: Float): Boolean {
            if (factor > 1f || zoom.isInProgress || abs(vx) < abs(vy) * 1.5f || abs(vx) < context.dp(250)) return false
            move(if (vx < 0) 1 else -1)
            return true
        }
    })

    init {
        addView(image)
        isFocusable = true
        scale(1f)
        setOnClickListener { scale(if (factor > 1f) 1f else 2f) }
    }

    private fun scale(value: Float) {
        factor = value.coerceIn(1f, 6f)
        image.scaleX = factor
        image.scaleY = factor
        pan(0f, 0f)
        contentDescription = context.getString(if (factor > 1f) R.string.preview_fit else R.string.preview_zoom, label)
    }

    private fun pan(dx: Float, dy: Float) {
        val x = width * (factor - 1) / 2
        val y = height * (factor - 1) / 2
        image.translationX = (image.translationX - dx).coerceIn(-x, x)
        image.translationY = (image.translationY - dy).coerceIn(-y, y)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        pan(0f, 0f)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        zoom.onTouchEvent(event)
        gestures.onTouchEvent(event)
        return true
    }

    override fun performClick() = super.performClick()

    fun shortcut(event: KeyEvent): Boolean {
        if (event.isCtrlPressed && !event.isAltPressed && !event.isMetaPressed) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_PLUS, KeyEvent.KEYCODE_EQUALS, KeyEvent.KEYCODE_NUMPAD_ADD -> scale(factor * 1.25f)
                KeyEvent.KEYCODE_MINUS, KeyEvent.KEYCODE_NUMPAD_SUBTRACT -> scale(factor / 1.25f)
                KeyEvent.KEYCODE_0, KeyEvent.KEYCODE_NUMPAD_0 -> scale(1f)
                else -> return false
            }
            return true
        }
        if (!event.hasNoModifiers()) return false
        when (event.keyCode) {
            KeyEvent.KEYCODE_PAGE_UP -> move(-1)
            KeyEvent.KEYCODE_PAGE_DOWN -> move(1)
            else -> return false
        }
        return true
    }
}
