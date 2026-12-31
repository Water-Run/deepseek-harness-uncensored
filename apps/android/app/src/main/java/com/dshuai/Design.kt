package com.dshuai

import android.app.AlertDialog
import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.core.graphics.ColorUtils
import kotlin.math.roundToInt

internal const val FILL = ViewGroup.LayoutParams.MATCH_PARENT
internal const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
internal fun Context.dp(size: Int) = (resources.displayMetrics.density * size).roundToInt()
internal fun Context.systemDark() = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK ==
    Configuration.UI_MODE_NIGHT_YES

/** Night-mode directive synchronized with Android 12+ UiModeManager.setApplicationNightMode. */
internal enum class AppNightMode { AUTO, LIGHT, DARK }

/** Pure startup theme choice resolved before creating any Android Color/View instances. */
internal data class StartupThemeChoice(val dark: Boolean, val mode: String)

/** Resolve the initial native palette inputs before the local WebView mounts so cold start never flashes. */
internal fun resolveStartupTheme(
    systemDark: Boolean,
    savedSource: String?,
    savedDark: Boolean?,
    savedMode: String?,
): StartupThemeChoice {
    val mode = when (savedMode) {
        "standard", "security", "reverse", "writing" -> savedMode
        else -> "standard"
    }
    val dark = when (savedSource) {
        "dark" -> true
        "light" -> false
        "system" -> systemDark
        else -> savedDark ?: systemDark
    }
    return StartupThemeChoice(dark, mode)
}

/** Map the Web document's `data-ds-theme-source` marker to Android's per-app splash night mode. */
internal fun resolveAppNightMode(source: String?): AppNightMode = when (source) {
    "dark" -> AppNightMode.DARK
    "light" -> AppNightMode.LIGHT
    else -> AppNightMode.AUTO
}

/** Mirrors ui-theme/base.css. Mode is read from the local document's body. */
internal data class Palette(val dark: Boolean, val mode: String = "standard") {
    val paper = color("#FFFFFF", "#151517")
    val surface = color("#F5F6F7", "#232324")
    val hairline = color("#E1E5EE", "#353638")
    val ink = color("#0F1115", "#FFFFFF")
    val minor = color("#61666B", "#979DA6")
    val error = color("#B91C1C", "#FCA5A5")
    val accent = when (mode) {
        "security" -> color("#DC2626", "#F87171")
        "reverse" -> color("#15803D", "#4ADE80")
        "writing" -> color("#A16207", "#FACC15")
        else -> color("#2563EB", "#6EA2FF")
    }
    val warning = color("#D97706", "#FBBF24")
    val warningBg = color("#FEF3C7", "#3A2B12")
    val errorBg = color("#FEE2E2", "#3B1B1F")
    val success = color("#16A34A", "#4ADE80")
    val onAccent = if (dark) Color.parseColor("#0F1115") else Color.WHITE
    val selected = ColorUtils.blendARGB(paper, accent, if (dark) .18f else .09f)
    private fun color(light: String, night: String) = Color.parseColor(if (dark) night else light)
    fun themed(context: Context): Context = ContextThemeWrapper(context,
        if (dark) R.style.PanelDark else R.style.PanelLight)
    fun dialog(context: Context) = AlertDialog.Builder(context,
        if (dark) R.style.DialogDark else R.style.DialogLight)
}

internal fun Context.column() = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
internal fun Context.form(field: View) = column().apply {
    setPadding(dp(20), 0, dp(20), 0)
    item(field)
}
/** Dialog contents that may be taller than the screen, with a line where they continue below the title or buttons. */
internal fun Context.scrolling(content: View) = ScrollView(this).apply {
    addView(content)
    setScrollIndicators(View.SCROLL_INDICATOR_TOP or View.SCROLL_INDICATOR_BOTTOM)
}
internal fun Context.row() = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
internal fun LinearLayout.item(child: View, width: Int = FILL, height: Int = WRAP, weight: Float = 0f) {
    addView(child, LinearLayout.LayoutParams(width, height, weight))
}

internal fun View.round(fill: Int, radius: Int = 8, ripple: Boolean = false, strokeColor: Int = Color.TRANSPARENT, strokeDp: Float = 0f) {
    val shape = GradientDrawable().apply {
        setColor(fill)
        cornerRadius = context.dp(radius).toFloat()
        if (strokeDp > 0f && strokeColor != Color.TRANSPARENT) {
            setStroke((context.resources.displayMetrics.density * strokeDp).roundToInt().coerceAtLeast(1), strokeColor)
        }
    }
    background = if (ripple) RippleDrawable(ColorStateList.valueOf(0x305981CA), shape, null) else shape
}

internal fun Context.divider(palette: Palette) = View(this).apply { setBackgroundColor(palette.hairline) }

internal fun Context.label(value: CharSequence, color: Int, size: Float = 14f) = TextView(this).apply {
    text = value
    setTextColor(color)
    textSize = size
    gravity = Gravity.CENTER_VERTICAL
    includeFontPadding = false
}

internal fun Context.button(value: CharSequence, palette: Palette, selected: Boolean = false, action: () -> Unit) =
    label(value, if (selected) palette.accent else palette.ink).apply {
        setPadding(dp(12), 0, dp(12), 0)
        gravity = Gravity.CENTER
        setSingleLine()
        minHeight = dp(44)
        minWidth = dp(44)
        ellipsize = TextUtils.TruncateAt.END
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        round(if (selected) palette.selected else Color.TRANSPARENT, ripple = true)
        isSelected = selected
        isFocusable = true
        setOnClickListener { action() }
        accessibilityDelegate = object : View.AccessibilityDelegate() {
            override fun onInitializeAccessibilityNodeInfo(host: View, info: android.view.accessibility.AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(host, info)
                info.className = android.widget.Button::class.java.name
            }
        }
    }

internal fun Context.icon(id: Int, title: Int, palette: Palette, action: (View) -> Unit) = ImageButton(this).apply {
    setImageResource(id)
    contentDescription = getString(title)
    tooltipText = contentDescription
    imageTintList = ColorStateList.valueOf(palette.ink)
    setPadding(dp(11), dp(11), dp(11), dp(11))
    minimumWidth = dp(44)
    minimumHeight = dp(44)
    round(Color.TRANSPARENT, ripple = true)
    setOnClickListener(action)
}

internal fun Context.popup(anchor: View, palette: Palette, fill: PopupMenu.() -> Unit) {
    PopupMenu(palette.themed(this), anchor).apply(fill).show()
}

internal fun PopupMenu.option(title: CharSequence, checked: Boolean? = null, action: () -> Unit) {
    menu.add(title).apply {
        if (checked != null) { isCheckable = true; isChecked = checked }
        setOnMenuItemClickListener { action(); true }
    }
}

internal fun Context.notice(message: CharSequence) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
