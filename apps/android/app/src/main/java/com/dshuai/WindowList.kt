package com.dshuai

import android.content.Context
import android.graphics.Typeface
import android.text.InputFilter
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import com.termux.terminal.TerminalSession

/** The list and the terminal header share the same PTY identities and actions. */
internal class WindowList(
    context: Context,
    private val open: () -> Unit,
    private val select: (TerminalSession) -> Unit,
    private val actions: (View, TerminalSession) -> Unit,
    private val toolbox: () -> Unit,
) : LinearLayout(context) {
    private val title = context.row()
    private val items = context.column()
    private val footer = context.column()
    private val scroll = ScrollView(context).apply { addView(items) }
    private var titleHeightDp = 56

    init {
        orientation = VERTICAL
        item(title)
        item(scroll, FILL, 0, 1f)
        item(footer)
    }

    fun setTitleHeightDp(heightDp: Int) {
        if (titleHeightDp == heightDp) return
        titleHeightDp = heightDp
        title.layoutParams.height = context.dp(titleHeightDp)
    }

    fun render(pool: Sessions?, palette: Palette) {
        val inset = context.dp(12)
        setPadding(inset, 0, inset, context.dp(8))
        title.layoutParams.height = context.dp(titleHeightDp)
        setBackgroundColor(palette.surface)
        title.removeAllViews()
        items.removeAllViews()
        footer.removeAllViews()
        val heading = context.label(context.getString(R.string.windows), palette.ink, 17f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setPadding(context.dp(6), 0, 0, 0)
        }
        title.item(heading, 0, FILL, 1f)
        title.item(context.label((pool?.items?.size ?: 0).toString(), palette.minor, 13f), WRAP)
        val add = context.button(context.getString(R.string.new_terminal), palette, action = open)
        add.round(palette.paper, 12, true)
        val plus = context.getDrawable(R.drawable.ic_add)?.mutate()
        plus?.setTint(palette.accent)
        add.setCompoundDrawablesRelativeWithIntrinsicBounds(plus, null, null, null)
        items.item(add)
        items.item(View(context), FILL, context.dp(12))
        if (pool != null) for (session in pool.items) {
            val chosen = session === pool.current
            val ended = session.pid == -1
            val line = context.row().apply {
                isSelected = chosen
                isFocusable = true
                round(if (chosen) palette.selected else android.graphics.Color.TRANSPARENT, 12, true)
                setPadding(context.dp(10), context.dp(6), 0, context.dp(6))
                setOnClickListener { select(session) }
                setOnLongClickListener { actions(it, session); true }
            }
            val icon = ImageView(context).apply {
                setImageResource(R.drawable.ic_service)
                setColorFilter(if (chosen) palette.accent else palette.minor)
            }
            line.item(icon, context.dp(19), context.dp(19))
            val info = context.column().apply {
                setPadding(context.dp(10), context.dp(3), 0, context.dp(3))
                item(context.label(pool.label(session, context), if (chosen) palette.accent else palette.ink, 14f).apply {
                    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                    setSingleLine()
                    ellipsize = TextUtils.TruncateAt.END
                })
                val status = when {
                    ended -> context.getString(R.string.terminal_exit, session.exitStatus)
                    session.isRunning -> context.getString(R.string.running)
                    else -> context.getString(R.string.starting)
                }
                item(context.label(context.getString(R.string.terminal_status, status, pool.location(session)), palette.minor, 12f).apply {
                    setPadding(0, context.dp(4), 0, 0)
                    setSingleLine()
                    ellipsize = TextUtils.TruncateAt.MIDDLE
                })
            }
            line.item(info, 0, WRAP, 1f)
            line.item(context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) { actions(it, session) }, WRAP)
            items.item(line)
            items.item(View(context), FILL, context.dp(4))
        }
        if (pool?.items.isNullOrEmpty()) items.item(context.label(context.getString(R.string.empty_windows), palette.minor))
        val tools = context.button(context.getString(R.string.toolbox), palette, action = toolbox)
        val mark = context.getDrawable(R.drawable.ic_file_code)?.mutate()
        mark?.setTint(palette.minor)
        tools.setCompoundDrawablesRelativeWithIntrinsicBounds(mark, null, null, null)
        footer.item(tools)
    }

    fun rename(pool: Sessions, session: TerminalSession, palette: Palette) {
        val field = EditText(palette.themed(context)).apply {
            isSingleLine = true
            filters = arrayOf(InputFilter.LengthFilter(80))
            hint = context.getString(R.string.window_name)
            setText(pool.label(session, context))
            selectAll()
        }
        palette.dialog(context).setTitle(R.string.rename_window).setView(context.form(field))
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(android.R.string.ok) { _, _ -> pool.rename(session, field.text.toString()) }.show()
    }
}
