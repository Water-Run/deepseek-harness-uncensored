package com.dshuai

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Typeface
import android.net.Uri
import android.os.Message
import android.view.Gravity
import android.view.View
import android.view.animation.PathInterpolator
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.webkit.WebSettingsCompat
import org.json.JSONObject
import java.io.File
import java.net.URI

/** Native Android shell preferences synchronized with the local Web Settings screen. */
internal data class AndroidShellSettings(
    val fullSwipe: Boolean,
    val wakeLock: Boolean,
    val wakeLockAvailable: Boolean,
)

/** A remote page has its own WebView and never receives a reference to a native object. */
internal class Development(
    context: Context,
    private var palette: Palette,
    private val onPalette: (Palette, String?) -> Unit,
    private val readSettings: () -> AndroidShellSettings,
    private val onShellAction: (String) -> Unit,
    pick: (Boolean) -> Boolean,
    private val openBrowser: (Uri) -> Unit = { openInSystemBrowser(context, it) },
    private val openPopup: (Message, String?) -> Boolean = { _, _ -> false },
    private val nativeOpen: (String, String) -> Boolean = { _, _ -> false },
    private val retry: () -> Unit,
) : FrameLayout(context) {
    private val status = ScrollView(context).apply { isFillViewport = true }
    private val statusWrap = context.column().apply {
        gravity = Gravity.CENTER
        setPadding(context.dp(20), context.dp(24), context.dp(20), context.dp(24))
    }
    private val recoveryCard = context.column().apply {
        gravity = Gravity.CENTER_HORIZONTAL
        setPadding(context.dp(24), context.dp(22), context.dp(24), context.dp(22))
    }
    private val statusBadge = FrameLayout(context)
    private val statusIcon = ImageView(context)
    private val statusTitle = context.label("", palette.ink, 21f).apply {
        gravity = Gravity.CENTER
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        letterSpacing = -0.015f
        setPadding(0, context.dp(16), 0, context.dp(8))
    }
    private val statusHint = context.label("", palette.minor, 13f).apply {
        gravity = Gravity.CENTER
        alpha = 0.78f
        setLineSpacing(context.dp(3).toFloat(), 1f)
        setPadding(0, context.dp(6), 0, 0)
        visibility = GONE
    }
    private val loadingStage = context.column().apply {
        gravity = Gravity.CENTER_HORIZONTAL
        visibility = GONE
    }
    private val inkView = InkProgressView(context, palette)
    private val percentLabel = context.label("", palette.ink, 32f).apply {
        gravity = Gravity.CENTER
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        fontFeatureSettings = "tnum"
        visibility = GONE
    }
    private val progressTrack = ProgressTrackView(context, palette)
    private val loadingCaption = context.label("", palette.minor, 14f).apply {
        gravity = Gravity.CENTER
    }
    private val loadingHint = context.label("", palette.minor, 12.5f).apply {
        gravity = Gravity.CENTER
        alpha = 0.82f
        setLineSpacing(context.dp(2).toFloat(), 1f)
    }
    private val loadingFooter = context.column().apply {
        gravity = Gravity.CENTER_HORIZONTAL
    }
    private val message = context.label("", palette.minor, 14f).apply {
        gravity = Gravity.CENTER
        setLineSpacing(context.dp(4).toFloat(), 1f)
    }
    private class Destination(val entry: Uri) {
        var page: WebView? = null
        var problem: Int? = null
        var retriedAuth = false
        var httpErrorOnLoad = false
        var contentReady = false
        var revealFallback: Runnable? = null
    }

    private val again = context.button(context.getString(R.string.retry), palette, true) {
        if (selected == null) retry() else reload()
    }
    private val manage = context.button(context.getString(R.string.storage), palette) { onShellAction("storage") }
    private val recoveryActions = context.row()
    private var local: Destination? = null
    private var remote: Destination? = null
    private val selected get() = remote ?: local
    private var workspacePort: JavaScriptReplyProxy? = null
    private var settingsPort: JavaScriptReplyProxy? = null
    private val upload = WebUpload(pick)
    var workspace: File? = null
        private set
    var workspaceId: String? = null
        private set
    var workspaces = emptyList<LocalWorkspace>()
        private set
    var workspaceReady = false
        private set
    var onWorkspacesChanged: () -> Unit = {}
    var onWelcomeFullscreen: (Boolean) -> Unit = {}
    var onLoadingFullscreen: (Boolean) -> Unit = {}
    var onFullscreenOverlay: (Boolean) -> Unit = {}
    var onChromeChanged: () -> Unit = {}
    val isRemote get() = remote != null
    val canReload get() = selected != null
    val hasWebViewProblem get() = selected?.problem != null
    val isSidebarOpen get() = sidebarOpen
    val canToggleSidebar get() = shouldShowNativeSidebarToggle(
        isRemote = isRemote,
        loadingFullscreen = loadingFullscreen,
        welcomeFullscreen = welcomeFullscreen,
        fullscreenOverlay = fullscreenOverlay,
        pageReady = selected?.let { it.page != null && it.problem == null } == true,
        sidebarAvailable = sidebarAvailable,
    )
    val isRightSidebarOpen get() = rightSidebarOpen
    val canToggleRightSidebar get() = shouldShowNativeRightSidebarToggle(
        isRemote = isRemote,
        loadingFullscreen = loadingFullscreen,
        welcomeFullscreen = welcomeFullscreen,
        fullscreenOverlay = fullscreenOverlay,
        pageReady = selected?.let { it.page != null && it.problem == null } == true,
        rightSidebarAvailable = rightSidebarAvailable,
    )
    private val touchGuard = WebTouchGestureGuard()
    private val clearGesturePending = Runnable { touchGuard.onTimeout() }
    private var editorDialog = false
    private var overlayOpen = false
    private var fullscreenOverlayOpen = false
    private var welcomeScene = false
    private var sidebarOpen = false
    private var sidebarAvailable = false
    private var rightSidebarOpen = false
    private var rightSidebarAvailable = false
    private var lastWelcomeFullscreen = false
    private var lastLoadingFullscreen = false
    private var lastFullscreenOverlay = false
    private var lastSidebarToggleable = false
    private var lastSidebarOpen = false
    private var lastRightSidebarToggleable = false
    private var lastRightSidebarOpen = false
    private var loadingActive = true
    val welcomeFullscreen get() = !isRemote && state !is HostState.Maintaining &&
        local?.page != null && local?.problem == null && welcomeScene
    val fullscreenOverlay get() = !isRemote && state !is HostState.Maintaining &&
        local?.page != null && local?.problem == null && fullscreenOverlayOpen
    val loadingFullscreen get() = shouldHideTopBarForDevelopStatus(
        loadingVisible = loadingActive,
        statusVisible = status.visibility == VISIBLE,
        isRemote = isRemote,
        hasWebViewProblem = selected?.problem != null,
    )
    val blocksSwipe get() = isRemote || touchGuard.reserved || editorDialog || overlayOpen || fullscreenOverlayOpen || sidebarOpen || welcomeScene || loadingFullscreen
    val awaitingGestureDecision get() = touchGuard.pending && !isRemote && local?.page != null && !blocksSwipe

    fun beginTouchCheck() {
        removeCallbacks(clearGesturePending)
        if (isRemote || local?.page == null || blocksSwipe) {
            touchGuard.endTouch()
            return
        }
        touchGuard.beginTouch()
        postDelayed(clearGesturePending, 90L)
    }

    fun endTouchCheck() {
        removeCallbacks(clearGesturePending)
        touchGuard.endTouch()
    }

    override fun onDetachedFromWindow() {
        endTouchCheck()
        super.onDetachedFromWindow()
    }
    private var state: HostState = HostState.Launching

    private fun syncWelcomeFullscreen() {
        val active = welcomeFullscreen
        if (active == lastWelcomeFullscreen) return
        lastWelcomeFullscreen = active
        onWelcomeFullscreen(active)
        syncChrome()
    }

    private fun syncLoadingFullscreen() {
        val active = loadingFullscreen
        if (active == lastLoadingFullscreen) return
        lastLoadingFullscreen = active
        onLoadingFullscreen(active)
        syncChrome()
    }

    private fun syncFullscreenOverlay() {
        val active = fullscreenOverlay
        if (active == lastFullscreenOverlay) return
        lastFullscreenOverlay = active
        onFullscreenOverlay(active)
        syncChrome()
    }

    private fun syncChrome() {
        val toggleable = canToggleSidebar
        val open = sidebarOpen
        val rightToggleable = canToggleRightSidebar
        val rightOpen = rightSidebarOpen
        if (toggleable == lastSidebarToggleable && open == lastSidebarOpen &&
            rightToggleable == lastRightSidebarToggleable && rightOpen == lastRightSidebarOpen) return
        lastSidebarToggleable = toggleable
        lastSidebarOpen = open
        lastRightSidebarToggleable = rightToggleable
        lastRightSidebarOpen = rightOpen
        onChromeChanged()
    }

    /** Close the narrow WebView sidebar drawer on Back instead of backgrounding the activity. */
    fun dismissSidebar(): Boolean {
        val view = local?.page ?: return false
        if (!sidebarAvailable || !sidebarOpen || !view.isShown || isRemote) return false
        toggleSidebar()
        return true
    }

    /** Close the Web right sidebar (such as Side Chat) on Back before leaving the conversation. */
    fun dismissRightSidebar(): Boolean {
        val view = local?.page ?: return false
        if (!rightSidebarOpen || !view.isShown || isRemote) return false
        toggleRightSidebar()
        return true
    }

    /** Toggle the Web right sidebar from the native top-right action slot. */
    fun toggleRightSidebar() {
        val view = local?.takeIf { it.problem == null }?.page ?: return
        if (isRemote) return
        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(view.windowToken, 0)
        view.evaluateJavascript("""
            (() => {
              const visible = (sel) => Array.from(document.querySelectorAll(sel)).find(el => !el.closest('[hidden]'));
              const panel = visible('[data-sidebar-right-panel]');
              const isOpen = !!(panel && panel.hasAttribute('data-sidebar-right-open'));
              const btn = isOpen
                ? (panel.querySelector('[data-sidebar-right-mobile-back]')
                  || visible('[data-sidebar-right-toggle]')
                  || visible('[data-sidebar-right-expand]'))
                : (visible('[data-sidebar-right-expand]') || visible('[data-sidebar-right-toggle]'));
              if (!btn) return;
              btn.click();
              requestAnimationFrame(() => {
                const active = document.activeElement;
                if (active && active instanceof HTMLElement && active.matches('[data-sidebar-right-expand],[data-sidebar-right-toggle]')) {
                  active.blur();
                }
              });
            })()
        """.trimIndent(), null)
    }

    /** Toggle the Web sidebar drawer or desktop-width sidebar rail from the native top bar. */
    fun toggleSidebar() {
        val view = selected?.takeIf { it.problem == null }?.page ?: return
        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(view.windowToken, 0)
        view.evaluateJavascript("""
            (() => {
              const frame = document.querySelector('[data-sidebar-drawer]');
              const collapsed = frame ? frame.hasAttribute('data-sidebar-collapsed') : false;
              const btn = (collapsed && document.querySelector('[data-sidebar-opener]'))
                || document.querySelector('[data-sidebar-toggle]')
                || document.querySelector('[data-sidebar-opener]');
              if (!btn) return;
              btn.click();
              requestAnimationFrame(() => {
                const active = document.activeElement;
                if (active && active instanceof HTMLElement && active.matches('[data-sidebar-toggle],[data-sidebar-opener]')) {
                  active.blur();
                }
              });
            })()
        """.trimIndent(), null)
    }

    /** The Web modal, bottom sheet, menu, or command popup owns Escape in foreground order. */
    fun dismissOverlay(): Boolean {
        val view = local?.page ?: return false
        if ((!overlayOpen && !editorDialog) || !view.isShown || isRemote) return false
        view.evaluateJavascript("""
            (function() {
              const sel = '[role="dialog"]:not([aria-hidden="true"]):not([data-exiting]):not([data-shortcut-modal="sidebar"]),[role="menu"]:not([aria-hidden="true"]):not([data-exiting]),[data-menu-popup]:not([aria-hidden="true"]):not([data-exiting]),[data-mobile-sheet="true"]:not([aria-hidden="true"]):not([data-exiting]),[data-trigger-menu],[data-popup-select]';
              const open = Array.from(document.querySelectorAll(sel)).filter(el => !el.closest('[inert],[hidden],[aria-hidden="true"],[data-exiting]'));
              if (open.length === 0) return;
              const top = open[open.length - 1];
              const active = document.activeElement;
              const target = (active && top.contains(active)) ? active : top;
              target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', cancelable: true, bubbles: true }));
            })()
        """.trimIndent(), null)
        return true
    }

    /** The Web modal owns Escape, including any open menu or composition inside it. */
    fun dismissEditor(): Boolean = dismissOverlay()

    init {
        inkView.onPercentChanged = { pct ->
            if (pct == null) {
                percentLabel.visibility = GONE
            } else {
                percentLabel.visibility = VISIBLE
                percentLabel.text = "$pct%"
            }
        }
        inkView.onTrackUpdate = { fraction, phase -> progressTrack.update(fraction, phase) }
        loadingFooter.item(percentLabel, WRAP, WRAP)
        loadingFooter.item(progressTrack, context.dp(260), context.dp(5))
        loadingFooter.item(loadingCaption, WRAP, WRAP)
        loadingFooter.item(loadingHint, WRAP, WRAP)
        (loadingHint.layoutParams as LinearLayout.LayoutParams).topMargin = context.dp(6)
        loadingStage.item(inkView, FILL, 0, 1f)
        loadingStage.item(loadingFooter, FILL, WRAP)
        statusBadge.addView(statusIcon, FrameLayout.LayoutParams(context.dp(24), context.dp(24), Gravity.CENTER))
        recoveryCard.item(statusBadge, context.dp(52), context.dp(52))
        recoveryCard.item(statusTitle)
        recoveryCard.item(message)
        recoveryCard.item(statusHint, WRAP, WRAP)
        recoveryActions.apply {
            gravity = Gravity.CENTER
            setPadding(0, context.dp(24), 0, 0)
            again.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            manage.typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            again.textSize = 14.5f
            manage.textSize = 14.5f
            again.setPadding(context.dp(26), 0, context.dp(26), 0)
            manage.setPadding(context.dp(22), 0, context.dp(22), 0)
            item(again, WRAP)
            item(manage, WRAP)
            (manage.layoutParams as LinearLayout.LayoutParams).marginStart = context.dp(12)
        }
        recoveryCard.item(recoveryActions, FILL, WRAP)
        statusWrap.item(recoveryCard, FILL, WRAP)
        status.addView(statusWrap)
        addView(status)
        addView(loadingStage)
        applyLoadingFooterMetrics(resources.displayMetrics.widthPixels, resources.displayMetrics.heightPixels)
        theme(palette)
        render(HostState.Launching)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w > 0 && h > 0) applyLoadingFooterMetrics(w, h)
    }

    private fun applyLoadingFooterMetrics(widthPx: Int, heightPx: Int) {
        val compact = heightPx < context.dp(420)
        val horizontal = context.dp(28)
        val bottom = context.dp(if (compact) 16 else 32)
        val top = context.dp(if (compact) 4 else 8)
        loadingFooter.setPadding(horizontal, top, horizontal, bottom)
        percentLabel.textSize = if (compact) 22f else 32f
        loadingCaption.textSize = if (compact) 13.5f else 14.5f
        loadingHint.textSize = if (compact) 11.5f else 12.5f
        (loadingHint.layoutParams as? LinearLayout.LayoutParams)?.topMargin = context.dp(if (compact) 4 else 6)
        val barWidth = (widthPx - horizontal * 2).coerceIn(context.dp(140), context.dp(300))
        (progressTrack.layoutParams as? LinearLayout.LayoutParams)?.apply {
            width = barWidth
            height = context.dp(if (compact) 4 else 5)
            topMargin = context.dp(if (compact) 6 else 10)
            bottomMargin = context.dp(if (compact) 8 else 12)
        }
        progressTrack.requestLayout()
        val cardWidth = (widthPx - context.dp(48)).coerceIn(context.dp(240), context.dp(380))
        statusWrap.setPadding(context.dp(24), context.dp(if (compact) 16 else 32), context.dp(24), context.dp(if (compact) 16 else 32))
        recoveryCard.setPadding(0, 0, 0, 0)
        val badgeSize = context.dp(if (compact) 48 else 56)
        (statusBadge.layoutParams as? LinearLayout.LayoutParams)?.apply {
            width = badgeSize
            height = badgeSize
        }
        statusTitle.textSize = if (compact) 19.5f else 21.5f
        statusTitle.setPadding(0, context.dp(if (compact) 14 else 18), 0, context.dp(8))
        message.textSize = if (compact) 14f else 14.5f
        statusHint.textSize = if (compact) 12.5f else 13f
        recoveryActions.setPadding(0, context.dp(if (compact) 20 else 28), 0, 0)
        val btnHeight = context.dp(if (compact) 42 else 46)
        again.minimumHeight = btnHeight
        manage.minimumHeight = btnHeight
        (recoveryCard.layoutParams as? LinearLayout.LayoutParams)?.width = cardWidth
        val density = resources.displayMetrics.density
        val fontScale = resources.configuration.fontScale.coerceAtLeast(1f)
        val stackActions = (cardWidth / density) < 300f * fontScale
        val minButtonWidth = context.dp(if (stackActions) 0 else 124)
        again.minimumWidth = minButtonWidth
        manage.minimumWidth = minButtonWidth
        recoveryActions.orientation = if (stackActions) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
        (again.layoutParams as? LinearLayout.LayoutParams)?.apply {
            width = if (stackActions) FILL else WRAP
            marginStart = 0
            topMargin = 0
        }
        (manage.layoutParams as? LinearLayout.LayoutParams)?.apply {
            width = if (stackActions) FILL else WRAP
            marginStart = if (stackActions) 0 else context.dp(12)
            topMargin = if (stackActions) context.dp(10) else 0
        }
        recoveryActions.requestLayout()
        recoveryCard.requestLayout()
    }

    fun theme(value: Palette) {
        palette = value
        status.setBackgroundColor(palette.paper)
        loadingStage.setBackgroundColor(palette.paper)
        setBackgroundColor(palette.paper)
        local?.page?.setBackgroundColor(palette.paper)
        remote?.page?.setBackgroundColor(palette.paper)
        inkView.theme(palette)
        progressTrack.theme(palette)
        percentLabel.setTextColor(palette.ink)
        loadingCaption.setTextColor(if (palette.dark) 0xFFC4CAD4.toInt() else palette.minor)
        loadingHint.setTextColor(if (palette.dark) 0xFF8C93A0.toInt() else palette.minor)
        recoveryCard.background = null
        statusTitle.setTextColor(palette.ink)
        message.setTextColor(palette.minor)
        statusHint.setTextColor(palette.minor)
        statusHint.background = null
        again.setTextColor(palette.onAccent)
        again.round(palette.accent, 24, ripple = true)
        manage.setTextColor(palette.ink)
        manage.round(palette.surface, 24, ripple = true)
        styleRecoveryStatus(selected?.problem)
    }

    private fun styleRecoveryStatus(problem: Int?) {
        val current = state
        when {
            problem != null -> {
                statusBadge.round(palette.errorBg, 18)
                statusIcon.setImageResource(R.drawable.ic_warning)
                statusIcon.setColorFilter(palette.error)
                statusTitle.setText(R.string.webview_error_title)
                statusHint.visibility = GONE
            }
            current is HostState.Interrupted -> {
                statusBadge.round(palette.warningBg, 18)
                statusIcon.setImageResource(R.drawable.ic_warning)
                statusIcon.setColorFilter(palette.warning)
                statusTitle.setText(if (current.storage) R.string.storage_interrupted_title else R.string.runtime_interrupted_title)
                if (current.storage) {
                    statusHint.visibility = GONE
                } else {
                    statusHint.setText(R.string.runtime_interrupted_hint)
                    statusHint.visibility = VISIBLE
                }
            }
            current is HostState.Failed -> {
                statusBadge.round(palette.errorBg, 18)
                statusIcon.setImageResource(R.drawable.ic_warning)
                statusIcon.setColorFilter(palette.error)
                statusTitle.setText(R.string.failed_title)
                statusHint.visibility = GONE
            }
            else -> {
                statusBadge.round(palette.surface, 18)
                statusIcon.setImageResource(R.drawable.ic_information)
                statusIcon.setColorFilter(palette.minor)
                statusTitle.setText(R.string.stopped_title)
                statusHint.visibility = GONE
            }
        }
    }

    fun render(value: HostState) {
        val wasMaintaining = state is HostState.Maintaining
        state = value
        val entry = (value as? HostState.Ready)?.entry
        if (entry != local?.entry) {
            local?.let { release(it) }
            local = entry?.let(::Destination)
        }
        if (!isRemote || wasMaintaining || value is HostState.Maintaining) present()
    }

    private fun cancelRevealFallback(target: Destination?) {
        val pending = target?.revealFallback ?: return
        removeCallbacks(pending)
        target.revealFallback = null
    }

    private fun revealLocalContent(target: Destination) {
        if (target !== local || target.contentReady || target.problem != null) return
        cancelRevealFallback(target)
        target.contentReady = true
        if (!isRemote) present(animateReveal = true)
    }

    private fun present(animateReveal: Boolean = false) {
        val target = selected.takeUnless { state is HostState.Maintaining }
        if (target != null && target.page == null && target.problem == null) {
            try {
                open(target)
            } catch (unavailable: RuntimeException) {
                release(target)
                target.problem = R.string.webview_unavailable
            }
        }
        val problem = target?.problem
        val webAttached = target != null && problem == null
        val curtainActive = shouldKeepLoadingCurtain(
            isLocalTarget = target != null && target === local,
            hasProblem = problem != null,
            contentReady = target?.contentReady == true,
            isMaintaining = state is HostState.Maintaining,
        )
        local?.page?.visibility = if (webAttached && !isRemote) VISIBLE else INVISIBLE
        remote?.page?.visibility = if (webAttached && isRemote) VISIBLE else INVISIBLE
        syncWelcomeFullscreen()
        syncFullscreenOverlay()
        if (webAttached && !curtainActive) {
            status.visibility = GONE
            loadingActive = false
            syncLoadingFullscreen()
            syncChrome()
            if (animateReveal && loadingStage.visibility == VISIBLE && ValueAnimator.areAnimatorsEnabled()) {
                loadingStage.animate().cancel()
                loadingStage.animate()
                    .alpha(0f)
                    .setDuration(220L)
                    .setInterpolator(PathInterpolator(0.05f, 0.7f, 0.1f, 1f))
                    .withEndAction {
                        if (!loadingActive) {
                            loadingStage.visibility = GONE
                            loadingStage.alpha = 1f
                            inkView.setProgress(null, running = false)
                        }
                    }
                    .start()
            } else {
                loadingStage.animate().cancel()
                loadingStage.alpha = 1f
                loadingStage.visibility = GONE
                inkView.setProgress(null, running = false)
            }
            return
        }
        val loading = curtainActive || (target == null && (state is HostState.Preparing || state === HostState.Launching || state is HostState.Maintaining))
        if (loading) {
            loadingActive = true
            status.visibility = GONE
            again.visibility = GONE
            manage.visibility = GONE
            loadingStage.animate().cancel()
            loadingStage.alpha = 1f
            loadingStage.visibility = VISIBLE
            val current = state
            val percent = if (curtainActive) null else when (current) {
                is HostState.Preparing -> current.percent
                is HostState.Maintaining -> current.percent
                else -> null
            }
            loadingCaption.text = if (curtainActive) {
                context.getString(R.string.launching)
            } else when (current) {
                is HostState.Preparing -> context.getString(R.string.preparing_label)
                is HostState.Maintaining -> context.getString(current.message)
                else -> current.description(context)
            }
            loadingHint.text = context.getString(
                if (curtainActive) {
                    R.string.launching_eta_hint
                } else when (current) {
                    is HostState.Preparing -> R.string.preparing_eta_hint
                    is HostState.Maintaining -> R.string.maintaining_eta_hint
                    else -> R.string.launching_eta_hint
                },
            )
            inkView.setProgress(percent, running = true)
            syncLoadingFullscreen()
            syncChrome()
            return
        }
        loadingActive = false
        loadingStage.animate().cancel()
        loadingStage.alpha = 1f
        loadingStage.visibility = GONE
        inkView.setProgress(null, running = false)
        status.visibility = VISIBLE
        syncLoadingFullscreen()
        syncChrome()
        styleRecoveryStatus(problem)
        again.setText(if (target == null && state is HostState.Interrupted) R.string.restart_local else R.string.retry)
        again.visibility = VISIBLE
        manage.visibility = if (target == null && state.needsRecovery) VISIBLE else GONE
        message.text = if (problem != null) context.getString(problem) else state.description(context)
    }

    fun connect(entry: Uri?) {
        local?.page?.let { upload.abandon(it) }
        remote?.let { release(it) }
        remote = entry?.let(::Destination)
        present()
    }

    fun selectedFiles(uris: List<Uri>) = upload.complete(uris)

    private fun clearWorkspaces() {
        workspace = null
        workspaceId = null
        workspaceReady = false
        workspaces = emptyList()
        workspacePort = null
        onWorkspacesChanged()
    }

    fun workspaceAction(action: String, directory: File, expected: LocalWorkspace?): Boolean {
        val port = workspacePort ?: return false
        if (!workspaceReady || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
        val command = JSONObject().put("action", action).put("path", expected?.path?.path ?: directory.path)
        if (expected != null) command.put("id", expected.id)
        return try {
            port.postMessage(command.toString())
            if (action == "open" && isRemote) connect(null)
            true
        } catch (closed: IllegalStateException) {
            clearWorkspaces()
            false
        }
    }

    fun publishSettings() {
        val port = settingsPort ?: return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        val value = readSettings()
        val state = JSONObject()
            .put("fullSwipe", value.fullSwipe)
            .put("wakeLock", value.wakeLock)
            .put("wakeLockAvailable", value.wakeLockAvailable)
        try {
            port.postMessage(state.toString())
        } catch (closed: IllegalStateException) {
            settingsPort = null
        }
    }

    fun systemThemeChanged() {
        local?.page?.let(::matchSystemTheme)
        remote?.page?.let(::matchSystemTheme)
    }

    fun clearResourceCache() {
        (local?.page ?: remote?.page)?.clearCache(true)
    }

    /** Recreate the active WebView without restarting the local Host or running terminals. */
    fun reload() {
        val target = selected ?: return
        release(target)
        target.problem = null
        target.retriedAuth = false
        target.httpErrorOnLoad = false
        present()
    }

    /** Resume the active page renderer after returning from background without disrupting running sessions. */
    fun resume() {
        selected?.takeIf { it.problem == null }?.page?.onResume()
    }

    // API 28 WebViews need the legacy strategy to expose prefers-color-scheme to the page.
    @Suppress("DEPRECATION")
    private fun matchSystemTheme(page: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK)) return
        if (WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK_STRATEGY)) {
            WebSettingsCompat.setForceDarkStrategy(page.settings, WebSettingsCompat.DARK_STRATEGY_WEB_THEME_DARKENING_ONLY)
            WebSettingsCompat.setForceDark(page.settings, if (context.systemDark()) WebSettingsCompat.FORCE_DARK_ON
                else WebSettingsCompat.FORCE_DARK_OFF)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun open(target: Destination) {
        val entry = target.entry
        val onDevice = target === local
        val page = object : WebView(context) {
            override fun onCreateInputConnection(outAttrs: android.view.inputmethod.EditorInfo): android.view.inputmethod.InputConnection? {
                val connection = super.onCreateInputConnection(outAttrs)
                outAttrs.imeOptions = outAttrs.imeOptions or android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI
                return connection
            }
        }
        target.page = page
        matchSystemTheme(page)
        val origin = "${entry.scheme}://${entry.encodedAuthority}"
        page.settings.apply {
            javaScriptEnabled = true
            javaScriptCanOpenWindowsAutomatically = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setGeolocationEnabled(false)
            mediaPlaybackRequiresUserGesture = true
            setSupportMultipleWindows(true)
        }
        page.setBackgroundColor(palette.paper)
        CookieManager.getInstance().setAcceptThirdPartyCookies(page, false)
        if (onDevice && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(page, "DshuPanels", setOf(origin)) {
                _, message, _, mainFrame, reply ->
                if (!mainFrame || page !== local?.page) return@addWebMessageListener
                settingsPort = reply
                val raw = message.data?.trim() ?: return@addWebMessageListener
                val parsed = if (raw.startsWith("{")) {
                    try { JSONObject(raw) } catch (_: org.json.JSONException) { null }
                } else null
                val command = parsed?.optString("action") ?: raw
                when (command) {
                    "read" -> publishSettings()
                    "share" -> {
                        val shareUrl = parsed?.optString("url")?.takeIf { normalizeAllowedBrowserUrl(it) != null }
                        val shareText = parsed?.optString("text")?.trim()?.take(500).orEmpty()
                        val shareTitle = parsed?.optString("title")?.trim()?.take(120).orEmpty()
                        val body = listOfNotNull(shareText.takeIf { it.isNotEmpty() }, shareUrl).joinToString("\n")
                        if (body.isNotEmpty()) {
                            val intent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                if (shareTitle.isNotEmpty()) putExtra(Intent.EXTRA_SUBJECT, shareTitle)
                                putExtra(Intent.EXTRA_TEXT, body)
                            }
                            val chooser = Intent.createChooser(intent, shareTitle.ifEmpty { null }).apply {
                                if (context !is android.app.Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                            try {
                                context.startActivity(chooser)
                            } catch (_: android.content.ActivityNotFoundException) {
                                // No share target installed on this device.
                            } catch (_: SecurityException) {
                                // System denied launching the share chooser.
                            }
                        }
                    }
                    "fullSwipe:on", "fullSwipe:off",
                    "wakeLock:on", "wakeLock:off",
                    "update", "storage", "keepalive", "connect", "shortcuts", "about", "repair", "stop" -> onShellAction(command)
                }
            }
            WebViewCompat.addWebMessageListener(page, "DshuNativeOpen", setOf(origin)) {
                _, incoming, _, mainFrame, reply ->
                val raw = incoming.data
                if (!mainFrame || page !== local?.page || raw == null || raw.length > 16 * 1024) return@addWebMessageListener
                val req = try { JSONObject(raw) } catch (_: org.json.JSONException) { return@addWebMessageListener }
                val id = req.optInt("id", -1)
                val action = req.optString("action")
                val path = req.optString("path")
                val validAction = action in setOf("reveal", "open", "open-external", "terminal")
                val ok = validAction && path.startsWith("/") && '\u0000' !in path && nativeOpen(action, path)
                try {
                    reply.postMessage(JSONObject().put("id", id).put("ok", ok).toString())
                } catch (_: IllegalStateException) {
                    // Reply port closed while page navigated away.
                }
            }
            WebViewCompat.addWebMessageListener(page, "DshuWorkspace", setOf(origin)) {
                _, incoming, _, mainFrame, reply ->
                val value = incoming.data
                if (!mainFrame || page !== local?.page || value == null || value.length > 1024 * 1024) return@addWebMessageListener
                val data = try { JSONObject(value) } catch (invalid: org.json.JSONException) { return@addWebMessageListener }
                when (data.optString("kind")) {
                    "gesture" -> if (data.optBoolean("down")) {
                        removeCallbacks(clearGesturePending)
                        touchGuard.onWebDown(data.optBoolean("reserved"))
                    }
                    "editor" -> editorDialog = data.optBoolean("open")
                    "overlay" -> overlayOpen = data.optBoolean("open")
                    "fullscreen-overlay" -> {
                        fullscreenOverlayOpen = data.optBoolean("open")
                        syncFullscreenOverlay()
                    }
                    "sidebar" -> {
                        sidebarOpen = data.optBoolean("open")
                        sidebarAvailable = data.optBoolean("available")
                        syncChrome()
                    }
                    "right-sidebar" -> {
                        rightSidebarOpen = data.optBoolean("open")
                        rightSidebarAvailable = data.optBoolean("available")
                        syncChrome()
                    }
                    "welcome" -> {
                        welcomeScene = data.optBoolean("open")
                        syncWelcomeFullscreen()
                    }
                    "boot-failed" -> {
                        val target = local ?: return@addWebMessageListener
                        if (target.page === page && target.problem == null) {
                            cancelRevealFallback(target)
                            target.problem = R.string.offline_error
                            if (!isRemote) present()
                        }
                    }
                    "app-ready" -> {
                        val target = local ?: return@addWebMessageListener
                        if (target.page === page) revealLocalContent(target)
                    }
                    "theme" -> {
                        val source = data.optString("source").takeIf { it.isNotEmpty() }
                        onPalette(Palette(data.optBoolean("dark"), data.optString("mode")), source)
                    }
                    "workspace" -> {
                        workspacePort = reply
                        workspace = data.optString("path").takeIf { it.startsWith('/') }?.let(::File)
                        val items = data.optJSONArray("items")
                        workspaceReady = items != null && data.optBoolean("ready")
                        workspaces = buildList {
                            for (index in 0 until (items?.length() ?: 0)) {
                                val item = items?.optJSONObject(index) ?: continue
                                val id = item.optString("id")
                                val path = item.optString("path")
                                if (id.isNotBlank() && path.startsWith('/') && '\u0000' !in path) {
                                    add(LocalWorkspace(id, File(path), item.optString("title").ifBlank { File(path).name }))
                                }
                            }
                        }
                        workspaceId = workspaces.selectedWorkspaceId(workspace, data.optString("id"))
                        onWorkspacesChanged()
                    }
                    "completed" -> when (data.optString("action")) {
                        "add" -> context.notice(context.getString(R.string.workspace_added))
                        "remove" -> context.notice(context.getString(R.string.workspace_removed))
                        else -> Unit
                    }
                    "error" -> context.notice(context.getString(R.string.workspace_failed))
                }
            }
        }
        page.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val address = request.url
                if ("${address.scheme}://${address.encodedAuthority}" == origin) return false
                if (request.isForMainFrame && request.hasGesture()) openBrowser(address)
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, icon: Bitmap?) {
                if (view !== target.page) return
                upload.abandon(view)
                if (onDevice) {
                    cancelRevealFallback(target)
                    target.contentReady = false
                    clearWorkspaces()
                    settingsPort = null
                    endTouchCheck()
                    editorDialog = false
                    overlayOpen = false
                    fullscreenOverlayOpen = false
                    sidebarOpen = false
                    sidebarAvailable = false
                    rightSidebarOpen = false
                    rightSidebarAvailable = false
                    welcomeScene = false
                    syncWelcomeFullscreen()
                    syncFullscreenOverlay()
                    syncChrome()
                }
                target.problem = null
                target.httpErrorOnLoad = false
                if (selected === target) present()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (!onDevice || page !== local?.page || url == null || !url.startsWith("$origin/")) return
                if (target.httpErrorOnLoad || target.problem != null) return
                val authenticated = shouldCommitAuthenticatedPage(url, origin, target.httpErrorOnLoad, target.problem != null)
                if (authenticated) {
                    target.retriedAuth = false
                    CookieManager.getInstance().flush()
                    if (!target.contentReady) {
                        cancelRevealFallback(target)
                        val fallback = Runnable { revealLocalContent(target) }
                        target.revealFallback = fallback
                        postDelayed(fallback, REVEAL_FALLBACK_MS)
                    }
                }
                // Old system images can load the page but fail before the application can render any errors.
                view.evaluateJavascript("typeof globalThis === 'object' && typeof Array.prototype.at === 'function'") { result ->
                    if (result == "false" && page === local?.page && target.problem == null) {
                        target.problem = R.string.webview_unavailable
                        if (selected === target) present()
                    }
                }
                // The observer only reads presentation attributes from the local, authenticated document.
                view.evaluateJavascript("""
                    (() => {
                      if (!window.DshuWorkspace || !document.body || window.__dshuWatching) return;
                      window.__dshuWatching = true;
                      if (!document.getElementById('__dshu_android_chrome')) {
                        const style = document.createElement('style');
                        style.id = '__dshu_android_chrome';
                        style.textContent =
                          '[data-sidebar-drawer]{--dsh-frame-leading-clearance:0px !important;}' +
                          '[data-sidebar-drawer] [data-sidebar-opener],[data-sidebar-drawer] [data-sidebar-toggle],body:has([data-mobile-rightbar="true"]) [data-sidebar-right-expand],[data-sidebar-drawer] [data-sidebar-right-expand]{opacity:0 !important;pointer-events:none !important;width:0 !important;height:0 !important;padding:0 !important;margin:0 !important;border:0 !important;overflow:hidden !important;}';
                        (document.head || document.documentElement).appendChild(style);
                      }
                      let lastDialog = false;
                      let lastOverlay = false;
                      let lastFullscreenOverlay = false;
                      let lastWelcome = false;
                      let lastSidebar = false;
                      let lastSidebarAvailable = false;
                      let lastRightOpen = false;
                      let lastRightAvailable = false;
                      let scheduled = false;
                      const overlaySelector = [
                        '[role="dialog"]:not([aria-hidden="true"]):not([data-exiting]):not([data-shortcut-modal="sidebar"])',
                        '[role="menu"]:not([aria-hidden="true"]):not([data-exiting])',
                        '[data-menu-popup]:not([aria-hidden="true"]):not([data-exiting])',
                        '[data-mobile-sheet="true"]:not([aria-hidden="true"]):not([data-exiting])',
                        '[data-trigger-menu]',
                        '[data-popup-select]',
                      ].join(',');
                      const isActiveOverlay = (el) => !el.closest('[inert],[hidden],[aria-hidden="true"],[data-exiting]');
                      const fullscreenSelector = [
                        '[data-mobile-fullscreen-active="true"]',
                        '[data-mobile-settings="true"]',
                      ].join(',');
                      const updateOverlays = () => {
                        scheduled = false;
                        const open = !!document.querySelector('[role="dialog"][data-compact-height]');
                        if (lastDialog !== open) {
                          lastDialog = open;
                          DshuWorkspace.postMessage(JSON.stringify({kind:'editor', open}));
                        }
                        const overlay = Array.from(document.querySelectorAll(overlaySelector)).some(isActiveOverlay);
                        if (lastOverlay !== overlay) {
                          lastOverlay = overlay;
                          DshuWorkspace.postMessage(JSON.stringify({kind:'overlay', open: overlay}));
                        }
                        const fullOverlay = !!document.querySelector(fullscreenSelector);
                        if (lastFullscreenOverlay !== fullOverlay) {
                          lastFullscreenOverlay = fullOverlay;
                          DshuWorkspace.postMessage(JSON.stringify({kind:'fullscreen-overlay', open: fullOverlay}));
                        }
                        const welcome = !!document.querySelector('[role="dialog"] [data-welcome-scene]');
                        if (lastWelcome !== welcome) {
                          lastWelcome = welcome;
                          DshuWorkspace.postMessage(JSON.stringify({kind:'welcome', open: welcome}));
                        }
                        const frame = document.querySelector('[data-sidebar-drawer]');
                        const sidebarAvailable = !!frame;
                        const sidebar = !!(frame && !frame.hasAttribute('data-sidebar-collapsed'));
                        if (lastSidebar !== sidebar || lastSidebarAvailable !== sidebarAvailable) {
                          lastSidebar = sidebar;
                          lastSidebarAvailable = sidebarAvailable;
                          DshuWorkspace.postMessage(JSON.stringify({kind:'sidebar', open: sidebar, available: sidebarAvailable}));
                        }
                        const visible = (sel) => Array.from(document.querySelectorAll(sel)).find(el => !el.closest('[hidden]'));
                        const inGlobalPanel = !!document.querySelector('[data-global-panel]');
                        const rightPanel = visible('[data-sidebar-right-panel]');
                        const rightOpen = !inGlobalPanel && !!(rightPanel && rightPanel.hasAttribute('data-sidebar-right-open'));
                        const hasRightControl = rightOpen || !!visible('[data-sidebar-right-expand]') || !!visible('[data-sidebar-right-toggle]');
                        const rightAvailable = !inGlobalPanel && !!(rightPanel && hasRightControl && (rightPanel.getAttribute('data-mobile-rightbar') === 'true' || sidebarAvailable));
                        if (lastRightOpen !== rightOpen || lastRightAvailable !== rightAvailable) {
                          lastRightOpen = rightOpen;
                          lastRightAvailable = rightAvailable;
                          DshuWorkspace.postMessage(JSON.stringify({kind:'right-sidebar', open: rightOpen, available: rightAvailable}));
                        }
                      };
                      const scheduleOverlayCheck = () => {
                        if (scheduled) return;
                        scheduled = true;
                        queueMicrotask(updateOverlays);
                      };
                      new MutationObserver(scheduleOverlayCheck).observe(document.body, {
                        childList: true,
                        subtree: true,
                        attributes: true,
                        attributeFilter: ['hidden', 'inert', 'data-sidebar-drawer', 'data-sidebar-collapsed', 'data-mobile-rightbar', 'data-sidebar-right-open', 'data-global-panel', 'aria-hidden', 'data-exiting', 'role', 'data-mobile-sheet', 'data-menu-popup', 'data-trigger-menu', 'data-popup-select', 'data-mobile-fullscreen-active', 'data-mobile-settings'],
                      });
                      updateOverlays();
                      const publish = () => DshuWorkspace.postMessage(JSON.stringify({
                        kind: 'theme',
                        dark: document.body.hasAttribute('data-ds-dark-theme'),
                        mode: document.body.dataset.dshMode || 'standard',
                        source: document.documentElement.dataset.dsThemeSource || 'system'
                      }));
                      const bootRoot = document.getElementById('root');
                      let announcedReady = false;
                      const inspectBoot = () => {
                        if (!bootRoot) return false;
                        const boot = bootRoot.querySelector('[data-dsh-boot]');
                        if (boot) {
                          if (!boot.querySelector('[data-dsh-boot-spinner]')) {
                            DshuWorkspace.postMessage(JSON.stringify({kind:'boot-failed'}));
                            return true;
                          }
                          return false;
                        }
                        if (bootRoot.childElementCount > 0) {
                          if (!announcedReady) {
                            announcedReady = true;
                            publish();
                            updateOverlays();
                            requestAnimationFrame(() => requestAnimationFrame(() => {
                              DshuWorkspace.postMessage(JSON.stringify({kind:'app-ready'}));
                            }));
                          }
                          return true;
                        }
                        return false;
                      };
                      if (bootRoot && !inspectBoot()) {
                        const bootObserver = new MutationObserver(() => {
                          if (inspectBoot()) bootObserver.disconnect();
                        });
                        bootObserver.observe(bootRoot, {childList:true, subtree:true});
                      }
                      const gesture = (reserved) => DshuWorkspace.postMessage(JSON.stringify({kind: 'gesture', reserved, down: true}));
                      const reserveFromEvent = event => {
                        const reserved = event.composedPath().some(node => node instanceof Element && (
                          node.matches('input,textarea,pre,table,[contenteditable=true],[role=slider],[draggable=true],[data-checkpoint-id]') ||
                          (node.scrollWidth > node.clientWidth + 1 && /auto|scroll|overlay/.test(getComputedStyle(node).overflowX))
                        ));
                        gesture(reserved || !getSelection().isCollapsed);
                      };
                      document.addEventListener('touchstart', reserveFromEvent, {passive:true,capture:true});
                      document.addEventListener('pointerdown', event => {
                        if (event.pointerType !== 'mouse') reserveFromEvent(event);
                      }, {passive:true,capture:true});
                      new MutationObserver(publish).observe(document.body, {
                        attributes: true, attributeFilter: ['data-ds-dark-theme','data-dsh-mode']
                      });
                      new MutationObserver(publish).observe(document.documentElement, {
                        attributes: true, attributeFilter: ['data-ds-theme-source']
                      });
                      publish();
                    })()
                """.trimIndent(), null)
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, failure: WebResourceError) {
                if (!request.isForMainFrame || view !== target.page) return
                target.problem = R.string.offline_error
                if (selected === target) present()
            }

            override fun onReceivedHttpError(
                view: WebView,
                request: WebResourceRequest,
                errorResponse: WebResourceResponse,
            ) {
                if (!request.isForMainFrame || view !== target.page) return
                when (localHttpErrorAction(onDevice, errorResponse.statusCode, target.retriedAuth)) {
                    LocalHttpErrorAction.IGNORE -> return
                    LocalHttpErrorAction.REAUTH -> {
                        target.httpErrorOnLoad = true
                        target.retriedAuth = true
                        view.loadUrl(entry.toString())
                    }
                    LocalHttpErrorAction.SHOW_ERROR -> {
                        target.httpErrorOnLoad = true
                        target.problem = R.string.offline_error
                        if (selected === target) present()
                    }
                }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (target.page === view) {
                    target.problem = R.string.webview_stopped
                    release(target, rendererGone = true)
                    if (selected === target) present()
                }
                return true
            }
        }
        page.webChromeClient = object : WebChromeClient() {
            // The account flow preopens about:blank during the tap and assigns the authorization URL later.
            override fun onCreateWindow(view: WebView, dialog: Boolean, gesture: Boolean, result: Message): Boolean {
                if (!gesture || view !== selected?.page) return false
                return openPopup(result, if (onDevice) origin else null)
            }

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                if (view !== selected?.page) return false
                if (params.mode != FileChooserParams.MODE_OPEN && params.mode != FileChooserParams.MODE_OPEN_MULTIPLE)
                    return false
                return upload.request(view, callback, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            }
        }
        addView(page, 0)
        page.loadUrl(entry.toString())
    }

    private fun release(target: Destination, rendererGone: Boolean = false) {
        cancelRevealFallback(target)
        target.contentReady = false
        val page = target.page ?: return
        target.page = null
        upload.abandon(page, rendererGone)
        if (local === target) {
            clearWorkspaces()
            settingsPort = null
            endTouchCheck()
            editorDialog = false
            overlayOpen = false
            fullscreenOverlayOpen = false
            sidebarOpen = false
            sidebarAvailable = false
            rightSidebarOpen = false
            rightSidebarAvailable = false
            welcomeScene = false
            syncWelcomeFullscreen()
            syncFullscreenOverlay()
            syncChrome()
        }
        removeView(page)
        if (!rendererGone) page.stopLoading()
        page.destroy()
    }

    fun close() {
        remote?.let { release(it) }
        local?.let { release(it) }
        remote = null
        local = null
    }

    private companion object {
        const val REVEAL_FALLBACK_MS = 6_000L
    }
}

/**
 * Show the native top-left sidebar toggle only while the local Web sidebar is in drawer mode
 * (narrow phones or split-screen halves); desktop-width tablets keep the Web sidebar's own toggle.
 */
internal fun shouldShowNativeSidebarToggle(
    isRemote: Boolean,
    loadingFullscreen: Boolean,
    welcomeFullscreen: Boolean,
    fullscreenOverlay: Boolean,
    pageReady: Boolean,
    sidebarAvailable: Boolean,
): Boolean = !isRemote && !loadingFullscreen && !welcomeFullscreen && !fullscreenOverlay && pageReady && sidebarAvailable

/**
 * Show the native top-right sidebar toggle only while the local Web right sidebar uses mobile
 * fullscreen chrome; wide tablets keep the conversation header's desktop expand/collapse controls.
 */
internal fun shouldShowNativeRightSidebarToggle(
    isRemote: Boolean,
    loadingFullscreen: Boolean,
    welcomeFullscreen: Boolean,
    fullscreenOverlay: Boolean,
    pageReady: Boolean,
    rightSidebarAvailable: Boolean,
): Boolean = !isRemote && !loadingFullscreen && !welcomeFullscreen && !fullscreenOverlay && pageReady && rightSidebarAvailable

/**
 * Keep the fullscreen loading curtain over the local WebView until the client app mounts and
 * reports its active theme, eliminating intermediate white/black flashes and premature top-bar shifts.
 */
internal fun shouldKeepLoadingCurtain(
    isLocalTarget: Boolean,
    hasProblem: Boolean,
    contentReady: Boolean,
    isMaintaining: Boolean,
): Boolean = isLocalTarget && !hasProblem && !contentReady && !isMaintaining

/** Recovery action for a main-frame HTTP error response on the Development WebView. */
internal enum class LocalHttpErrorAction { IGNORE, REAUTH, SHOW_ERROR }

/**
 * Decide how to recover from a main-frame HTTP error. Remote pages keep their own server-rendered
 * status pages; the local loopback Host re-authenticates once on 401/503 and otherwise shows Retry.
 */
internal fun localHttpErrorAction(onDevice: Boolean, statusCode: Int, retriedAuth: Boolean): LocalHttpErrorAction = when {
    !onDevice || statusCode < 400 -> LocalHttpErrorAction.IGNORE
    (statusCode == 401 || statusCode == 503) && !retriedAuth -> LocalHttpErrorAction.REAUTH
    else -> LocalHttpErrorAction.SHOW_ERROR
}

/**
 * Return true only after a clean, post-redirect local page load so an error page's delayed
 * onPageFinished callback cannot clear the one-shot reauth flag or flush an invalid cookie.
 */
internal fun shouldCommitAuthenticatedPage(
    url: String?,
    origin: String,
    httpErrorOnLoad: Boolean,
    hasProblem: Boolean,
): Boolean = url != null && url.startsWith("$origin/") && !url.contains("?token=") && !httpErrorOnLoad && !hasProblem

/**
 * Hide the top panel switcher during fullscreen setup/maintenance AND whenever the local service
 * is interrupted, failed, or stopped (so unusable Files/Terminal tabs do not clutter recovery).
 * Keep the top bar visible if a WebView error happens while the local service is running or when
 * viewing a remote desktop.
 */
internal fun shouldHideTopBarForDevelopStatus(
    loadingVisible: Boolean,
    statusVisible: Boolean,
    isRemote: Boolean,
    hasWebViewProblem: Boolean,
): Boolean = loadingVisible || (!isRemote && statusVisible && !hasWebViewProblem)

/**
 * Tracks whether the active touch in the local WebView started inside a horizontally scrollable
 * or interactive element. Touch start and end stay on Android's native touch stream so Blink's
 * mid-scroll pointercancel and touchcancel events cannot clear a reservation mid-swipe.
 */
internal class WebTouchGestureGuard {
    private var active = false
    var pending = false
        private set
    var reserved = false
        private set

    fun beginTouch() {
        active = true
        pending = true
        reserved = false
    }

    fun onWebDown(isReserved: Boolean) {
        if (!active) return
        pending = false
        if (isReserved) reserved = true
    }

    fun onTimeout() {
        pending = false
    }

    fun endTouch() {
        active = false
        pending = false
        reserved = false
    }
}

/** Accept an explicit HTTPS origin or a private IPv4 HTTP desktop address. */
internal fun desktopAddress(text: String): Uri? {
    val uri = try { URI(text.trim()) } catch (invalid: java.net.URISyntaxException) { return null }
    val host = uri.host ?: return null
    if (uri.rawUserInfo != null || uri.port == 0 || uri.port > 65535 || uri.rawAuthority.endsWith(':')) return null
    if (uri.scheme == "https") return Uri.parse(uri.toASCIIString())
    if (uri.scheme != "http") return null
    val octets = host.split('.').map { it.toIntOrNull()?.takeIf { n -> n in 0..255 && n.toString() == it } ?: return null }
    if (octets.size != 4) return null
    val (first, second) = octets
    if (first == 10 || first == 192 && second == 168 || first == 172 && second in 16..31 ||
        first == 100 && second in 64..127) return Uri.parse(uri.toASCIIString())
    return null
}
