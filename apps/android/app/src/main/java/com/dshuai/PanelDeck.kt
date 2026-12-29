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
    var splitEnabled = false
        private set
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
    var secondary = 2
        private set
    private val leftSide get() = if (secondary == 2) 2 else 0
    private val rightSide get() = if (secondary == 1) 1 else 0
    var onLayoutChanged: () -> Unit = {}
    var onSideSelected: () -> Unit = {}
    var onOffset: (Float) -> Unit = {}
    var canSwipe: (Int) -> Boolean = { true }
    val wide get() = !compactLandscape && width >= context.dp(840)
    val paired get() = wide && splitEnabled && pages.size > 1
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

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        config = ViewConfiguration.get(context)
        lastWidth = -1
        requestLayout()
    }

    fun configure(enabled: PanelPreferences) {
        pages = enabled.order
        if (secondary !in pages || secondary == 0) secondary = pages.firstOrNull { it != 0 } ?: 0
        show(if (active in pages) active else 0, animate = false)
    }

    fun setSplit(enabled: Boolean, page: Int = active) {
        splitEnabled = enabled
        // Both entering and leaving split view change child margins, even when the window width is unchanged.
        show(page, animate = false)
    }

    fun step(direction: Int) {
        show(pages[(pageIndex + direction).coerceIn(pages.indices)])
    }

    private fun selectSide(index: Int) {
        if (!paired || index == active || (index != 0 && index != secondary)) return
        active = index
        position = pageIndex.toFloat()
        onOffset(position)
        // A touch in the other column must not reload its list or dismiss its text editor.
        onSideSelected()
    }

    override fun requestChildFocus(child: View, focused: View) {
        super.requestChildFocus(child, focused)
        selectSide(indexOfChild(child))
    }

    fun show(index: Int, animate: Boolean = true) {
        if (index !in pages) return
        val old = active
        active = index
        if (active > 0) secondary = active
        stopTracking()
        animation?.cancel()
        if (paired || !animate || width == 0 || abs(position - pageIndex) > 1.01f) {
            arrange(width)
            if (animate && old != index && !paired && ValueAnimator.areAnimatorsEnabled()) {
                val child = getChildAt(index)
                child.translationX = context.dp(30).toFloat() * if (pageIndex > pages.indexOf(old)) 1 else -1
                child.animate().translationX(0f).setDuration(145).start()
            }
        } else {
            settle()
            getChildAt(index).visibility = VISIBLE
        }
        onLayoutChanged()
    }

    fun preview(delta: Float) {
        if (paired || width == 0) return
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
        val pair = !compactLandscape && width >= context.dp(840) && splitEnabled && pages.size > 1
        val half = width / 2
        for (i in 0 until childCount) {
            val child = getChildAt(i)
            child.animate().cancel()
            child.translationX = 0f
            val displayed = if (pair) i == 0 || i == secondary else active == i
            child.visibility = when { i !in pages -> GONE; displayed -> VISIBLE; else -> INVISIBLE }
            child.importantForAccessibility = if (displayed) IMPORTANT_FOR_ACCESSIBILITY_AUTO
                else IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            val left = if (pair && i == rightSide) half + context.dp(1) else 0
            val right = if (pair && i == leftSide) width - half else 0
            val params = child.layoutParams as LayoutParams
            if (params.leftMargin != left || params.rightMargin != right) {
                params.leftMargin = left
                params.rightMargin = right
                child.layoutParams = params
            }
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
            duration = (130 + 140 * abs(pageIndex - position)).toLong()
            interpolator = PathInterpolator(.2f, .8f, .2f, 1f)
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

    override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                stopTracking()
                if (paired) {
                    selectSide(if (event.x < width / 2f) leftSide else rightSide)
                    return false
                }
                startX = event.x
                startY = event.y
                startPage = pageIndex
                val pointer = event.getToolType(0) == MotionEvent.TOOL_TYPE_MOUSE ||
                    event.isFromSource(InputDevice.SOURCE_MOUSE)
                val edge = context.dp(26)
                tracking = !pointer && pages.size > 1 && width > 0 &&
                    (allowFullSwipe || startX < edge || startX > width - edge)
                if (tracking) velocity = VelocityTracker.obtain().apply { addMovement(event) }
            }
            MotionEvent.ACTION_MOVE -> if (tracking) {
                velocity?.addMovement(event)
                val dx = event.x - startX
                val dy = event.y - startY
                if (abs(dy) > slop && abs(dy) > abs(dx)) stopTracking()
                else if (abs(dx) > slop * 1.5f && abs(dx) > 1.5f * abs(dy)) {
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
