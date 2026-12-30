package com.dshuai

import android.animation.ValueAnimator
import android.content.Context
import android.content.res.Configuration
import android.view.InputDevice
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import kotlin.math.abs
import kotlin.math.min

/** Three permanent children. A drag translates them together without detaching a WebView or changing PTY size. */
internal class PanelDeck(context: Context) : FrameLayout(context) {
    var compactLandscape = false
        set(value) {
            if (field != value) { field = value; lastWidth = -1; requestLayout() }
        }
    var allowFullSwipe = true
    var active = 0
        private set
    var pages = listOf(2, 0, 1)
        private set
    val pageIndex get() = pages.indexOf(active)
    var onLayoutChanged: () -> Unit = {}
    var onOffset: (Float) -> Unit = {}
    var canSwipe: (Int) -> Boolean = { true }
    var onTouchDown: ((Int) -> Unit)? = null
    var onTouchEnd: (() -> Unit)? = null
    var waitForSwipeDecision: (Int) -> Boolean = { false }
    val wide get() = !compactLandscape && width >= context.dp(840)
    private var startX = 0f
    private var startY = 0f
    private var tracking = false
    private var dragging = false
    private var lastWidth = -1
    private var startPage = 0
    private var position = pageIndex.toFloat()
    private var animation: ValueAnimator? = null
    private var config = ViewConfiguration.get(context)
    private val slop get() = config.scaledTouchSlop
    private var velocity: VelocityTracker? = null
    private val emphasizedInterpolator = PathInterpolator(0.2f, 0f, 0f, 1f)
    private val emphasizedDecelerate = PathInterpolator(0.05f, 0.7f, 0.1f, 1f)

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        config = ViewConfiguration.get(context)
        lastWidth = -1
        requestLayout()
    }

    fun configure(enabled: PanelPreferences) {
        pages = enabled.order
        show(if (active in pages) active else 0, animate = false)
    }

    fun step(direction: Int) {
        show(pages[(pageIndex + direction).coerceIn(pages.indices)])
    }

    fun show(index: Int, animate: Boolean = true) {
        if (index !in pages) return
        val old = active
        active = index
        stopTracking()
        animation?.cancel()
        if (!animate || width == 0 || abs(position - pageIndex) > 1.01f) {
            arrange(width)
            if (animate && old != index && ValueAnimator.areAnimatorsEnabled()) {
                val child = getChildAt(index)
                child.translationX = context.dp(30).toFloat() * if (pageIndex > pages.indexOf(old)) 1 else -1
                child.alpha = 0.85f
                child.animate()
                    .translationX(0f)
                    .alpha(1f)
                    .setDuration(250L)
                    .setInterpolator(emphasizedDecelerate)
                    .start()
            }
        } else {
            settle()
            getChildAt(index).visibility = VISIBLE
        }
        onLayoutChanged()
    }

    fun preview(delta: Float) {
        if (width == 0) return
        animation?.cancel()
        translate((pageIndex - (delta / (width * .65f)).coerceIn(-1f, 1f)).coerceIn(0f, pages.lastIndex.toFloat()))
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        if (width != lastWidth) {
            lastWidth = width
            animation?.cancel()
            stopTracking()
            arrange(width)
            post { onLayoutChanged() }
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    private fun arrange(width: Int) {
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            child.animate().cancel()
            child.translationX = 0f
            child.alpha = 1f
            val displayed = active == i
            child.visibility = when { i !in pages -> GONE; displayed -> VISIBLE; else -> INVISIBLE }
            child.importantForAccessibility = if (displayed) IMPORTANT_FOR_ACCESSIBILITY_AUTO
                else IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        }
        position = pageIndex.toFloat()
        onOffset(position)
    }

    private fun translate(to: Float) {
        position = to
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            val index = pages.indexOf(i)
            if (index < 0) continue
            val offset = index - to
            child.translationX = offset * width
            // The animator can repeat its first frame. Hiding a just-focused target transfers input to the header.
            child.visibility = if (i == active || abs(offset) < 1f) VISIBLE else INVISIBLE
            child.importantForAccessibility = if (i == active) IMPORTANT_FOR_ACCESSIBILITY_AUTO
                else IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        }
        onOffset(to)
    }

    private fun settle() {
        animation?.cancel()
        if (position == pageIndex.toFloat() || !ValueAnimator.areAnimatorsEnabled()) {
            translate(pageIndex.toFloat())
            return
        }
        animation = ValueAnimator.ofFloat(position, pageIndex.toFloat()).apply {
            duration = (160 + 140 * abs(pageIndex - position)).toLong()
            interpolator = emphasizedInterpolator
            addUpdateListener { translate(it.animatedValue as Float) }
            start()
        }
    }

    private fun nestedScroll(view: View, x: Float, y: Float, direction: Int): Boolean {
        if (view.canScrollHorizontally(direction)) return true
        if (view !is ViewGroup) return false
        for (i in view.childCount - 1 downTo 0) {
            val child = view.getChildAt(i)
            val localX = x + view.scrollX - child.x
            val localY = y + view.scrollY - child.y
            if (child.visibility == VISIBLE && localX >= 0 && localY >= 0 &&
                localX < child.width && localY < child.height && nestedScroll(child, localX, localY, direction)) return true
        }
        return false
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        val handled = super.dispatchTouchEvent(event)
        if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
            onTouchEnd?.invoke()
        }
        return handled
    }

    override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                stopTracking()
                startX = event.x
                startY = event.y
                startPage = pageIndex
                val pointer = event.getToolType(0) == MotionEvent.TOOL_TYPE_MOUSE ||
                    event.isFromSource(InputDevice.SOURCE_MOUSE)
                val edge = context.dp(26)
                tracking = !pointer && pages.size > 1 && width > 0 &&
                    (allowFullSwipe || startX < edge || startX > width - edge)
                if (tracking) {
                    onTouchDown?.invoke(active)
                    velocity = VelocityTracker.obtain().apply { addMovement(event) }
                }
            }
            MotionEvent.ACTION_MOVE -> if (tracking) {
                velocity?.addMovement(event)
                val dx = event.x - startX
                val dy = event.y - startY
                if (abs(dy) > slop && abs(dy) > abs(dx)) stopTracking()
                else if (abs(dx) > slop * 1.5f && abs(dx) > 1.5f * abs(dy)) {
                    if (waitForSwipeDecision(active)) return false
                    val direction = if (dx < 0) 1 else -1
                    if (startPage + direction !in pages.indices || !canSwipe(active) ||
                        nestedScroll(getChildAt(active), startX, startY, direction)) {
                        stopTracking()
                        return false
                    }
                    animation?.cancel()
                    getChildAt(active).animate().cancel()
                    dragging = true
                    parent?.requestDisallowInterceptTouchEvent(true)
                    drag(dx)
                    return true
                }
            }
            MotionEvent.ACTION_POINTER_DOWN, MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_UP -> stopTracking()
        }
        return false
    }

    private fun drag(dx: Float) {
        translate((startPage - (dx / width).coerceIn(-1f, 1f)).coerceIn(0f, pages.lastIndex.toFloat()))
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!dragging) {
            if (!tracking) return super.onTouchEvent(event)
            if (event.actionMasked == MotionEvent.ACTION_UP) performClick()
            if (event.actionMasked != MotionEvent.ACTION_DOWN) onInterceptTouchEvent(event)
            return true
        }
        velocity?.addMovement(event)
        val dx = event.x - startX
        when (event.actionMasked) {
            MotionEvent.ACTION_MOVE -> drag(dx)
            MotionEvent.ACTION_CANCEL, MotionEvent.ACTION_POINTER_DOWN -> {
                stopTracking()
                settle()
            }
            MotionEvent.ACTION_UP -> {
                velocity?.computeCurrentVelocity(1000, config.scaledMaximumFlingVelocity.toFloat())
                val vx = velocity?.xVelocity ?: 0f
                val fling = abs(vx) > context.dp(500) && abs(dx) > slop * 2
                val offset = if (fling) -vx else -dx
                val change = fling || abs(dx) > min(width * .26f, context.dp(116).toFloat())
                val target = if (change) startPage + if (offset > 0) 1 else -1 else startPage
                show(pages[target.coerceIn(pages.indices)])
            }
        }
        return true
    }

    override fun performClick(): Boolean = super.performClick()

    private fun stopTracking() {
        tracking = false
        dragging = false
        velocity?.recycle()
        velocity = null
    }

    override fun onDetachedFromWindow() {
        stopTracking()
        animation?.cancel()
        super.onDetachedFromWindow()
    }
}
