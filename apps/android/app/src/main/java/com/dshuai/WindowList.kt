package com.dshuai

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.text.InputFilter
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.EditText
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
    private val headerDivider = View(context)
    private val items = context.column()
    private val footerDivider = View(context)
    private val footer = context.column()
    private val scroll = ScrollView(context).apply { addView(items) }
    private var titleHeightDp = 56

    init {
        orientation = VERTICAL
        item(title)
        item(headerDivider, FILL, context.dp(1))
        item(scroll, FILL, 0, 1f)
        item(footerDivider, FILL, context.dp(1))
        item(footer)
    }

    fun setTitleHeightDp(heightDp: Int) {
        if (titleHeightDp == heightDp) return
        titleHeightDp = heightDp
        title.layoutParams.height = context.dp(titleHeightDp)
    }

    fun render(pool: Sessions?, palette: Palette, closeable: Boolean = false, onClose: () -> Unit = {}) {
        setBackgroundColor(palette.surface)
        headerDivider.setBackgroundColor(palette.hairline)
        footerDivider.setBackgroundColor(palette.hairline)
        title.layoutParams.height = context.dp(titleHeightDp)
        title.setPadding(context.dp(18), 0, context.dp(6), 0)
        title.removeAllViews()
        items.removeAllViews()
        items.setPadding(context.dp(12), context.dp(12), context.dp(12), context.dp(12))
        footer.removeAllViews()
        footer.setPadding(context.dp(12), context.dp(8), context.dp(12), context.dp(10))

        val heading = context.label(context.getString(R.string.windows), palette.ink, 16.5f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        title.item(heading, 0, FILL, 1f)
        val countBadge = context.label((pool?.items?.size ?: 0).toString(), palette.minor, 12f).apply {
            gravity = Gravity.CENTER
            setPadding(context.dp(8), context.dp(3), context.dp(8), context.dp(3))
            round(palette.paper, 10, strokeColor = palette.hairline, strokeDp = 1f)
        }
        title.item(countBadge, WRAP)
        if (closeable) {
            title.item(context.icon(R.drawable.ic_close, R.string.close, palette) { onClose() }.apply {
                imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
            }, WRAP)
        } else {
            (countBadge.layoutParams as LayoutParams).marginEnd = context.dp(10)
        }

        val add = context.button(context.getString(R.string.new_terminal), palette, action = open).apply {
            round(palette.paper, 12, true, strokeColor = palette.hairline, strokeDp = 1f)
            val plus = context.getDrawable(R.drawable.ic_add)?.mutate()
            plus?.setTint(palette.accent)
            setCompoundDrawablesRelativeWithIntrinsicBounds(plus, null, null, null)
            compoundDrawablePadding = context.dp(6)
        }
        items.item(add)
        items.item(View(context), FILL, context.dp(12))

        if (pool != null) for (session in pool.items) {
            val chosen = session === pool.current
            val ended = session.pid == -1
            val line = context.row().apply {
                isSelected = chosen
                isFocusable = true
                round(
                    fill = if (chosen) palette.selected else Color.TRANSPARENT,
                    radius = 12,
                    ripple = true,
                    strokeColor = if (chosen) palette.accent else Color.TRANSPARENT,
                    strokeDp = if (chosen) 1f else 0f,
                )
                setPadding(context.dp(12), context.dp(8), context.dp(2), context.dp(8))
                setOnClickListener { select(session) }
                setOnLongClickListener { actions(it, session); true }
            }
            val dot = View(context).apply {
                val color = when {
                    !ended && session.isRunning -> palette.success
                    ended && session.exitStatus != 0 -> palette.warning
                    else -> palette.minor
                }
                round(color, 4)
            }
            line.item(dot, context.dp(8), context.dp(8))
            val info = context.column().apply {
                setPadding(context.dp(10), context.dp(2), context.dp(4), context.dp(2))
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
                item(context.label(context.getString(R.string.terminal_status, status, pool.location(session)), palette.minor, 11.5f).apply {
                    typeface = Typeface.MONOSPACE
                    setPadding(0, context.dp(3), 0, 0)
                    setSingleLine()
                    ellipsize = TextUtils.TruncateAt.MIDDLE
                })
            }
            line.item(info, 0, WRAP, 1f)
            line.item(context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) { actions(it, session) }.apply {
                imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
            }, WRAP)
            items.item(line)
            items.item(View(context), FILL, context.dp(4))
        }
        if (pool?.items.isNullOrEmpty()) {
            items.item(context.label(context.getString(R.string.empty_windows), palette.minor, 13f).apply {
                setPadding(context.dp(8), context.dp(8), context.dp(8), context.dp(8))
            })
        }
        val tools = context.button(context.getString(R.string.toolbox), palette, action = toolbox).apply {
            gravity = Gravity.START or Gravity.CENTER_VERTICAL
            round(Color.TRANSPARENT, 10, ripple = true)
            val mark = context.getDrawable(R.drawable.ic_file_code)?.mutate()
            mark?.setTint(palette.minor)
            setCompoundDrawablesRelativeWithIntrinsicBounds(mark, null, null, null)
            compoundDrawablePadding = context.dp(10)
        }
        footer.item(tools)
    }

    fun rename(pool: Sessions, session: TerminalSession, palette: Palette) {
        val field = EditText(palette.themed(context)).apply {
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            filters = arrayOf(InputFilter.LengthFilter(80))
            hint = context.getString(R.string.window_name)
            setText(pool.label(session, context))
            selectAll()
        }
        val dialog = palette.dialog(context).setTitle(R.string.rename_window).setView(context.form(field))
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(android.R.string.ok) { _, _ -> pool.rename(session, field.text.toString()) }.create()
        field.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                dialog.dismiss()
                pool.rename(session, field.text.toString())
                true
            } else false
        }
        dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        dialog.show()
        field.requestFocus()
    }
}
