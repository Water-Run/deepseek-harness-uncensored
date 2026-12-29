package com.dshuai

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.graphics.ColorUtils
import kotlin.math.abs

/** Labels keep their geometry while the active color and bottom indicator follow a page drag. */
internal class PanelTabs(context: Context) : LinearLayout(context) {
    private var palette = Palette(context.systemDark())
    private val indicatorPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val indicatorRect = RectF()
    var position = 0f
        set(value) {
            field = value
            updateColors()
            invalidate()
        }

    init {
        setWillNotDraw(false)
    }

    private fun updateColors() {
        for (index in 0 until childCount) {
            val tab = getChildAt(index) as TextView
            val amount = (1f - abs(index - position)).coerceIn(0f, 1f)
            tab.setTextColor(ColorUtils.blendARGB(palette.minor, palette.accent, amount))
        }
    }

    fun configure(
        labels: List<Int>,
        selected: Int,
        palette: Palette,
        width: Int,
        textSizeSp: Float = 16f,
        tabMinHeightDp: Int = 44,
        choose: (Int) -> Unit,
    ) {
        this.palette = palette
        indicatorPaint.color = palette.accent
        removeAllViews()
        for ((index, label) in labels.withIndex()) {
            val tab = context.navigationText(
                label = label,
                palette = palette,
                active = selected == index,
                cell = width / labels.size,
                textSizeSp = textSizeSp,
                minHeightDp = tabMinHeightDp,
            ) { choose(index) }
            item(tab, 0, FILL, 1f)
        }
        position = selected.coerceIn(0, (labels.size - 1).coerceAtLeast(0)).toFloat()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (childCount <= 1 || width <= 0 || height <= 0) return
        val clamped = position.coerceIn(0f, (childCount - 1).toFloat())
        val cellWidth = width.toFloat() / childCount
        val centerX = (clamped + 0.5f) * cellWidth
        val pillWidth = minOf(cellWidth * 0.42f, context.dp(32).toFloat()).coerceAtLeast(context.dp(14).toFloat())
        val pillHeight = (resources.displayMetrics.density * 2.5f).coerceAtLeast(2f)
        val bottom = height.toFloat() - context.dp(2)
        indicatorRect.set(
            centerX - pillWidth / 2f,
            bottom - pillHeight,
            centerX + pillWidth / 2f,
            bottom,
        )
        canvas.drawRoundRect(indicatorRect, pillHeight / 2f, pillHeight / 2f, indicatorPaint)
    }
}

internal fun Context.navigationText(
    label: Int,
    palette: Palette,
    active: Boolean,
    cell: Int = Int.MAX_VALUE,
    textSizeSp: Float = 16f,
    minHeightDp: Int = 44,
    action: () -> Unit,
) =
    button(getString(label), palette, action = action).apply {
        setPadding(dp(3), 0, dp(3), 0)
        minHeight = dp(minHeightDp)
        isSelected = active
        textSize = textSizeSp
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        val room = cell - paddingLeft - paddingRight - dp(2)
        if (room > 0 && paint.measureText(text.toString()) > room) {
            contentDescription = text
            setText(when (label) {
                R.string.develop -> R.string.develop_short
                R.string.terminal -> R.string.terminal_short_name
                R.string.remote -> R.string.remote_short
                else -> label
            })
            val width = paint.measureText(text.toString())
            if (width > room) setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, textSize * room / width)
        }
        if (!active) typeface = Typeface.create("sans-serif", Typeface.NORMAL)
        setTextColor(if (active) palette.accent else palette.minor)
        round(Color.TRANSPARENT, ripple = true)
    }
