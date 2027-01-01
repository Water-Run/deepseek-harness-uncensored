package com.dshuai

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.os.IBinder
import android.os.Message
import android.text.InputType
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.abs
import kotlin.math.roundToInt

/** Owns the three attached panels. Only RuntimeService owns processes. */
class MainActivity : ComponentActivity() {
    private val preferences by lazy { getSharedPreferences("panels", MODE_PRIVATE) }
    private lateinit var panels: PanelPreferences
    private val paths by lazy { RuntimePaths(applicationContext) }
    private lateinit var palette: Palette
    private lateinit var container: FrameLayout
    private lateinit var root: LinearLayout
    private lateinit var browser: InAppBrowser
    private lateinit var rail: android.widget.ScrollView
    private lateinit var tabs: PanelTabs
    private lateinit var header: LinearLayout
    private lateinit var deck: PanelDeck
    private lateinit var development: Development
    private lateinit var directories: DirectoryActions
    private lateinit var terminal: TerminalPanel
    private lateinit var files: FilesPanel
    private lateinit var updates: UpdateController
    private var service: RuntimeService? = null
    private var observation: Job? = null
    private var bound = false
    private var ready = false
    private var miniRail = false
    private var lastHeaderWidth = -1
    private var lastHeaderWide = false
    private var mediaFullscreen = false
    private var welcomeFullscreen = false
    private var loadingFullscreen = false
    private var overlayFullscreen = false
    private var lastHostState: HostState? = null
    private var lastActivePanel = -1
    private var themeSource: String? = null
    private var lastAppliedAppNightMode: AppNightMode? = null
    private val welcomeBarColor = android.graphics.Color.parseColor("#101114")
    private val heldShortcuts = mutableSetOf<Int>()
    private val webSingle = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        development.selectedFiles(documents(listOfNotNull(uri)))
    }
    private val webMultiple = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        development.selectedFiles(documents(uris))
    }
    private val importer = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        files.importDocuments(documents(uris))
    }
    private val exporter = registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) {
        files.export(document(it, WRITE_DOCUMENT))
    }
    private val imageImporter = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        document(uri, READ_DOCUMENT)?.let { confirmImage(StorageOperation.Import(it)) }
    }
    private val imageExporter = registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        document(uri, READ_DOCUMENT or WRITE_DOCUMENT)?.let { changeImage(StorageOperation.Export(it)) }
    }
    internal val homeDialogs = HomeDialogs(this, { palette }, { files.closePanel(it) }, ::changeImage)
    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName, binder: IBinder) {
            val owner = (binder as RuntimeService.LocalBinder).service
            service = owner
            development.publishSettings()
            observation?.cancel()
            observation = lifecycleScope.launch {
                owner.state.collect { state ->
                    val previous = lastHostState
                    lastHostState = state
                    development.render(state)
                    browser.hostOrigin = (state as? HostState.Ready)?.entry?.let { "${it.scheme}://${it.encodedAuthority}" }
                    val installed = state.toolsReady || state.needsRecovery && paths.installed
                    if (ready != installed) {
                        ready = installed
                        terminal.bind(if (installed && panels.terminal) owner.terminals else null)
                        files.setReady(installed && panels.files)
                        if (ready) updatePanels()
                    }
                    if (!installed) showWaiting(state)
                    if (previous is HostState.Ready && state.needsRecovery && deck.active != 0) {
                        notice(getString(R.string.service_crashed_notice))
                    }
                    if (state is HostState.Ready) {
                        updates.maybeCheckOnStartup()
                    }
                    renderHeader()
                }
            }
        }
        override fun onServiceDisconnected(name: ComponentName) {
            val wasReady = ready
            service = null
            ready = false
            development.publishSettings()
            observation?.cancel()
            terminal.bind(null)
            files.setReady(false)
            showWaiting(HostState.Stopped)
            development.render(HostState.Stopped)
            if (wasReady && deck.active != 0) notice(getString(R.string.service_crashed_notice))
        }
    }

    private fun showWaiting(state: HostState) {
        val message = state.description(this)
        terminal.waiting(message)
        files.waiting(message)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.attributes = window.attributes.apply {
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        panels = PanelPreferences.read(preferences)
        themeSource = preferences.getString(PREF_THEME_SOURCE, null)
        val savedMode = preferences.getString(PREF_THEME_MODE, null)
        val startupTheme = resolveStartupTheme(systemDark(), themeSource, savedMode)
        palette = Palette(startupTheme.dark, startupTheme.mode)
        header = row()
        tabs = PanelTabs(this)
        browser = InAppBrowser(this, palette) { applyChrome() }
        development = Development(
            this,
            palette,
            ::handleWebTheme,
            ::readShellSettings,
            ::handleShellAction,
            { multiple ->
                if (multiple) launchPicker(webMultiple, arrayOf("*/*")) else launchPicker(webSingle, arrayOf("*/*"))
            },
            ::openBrowser,
            ::openBrowserPopup,
            ::handleNativeOpen,
        ) {
            val owner = service
            if (owner == null || owner.state.value === HostState.Stopped) startLocal() else owner.startHost()
        }
        directories = DirectoryActions(this, paths, development, { palette }, { panels },
            { deck.show(0) }, { directory -> deck.show(2); files.showDirectory(directory) },
            { file -> deck.show(2); files.openPath(file) }, { file -> deck.show(2); files.revealPath(file) }, ::startAt)
        terminal = TerminalPanel(this, palette, paths, directories, ::openTerminalLink)
        files = FilesPanel(this, paths, palette, directories,
            { if (!launchPicker(importer, arrayOf("*/*"))) files.importDocuments(emptyList()) },
            { name -> if (!launchPicker(exporter, name)) files.export(null) },
            ::storage)
        updates = UpdateController(
            activity = this,
            palette = { palette },
            service = { service },
            openBrowser = ::openBrowser,
            openBackup = { homeDialogs.show() },
        )
        updates.cleanupOnStart()
        development.onWorkspacesChanged = files::workspaceLabelsChanged
        development.onWelcomeFullscreen = { syncWelcomeFullscreen() }
        development.onLoadingFullscreen = { syncLoadingFullscreen() }
        development.onFullscreenOverlay = { syncOverlayFullscreen() }
        development.onChromeChanged = { renderHeader() }
        terminal.onChromeChanged = { renderHeader() }
        files.onChromeChanged = { renderHeader() }
        deck = PanelDeck(this).apply {
            addView(development)
            addView(terminal)
            addView(files)
            allowFullSwipe = preferences.getBoolean("fullSwipe", true)
            canSwipe = { page -> when (page) {
                0 -> !development.blocksSwipe
                1 -> !terminal.blocksSwipe
                else -> !files.blocksSwipe
            } }
            onTouchDown = { page -> if (page == 0) development.beginTouchCheck() }
            onTouchEnd = { development.endTouchCheck() }
            waitForSwipeDecision = { page -> page == 0 && development.awaitingGestureDecision }
            onOffset = { tabs.position = it }
            onLayoutChanged = ::updatePanels
        }
        // A weighted horizontal layout otherwise measures its children with no width to find text baselines.
        root = object : LinearLayout(this) {
            // Some input methods forward Ctrl+Tab as a plain tab. Reserve application chords only.
            override fun dispatchKeyEventPreIme(event: KeyEvent): Boolean {
                if (event.action == KeyEvent.ACTION_UP && heldShortcuts.remove(event.keyCode)) return true
                if (event.repeatCount > 0 && event.keyCode in heldShortcuts) return true
                if (event.isCtrlPressed && handleShortcut(event)) {
                    heldShortcuts.add(event.keyCode)
                    return true
                }
                return super.dispatchKeyEventPreIme(event)
            }
        }.apply { isBaselineAligned = false }
        // A directory list can have no focused child after a swipe. Keep panel commands at window level.
        val delegate = requireNotNull(window.callback)
        window.callback = object : Window.Callback by delegate {
            override fun dispatchKeyEvent(event: KeyEvent) = handleShortcut(event) || delegate.dispatchKeyEvent(event)
        }
        rail = android.widget.ScrollView(this).apply { isVerticalScrollBarEnabled = false; addView(header) }
        root.item(rail)
        root.item(deck)
        root.addOnLayoutChangeListener { _, left, top, right, bottom, _, _, _, _ ->
            val available = (right - left - root.paddingLeft - root.paddingRight).coerceAtLeast(0)
            val compact = deck.compactLandscape && bottom - top < dp(244)
            val wideNow = deck.wide
            if (compact != miniRail || available != lastHeaderWidth || wideNow != lastHeaderWide) {
                miniRail = compact
                lastHeaderWidth = available
                lastHeaderWide = wideNow
                root.post {
                    arrangeWindow()
                    renderHeader()
                }
            }
        }
        arrangeWindow()
        container = FrameLayout(this).apply {
            addView(root, FrameLayout.LayoutParams(FILL, FILL))
            addView(browser, FrameLayout.LayoutParams(FILL, FILL))
        }
        ViewCompat.setOnApplyWindowInsetsListener(container) { _, insets ->
            val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            if (cutout.left != root.paddingLeft || cutout.right != root.paddingRight) {
                root.setPadding(cutout.left, 0, cutout.right, 0)
            }
            browser.applyCutoutInsets(cutout.left, cutout.right)
            insets
        }
        setContentView(container)
        ViewCompat.requestApplyInsets(container)
        updateTheme(palette)
        // Android keeps the per-app night mode across launches. Align it before the page reports its theme.
        syncApplicationNightMode(themeSource)
        deck.configure(panels)
        syncLoadingFullscreen()
        onBackPressedDispatcher.addCallback(this) {
            when {
                browser.isOpen -> browser.back()
                deck.active == 0 && development.dismissOverlay() -> Unit
                deck.active == 0 && development.dismissRightSidebar() -> Unit
                deck.active == 0 && development.dismissSidebar() -> Unit
                terminal.isShown && terminal.hideWindows() -> Unit
                files.isShown && (deck.active == 2 || files.hasFocus()) && files.back() -> Unit
                terminal.isShown && terminal.composing -> terminal.cancelComposing()
                terminal.isShown && terminal.selecting -> terminal.clearSelection()
                deck.active != 0 -> deck.show(0)
                development.isRemote -> { development.connect(null); updatePanels() }
                else -> moveTaskToBack(true)
            }
        }
        startLocal()
    }

    private fun startLocal() {
        val intent = Intent(this, RuntimeService::class.java)
        startForegroundService(intent)
        if (!bound) bound = bindService(intent, connection, Context.BIND_AUTO_CREATE)
    }

    private fun availableContentWidthPx(): Int {
        val fromRoot = (root.width - root.paddingLeft - root.paddingRight).takeIf { it > 0 }
        return fromRoot ?: deck.width.takeIf { it > 0 } ?: resources.displayMetrics.widthPixels
    }

    private fun currentHeaderSpec(): HeaderLayoutSpec {
        val widthDp = (availableContentWidthPx() / resources.displayMetrics.density).roundToInt()
        return headerLayoutSpec(
            availableWidthDp = widthDp,
            pageCount = deck.pages.size,
            wide = deck.wide,
            compactLandscape = deck.compactLandscape,
            miniRail = miniRail,
            fontScale = resources.configuration.fontScale,
        )
    }

    private fun arrangeWindow() {
        val config = resources.configuration
        val compact = config.orientation == Configuration.ORIENTATION_LANDSCAPE && config.screenHeightDp < 480
        if (!compact) miniRail = false
        deck.compactLandscape = compact
        val spec = currentHeaderSpec()
        root.orientation = if (miniRail) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        header.orientation = if (miniRail) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
        rail.isFillViewport = !miniRail
        rail.layoutParams = if (miniRail) LinearLayout.LayoutParams(dp(spec.miniRailWidthDp), FILL)
            else LinearLayout.LayoutParams(FILL, dp(spec.railHeightDp))
        deck.layoutParams = if (miniRail) LinearLayout.LayoutParams(0, FILL, 1f) else LinearLayout.LayoutParams(FILL, 0, 1f)
    }

    internal fun openBrowser(address: Uri) {
        when (classifyExternalLink(address.toString())) {
            ExternalLinkTarget.IN_APP_AUTH -> {
                window.decorView.windowToken?.let { token ->
                    getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(token, 0)
                }
                browser.open(address, notifyOnBlocked = true)
            }
            ExternalLinkTarget.SYSTEM_APP -> {
                window.decorView.windowToken?.let { token ->
                    getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(token, 0)
                }
                openInSystemBrowser(this, address)
            }
            ExternalLinkTarget.BLOCKED -> {
                val scheme = address.scheme?.lowercase()
                if (scheme == "http" || scheme == "https") notice(getString(R.string.browser_blocked))
            }
        }
    }

    /** A tapped terminal address stays in the in-app browser, including a server running on this device. */
    private fun openTerminalLink(address: String) {
        window.decorView.windowToken?.let { token ->
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(token, 0)
        }
        browser.open(Uri.parse(address), notifyOnBlocked = true, allowLocal = true)
    }

    internal fun openBrowserPopup(result: Message, callbackOrigin: String?): Boolean {
        window.decorView.windowToken?.let { token ->
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(token, 0)
        }
        return browser.attachPopup(result, callbackOrigin)
    }

    private fun handleNativeOpen(action: String, guestPath: String): Boolean {
        val local = paths.localFile(guestPath) ?: return false
        return when (action) {
            "reveal" -> {
                if (!ready || !panels.files) return false
                deck.show(2)
                files.revealPath(local)
            }
            "open" -> {
                if (!ready || !panels.files) return false
                deck.show(2)
                files.openPath(local)
            }
            "open-external" -> ready && files.openExternalPath(local)
            "terminal" -> {
                if (!ready || !panels.terminal || !local.isDirectory) return false
                startAt(local)
                true
            }
            else -> false
        }
    }

    private fun applyChrome() {
        rail.visibility = if (mediaFullscreen || welcomeFullscreen || loadingFullscreen || overlayFullscreen) View.GONE else View.VISIBLE
        if (browser.isOpen) {
            root.descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
            root.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            root.clearFocus()
        } else {
            root.descendantFocusability = ViewGroup.FOCUS_BEFORE_DESCENDANTS
            root.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
        }
        val welcomeBars = welcomeFullscreen && !browser.isOpen
        val barsColor = if (welcomeBars) welcomeBarColor else if (browser.isOpen) palette.surface else palette.paper
        val lightBars = !welcomeBars && !palette.dark
        val canvasColor = if (welcomeBars) welcomeBarColor else palette.paper
        root.setBackgroundColor(canvasColor)
        window.setBackgroundDrawable(android.graphics.drawable.ColorDrawable(canvasColor))
        window.statusBarColor = barsColor
        window.navigationBarColor = if (browser.isOpen) palette.paper else barsColor
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = lightBars
            isAppearanceLightNavigationBars = lightBars
        }
    }

    private fun syncWelcomeFullscreen() {
        val active = !mediaFullscreen && development.welcomeFullscreen && deck.active == 0
        if (active == welcomeFullscreen) return
        welcomeFullscreen = active
        applyChrome()
        if (active && deck.active != 0) deck.show(0, animate = false)
    }

    private fun syncLoadingFullscreen() {
        val active = !mediaFullscreen && development.loadingFullscreen
        if (active == loadingFullscreen) return
        loadingFullscreen = active
        applyChrome()
        if (active && deck.active != 0) deck.show(0, animate = false)
    }

    private fun syncOverlayFullscreen() {
        val active = !mediaFullscreen && development.fullscreenOverlay && deck.active == 0
        if (active == overlayFullscreen) return
        overlayFullscreen = active
        applyChrome()
    }

    private fun handleWebTheme(value: Palette, source: String?) {
        val normalizedSource = source?.takeIf { it == "dark" || it == "light" || it == "system" }
        if (normalizedSource != null) themeSource = normalizedSource
        preferences.edit()
            .putString(PREF_THEME_MODE, value.mode)
            .apply { if (normalizedSource != null) putString(PREF_THEME_SOURCE, normalizedSource) }
            .apply()
        syncApplicationNightMode(themeSource)
        if (value != palette) updateTheme(value)
    }

    private fun syncApplicationNightMode(source: String?) {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.S) return
        val desired = resolveAppNightMode(source)
        if (desired == lastAppliedAppNightMode) return
        lastAppliedAppNightMode = desired
        val uiModeManager = getSystemService(android.app.UiModeManager::class.java) ?: return
        val mode = when (desired) {
            AppNightMode.DARK -> android.app.UiModeManager.MODE_NIGHT_YES
            AppNightMode.LIGHT -> android.app.UiModeManager.MODE_NIGHT_NO
            AppNightMode.AUTO -> android.app.UiModeManager.MODE_NIGHT_AUTO
        }
        uiModeManager.setApplicationNightMode(mode)
    }

    private fun updateTheme(value: Palette) {
        palette = value
        applyChrome()
        deck.setBackgroundColor(value.hairline)
        rail.setBackgroundColor(value.paper)
        development.theme(value)
        terminal.theme(value)
        files.theme(value)
        browser.theme(value)
        renderHeader()
    }

    private fun updatePanels() {
        val switched = lastActivePanel != -1 && lastActivePanel != deck.active
        lastActivePanel = deck.active
        if (switched) {
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(header.windowToken, 0)
        }
        if (ready && panels.terminal && deck.active == 1 && service?.terminals?.items?.isEmpty() == true) terminal.newWindow()
        if (deck.active == 1) terminal.focusTerminal()
        if (ready && panels.files && files.isShown) files.refreshVisibleDirectory()
        if (deck.active == 2 && !files.editing && !files.searching) {
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(header.windowToken, 0)
        }
        if (deck.active != 2) {
            files.hideNavigation()
            files.pause()
        }
        if (deck.active != 1) terminal.hideWindows()
        syncWelcomeFullscreen()
        syncLoadingFullscreen()
        syncOverlayFullscreen()
        renderHeader()
    }

    private fun renderHeader() {
        header.removeAllViews()
        header.setBackgroundColor(palette.paper)
        val labels = pageTitles()
        val spec = currentHeaderSpec()
        val buttonWidth = dp(spec.actionButtonWidthDp)
        fun trailingAction(): View? = when {
            deck.active == 0 && (development.isRemote || development.hasWebViewProblem) -> {
                icon(R.drawable.ic_more_vertical, R.string.actions, palette, ::showDevelopFallbackMenu).apply {
                    imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
                    minimumHeight = dp(spec.tabHeightDp)
                    minimumWidth = buttonWidth
                }
            }
            deck.active == 0 && development.canToggleRightSidebar -> {
                val active = development.isRightSidebarOpen
                icon(R.drawable.ic_sidebar, R.string.right_sidebar_toggle, palette) { development.toggleRightSidebar() }.apply {
                    scaleX = -1f
                    imageTintList = android.content.res.ColorStateList.valueOf(if (active) palette.accent else palette.minor)
                    if (active) round(palette.selected, 10, ripple = true)
                    minimumHeight = dp(spec.tabHeightDp)
                    minimumWidth = buttonWidth
                }
            }
            deck.active == 1 && ready && terminal.hasOptionsMenu -> {
                icon(R.drawable.ic_more_horizontal, R.string.actions, palette) { terminal.showCurrentOptions(it) }.apply {
                    imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
                    minimumHeight = dp(spec.tabHeightDp)
                    minimumWidth = buttonWidth
                }
            }
            deck.active == 2 && ready && files.hasToolbarMenu -> {
                icon(R.drawable.ic_more_horizontal, R.string.actions, palette) { files.showToolbarMenu(it) }.apply {
                    imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
                    minimumHeight = dp(spec.tabHeightDp)
                    minimumWidth = buttonWidth
                }
            }
            else -> null
        }
        fun leadingAction(): View? = when {
            deck.active == 0 && development.canToggleSidebar -> {
                val active = development.isSidebarOpen
                icon(R.drawable.ic_sidebar, R.string.sidebar_toggle, palette) { development.toggleSidebar() }.apply {
                    imageTintList = android.content.res.ColorStateList.valueOf(if (active) palette.accent else palette.minor)
                    if (active) round(palette.selected, 10, ripple = true)
                    minimumHeight = dp(spec.tabHeightDp)
                    minimumWidth = buttonWidth
                }
            }
            deck.active == 1 && ready -> {
                val iconRes = if (terminal.isSidebarPinned) R.drawable.ic_sidebar else R.drawable.ic_menu
                val descRes = if (terminal.isSidebarPinned) R.string.sidebar_toggle else R.string.windows
                val active = terminal.isWindowsOpen
                icon(iconRes, descRes, palette) { terminal.toggleWindows() }.apply {
                    imageTintList = android.content.res.ColorStateList.valueOf(if (active) palette.accent else palette.minor)
                    if (active) round(palette.selected, 10, ripple = true)
                    minimumHeight = dp(spec.tabHeightDp)
                    minimumWidth = buttonWidth
                }
            }
            deck.active == 2 && ready && !files.viewing -> {
                val active = files.isNavigationOpen
                icon(R.drawable.ic_menu, R.string.files_navigation, palette) { files.toggleNavigation() }.apply {
                    imageTintList = android.content.res.ColorStateList.valueOf(if (active) palette.accent else palette.minor)
                    if (active) round(palette.selected, 10, ripple = true)
                    minimumHeight = dp(spec.tabHeightDp)
                    minimumWidth = buttonWidth
                }
            }
            else -> null
        }
        if (miniRail) {
            header.setPadding(0, dp(4), 0, dp(4))
            tabs.configure(
                labels = labels,
                selected = deck.pageIndex,
                palette = palette,
                width = dp(spec.tabWidthDp),
                textSizeSp = spec.tabTextSizeSp,
                tabMinHeightDp = spec.tabHeightDp,
            ) { deck.show(deck.pages[it]) }
            header.item(tabs, FILL, dp(spec.tabHeightDp))
            val miniControls = row().apply {
                gravity = android.view.Gravity.CENTER
                leadingAction()?.let { item(it, 0, dp(40), 1f) }
                trailingAction()?.let { item(it, 0, dp(40), 1f) }
            }
            header.item(miniControls, FILL, dp(40))
            return
        }
        val verticalPad = dp(if (deck.compactLandscape) 1 else 2)
        header.setPadding(dp(4), verticalPad, dp(4), verticalPad)
        val tabWidth = dp(spec.tabWidthDp)
        tabs.configure(
            labels = labels,
            selected = deck.pageIndex,
            palette = palette,
            width = tabWidth,
            textSizeSp = spec.tabTextSizeSp,
            tabMinHeightDp = spec.tabHeightDp,
        ) { deck.show(deck.pages[it]) }
        val leading = row().apply {
            gravity = android.view.Gravity.START or android.view.Gravity.CENTER_VERTICAL
            leadingAction()?.let { item(it, buttonWidth, dp(spec.tabHeightDp)) }
        }
        header.item(leading, 0, FILL, spec.leftSpacerWeight)
        header.item(tabs, tabWidth, dp(spec.tabHeightDp))
        val actions = row().apply {
            gravity = android.view.Gravity.END or android.view.Gravity.CENTER_VERTICAL
            trailingAction()?.let { item(it, buttonWidth, dp(spec.tabHeightDp)) }
        }
        header.item(actions, 0, FILL, spec.rightSpacerWeight)
    }

    private fun pageTitles() = deck.pages.map { page ->
        when (page) {
            1 -> R.string.terminal
            2 -> R.string.files
            else -> if (development.isRemote) R.string.remote else R.string.develop
        }
    }

    private fun readShellSettings(): AndroidShellSettings {
        val owner = service
        return AndroidShellSettings(
            fullSwipe = deck.allowFullSwipe,
            wakeLock = owner?.wakeLockHeld == true,
            wakeLockAvailable = owner != null,
        )
    }

    private fun handleShellAction(action: String) {
        when (action) {
            "update" -> updates.openInteractiveCheck()
            "storage" -> storage()
            "fullSwipe:on", "fullSwipe:off" -> {
                deck.allowFullSwipe = action.endsWith(":on")
                preferences.edit().putBoolean("fullSwipe", deck.allowFullSwipe).apply()
                development.publishSettings()
            }
            "wakeLock:on", "wakeLock:off" -> {
                val owner = service ?: return notice(getString(R.string.unavailable))
                val next = action.endsWith(":on")
                owner.setWakeLock(next)
                notice(getString(if (next) R.string.wake_lock_enabled else R.string.wake_lock_disabled))
                development.publishSettings()
            }
            "keepalive" -> backgroundKeepaliveDialog()
            "connect" -> connectDialog()
            "shortcuts" -> showShortcutsDialog()
            "about" -> about()
            "repair" -> palette.dialog(this).setMessage(R.string.repair_prompt)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.repair) { _, _ -> files.beforeStop { service?.repair() } }.show()
            "stop" -> palette.dialog(this).setMessage(R.string.stop_prompt)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.stop) { _, _ -> files.beforeStop { service?.stop(); finish() } }.show()
        }
    }

    private fun showShortcutsDialog() {
        val body = column().apply {
            setPadding(dp(20), dp(8), dp(20), dp(12))
        }
        var sectionCount = 0
        fun section(titleRes: Int, rows: List<Pair<String, List<String>>>) {
            if (sectionCount++ > 0) {
                body.item(divider(palette), FILL, dp(1))
                (body.getChildAt(body.childCount - 1).layoutParams as LinearLayout.LayoutParams)
                    .setMargins(0, dp(10), 0, dp(10))
            }
            body.item(label(getString(titleRes), palette.minor, 12f).apply {
                typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                setPadding(0, dp(2), 0, dp(6))
            })
            for ((desc, combos) in rows) {
                val entry = row().apply {
                    setPadding(0, dp(5), 0, dp(5))
                    gravity = android.view.Gravity.CENTER_VERTICAL
                }
                entry.item(label(desc, palette.ink, 13.5f).apply {
                    maxLines = 2
                    setPadding(0, 0, dp(10), 0)
                }, 0, WRAP, 1f)
                val keyGroup = row().apply { gravity = android.view.Gravity.END or android.view.Gravity.CENTER_VERTICAL }
                combos.forEachIndexed { idx, combo ->
                    if (idx > 0) {
                        keyGroup.item(label("/", palette.minor, 11.5f).apply {
                            setPadding(dp(4), 0, dp(4), 0)
                        }, WRAP)
                    }
                    val cap = label(combo, palette.ink, 11.5f).apply {
                        typeface = android.graphics.Typeface.MONOSPACE
                        setSingleLine()
                        setPadding(dp(7), dp(3), dp(7), dp(3))
                        round(palette.surface, 6, strokeColor = palette.hairline, strokeDp = 1f)
                    }
                    keyGroup.item(cap, WRAP)
                }
                entry.item(keyGroup, WRAP)
                body.item(entry)
            }
        }
        val panelRows = buildList {
            pageTitles().forEachIndexed { index, title ->
                add(getString(R.string.shortcut_desc_switch_panel, getString(title)) to listOf("Ctrl+Alt+${index + 1}"))
            }
        }
        section(R.string.shortcut_section_panels, panelRows)
        section(
            R.string.shortcut_section_windows,
            listOf(
                getString(R.string.shortcut_desc_new_terminal) to listOf("Ctrl+Shift+T"),
                getString(R.string.shortcut_desc_close_terminal) to listOf("Ctrl+Shift+W"),
                getString(R.string.shortcut_desc_window_list) to listOf("Ctrl+Shift+L"),
                getString(R.string.shortcut_desc_next_window) to listOf("Ctrl+Tab", "Ctrl+PgDn"),
                getString(R.string.shortcut_desc_prev_window) to listOf("Ctrl+Shift+Tab", "Ctrl+PgUp"),
            ),
        )
        section(
            R.string.shortcut_section_terminal,
            listOf(
                getString(R.string.shortcut_desc_copy_paste) to listOf("Ctrl+Shift+C", "V"),
                getString(R.string.shortcut_desc_ime_toggle) to listOf("Ctrl+Shift+I"),
                getString(R.string.shortcut_desc_terminal_zoom) to listOf("Ctrl++", "-", "0"),
                getString(R.string.shortcut_desc_ime_space) to listOf("Ctrl+Space"),
            ),
        )
        section(
            R.string.shortcut_section_files,
            listOf(
                getString(R.string.shortcut_desc_file_find) to listOf("Ctrl+F"),
                getString(R.string.shortcut_desc_file_save) to listOf("Ctrl+S"),
                getString(R.string.shortcut_desc_preview_page) to listOf("PgUp", "PgDn"),
                getString(R.string.shortcut_desc_preview_zoom) to listOf("Ctrl++", "-", "0"),
            ),
        )
        palette.dialog(this)
            .setTitle(R.string.shortcuts)
            .setView(scrolling(body))
            .setPositiveButton(android.R.string.ok, null)
            .show()
    }

    private fun storage() {
        val owner = service
        if (owner == null || !ready && !owner.state.value.needsRecovery) return notice(getString(R.string.unavailable))
        StorageScreen(this, owner, palette, directories).show()
    }

    internal fun pickImage() { launchPicker(imageImporter, arrayOf("*/*")) }

    internal fun clearResourceCache() = development.clearResourceCache()

    internal fun saveImage() {
        confirmSystemAction(R.string.confirm_image_export) {
            files.closePanel {
                launchPicker(imageExporter, "DSHU-Fedora-45-${android.os.Build.SUPPORTED_ABIS.first()}.dshu")
            }
        }
    }

    internal fun confirmImage(operation: StorageOperation.ConfirmedChange) {
        val message = when (operation) {
            is StorageOperation.Import -> R.string.confirm_image_import
            is StorageOperation.Recover -> R.string.confirm_image_restore
            is StorageOperation.Resume -> R.string.confirm_image_resume
            is StorageOperation.RestoreHome -> R.string.home_restore_prompt
            StorageOperation.Rebuild -> R.string.confirm_image_rebuild
        }
        val title = if (operation is StorageOperation.RestoreHome) R.string.home_title else R.string.image_title
        confirmSystemAction(message, title) { files.closePanel { changeImage(operation) } }
    }

    private fun confirmSystemAction(message: Int, title: Int = R.string.image_title, confirmed: () -> Unit) {
        palette.dialog(this).setTitle(title)
            .setMessage(getString(message) + "\n\n" + getString(R.string.image_restart))
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(android.R.string.ok) { _, _ -> confirmed() }.show()
    }

    private fun changeImage(operation: StorageOperation.Change) {
        val owner = service
        if (owner == null || owner.maintaining) {
            if (operation is StorageOperation.Personal) operation.code.fill('\u0000')
            return notice(getString(if (owner == null) R.string.unavailable else R.string.storage_busy))
        }
        if (operation is StorageOperation.RestoreHome || operation is StorageOperation.LoadHome) files.resetLocation()
        deck.show(0)
        StorageScreen(this, owner, palette, directories).change(operation)
    }

    private fun startAt(directory: File) {
        val owner = service
        if (!ready || !panels.terminal || owner == null) return notice(getString(R.string.unavailable))
        if (owner.maintaining) return notice(getString(R.string.storage_busy))
        terminal.hideWindows()
        terminal.newWindow(directory)
        deck.show(1)
    }

    internal fun fullscreen(enabled: Boolean) {
        mediaFullscreen = enabled
        if (enabled) {
            welcomeFullscreen = false
            loadingFullscreen = false
            overlayFullscreen = false
        }
        applyChrome()
        val bars = androidx.core.view.WindowInsetsCompat.Type.systemBars()
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (enabled) controller.hide(bars) else controller.show(bars)
        deck.show(2, animate = false)
        syncWelcomeFullscreen()
        syncLoadingFullscreen()
        syncOverlayFullscreen()
    }

    private var tabStart: Float? = null
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (browser.isOpen) {
            if (tabStart != null) {
                deck.preview(0f)
                tabStart = null
            }
            return super.dispatchTouchEvent(event)
        }
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            val bounds = android.graphics.Rect()
            tabStart = if (rail.visibility == View.VISIBLE && header.getGlobalVisibleRect(bounds) &&
                bounds.contains(event.rawX.toInt(), event.rawY.toInt())) event.x else null
        }
        val start = tabStart
        if (start != null && event.actionMasked == MotionEvent.ACTION_MOVE && abs(event.x - start) > dp(12)) {
            files.hideNavigation()
            terminal.hideWindows()
            deck.preview(event.x - start)
        }
        if (start != null && (event.actionMasked == MotionEvent.ACTION_CANCEL ||
                (event.actionMasked == MotionEvent.ACTION_UP && abs(event.x - start) <= dp(48)))) {
            deck.preview(0f)
            tabStart = null
        }
        if (start != null && event.actionMasked == MotionEvent.ACTION_UP && abs(event.x - start) > dp(48)) {
            val cancel = MotionEvent.obtain(event).apply { action = MotionEvent.ACTION_CANCEL }
            super.dispatchTouchEvent(cancel)
            cancel.recycle()
            deck.step(if (event.x < start) 1 else -1)
            tabStart = null
            return true
        }
        return super.dispatchTouchEvent(event)
    }

    private fun showDevelopFallbackMenu(anchor: View) = popup(anchor, palette) {
        if (development.isRemote) option(getString(R.string.local)) { development.connect(null); deck.show(0) }
        if (development.canReload) option(getString(R.string.reload_page)) { development.reload() }
        option(getString(R.string.connect)) { connectDialog() }
        option(getString(R.string.storage)) { storage() }
        if (!development.isRemote) {
            option(getString(R.string.repair)) { handleShellAction("repair") }
        }
        option(getString(R.string.stop)) { handleShellAction("stop") }
    }

    private fun backgroundKeepaliveDialog() {
        val pm = getSystemService(android.os.PowerManager::class.java)
        val nm = getSystemService(android.app.NotificationManager::class.java)
        val batteryExempt = pm.isIgnoringBatteryOptimizations(packageName)
        val notificationsOn = nm.areNotificationsEnabled()
        val onText = getString(R.string.keepalive_on)
        val offText = getString(R.string.keepalive_off)
        val builder = palette.dialog(this)
            .setTitle(R.string.background_keepalive)
            .setMessage(
                getString(
                    R.string.keepalive_status_message,
                    if (batteryExempt) onText else offText,
                    if (notificationsOn) onText else offText,
                ),
            )
            .setPositiveButton(R.string.open_battery_settings) { _, _ ->
                val direct = Intent(
                    if (batteryExempt) android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS
                    else android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                ).apply {
                    if (!batteryExempt) data = Uri.parse("package:$packageName")
                }
                try {
                    startActivity(direct)
                } catch (_: android.content.ActivityNotFoundException) {
                    startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                }
            }
            .setNeutralButton(R.string.open_notification_settings) { _, _ ->
                val intent = Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, packageName)
                try {
                    startActivity(intent)
                } catch (_: android.content.ActivityNotFoundException) {
                    startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                }
            }
            .setNegativeButton(R.string.done, null)
        builder.show()
    }

    private fun about() {
        val version = packageManager.getPackageInfo(packageName, 0).versionName
        val names = assets.list("notices").orEmpty().sorted()
        val text = listOfNotNull(
            getString(R.string.version, version) + " · GPL-3.0-only",
            getString(R.string.android_oss_summary),
            getString(R.string.process_notice),
            if (android.os.Build.VERSION.SDK_INT >= 31) getString(R.string.runtime_restrictions) else null,
        )
        val actions = column().apply {
            setPadding(dp(24), dp(12), dp(24), dp(8))
            item(label(text.joinToString("\n\n"), palette.ink))
            for (name in names) item(button(name.substringBeforeLast('.'), palette) {
                showNotice(name) { assets.open("notices/$name").bufferedReader().use { it.readText() } }
            })
            item(button(getString(R.string.local_tools), palette) {
                showNotice(getString(R.string.local_tools)) {
                    assets.open("fedora-packages.txt").bufferedReader().use { it.readText() }
                }
            })
            if (ready) item(button("Termux", palette) {
                showNotice("Termux") { File(paths.prefix, "share/dshu/packages.txt").readText() }
            })
            item(button("Node.js", palette) {
                showNotice("Node.js") { assets.open("node-packages.txt").bufferedReader().use { it.readText() } }
            })
        }
        palette.dialog(this).setTitle(R.string.product).setView(scrolling(actions))
            .setPositiveButton(android.R.string.ok, null).show()
    }

    private fun showNotice(name: String, read: () -> String) {
        val dialog = palette.dialog(this).setTitle(name).setMessage(R.string.notice_loading)
            .setPositiveButton(android.R.string.ok, null).show()
        lifecycleScope.launch {
            val content = try { withContext(Dispatchers.IO) { read() } }
                catch (failure: java.io.IOException) { getString(R.string.file_read_error) }
            if (dialog.isShowing) dialog.setMessage(content)
        }
    }

    private fun connectDialog() {
        val input = EditText(palette.themed(this)).apply {
            hint = getString(R.string.remote_url)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
            importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO
            isSingleLine = true
            isSaveEnabled = false
        }
        val dialog = palette.dialog(this).setTitle(R.string.connect).setMessage(R.string.remote_hint)
            .setView(form(input)).setPositiveButton(R.string.connect, null)
            .setNegativeButton(android.R.string.cancel, null).create()
        fun submit() {
            val address = desktopAddress(input.text.toString())
            if (address == null) input.error = getString(R.string.invalid_address)
            else {
                dialog.dismiss()
                development.connect(address)
                deck.show(0)
            }
        }
        input.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_DONE) { submit(); true } else false
        }
        dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        dialog.show()
        input.requestFocus()
        dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener { submit() }
    }

    private fun handleShortcut(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            if (browser.isOpen) {
                if (event.keyCode == KeyEvent.KEYCODE_ESCAPE) {
                    browser.close()
                    return true
                }
                return false
            }
            if (welcomeFullscreen || loadingFullscreen) return false
            if (event.isCtrlPressed && event.isAltPressed && !event.isShiftPressed &&
                event.metaState and KeyEvent.META_ALT_RIGHT_ON == 0) {
                when (event.keyCode) {
                    in KeyEvent.KEYCODE_1..KeyEvent.KEYCODE_3 -> {
                        val page = deck.pages.getOrNull(event.keyCode - KeyEvent.KEYCODE_1) ?: return false
                        deck.show(page)
                        if (page != 1) deck.getChildAt(page).requestFocus()
                        return true
                    }
                }
            }
            if (panels.terminal && terminal.isShown && terminal.shortcut(event)) return true
            if (panels.files && files.isShown && files.shortcut(event)) return true
        }
        return false
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        lastHeaderWidth = -1
        arrangeWindow()
        development.systemThemeChanged()
        browser.theme(palette)
        browser.systemThemeChanged()
        if (themeSource == null || themeSource == "system") {
            val next = Palette(systemDark(), palette.mode)
            if (next != palette) updateTheme(next)
        }
        renderHeader()
        ViewCompat.requestApplyInsets(container)
        deck.requestLayout()
    }

    override fun onResume() {
        super.onResume()
        browser.resume()
        development.resume()
        updates.onResume()
        service?.ensureNotification()
        service?.verifyAlive()
    }

    override fun onPause() {
        heldShortcuts.clear()
        browser.pause()
        files.pause()
        super.onPause()
    }

    override fun onDestroy() {
        updates.dispose()
        homeDialogs.dispose()
        observation?.cancel()
        terminal.bind(null)
        browser.dispose()
        development.close()
        files.dispose()
        if (bound) unbindService(connection)
        super.onDestroy()
    }

    private companion object {
        // Releases up to 2026.12.31.0 stored the scheme that the former sunrise default resolved to under
        // "theme_source", so an untouched installation looked like an explicit dark choice.
        const val PREF_THEME_SOURCE = "theme_follow"
        const val PREF_THEME_MODE = "theme_mode"
    }
}
