package com.dshuai

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.widget.LinearLayout
import androidx.core.graphics.ColorUtils
import kotlin.math.abs

/** One sliding selection follows both the finger and the settling animation. */
internal class PanelTabs(context: Context) : LinearLayout(context) {
    private val marker = Paint(Paint.ANTI_ALIAS_FLAG)
    private val inset = context.dp(3)
    var position = 0f
        set(value) {
            field = value
            for (index in 0 until childCount) {
                val tab = getChildAt(index) as android.widget.TextView
                val amount = (1f - abs(index - value)).coerceIn(0f, 1f)
                val tint = ColorUtils.blendARGB(palette.minor, palette.accent, amount)
                tab.setTextColor(tint)
                tab.compoundDrawablesRelative[0]?.setTint(tint)
            }
            invalidate()
        }
    private var palette = Palette(context.systemDark())

    init {
        orientation = HORIZONTAL
        setPadding(inset, inset, inset, inset)
    }

    fun configure(labels: List<Int>, selected: Int, palette: Palette, choose: (Int) -> Unit) {
        this.palette = palette
        removeAllViews()
        round(palette.surface, 12)
        marker.color = if (palette.dark) Color.parseColor("#353638") else palette.paper
        marker.setShadowLayer(context.dp(2).toFloat(), 0f, 1f, 0x180F1115)
        val marks = listOf(R.drawable.ic_computer, R.drawable.ic_service, R.drawable.ic_file_directory)
        for ((index, label) in labels.withIndex()) {
            val tab = context.button(context.getString(label), palette) { choose(index) }
            tab.setPadding(context.dp(4), 0, context.dp(4), 0)
            tab.isSelected = selected == index
            val icon = context.getDrawable(marks[index])?.mutate()
            icon?.setBounds(0, 0, context.dp(18), context.dp(18))
            tab.compoundDrawablePadding = context.dp(5)
            tab.setCompoundDrawablesRelative(icon, null, null, null)
            tab.addOnLayoutChangeListener { _, l, _, r, _, _, _, _, _ ->
                val group = tab.paint.measureText(tab.text.toString()) + context.dp(23)
                val pad = ((r - l - group) / 2f).toInt().coerceAtLeast(context.dp(3))
                if (tab.paddingStart != pad) tab.setPaddingRelative(pad, 0, pad, 0)
            }
            val holder = context.getString(label)
            tab.contentDescription = holder
            item(tab, 0, FILL, 1f)
        }
        position = position
    }

    override fun dispatchDraw(canvas: Canvas) {
        val span = (width - 2f * inset) / 3
        val start = inset + position * span
        val radius = context.dp(9).toFloat()
        canvas.drawRoundRect(start, inset.toFloat(), start + span, height - inset.toFloat(), radius, radius, marker)
        super.dispatchDraw(canvas)
    }
}
