package com.dshuai

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.view.Gravity
import android.text.TextUtils
import android.graphics.Typeface
import android.widget.FrameLayout
import androidx.drawerlayout.widget.DrawerLayout
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import com.termux.terminal.TerminalSession
import com.termux.terminal.TextStyle
import com.termux.view.TerminalViewClient
import java.io.File
import kotlin.math.roundToInt

/** Each tab is a human PTY. The agent never borrows this view or its input queue. */
internal class TerminalPanel(
    context: Context,
    private var palette: Palette,
    private val paths: RuntimePaths,
    private val directories: DirectoryActions,
) : DrawerLayout(context), TerminalViewClient {
    private val area = context.row()
    private val sidebar = context.column()
    private val content = context.column()
    private val drawer = FrameLayout(context)
    private val preferences = context.getSharedPreferences("terminal", Context.MODE_PRIVATE)
    private var pinned = false
    private var sideKeys = false
    private var chrome = terminalChromeSpec(widthDp = 400, heightDp = 640, hasSessions = false, hasCurrent = false)
    private var displayDensity = resources.displayMetrics.densityDpi
    private val windows = WindowList(context, { hideWindows(); newWindow() }, { session ->
        hideWindows()
        sessions?.select(session)
        focusTerminal()
    }, ::options, ::tools)
    private var directoryLabel: android.widget.TextView? = null
    private var windowCount: View? = null
    private var lastLocation = 0L
    private val tabs = context.row()
    private val keys = context.column().apply { gravity = Gravity.CENTER_VERTICAL }
    private val strip = HorizontalScrollView(context)
    private val terminal = PtyView(context)
    private val empty = context.column().apply { gravity = Gravity.CENTER }
    private val waiting = context.label(context.getString(R.string.preparing, 0), palette.minor).apply {
        gravity = Gravity.CENTER
        setPadding(context.dp(24), 0, context.dp(24), 0)
    }
    private var sessions: Sessions? = null
    private var fontSize = preferences.getFloat("font", 14f)
    private var ctrl = false
    private var alt = false
    val blocksSwipe get() = terminal.isSelectingText || isDrawerVisible(drawer) ||
        terminal.mEmulator?.let { it.isAlternateBufferActive || it.isMouseTrackingActive } == true
    val selecting get() = terminal.isSelectingText
    fun clearSelection() = terminal.stopTextSelectionMode()

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val height = MeasureSpec.getSize(heightMeasureSpec)
        val density = resources.displayMetrics.density
        val spec = terminalChromeSpec(
            widthDp = (width / density).roundToInt(),
            heightDp = (height / density).roundToInt(),
            hasSessions = sessions != null,
            hasCurrent = sessions?.current != null,
            fontScale = resources.configuration.fontScale,
        )
        val pinChanged = pinned != spec.pinSidebar
        val chromeChanged = spec != chrome
        chrome = spec
        if (pinChanged) {
            closeDrawer(drawer, false)
            pinned = spec.pinSidebar
            (windows.parent as? android.view.ViewGroup)?.removeView(windows)
            if (pinned) sidebar.item(windows, FILL, FILL) else drawer.addView(windows)
            sidebar.visibility = if (pinned) VISIBLE else GONE
            refresh()
        }
        tabs.layoutParams.height = context.dp(spec.headerHeightDp)
        tabs.visibility = if (spec.hideHeader) GONE else VISIBLE
        windowCount?.visibility = if (spec.showWindowCount) VISIBLE else GONE
        if (chromeChanged) windows.setTitleHeightDp(spec.drawerTitleHeightDp)
        if (pinChanged || chromeChanged || spec.sideKeys != sideKeys || width != measuredWidth) {
            placeKeys(spec.sideKeys, width)
        }
        super.onMeasure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
    }

    private fun placeKeys(side: Boolean, width: Int) {
        sideKeys = side
        content.orientation = if (side) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        val inset = context.dp(chrome.terminalMarginDp)
        (terminal.layoutParams as LinearLayout.LayoutParams).apply {
            this.width = if (side) 0 else FILL
            this.height = if (side) FILL else 0
            setMargins(inset, if (side) 0 else inset, inset, if (side) 0 else inset)
        }
        strip.layoutParams.width = if (side) context.dp(192) else FILL
        strip.layoutParams.height = if (side) FILL else WRAP
        showKeys(width)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (newConfig.densityDpi == displayDensity) return
        displayDensity = newConfig.densityDpi
        sidebar.layoutParams.width = context.dp(264)
        drawer.layoutParams.width = context.dp(324)
        tabs.layoutParams.height = context.dp(chrome.headerHeightDp)
        tabs.setPadding(context.dp(4), 0, context.dp(4), 0)
        terminal.setTextSize((fontSize * resources.displayMetrics.density).roundToInt())
        placeKeys(sideKeys, width)
        theme(palette)
        requestLayout()
    }

    init {
        setDrawerLockMode(LOCK_MODE_LOCKED_CLOSED)
        addDrawerListener(object : SimpleDrawerListener() {
            override fun onDrawerOpened(drawerView: View) {
                setDrawerLockMode(LOCK_MODE_UNLOCKED)
            }
            override fun onDrawerClosed(drawerView: View) {
                setDrawerLockMode(LOCK_MODE_LOCKED_CLOSED)
            }
        })
        setScrimColor(0x55232934)
        addView(area, LayoutParams(FILL, FILL))
        area.item(sidebar, context.dp(264), FILL)
        sidebar.visibility = GONE
        area.item(content, 0, FILL, 1f)
        drawer.addView(windows)
        addView(drawer, LayoutParams(context.dp(324), FILL, Gravity.START))
        val inset = context.dp(8)
        tabs.setPadding(context.dp(4), 0, context.dp(4), 0)
        content.item(tabs, FILL, context.dp(52))
        terminal.setTerminalViewClient(this)
        // The terminal cursor already identifies focus. Android's default tint obscures ANSI colors.
        terminal.defaultFocusHighlightEnabled = false
        terminal.isFocusable = true
        terminal.isFocusableInTouchMode = true
        terminal.setTextSize(context.dp(fontSize.roundToInt()))
        content.item(terminal, FILL, 0, 1f)
        (terminal.layoutParams as LinearLayout.LayoutParams).setMargins(inset, inset, inset, inset)
        content.item(empty, FILL, 0, 1f)
        content.item(waiting, FILL, 0, 1f)
        strip.addView(keys)
        strip.isFillViewport = true
        strip.isHorizontalScrollBarEnabled = false
        content.item(strip)
        theme(palette)
    }

    fun hideWindows(): Boolean {
        if (!isDrawerVisible(drawer)) return false
        closeDrawer(drawer)
        return true
    }

    private fun showWindows() {
        if (pinned) return
        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(windowToken, 0)
        windows.render(sessions, palette)
        openDrawer(drawer)
    }

    private fun tools() {
        hideWindows()
        context.showToolbox(palette, paths) { command ->
            val session = sessions?.current
            if (session?.isRunning == true && session.emulator?.isAlternateBufferActive == false) {
                session.write(command)
                focusTerminal()
            } else context.notice(context.getString(R.string.toolbox_blocked))
        }
    }

    private fun options(anchor: View, session: TerminalSession) {
        val pool = sessions ?: return
        context.popup(anchor, palette) {
            option(context.getString(R.string.rename_window)) { windows.rename(pool, session, palette) }
            option(context.getString(R.string.new_here)) {
                hideWindows()
                val dir = pool.directory(session)
                newWindow(dir)
            }
            directories.menu(this, pool.directory(session), fromTerminal = true)
            if (session.isRunning) option(context.getString(R.string.paste)) {
                hideWindows()
                pool.select(session)
                paste()
            }
            if (session === pool.current && session.isRunning) {
                option(context.getString(R.string.terminal_text_mode), terminal.textInput) { toggleTextInput() }
            }
            option(context.getString(R.string.terminal_font)) {
                palette.dialog(context).setTitle(R.string.terminal_font)
                    .setItems(arrayOf("12", "14", "16", "18", "20")) { _, which -> setFont(12f + 2 * which) }.show()
            }
            option(context.getString(R.string.close_window)) { closeTab(session) }
        }
    }

    private fun setFont(size: Float) {
        fontSize = size.coerceIn(10f, 28f)
        preferences.edit().putFloat("font", fontSize).apply()
        terminal.setTextSize((fontSize * resources.displayMetrics.density).roundToInt())
    }

    private fun toggleTextInput() {
        val pool = sessions ?: return
        val current = pool.current ?: return
        if (!current.isRunning) return
        if (terminal.composing) return context.notice(context.getString(R.string.commit_before_switch))
        hideWindows()
        pool.toggleTextInput(current)
        terminal.connect(current, pool.textInput(current))
        focusTerminal()
        showKeys()
        context.notice(context.getString(if (terminal.textInput) R.string.text_mode_active else R.string.command_mode_active))
    }

    private fun updateLocation() {
        val owner = sessions ?: return
        val current = owner.current ?: return
        directoryLabel?.text = if (current.pid == -1) context.getString(R.string.terminal_exit, current.exitStatus)
            else owner.location(current)
    }

    fun bind(owner: Sessions?) {
        sessions?.let { it.changed = null; it.copy = null; it.paste = null }
        sessions = owner
        owner?.changed = { structural ->
            if (structural) refresh()
            else if (terminal.mEmulator != null) {
                terminal.onScreenUpdated()
                val now = android.os.SystemClock.elapsedRealtime()
                if (now - lastLocation >= 350) {
                    lastLocation = now
                    updateLocation()
                }
            }
        }
        owner?.copy = { text ->
            if (terminal.hasWindowFocus() && terminal.isShown && terminal.isSelectingText) {
                context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(null, text))
            }
        }
        owner?.paste = { if (terminal.hasFocus()) paste() }
        refresh()
    }

    fun newWindow(directory: File? = null) {
        val pool = sessions ?: return context.notice(context.getString(R.string.unavailable))
        val dir = directory ?: pool.current?.let(pool::directory)?.takeIf { it.isDirectory }
            ?: directories.current?.takeIf { it.isDirectory } ?: paths.home
        if (!dir.isDirectory || !dir.canExecute()) return context.notice(context.getString(R.string.unsafe))
        if (!paths.installed) return context.notice(context.getString(R.string.unavailable))
        pool.open(dir)
        terminal.requestFocus()
    }

    fun focusTerminal() {
        if (sessions?.current != null) terminal.requestFocus()
    }

    fun waiting(message: String) {
        waiting.text = message
    }

    private fun closeTab(session: TerminalSession) {
        if (!session.isRunning) {
            sessions?.close(session)
            return
        }
        palette.dialog(context).setTitle(R.string.end_terminal).setMessage(R.string.end_prompt)
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(R.string.end_terminal) { _, _ -> sessions?.close(session) }.show()
    }

    private fun paste() {
        context.getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.text?.let {
            terminal.mEmulator?.paste(it.toString())
        }
    }

    private fun refresh() {
        val current = sessions?.current
        terminal.visibility = if (current == null) GONE else VISIBLE
        empty.visibility = if (sessions != null && current == null) VISIBLE else GONE
        waiting.visibility = if (sessions == null) VISIBLE else GONE
        strip.visibility = if (current == null) GONE else VISIBLE
        tabs.removeAllViews()
        directoryLabel = null
        windowCount = null
        if (sessions == null) {
            hideWindows()
            return
        }
        if (pinned || isDrawerVisible(drawer)) windows.render(sessions, palette)
        if (!pinned) tabs.item(context.icon(R.drawable.ic_menu, R.string.windows, palette) { showWindows() }, WRAP)
        val label = context.column().apply { gravity = Gravity.CENTER_VERTICAL }
        val title = current?.let { sessions?.label(it, context) } ?: context.getString(R.string.windows)
        label.item(context.label(title, palette.ink, 15f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.END
        })
        if (current != null) {
            directoryLabel = context.label("", palette.minor, 12f).apply {
                setSingleLine()
                ellipsize = TextUtils.TruncateAt.MIDDLE
                setPadding(0, context.dp(2), 0, 0)
            }
            label.item(requireNotNull(directoryLabel))
            updateLocation()
            label.setOnClickListener { if (pinned) windows.rename(requireNotNull(sessions), current, palette) else showWindows() }
            label.contentDescription = context.getString(R.string.terminal_picker)
        }
        tabs.item(label, 0, FILL, 1f)
        if (!pinned && (sessions?.items?.size ?: 0) > 1) {
            val count = sessions?.items?.size ?: 0
            tabs.item(context.button(count.toString(), palette, true) { showWindows() }.apply {
                windowCount = this
                visibility = if (chrome.showWindowCount) VISIBLE else GONE
                contentDescription = context.resources.getQuantityString(R.plurals.number_of_windows, count, count)
            }, WRAP, context.dp(34))
        }
        tabs.item(context.icon(R.drawable.ic_file_code, R.string.toolbox, palette) { tools() }, WRAP)
        tabs.item(context.icon(R.drawable.ic_add, R.string.new_terminal, palette) { newWindow() }, WRAP)
        if (current != null) {
            tabs.item(context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) { options(it, current) }, WRAP)
            if (terminal.mTermSession !== current) {
                if (terminal.isSelectingText) terminal.stopTextSelectionMode()
                ctrl = false
                alt = false
                terminal.connect(current, sessions?.textInput(current) == true)
                applyColors()
                showKeys()
            }
            if (terminal.mEmulator != null) terminal.onScreenUpdated()
        }
    }

    fun theme(value: Palette) {
        palette = value
        setBackgroundColor(value.paper)
        terminal.setBackgroundColor(value.paper)
        waiting.setTextColor(value.minor)
        strip.setBackgroundColor(value.surface)
        tabs.setBackgroundColor(value.surface)
        windows.render(sessions, value)
        drawer.setBackgroundColor(value.surface)
        empty.removeAllViews()
        empty.item(context.label(context.getString(R.string.enter_terminal), value.minor), WRAP, context.dp(56))
        empty.item(context.button(context.getString(R.string.new_terminal), value, true) { newWindow() }, WRAP)
        applyColors()
        showKeys()
        refresh()
    }

    private fun applyColors() {
        val colors = terminal.mEmulator?.mColors?.mCurrentColors ?: return
        val ansi = if (palette.dark)
            "9CA3AF FCA5A5 86EFAC FDE68A 93C5FD D8B4FE 67E8F9 E5E7EB A1A1AA FECACA BBF7D0 FEF08A BFDBFE E9D5FF A5F3FC FFFFFF"
        else "0F1115 B91C1C 166534 854D0E 1D4ED8 7E22CE 155E75 505865 61666B B42318 15803D A16207 2563EB 9333EA 0E7283 374151"
        ansi.split(" ").forEachIndexed { index, rgb -> colors[index] = Color.parseColor("#$rgb") }
        colors[TextStyle.COLOR_INDEX_FOREGROUND] = palette.ink
        colors[TextStyle.COLOR_INDEX_BACKGROUND] = palette.paper
        colors[TextStyle.COLOR_INDEX_CURSOR] = palette.accent
        terminal.invalidate()
    }

    private fun showKeys(pageWidth: Int = width) {
        keys.removeAllViews()
        val available = pageWidth - if (pinned) context.dp(264) else 0
        val cell = if (sideKeys) context.dp(48) else (available / 8).coerceIn(context.dp(40), context.dp(60))
        val top = context.row()
        val bottom = if (sideKeys) context.row() else top
        keys.item(top, WRAP)
        if (sideKeys) keys.item(bottom, WRAP)
        var order = 0
        fun cap(name: String, selected: Boolean = false, action: () -> Unit) {
            val key = context.button(name, palette, selected, action)
            key.setPadding(0, 0, 0, 0)
            key.minHeight = context.dp(chrome.keyHeightDp)
            key.round(if (selected) palette.selected else palette.paper, 8, true)
            key.setTextColor(if (selected) palette.accent else palette.ink)
            val row = if (order++ % 8 < 4) top else bottom
            row.item(key, cell - context.dp(4), context.dp(chrome.keyHeightDp))
            val pad = context.dp(2)
            val vertical = context.dp(chrome.keyVerticalMarginDp)
            (key.layoutParams as LinearLayout.LayoutParams).setMargins(pad, vertical, pad, vertical)
        }
        fun key(title: String, code: Int) = cap(title) {
            terminal.requestFocus()
            terminal.onKeyDown(code, KeyEvent(KeyEvent.ACTION_DOWN, code))
            terminal.onKeyUp(code, KeyEvent(KeyEvent.ACTION_UP, code))
        }
        key("Esc", KeyEvent.KEYCODE_ESCAPE)
        key("Tab", KeyEvent.KEYCODE_TAB)
        cap("Ctrl", ctrl) { ctrl = !ctrl; showKeys() }
        cap("Alt", alt) { alt = !alt; showKeys() }
        key("←", KeyEvent.KEYCODE_DPAD_LEFT)
        key("↓", KeyEvent.KEYCODE_DPAD_DOWN)
        key("↑", KeyEvent.KEYCODE_DPAD_UP)
        key("→", KeyEvent.KEYCODE_DPAD_RIGHT)
        cap(context.getString(R.string.terminal_ime), terminal.textInput) { toggleTextInput() }
        for (symbol in listOf("/", "-", "|", "~", "_", "$", ":", "&")) {
            cap(symbol) { sessions?.current?.write(symbol) }
        }
        top.item(context.icon(R.drawable.ic_paste, R.string.paste, palette) { paste() }, WRAP)
        bottom.item(context.icon(R.drawable.ic_menu, R.string.windows, palette) { showWindows() }, WRAP)
    }

    fun shortcut(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_ESCAPE && hideWindows()) return true
        if (!event.isCtrlPressed || event.isAltPressed) return false
        if (event.keyCode == KeyEvent.KEYCODE_TAB || event.keyCode == KeyEvent.KEYCODE_PAGE_UP ||
            event.keyCode == KeyEvent.KEYCODE_PAGE_DOWN) {
            sessions?.cycle(event.keyCode == KeyEvent.KEYCODE_PAGE_UP ||
                (event.keyCode == KeyEvent.KEYCODE_TAB && event.isShiftPressed))
            focusTerminal()
            return true
        }
        if (!event.isShiftPressed) return false
        when (event.keyCode) {
            KeyEvent.KEYCODE_T -> newWindow()
            KeyEvent.KEYCODE_W -> sessions?.current?.let { closeTab(it) }
            KeyEvent.KEYCODE_L -> if (!hideWindows()) showWindows()
            KeyEvent.KEYCODE_V -> paste()
            KeyEvent.KEYCODE_I -> toggleTextInput()
            else -> return false
        }
        return true
    }

    override fun onSingleTapUp(e: MotionEvent) {
        terminal.requestFocus()
        context.getSystemService(InputMethodManager::class.java).showSoftInput(terminal, InputMethodManager.SHOW_IMPLICIT)
    }

    override fun onScale(scale: Float): Float {
        if (scale > 1.1f || scale < .9f) {
            setFont(fontSize + if (scale > 1f) 1 else -1)
            return 1f
        }
        return scale
    }

    override fun readControlKey() = ctrl.also { if (it) { ctrl = false; post { showKeys() } } }
    override fun readAltKey() = alt.also { if (it) { alt = false; post { showKeys() } } }
    override fun isTerminalViewSelected() = terminal.hasFocus()
    override fun onEmulatorSet() = applyColors()
    override fun shouldBackButtonBeMappedToEscape() = false
    override fun shouldEnforceCharBasedInput() = false
    override fun shouldUseCtrlSpaceWorkaround() = false
    override fun copyModeChanged(copyMode: Boolean) = Unit
    override fun onKeyDown(keyCode: Int, e: KeyEvent, session: TerminalSession?) = false
    override fun onKeyUp(keyCode: Int, e: KeyEvent) = false
    override fun onLongPress(event: MotionEvent) = false
    override fun readShiftKey() = false
    override fun readFnKey() = false
    override fun onCodePoint(codePoint: Int, ctrlDown: Boolean, session: TerminalSession) = false
    override fun logError(tag: String?, message: String?) { sessions?.logError(tag, message) }
    override fun logWarn(tag: String?, message: String?) { sessions?.logWarn(tag, message) }
    override fun logInfo(tag: String?, message: String?) = Unit
    override fun logDebug(tag: String?, message: String?) = Unit
    override fun logVerbose(tag: String?, message: String?) = Unit
    override fun logStackTraceWithMessage(tag: String?, message: String?, e: Exception?) {
        sessions?.logStackTraceWithMessage(tag, message, e)
    }
    override fun logStackTrace(tag: String?, e: Exception?) { sessions?.logStackTrace(tag, e) }
}
