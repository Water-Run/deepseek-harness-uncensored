package com.dshuai

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.graphics.ColorUtils
import kotlin.math.abs

/** Labels keep their geometry while the active color follows a page drag. */
internal class PanelTabs(context: Context) : LinearLayout(context) {
    private var palette = Palette(context.systemDark())
    var position = 0f
        set(value) {
            field = value
            updateColors()
        }

    private fun updateColors() {
        for (index in 0 until childCount) {
            val tab = getChildAt(index) as TextView
            val amount = (1f - abs(index - position)).coerceIn(0f, 1f)
            tab.setTextColor(ColorUtils.blendARGB(palette.minor, palette.accent, amount))
        }
    }

    fun configure(labels: List<Int>, selected: Int, palette: Palette, width: Int, choose: (Int) -> Unit) {
        this.palette = palette
        removeAllViews()
        for ((index, label) in labels.withIndex()) {
            val tab = context.navigationText(label, palette, selected == index, width / labels.size) { choose(index) }
            item(tab, 0, FILL, 1f)
        }
        updateColors()
    }
}

internal fun Context.navigationText(label: Int, palette: Palette, active: Boolean, cell: Int = Int.MAX_VALUE, action: () -> Unit) =
    button(getString(label), palette, action = action).apply {
        setPadding(dp(3), 0, dp(3), 0)
        isSelected = active
        textSize = 16f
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
