package com.dshuai

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.view.Gravity
import android.text.TextUtils
import android.graphics.Typeface
import android.view.HapticFeedbackConstants
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.drawerlayout.widget.DrawerLayout
import android.view.KeyCharacterMap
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
    private val openLink: (String) -> Unit,
) : DrawerLayout(context), TerminalViewClient {
    private val area = context.row()
    private val sidebar = context.column()
    private val sidebarDivider = context.divider(palette)
    private val content = context.column()
    private val drawer = FrameLayout(context)
    private val preferences = context.getSharedPreferences("terminal", Context.MODE_PRIVATE)
    private var pinned = false
    private var sidebarCollapsed = preferences.getBoolean("sidebarCollapsed", false)
    private var sidebarAnim: android.animation.ValueAnimator? = null
    private var sideKeys = false
    private var chrome = terminalChromeSpec(widthDp = 400, heightDp = 640, hasSessions = false, hasCurrent = false)
    private var displayDensity = resources.displayMetrics.densityDpi
    private val windows = WindowList(context, { hideWindows(); newWindow() }, { session ->
        hideWindows()
        sessions?.select(session)
        focusTerminal()
    }, ::options)
    private var directoryLabel: android.widget.TextView? = null
    private var statusDot: View? = null
    private var windowCount: View? = null
    private var keyboardToggleBtn: android.widget.ImageButton? = null
    private var imeVisible = false
    private val imeLayoutListener = android.view.ViewTreeObserver.OnGlobalLayoutListener { syncImeState() }
    private var lastLocation = 0L
    private val tabs = context.row()
    private val tabsDivider = context.divider(palette)
    private val stripDivider = context.divider(palette)
    private val keys = context.column().apply { gravity = Gravity.CENTER_VERTICAL }
    private val strip = HorizontalScrollView(context)
    private val exitBannerDivider = context.divider(palette).apply { visibility = GONE }
    private val exitBanner = context.column().apply { visibility = GONE }
    private val exitHeaderRow = context.row()
    private val exitActionRow = context.row()
    private val exitIcon = android.widget.ImageView(context)
    private val exitTitle = context.label("", palette.ink, 13.5f).apply {
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
    }
    private val exitHint = context.label("", palette.minor, 12f)
    private val exitRestart = context.button(context.getString(R.string.terminal_restart), palette, true) {
        restartCurrent()
    }
    private val exitClose = context.button(context.getString(R.string.close), palette) {
        sessions?.current?.let { sessions?.close(it) }
    }
    private var exitBannerCompactRow = false
    private val terminalStage = FrameLayout(context)
    private val terminal = PtyView(context)
    private val zoomHud = context.label("", palette.ink, 12f).apply {
        typeface = Typeface.MONOSPACE
        setSingleLine()
        setPadding(context.dp(10), context.dp(5), context.dp(10), context.dp(5))
        elevation = context.dp(4).toFloat()
        isClickable = false
        isFocusable = false
        visibility = GONE
    }
    private val hideZoomHud = Runnable {
        zoomHud.animate().alpha(0f).setDuration(180).withEndAction {
            zoomHud.visibility = GONE
            zoomHud.alpha = 1f
        }.start()
    }
    private var pendingHudNotice = false
    private val pathCard = context.row().apply {
        elevation = context.dp(4).toFloat()
        isClickable = true
        accessibilityLiveRegion = ACCESSIBILITY_LIVE_REGION_POLITE
        visibility = GONE
    }
    private val hidePathCard = Runnable { dismissPath() }
    private var pathLookup: kotlinx.coroutines.Job? = null
    private val empty = context.column().apply { gravity = Gravity.CENTER }
    private val waiting = context.label(context.getString(R.string.preparing, 0), palette.minor).apply {
        gravity = Gravity.CENTER
        setPadding(context.dp(24), 0, context.dp(24), 0)
    }
    private var sessions: Sessions? = null
    private var fontSize = clampTerminalFontSp(preferences.getFloat("font", TERMINAL_DEFAULT_FONT_SP))
    private var minColumns = preferences.getInt("minColumns", 0).takeIf { it in setOf(0, 80, 100, 120) } ?: 0
    private var ctrl = false
    private var alt = false
    private var drawerActive = false
    private var lastHasOptions = false
    var onChromeChanged: () -> Unit = {}
    val isSidebarPinned get() = pinned
    val isDrawerOpen get() = !pinned && drawerActive
    val isWindowsOpen get() = if (pinned) !sidebarCollapsed else drawerActive
    val hasOptionsMenu get() = sessions?.current != null
    val blocksSwipe get() = terminal.isSelectingText || isDrawerVisible(drawer) ||
        terminal.mEmulator?.let { it.isAlternateBufferActive || it.isMouseTrackingActive } == true
    val composing get() = terminal.composing
    fun cancelComposing() = terminal.cancelComposing()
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
            sidebarAnim?.cancel()
            sidebarAnim = null
            closeDrawer(drawer, false)
            pinned = spec.pinSidebar
            (windows.parent as? android.view.ViewGroup)?.removeView(windows)
            if (pinned) sidebar.item(windows, FILL, FILL) else drawer.addView(windows)
            val showPinned = pinned && !sidebarCollapsed
            sidebar.layoutParams.width = if (showPinned) context.dp(264) else 0
            sidebar.visibility = if (showPinned) VISIBLE else GONE
            sidebarDivider.visibility = if (showPinned) VISIBLE else GONE
            refresh()
            post { onChromeChanged() }
        }
        tabs.layoutParams.height = context.dp(spec.headerHeightDp)
        tabs.visibility = if (spec.hideHeader) GONE else VISIBLE
        tabsDivider.visibility = tabs.visibility
        windowCount?.visibility = if (spec.showWindowCount) VISIBLE else GONE
        if (chromeChanged) windows.setTitleHeightDp(spec.drawerTitleHeightDp)
        if (pinChanged || chromeChanged || spec.sideKeys != sideKeys || width != measuredWidth) {
            val drawerWidth = minOf(context.dp(324), (width * 0.84f).roundToInt()).coerceAtLeast(context.dp(220))
            if (drawer.layoutParams.width != drawerWidth) drawer.layoutParams.width = drawerWidth
            layoutExitBanner(width)
            placeKeys(spec.sideKeys, width)
        }
        super.onMeasure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
    }

    private fun placeKeys(side: Boolean, width: Int) {
        val exited = sessions?.current?.pid == -1
        val effectiveSide = side && !exited
        sideKeys = effectiveSide
        content.orientation = if (effectiveSide) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        val showStrip = sessions?.current != null && !exited
        strip.visibility = if (showStrip) VISIBLE else GONE
        stripDivider.visibility = if (showStrip) VISIBLE else GONE
        stripDivider.layoutParams.width = if (effectiveSide) context.dp(1) else FILL
        stripDivider.layoutParams.height = if (effectiveSide) FILL else context.dp(1)
        val inset = context.dp(chrome.terminalMarginDp)
        (terminalStage.layoutParams as LinearLayout.LayoutParams).apply {
            this.width = if (effectiveSide) 0 else FILL
            this.height = if (effectiveSide) FILL else 0
            setMargins(inset, if (effectiveSide) 0 else inset, inset, if (effectiveSide) 0 else inset)
        }
        strip.layoutParams.width = if (effectiveSide) context.dp(192) else FILL
        strip.layoutParams.height = if (effectiveSide) FILL else WRAP
        showKeys(width)
        terminal.post { terminal.updateSize() }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (newConfig.densityDpi == displayDensity) return
        displayDensity = newConfig.densityDpi
        sidebarAnim?.cancel()
        sidebarAnim = null
        sidebar.layoutParams.width = if (pinned && !sidebarCollapsed) context.dp(264) else 0
        sidebarDivider.layoutParams.width = context.dp(1)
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
            override fun onDrawerSlide(drawerView: View, slideOffset: Float) {
                val active = slideOffset > 0.05f
                if (drawerActive != active) {
                    drawerActive = active
                    onChromeChanged()
                }
            }
            override fun onDrawerOpened(drawerView: View) {
                setDrawerLockMode(LOCK_MODE_UNLOCKED)
                if (!drawerActive) {
                    drawerActive = true
                    onChromeChanged()
                }
            }
            override fun onDrawerClosed(drawerView: View) {
                setDrawerLockMode(LOCK_MODE_LOCKED_CLOSED)
                if (drawerActive) {
                    drawerActive = false
                    onChromeChanged()
                }
            }
        })
        setScrimColor(0x55232934)
        addView(area, LayoutParams(FILL, FILL))
        area.item(sidebar, context.dp(264), FILL)
        area.item(sidebarDivider, context.dp(1), FILL)
        sidebar.visibility = GONE
        sidebarDivider.visibility = GONE
        area.item(content, 0, FILL, 1f)
        drawer.addView(windows)
        addView(drawer, LayoutParams(context.dp(324), FILL, Gravity.START))
        val inset = context.dp(8)
        tabs.setPadding(context.dp(14), 0, context.dp(4), 0)
        content.item(tabs, FILL, context.dp(52))
        content.item(tabsDivider, FILL, context.dp(1))
        terminal.setTerminalViewClient(this)
        terminal.hasStickyModifier = { ctrl || alt }
        terminal.minColumns = minColumns
        terminal.onGridSizeChanged = { cols, rows ->
            if (pendingHudNotice) {
                pendingHudNotice = false
                showZoomHud(cols, rows)
            }
        }
        // The terminal cursor already identifies focus. Android's default tint obscures ANSI colors.
        terminal.defaultFocusHighlightEnabled = false
        terminal.isFocusable = true
        terminal.isFocusableInTouchMode = true
        terminal.setTextSize(context.dp(fontSize.roundToInt()))
        terminalStage.addView(terminal, FrameLayout.LayoutParams(FILL, FILL))
        terminalStage.addView(
            zoomHud,
            FrameLayout.LayoutParams(WRAP, WRAP, Gravity.TOP or Gravity.END).apply {
                setMargins(context.dp(10), context.dp(10), context.dp(10), context.dp(10))
            },
        )
        terminalStage.addView(pathCard, FrameLayout.LayoutParams(WRAP, WRAP))
        content.item(terminalStage, FILL, 0, 1f)
        (terminalStage.layoutParams as LinearLayout.LayoutParams).setMargins(inset, inset, inset, inset)
        content.item(empty, FILL, 0, 1f)
        content.item(waiting, FILL, 0, 1f)
        strip.addView(keys)
        strip.isFillViewport = true
        strip.isHorizontalScrollBarEnabled = false
        strip.isFocusable = false
        strip.isFocusableInTouchMode = false
        content.item(stripDivider, FILL, context.dp(1))
        content.item(strip)
        exitBanner.apply {
            setPadding(context.dp(12), context.dp(10), context.dp(12), context.dp(10))
            exitHeaderRow.item(exitIcon, context.dp(20), context.dp(20))
            val textCol = context.column().apply {
                setPadding(context.dp(10), 0, context.dp(6), 0)
                exitTitle.maxLines = 2
                exitTitle.ellipsize = TextUtils.TruncateAt.END
                exitHint.setPadding(0, context.dp(2), 0, 0)
                exitHint.maxLines = 2
                exitHint.ellipsize = TextUtils.TruncateAt.END
                item(exitTitle)
                item(exitHint)
            }
            exitHeaderRow.item(textCol, 0, WRAP, 1f)
            exitRestart.minHeight = context.dp(36)
            exitRestart.setPadding(context.dp(14), 0, context.dp(14), 0)
            exitClose.minHeight = context.dp(36)
            exitClose.setPadding(context.dp(12), 0, context.dp(12), 0)
            exitActionRow.gravity = Gravity.END or Gravity.CENTER_VERTICAL
            exitActionRow.item(exitRestart, WRAP, context.dp(36))
            exitActionRow.item(exitClose, WRAP, context.dp(36))
            (exitClose.layoutParams as LinearLayout.LayoutParams).marginStart = context.dp(8)
            item(exitHeaderRow, FILL, WRAP)
            item(exitActionRow, FILL, WRAP)
            (exitActionRow.layoutParams as LinearLayout.LayoutParams).topMargin = context.dp(8)
        }
        content.item(exitBannerDivider, FILL, context.dp(1))
        content.item(exitBanner, FILL, WRAP)
        ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets ->
            val visible = insets.isVisible(WindowInsetsCompat.Type.ime())
            if (imeVisible != visible) {
                imeVisible = visible
                updateKeyboardToggleButton()
            }
            insets
        }
        theme(palette)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        viewTreeObserver.addOnGlobalLayoutListener(imeLayoutListener)
        post { syncImeState() }
    }

    override fun onDetachedFromWindow() {
        sidebarAnim?.cancel()
        sidebarAnim = null
        dismissPath()
        viewTreeObserver.removeOnGlobalLayoutListener(imeLayoutListener)
        super.onDetachedFromWindow()
    }

    private fun syncImeState() {
        val visible = ViewCompat.getRootWindowInsets(this)?.isVisible(WindowInsetsCompat.Type.ime()) ?: return
        if (imeVisible != visible) {
            imeVisible = visible
            updateKeyboardToggleButton()
        }
    }

    private fun updateKeyboardToggleButton() {
        val btn = keyboardToggleBtn ?: return
        btn.setImageResource(if (imeVisible) R.drawable.ic_keyboard_hide else R.drawable.ic_keyboard)
        btn.contentDescription = context.getString(if (imeVisible) R.string.hide_keyboard else R.string.show_keyboard)
    }

    private fun toggleSoftKeyboard() {
        val imm = context.getSystemService(InputMethodManager::class.java) ?: return
        val currentlyVisible = ViewCompat.getRootWindowInsets(this)?.isVisible(WindowInsetsCompat.Type.ime()) ?: imeVisible
        if (currentlyVisible) {
            val window = (context as? android.app.Activity)?.window
            if (window != null) {
                WindowCompat.getInsetsController(window, terminal).hide(WindowInsetsCompat.Type.ime())
            }
            imm.hideSoftInputFromWindow(terminal.windowToken, 0)
            rootView?.windowToken?.let { token ->
                if (token != terminal.windowToken) imm.hideSoftInputFromWindow(token, 0)
            }
        } else {
            terminal.requestFocus()
            imm.showSoftInput(terminal, InputMethodManager.SHOW_IMPLICIT)
        }
        postDelayed({ syncImeState() }, 180L)
    }

    private fun setSidebarCollapsed(collapsed: Boolean, animate: Boolean) {
        if (sidebarCollapsed == collapsed) return
        sidebarCollapsed = collapsed
        preferences.edit().putBoolean("sidebarCollapsed", collapsed).apply()
        sidebarAnim?.cancel()
        sidebarAnim = null
        val targetWidth = if (collapsed) 0 else context.dp(264)
        if (!collapsed) {
            windows.render(sessions, palette, closeable = true, closeIconRes = R.drawable.ic_sidebar) { toggleWindows() }
            sidebar.visibility = VISIBLE
            sidebarDivider.visibility = VISIBLE
        }
        val finish = {
            sidebar.layoutParams.width = targetWidth
            sidebar.visibility = if (collapsed) GONE else VISIBLE
            sidebarDivider.visibility = if (collapsed) GONE else VISIBLE
            sidebar.requestLayout()
            layoutExitBanner(width)
            showKeys()
            terminal.post { terminal.updateSize() }
        }
        if (!animate || !android.animation.ValueAnimator.areAnimatorsEnabled()) {
            finish()
        } else {
            val startWidth = if (sidebar.visibility == VISIBLE) sidebar.layoutParams.width.coerceAtLeast(0) else 0
            sidebarAnim = android.animation.ValueAnimator.ofInt(startWidth, targetWidth).apply {
                duration = 220L
                interpolator = android.view.animation.PathInterpolator(0.2f, 0f, 0f, 1f)
                addUpdateListener { anim ->
                    sidebar.layoutParams.width = anim.animatedValue as Int
                    sidebar.requestLayout()
                }
                addListener(object : android.animation.AnimatorListenerAdapter() {
                    private var cancelled = false
                    override fun onAnimationCancel(animation: android.animation.Animator) { cancelled = true }
                    override fun onAnimationEnd(animation: android.animation.Animator) {
                        sidebarAnim = null
                        if (!cancelled) finish()
                    }
                })
                start()
            }
        }
        refresh()
        onChromeChanged()
    }

    fun toggleWindows() {
        if (sessions == null) return
        if (pinned) {
            setSidebarCollapsed(!sidebarCollapsed, animate = true)
            return
        }
        if (isDrawerVisible(drawer)) {
            if (drawerActive) {
                drawerActive = false
                onChromeChanged()
            }
            closeDrawer(drawer)
        } else showWindows()
    }

    fun hideWindows(): Boolean {
        if (!isDrawerVisible(drawer)) return false
        if (drawerActive) {
            drawerActive = false
            onChromeChanged()
        }
        closeDrawer(drawer)
        return true
    }

    /** Open the active terminal session's options menu from the native top-right action slot. */
    fun showCurrentOptions(anchor: View) {
        val current = sessions?.current ?: return
        options(anchor, current)
    }

    private fun showWindows() {
        if (pinned) return
        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(windowToken, 0)
        windows.render(sessions, palette, closeable = true) { hideWindows() }
        if (!drawerActive) {
            drawerActive = true
            onChromeChanged()
        }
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
            option(context.getString(R.string.copy_path)) {
                val path = paths.guestPath(pool.directory(session))
                context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(null, path))
                context.notice(context.getString(R.string.copied))
            }
            option(context.getString(R.string.toolbox)) { tools() }
            if (session.isRunning) option(context.getString(R.string.paste)) {
                hideWindows()
                pool.select(session)
                paste()
            }
            if (session === pool.current && session.isRunning) {
                option(context.getString(R.string.terminal_text_mode), terminal.textInput) { toggleTextInput() }
            }
            option(context.getString(R.string.terminal_wide_mode)) { showWideModeDialog() }
            option(context.getString(R.string.terminal_font)) {
                val sizes = intArrayOf(8, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24)
                val labels = sizes.map { "${it}sp" }.toTypedArray()
                val checked = sizes.indexOfFirst { it == fontSize.roundToInt() }.coerceAtLeast(0)
                palette.dialog(context).setTitle(R.string.terminal_font)
                    .setSingleChoiceItems(labels, checked) { dialog, which ->
                        dialog.dismiss()
                        setFont(sizes[which].toFloat())
                    }.show()
            }
            option(context.getString(R.string.close_window)) { closeTab(session) }
        }
    }

    private fun showWideModeDialog() {
        val choices = intArrayOf(0, 80, 100, 120)
        val labels = arrayOf(
            context.getString(R.string.terminal_wide_auto),
            context.getString(R.string.terminal_wide_cols, 80),
            context.getString(R.string.terminal_wide_cols, 100),
            context.getString(R.string.terminal_wide_cols, 120),
        )
        val checked = choices.indexOf(minColumns).coerceAtLeast(0)
        palette.dialog(context)
            .setTitle(R.string.terminal_wide_mode)
            .setSingleChoiceItems(labels, checked) { dialog, which ->
                dialog.dismiss()
                setMinColumns(choices[which])
            }
            .show()
    }

    private fun setMinColumns(cols: Int) {
        val valid = cols.takeIf { it in setOf(0, 80, 100, 120) } ?: 0
        if (minColumns == valid) return
        minColumns = valid
        preferences.edit().putInt("minColumns", minColumns).apply()
        pendingHudNotice = true
        terminal.minColumns = minColumns
        refresh()
        terminal.mEmulator?.let { showZoomHud(it.mColumns, it.mRows) }
    }

    private fun showZoomHud(cols: Int, rows: Int) {
        zoomHud.animate().cancel()
        removeCallbacks(hideZoomHud)
        zoomHud.alpha = 1f
        zoomHud.text = if (terminal.isWidePanActive) {
            context.getString(R.string.terminal_zoom_hud_wide, fontSize.roundToInt(), cols, rows)
        } else {
            context.getString(R.string.terminal_zoom_hud, fontSize.roundToInt(), cols, rows)
        }
        zoomHud.setTextColor(palette.ink)
        zoomHud.round(palette.surface, 12, strokeColor = palette.hairline, strokeDp = 1f)
        zoomHud.visibility = VISIBLE
        postDelayed(hideZoomHud, 1400L)
    }

    private fun dismissPath() {
        pathLookup?.cancel()
        pathLookup = null
        removeCallbacks(hidePathCard)
        pathCard.visibility = GONE
    }

    /** Offer the tapped file or directory on the half of the screen the finger did not touch. */
    private fun showPath(target: File, isDirectory: Boolean, tapY: Float) {
        val path = paths.guestPath(target)
        val home = paths.home.path
        val shown = if (path == home || path.startsWith("$home/")) "~" + path.removePrefix(home) else path
        pathCard.removeAllViews()
        pathCard.round(palette.surface, 12, strokeColor = palette.hairline, strokeDp = 1f)
        pathCard.setPadding(context.dp(12), context.dp(4), context.dp(4), context.dp(4))
        pathCard.item(android.widget.ImageView(context).apply {
            setImageResource(if (isDirectory) R.drawable.ic_directory else R.drawable.ic_file_generic)
            setColorFilter(palette.minor)
        }, context.dp(20), context.dp(20))
        pathCard.item(context.label(shown, palette.ink, 13f).apply {
            typeface = Typeface.MONOSPACE
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.MIDDLE
            setPadding(context.dp(8), 0, context.dp(8), 0)
        }, 0, WRAP, 1f)
        fun action(title: Int, primary: Boolean, run: () -> Unit) = pathCard.item(
            context.button(context.getString(title), palette, primary) { dismissPath(); run() }.apply {
                isFocusable = false
                textSize = 13f
            }, WRAP)
        if (isDirectory) action(R.string.terminal_open_directory, true) { directories.browse(target) }
        else {
            action(R.string.terminal_reveal_file, false) { directories.openFile(target, reveal = true) }
            action(R.string.terminal_open_file, true) { directories.openFile(target, reveal = false) }
        }
        val margin = context.dp(10)
        pathCard.layoutParams = FrameLayout.LayoutParams(
            minOf(terminalStage.width - margin * 2, context.dp(480)), WRAP,
            (if (tapY > terminalStage.height / 2f) Gravity.TOP else Gravity.BOTTOM) or Gravity.CENTER_HORIZONTAL,
        ).apply { setMargins(margin, margin, margin, margin) }
        pathCard.visibility = VISIBLE
        val accessibility = context.getSystemService(android.view.accessibility.AccessibilityManager::class.java)
        val timeout = if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.Q) PATH_CARD_MS
            else accessibility.getRecommendedTimeoutMillis(PATH_CARD_MS,
                android.view.accessibility.AccessibilityManager.FLAG_CONTENT_CONTROLS)
        postDelayed(hidePathCard, timeout.toLong())
    }

    private fun setFont(size: Float) {
        val clamped = clampTerminalFontSp(size)
        fontSize = clamped
        preferences.edit().putFloat("font", fontSize).apply()
        pendingHudNotice = true
        terminal.setTextSize((fontSize * resources.displayMetrics.density).roundToInt())
        terminal.mEmulator?.let { showZoomHud(it.mColumns, it.mRows) }
    }

    private fun toggleTextInput() {
        val pool = sessions ?: return
        val current = pool.current ?: return
        if (!current.isRunning) return
        if (terminal.composing) return context.notice(context.getString(R.string.commit_before_switch))
        hideWindows()
        pool.toggleTextInput(current)
        focusTerminal()
        terminal.connect(current, pool.textInput(current))
        refresh()
        showKeys()
        context.notice(context.getString(if (terminal.textInput) R.string.text_mode_active else R.string.command_mode_active))
    }

    private fun restartCurrent() {
        val pool = sessions ?: return
        val dead = pool.current ?: return
        val dir = pool.directory(dead).takeIf { it.isDirectory } ?: paths.home
        pool.close(dead)
        newWindow(dir)
    }

    private fun layoutExitBanner(widthPx: Int) {
        val availablePx = widthPx - if (pinned && !sidebarCollapsed) context.dp(264) else 0
        val singleRow = availablePx >= context.dp(480)
        if (singleRow == exitBannerCompactRow) return
        exitBannerCompactRow = singleRow
        exitBanner.orientation = if (singleRow) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        exitBanner.gravity = if (singleRow) Gravity.CENTER_VERTICAL else Gravity.NO_GRAVITY
        (exitHeaderRow.layoutParams as? LinearLayout.LayoutParams)?.apply {
            width = if (singleRow) 0 else FILL
            weight = if (singleRow) 1f else 0f
        }
        (exitActionRow.layoutParams as? LinearLayout.LayoutParams)?.apply {
            width = if (singleRow) WRAP else FILL
            topMargin = if (singleRow) 0 else context.dp(8)
            marginStart = if (singleRow) context.dp(8) else 0
        }
    }

    private fun updateExitBanner(current: TerminalSession?) {
        val dead = current?.takeIf { it.pid == -1 }
        exitBanner.visibility = if (dead != null) VISIBLE else GONE
        exitBannerDivider.visibility = if (dead != null) VISIBLE else GONE
        if (dead == null) return
        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(terminal.windowToken, 0)
        val unexpected = dead.exitStatus != 0
        exitBanner.setBackgroundColor(if (unexpected) palette.warningBg else palette.surface)
        exitBannerDivider.setBackgroundColor(if (unexpected) palette.warning else palette.hairline)
        exitIcon.setImageResource(if (unexpected) R.drawable.ic_warning else R.drawable.ic_information)
        exitIcon.setColorFilter(if (unexpected) palette.warning else palette.minor)
        exitTitle.setTextColor(palette.ink)
        exitTitle.text = if (unexpected) {
            context.getString(R.string.terminal_interrupted_title, dead.exitStatus)
        } else {
            context.getString(R.string.terminal_exited_title)
        }
        exitHint.setTextColor(palette.minor)
        exitHint.text = context.getString(R.string.terminal_exited_hint)
        exitHint.visibility = if (chrome.hideHeader || chrome.headerHeightDp < 48) GONE else VISIBLE
        exitRestart.setTextColor(palette.onAccent)
        exitRestart.round(palette.accent, 8, ripple = true)
        exitClose.setTextColor(palette.ink)
        exitClose.round(palette.paper, 8, ripple = true, strokeColor = palette.hairline, strokeDp = 1f)
    }

    private fun updateLocation() {
        val owner = sessions ?: return
        val current = owner.current ?: return
        val active = current.pid != -1 && current.isRunning
        val dotColor = when {
            active -> palette.success
            current.pid == -1 && current.exitStatus != 0 -> palette.warning
            else -> palette.minor
        }
        statusDot?.round(dotColor, 4)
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

    private fun copySelection() {
        val selected = terminal.selectedText?.takeIf { it.isNotEmpty() } ?: return
        context.getSystemService(ClipboardManager::class.java)
            .setPrimaryClip(ClipData.newPlainText(null, selected))
        terminal.stopTextSelectionMode()
        context.notice(context.getString(R.string.copied_text))
    }

    private fun paste() {
        if (sessions?.current?.isRunning != true) return
        val clip = context.getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)
        val text = clip?.coerceToText(context)?.toString()?.takeIf { it.isNotEmpty() }
        if (text == null) {
            context.notice(context.getString(R.string.clipboard_empty))
            return
        }
        terminal.cancelComposing()
        if (terminal.isSelectingText) terminal.stopTextSelectionMode()
        terminal.mEmulator?.paste(text)
    }

    private fun sendExtraSymbol(symbol: String) {
        val codePoint = symbol.codePointAt(0)
        if (ctrl || alt) terminal.cancelComposing() else terminal.commitComposing()
        terminal.requestFocus()
        terminal.inputCodePoint(KeyCharacterMap.VIRTUAL_KEYBOARD, codePoint, false, false)
    }

    private fun sendInterrupt() {
        terminal.cancelComposing()
        if (terminal.isSelectingText) terminal.stopTextSelectionMode()
        if (ctrl || alt) {
            ctrl = false
            alt = false
            showKeys()
        }
        terminal.requestFocus()
        sessions?.current?.write("\u0003")
    }

    private fun sendBackTab() {
        terminal.commitComposing()
        terminal.requestFocus()
        val down = KeyEvent(0L, 0L, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_TAB, 0, KeyEvent.META_SHIFT_ON)
        val up = KeyEvent(0L, 0L, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_TAB, 0, KeyEvent.META_SHIFT_ON)
        terminal.onKeyDown(KeyEvent.KEYCODE_TAB, down)
        terminal.onKeyUp(KeyEvent.KEYCODE_TAB, up)
    }

    private fun refresh() {
        val current = sessions?.current
        val hasOptionsNow = current != null
        if (hasOptionsNow != lastHasOptions) {
            lastHasOptions = hasOptionsNow
            onChromeChanged()
        }
        val exited = current != null && current.pid == -1
        terminalStage.visibility = if (current == null) GONE else VISIBLE
        empty.visibility = if (sessions != null && current == null) VISIBLE else GONE
        waiting.visibility = if (sessions == null) VISIBLE else GONE
        if (exited && sideKeys) placeKeys(false, width)
        strip.visibility = if (current == null || exited) GONE else VISIBLE
        stripDivider.visibility = if (current == null || exited) GONE else VISIBLE
        updateExitBanner(current)
        tabs.removeAllViews()
        directoryLabel = null
        statusDot = null
        windowCount = null
        if (sessions == null) {
            hideWindows()
            return
        }
        if (pinned && !sidebarCollapsed) {
            windows.render(sessions, palette, closeable = true, closeIconRes = R.drawable.ic_sidebar) { toggleWindows() }
        } else if (!pinned && isDrawerVisible(drawer)) {
            windows.render(sessions, palette, closeable = true) { hideWindows() }
        }
        val dot = View(context).apply {
            val active = current != null && current.pid != -1 && current.isRunning
            val color = when {
                active -> palette.success
                current != null && current.pid == -1 && current.exitStatus != 0 -> palette.warning
                else -> palette.minor
            }
            round(color, 4)
        }
        statusDot = dot
        val label = context.column().apply { gravity = Gravity.CENTER_VERTICAL }
        val titleRow = context.row()
        val title = current?.let { sessions?.label(it, context) } ?: context.getString(R.string.windows)
        titleRow.item(dot, context.dp(8), context.dp(8))
        titleRow.item(context.label(title, palette.ink, 14.5f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setSingleLine()
            ellipsize = TextUtils.TruncateAt.END
            setPadding(context.dp(8), 0, 0, 0)
        }, 0, WRAP, 1f)
        label.item(titleRow)
        if (current != null) {
            directoryLabel = context.label("", palette.minor, 11.5f).apply {
                typeface = Typeface.MONOSPACE
                setSingleLine()
                ellipsize = TextUtils.TruncateAt.MIDDLE
                setPadding(context.dp(16), context.dp(2), 0, 0)
            }
            label.item(requireNotNull(directoryLabel))
            updateLocation()
            label.round(Color.TRANSPARENT, 10, ripple = true)
            label.setPadding(context.dp(4), context.dp(2), context.dp(6), context.dp(2))
            label.setOnClickListener { if (pinned) windows.rename(requireNotNull(sessions), current, palette) else showWindows() }
            label.setOnLongClickListener {
                it.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                options(it, current)
                true
            }
            label.contentDescription = context.getString(R.string.terminal_picker)
        }
        tabs.item(label, 0, FILL, 1f)
        if ((!pinned || sidebarCollapsed) && (sessions?.items?.size ?: 0) > 1) {
            val count = sessions?.items?.size ?: 0
            tabs.item(context.button(count.toString(), palette, true) { toggleWindows() }.apply {
                windowCount = this
                isFocusable = false
                isFocusableInTouchMode = false
                textSize = 12.5f
                minWidth = context.dp(32)
                minHeight = context.dp(28)
                setPadding(context.dp(10), 0, context.dp(10), 0)
                round(palette.selected, 10, ripple = true, strokeColor = palette.accent, strokeDp = 1f)
                visibility = if (chrome.showWindowCount) VISIBLE else GONE
                contentDescription = context.resources.getQuantityString(R.plurals.number_of_windows, count, count)
            }, WRAP, context.dp(28))
            (windowCount?.layoutParams as? LinearLayout.LayoutParams)?.marginEnd = context.dp(4)
        }
        if (current != null && !exited) {
            if (minColumns > 0) {
                val wideChip = context.button(context.getString(R.string.terminal_wide_chip, minColumns), palette, true) {
                    showWideModeDialog()
                }.apply {
                    isFocusable = false
                    isFocusableInTouchMode = false
                    textSize = 11.5f
                    minWidth = context.dp(36)
                    minHeight = context.dp(28)
                    setPadding(context.dp(7), 0, context.dp(7), 0)
                    round(palette.selected, 10, ripple = true, strokeColor = palette.accent, strokeDp = 1f)
                    setTextColor(palette.accent)
                    contentDescription = context.getString(R.string.terminal_wide_mode)
                }
                tabs.item(wideChip, WRAP, context.dp(28))
                (wideChip.layoutParams as LinearLayout.LayoutParams).marginEnd = context.dp(4)
            }
            val imeActive = sessions?.textInput(current) == true
            val modeLabel = context.getString(if (imeActive) R.string.terminal_ime else R.string.terminal_cmd_short)
            val imeChip = context.button(modeLabel, palette, imeActive) { toggleTextInput() }.apply {
                isFocusable = false
                isFocusableInTouchMode = false
                textSize = 12f
                minWidth = context.dp(38)
                minHeight = context.dp(28)
                setPadding(context.dp(8), 0, context.dp(8), 0)
                round(
                    fill = if (imeActive) palette.selected else palette.surface,
                    radius = 10,
                    ripple = true,
                    strokeColor = if (imeActive) palette.accent else palette.hairline,
                    strokeDp = 1f,
                )
                setTextColor(if (imeActive) palette.accent else palette.minor)
                contentDescription = context.getString(R.string.terminal_text_mode)
                tooltipText = "${context.getString(R.string.terminal_text_mode)} (Ctrl+Shift+I)"
            }
            tabs.item(imeChip, WRAP, context.dp(28))
            (imeChip.layoutParams as LinearLayout.LayoutParams).marginEnd = context.dp(6)
        }
        if (current != null && directories.canBrowse) {
            tabs.item(context.icon(R.drawable.ic_directory, R.string.open_files, palette) {
                sessions?.let { pool -> pool.current?.let { directories.browse(pool.directory(it)) } }
            }.apply {
                isFocusable = false
                isFocusableInTouchMode = false
                imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
                setPadding(context.dp(8), context.dp(8), context.dp(8), context.dp(8))
                minimumWidth = context.dp(36)
                minimumHeight = context.dp(36)
            }, context.dp(36), context.dp(36))
        }
        if (current == null || terminal.mTermSession !== current) dismissPath()
        if (current != null) {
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
        terminalStage.setBackgroundColor(value.paper)
        terminal.setBackgroundColor(value.paper)
        zoomHud.setTextColor(value.ink)
        zoomHud.round(value.surface, 12, strokeColor = value.hairline, strokeDp = 1f)
        dismissPath()
        waiting.setTextColor(value.minor)
        strip.setBackgroundColor(value.surface)
        tabs.setBackgroundColor(value.paper)
        sidebarDivider.setBackgroundColor(value.hairline)
        tabsDivider.setBackgroundColor(value.hairline)
        stripDivider.setBackgroundColor(value.hairline)
        drawer.setBackgroundColor(value.surface)
        empty.removeAllViews()
        empty.item(context.label(context.getString(R.string.enter_terminal), value.minor), WRAP, context.dp(56))
        empty.item(context.button(context.getString(R.string.new_terminal), value, true) { newWindow() }.apply {
            round(value.accent, 10, ripple = true)
            setTextColor(value.onAccent)
            setPadding(context.dp(20), 0, context.dp(20), 0)
        }, WRAP)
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
        val savedScrollX = strip.scrollX
        keys.removeAllViews()
        val available = pageWidth - if (pinned && !sidebarCollapsed) context.dp(264) else 0
        val cell = if (sideKeys) context.dp(48) else (available / 8).coerceIn(context.dp(40), context.dp(60))
        val top = context.row()
        val bottom = if (sideKeys) context.row() else top
        keys.item(top, WRAP)
        if (sideKeys) keys.item(bottom, WRAP)
        var order = 0
        fun cap(name: String, selected: Boolean = false, action: () -> Unit) {
            val key = context.button(name, palette, selected, action)
            key.isFocusable = false
            key.isFocusableInTouchMode = false
            key.setPadding(0, 0, 0, 0)
            key.textSize = if (name.length >= 4) 11.5f else 13f
            key.minHeight = context.dp(chrome.keyHeightDp)
            key.round(
                fill = if (selected) palette.accent else palette.paper,
                radius = 7,
                ripple = true,
                strokeColor = if (selected) palette.accent else palette.hairline,
                strokeDp = 1f,
            )
            key.setTextColor(if (selected) palette.onAccent else palette.ink)
            val row = if (order++ % 8 < 4) top else bottom
            row.item(key, cell - context.dp(4), context.dp(chrome.keyHeightDp))
            val pad = context.dp(2)
            val vertical = context.dp(chrome.keyVerticalMarginDp)
            (key.layoutParams as LinearLayout.LayoutParams).setMargins(pad, vertical, pad, vertical)
        }
        fun key(title: String, code: Int) = cap(title) {
            if (code != KeyEvent.KEYCODE_ESCAPE) terminal.commitComposing()
            terminal.requestFocus()
            terminal.onKeyDown(code, KeyEvent(KeyEvent.ACTION_DOWN, code))
            terminal.onKeyUp(code, KeyEvent(KeyEvent.ACTION_UP, code))
        }
        key("Esc", KeyEvent.KEYCODE_ESCAPE)
        key("Tab", KeyEvent.KEYCODE_TAB)
        cap("Ctrl", ctrl) {
            ctrl = !ctrl
            if (ctrl) { terminal.cancelComposing(); terminal.requestFocus() }
            showKeys()
        }
        cap("Alt", alt) {
            alt = !alt
            if (alt) { terminal.cancelComposing(); terminal.requestFocus() }
            showKeys()
        }
        key("←", KeyEvent.KEYCODE_DPAD_LEFT)
        key("↓", KeyEvent.KEYCODE_DPAD_DOWN)
        key("↑", KeyEvent.KEYCODE_DPAD_UP)
        key("→", KeyEvent.KEYCODE_DPAD_RIGHT)
        if (sideKeys) cap(context.getString(R.string.terminal_ime), terminal.textInput) { toggleTextInput() }
        cap("^C") { sendInterrupt() }
        cap("S-Tab") { sendBackTab() }
        key("Home", KeyEvent.KEYCODE_MOVE_HOME)
        key("End", KeyEvent.KEYCODE_MOVE_END)
        key("PgUp", KeyEvent.KEYCODE_PAGE_UP)
        key("PgDn", KeyEvent.KEYCODE_PAGE_DOWN)
        for (symbol in listOf("/", "-", "|", "~", "_", "$", ":", "&")) {
            cap(symbol) { sendExtraSymbol(symbol) }
        }
        fun iconCap(row: LinearLayout, iconRes: Int, labelRes: Int, action: () -> Unit): android.widget.ImageButton {
            val btn = context.icon(iconRes, labelRes, palette) { action() }.apply {
                isFocusable = false
                isFocusableInTouchMode = false
                imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
                minimumWidth = cell - context.dp(4)
                minimumHeight = context.dp(chrome.keyHeightDp)
                setPadding(0, 0, 0, 0)
                round(palette.paper, 7, ripple = true, strokeColor = palette.hairline, strokeDp = 1f)
            }
            row.item(btn, cell - context.dp(4), context.dp(chrome.keyHeightDp))
            val pad = context.dp(2)
            val vertical = context.dp(chrome.keyVerticalMarginDp)
            (btn.layoutParams as LinearLayout.LayoutParams).setMargins(pad, vertical, pad, vertical)
            return btn
        }
        iconCap(top, R.drawable.ic_paste, R.string.paste) { paste() }
        imeVisible = ViewCompat.getRootWindowInsets(this)?.isVisible(WindowInsetsCompat.Type.ime()) ?: imeVisible
        keyboardToggleBtn = iconCap(
            bottom,
            if (imeVisible) R.drawable.ic_keyboard_hide else R.drawable.ic_keyboard,
            if (imeVisible) R.string.hide_keyboard else R.string.show_keyboard,
        ) { toggleSoftKeyboard() }
        if (savedScrollX > 0) strip.post { strip.scrollTo(savedScrollX, 0) }
    }

    fun shortcut(event: KeyEvent): Boolean {
        val action = resolveTerminalShortcut(
            keyCode = event.keyCode,
            ctrl = event.isCtrlPressed,
            alt = event.isAltPressed,
            shift = event.isShiftPressed,
            drawerOpen = isDrawerVisible(drawer),
        )
        when (action) {
            TerminalShortcutAction.NONE -> return false
            TerminalShortcutAction.HIDE_WINDOWS -> hideWindows()
            TerminalShortcutAction.PREV_WINDOW -> { sessions?.cycle(true); focusTerminal() }
            TerminalShortcutAction.NEXT_WINDOW -> { sessions?.cycle(false); focusTerminal() }
            TerminalShortcutAction.NEW_WINDOW -> newWindow()
            TerminalShortcutAction.CLOSE_WINDOW -> sessions?.current?.let { closeTab(it) }
            TerminalShortcutAction.TOGGLE_WINDOWS -> toggleWindows()
            TerminalShortcutAction.COPY -> copySelection()
            TerminalShortcutAction.PASTE -> paste()
            TerminalShortcutAction.TOGGLE_TEXT_INPUT -> toggleTextInput()
            TerminalShortcutAction.ZOOM_IN -> setFont(fontSize + 1f)
            TerminalShortcutAction.ZOOM_OUT -> setFont(fontSize - 1f)
            TerminalShortcutAction.ZOOM_RESET -> setFont(TERMINAL_DEFAULT_FONT_SP)
        }
        return true
    }

    /** A link opens at once. A path first has to exist, because any word can be a relative name. */
    override fun onSingleTapUp(e: MotionEvent) {
        dismissPath()
        val pool = sessions
        val session = pool?.current
        val hit = terminal.hitAt(e)
        if (pool == null || session == null || hit == null) return showKeyboard()
        terminalUrlAt(hit)?.let { return openLink(it) }
        val spellings = terminalPathsAt(hit)
        if (!directories.canBrowse || spellings.isEmpty()) return showKeyboard()
        if (hit.typing) showKeyboard()
        val directory = pool.directory(session)
        // Fish shortens the parents of the current directory in its prompt.
        val names = if (promptDirectory(pool.location(session)) in spellings) listOf(paths.guestPath(directory)) else spellings
        val tapY = e.y
        pathLookup = directories.locate(names, directory) { target, isDirectory ->
            if (target != null) showPath(target, isDirectory, tapY) else if (!hit.typing) showKeyboard()
        }
    }

    private fun showKeyboard() {
        terminal.requestFocus()
        context.getSystemService(InputMethodManager::class.java).showSoftInput(terminal, InputMethodManager.SHOW_IMPLICIT)
    }

    override fun onScale(scale: Float): Float {
        if (scale > 1.07f || scale < .93f) {
            setFont(fontSize + if (scale > 1f) 1f else -1f)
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

    private companion object {
        const val PATH_CARD_MS = 6_000
    }
}
