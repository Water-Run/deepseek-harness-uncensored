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
            observation?.cancel()
            observation = lifecycleScope.launch {
                owner.state.collect { state ->
                    val previous = lastHostState
                    lastHostState = state
                    development.render(state)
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
                    renderHeader()
                }
            }
        }
        override fun onServiceDisconnected(name: ComponentName) {
            val wasReady = ready
            service = null
            ready = false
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
        palette = Palette(systemDark())
        header = row()
        tabs = PanelTabs(this)
        browser = InAppBrowser(this, palette) { applyChrome() }
        development = Development(
            this,
            palette,
            ::updateTheme,
            { panels },
            ::changePanel,
            ::storage,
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
            { deck.show(0) }, { directory -> deck.show(2); files.showDirectory(directory) }, ::startAt)
        terminal = TerminalPanel(this, palette, paths, directories)
        files = FilesPanel(this, paths, palette, directories,
            { if (!launchPicker(importer, arrayOf("*/*"))) files.importDocuments(emptyList()) },
            { name -> if (!launchPicker(exporter, name)) files.export(null) },
            ::storage)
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
            setSplit(preferences.getBoolean("paired", false))
            allowFullSwipe = preferences.getBoolean("fullSwipe", true)
            canSwipe = { page -> when (page) {
                0 -> !development.blocksSwipe
                1 -> !terminal.blocksSwipe
                else -> !files.blocksSwipe
            } }
            onOffset = { tabs.position = it }
            onLayoutChanged = ::updatePanels
            onSideSelected = ::renderHeader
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
        deck.configure(panels)
        syncLoadingFullscreen()
        onBackPressedDispatcher.addCallback(this) {
            when {
                browser.isOpen -> browser.back()
                deck.active == 0 && development.dismissOverlay() -> Unit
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
        root.setBackgroundColor(if (welcomeBars) welcomeBarColor else palette.paper)
        window.statusBarColor = barsColor
        window.navigationBarColor = if (browser.isOpen) palette.paper else barsColor
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = lightBars
            isAppearanceLightNavigationBars = lightBars
        }
    }

    private fun syncWelcomeFullscreen() {
        val active = !mediaFullscreen && development.welcomeFullscreen && (deck.active == 0 || deck.paired)
        if (active == welcomeFullscreen) return
        welcomeFullscreen = active
        applyChrome()
        if (active) {
            if (deck.splitEnabled || deck.active != 0) deck.setSplit(false, 0)
        } else if (!mediaFullscreen && !loadingFullscreen) {
            val paired = preferences.getBoolean("paired", false)
            if (deck.splitEnabled != paired) deck.setSplit(paired, deck.active)
        }
    }

    private fun syncLoadingFullscreen() {
        val active = !mediaFullscreen && development.loadingFullscreen
        if (active == loadingFullscreen) return
        loadingFullscreen = active
        applyChrome()
        if (active) {
            if (deck.splitEnabled || deck.active != 0) deck.setSplit(false, 0)
        } else if (!mediaFullscreen && !welcomeFullscreen) {
            val paired = preferences.getBoolean("paired", false)
            if (deck.splitEnabled != paired) deck.setSplit(paired, deck.active)
        }
    }

    private fun syncOverlayFullscreen() {
        val active = !mediaFullscreen && !deck.paired && development.fullscreenOverlay && deck.active == 0
        if (active == overlayFullscreen) return
        overlayFullscreen = active
        applyChrome()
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
        if (deck.active != 2 && (!deck.paired || deck.secondary != 2)) {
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
        fun more() = icon(R.drawable.ic_more_vertical, R.string.actions, palette, ::showMenu).apply {
            imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
            minimumHeight = dp(spec.tabHeightDp)
            minimumWidth = buttonWidth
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
            deck.active == 1 && ready && !terminal.isSidebarPinned -> {
                val active = terminal.isDrawerOpen
                icon(R.drawable.ic_menu, R.string.windows, palette) { terminal.toggleWindows() }.apply {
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
                item(more(), 0, dp(40), 1f)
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
            if (spec.showSideSplitButton) item(navigationText(R.string.split, palette, deck.paired, textSizeSp = spec.tabTextSizeSp, minHeightDp = spec.tabHeightDp) { toggleSplit() }, WRAP)
            item(more(), buttonWidth, dp(spec.tabHeightDp))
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

    private fun shortcutText() = buildList {
        pageTitles().forEachIndexed { index, title -> add("Ctrl + Alt + ${index + 1}   ·   ${getString(title)}") }
        if (deck.pages.size > 1) add(getString(R.string.shortcut_toggle))
        if (panels.terminal) {
            add(getString(R.string.shortcut_terminal))
            add(getString(R.string.window_shortcuts))
            add(getString(R.string.ime_hint))
        }
        if (panels.files) add(getString(R.string.shortcut_edit))
    }.joinToString("\n")

    private fun changePanel(page: Int, enabled: Boolean) {
        if (page !in 1..2 || (page in panels.order) == enabled) return
        fun applyChange() {
            panels = if (page == 1) panels.copy(terminal = enabled) else panels.copy(files = enabled)
            panels.store(preferences)
            if (page == 1) {
                if (!enabled) {
                    terminal.hideWindows()
                    service?.terminals?.closeAll()
                }
                terminal.bind(if (enabled && ready) service?.terminals else null)
            } else files.setReady(ready && enabled)
            deck.configure(panels)
            if (miniRail) arrangeWindow()
            development.publishPanels()
        }
        when {
            !enabled && page == 1 && service?.terminals?.items?.any { it.isRunning } == true ->
                palette.dialog(this).setMessage(R.string.close_terminals)
                    .setNegativeButton(android.R.string.cancel, null)
                    .setPositiveButton(R.string.disable) { _, _ -> applyChange() }.show()
            !enabled && page == 2 -> files.closePanel(::applyChange)
            else -> applyChange()
        }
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

    private fun panelSettings() {
        val form = column().apply { setPadding(dp(20), dp(6), dp(20), dp(6)) }
        fun setting(page: Int, title: Int, summary: Int) {
            val control = android.widget.Switch(palette.themed(this)).apply {
                isChecked = page in panels.order
                val states = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
                thumbTintList = android.content.res.ColorStateList(states, intArrayOf(palette.accent, palette.minor))
                trackTintList = android.content.res.ColorStateList(states,
                    intArrayOf(androidx.core.graphics.ColorUtils.blendARGB(palette.paper, palette.accent, .35f), palette.hairline))
                isClickable = false
                isFocusable = false
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }
            val line = row().apply {
                minimumHeight = dp(76)
                setPadding(0, dp(10), 0, dp(10))
                val text = column().apply {
                    item(label(getString(title), palette.ink, 16f))
                    item(label(getString(summary), palette.minor, 13f).apply {
                        setPadding(0, dp(5), dp(10), 0)
                    })
                }
                item(text, 0, WRAP, 1f)
                item(control, WRAP)
                isFocusable = true
                contentDescription = getString(title) + ". " + getString(summary)
                accessibilityDelegate = object : View.AccessibilityDelegate() {
                    override fun onInitializeAccessibilityNodeInfo(host: View, info: android.view.accessibility.AccessibilityNodeInfo) {
                        super.onInitializeAccessibilityNodeInfo(host, info)
                        info.className = android.widget.Switch::class.java.name
                        info.isCheckable = true
                        info.isChecked = control.isChecked
                    }
                }
                round(android.graphics.Color.TRANSPARENT, ripple = true)
                setOnClickListener {
                    changePanel(page, page !in panels.order)
                    control.isChecked = page in panels.order
                }
            }
            val sync = android.content.SharedPreferences.OnSharedPreferenceChangeListener { _, _ ->
                control.isChecked = page in panels.order
                line.sendAccessibilityEvent(android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)
            }
            line.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
                override fun onViewAttachedToWindow(view: View) = preferences.registerOnSharedPreferenceChangeListener(sync)
                override fun onViewDetachedFromWindow(view: View) = preferences.unregisterOnSharedPreferenceChangeListener(sync)
            })
            form.item(line)
        }
        setting(1, R.string.show_terminal, R.string.terminal_description)
        setting(2, R.string.show_files, R.string.files_description)
        val dialog = palette.dialog(this).setTitle(R.string.panel_settings)
            .setView(android.widget.ScrollView(this).apply { addView(form) })
            .setPositiveButton(R.string.done, null).create()
        form.item(button(getString(R.string.storage), palette) { dialog.dismiss(); storage() }.apply {
            setTextColor(palette.accent)
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, 0)
        })
        dialog.show()
    }

    private fun toggleSplit() {
        if (deck.pages.size == 1) return
        if (!deck.wide) return notice(getString(R.string.wide))
        val enabled = !deck.splitEnabled
        preferences.edit().putBoolean("paired", enabled).apply()
        deck.setSplit(enabled, if (enabled && deck.active == 0) deck.secondary else deck.active)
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
        deck.setSplit(!enabled && preferences.getBoolean("paired", false), 2)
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

    private fun showMenu(anchor: View) = popup(anchor, palette) {
        option(getString(R.string.panel_settings)) { panelSettings() }
        option(getString(R.string.storage)) { storage() }
        if (ready && !development.isRemote && deck.active == 0) {
            directories.current?.let { current ->
                if (panels.files) option(getString(R.string.reveal_workspace)) { directories.browse(current) }
                if (panels.terminal) {
                    option(getString(R.string.shell_workspace)) { directories.openTerminal(current) }
                }
            }
        }
        if (deck.active == 0 && development.canReload) {
            option(getString(R.string.reload_page)) { development.reload() }
        }
        if (development.isRemote) option(getString(R.string.local)) { development.connect(null); deck.show(0) }
        option(getString(R.string.connect)) { connectDialog() }
        if (deck.wide && deck.pages.size > 1) option(getString(R.string.split), deck.paired) { toggleSplit() }
        if (deck.pages.size > 1) option(getString(R.string.swipe), deck.allowFullSwipe) {
            deck.allowFullSwipe = !deck.allowFullSwipe
            preferences.edit().putBoolean("fullSwipe", deck.allowFullSwipe).apply()
        }
        option(getString(R.string.shortcuts)) { palette.dialog(this@MainActivity).setTitle(R.string.shortcuts)
            .setMessage(shortcutText())
            .setPositiveButton(android.R.string.ok, null).show() }
        service?.let { owner ->
            option(getString(R.string.keep_awake), owner.wakeLockHeld) {
                val next = !owner.wakeLockHeld
                owner.setWakeLock(next)
                notice(getString(if (next) R.string.wake_lock_enabled else R.string.wake_lock_disabled))
            }
        }
        option(getString(R.string.background_keepalive)) { backgroundKeepaliveDialog() }
        option(getString(R.string.permissions)) { about() }
        option(getString(R.string.repair)) {
            palette.dialog(this@MainActivity).setMessage(R.string.repair_prompt)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.repair) { _, _ -> files.beforeStop { service?.repair() } }.show()
        }
        option(getString(R.string.stop)) {
            palette.dialog(this@MainActivity).setMessage(R.string.stop_prompt)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.stop) { _, _ -> files.beforeStop { service?.stop(); finish() } }.show()
        }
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
        val text = listOfNotNull(getString(R.string.version, version) + " · GPL-3.0-only",
            getString(R.string.process_notice),
            if (android.os.Build.VERSION.SDK_INT >= 31) getString(R.string.runtime_restrictions) else null)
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
        palette.dialog(this).setTitle(R.string.product).setView(android.widget.ScrollView(this).apply { addView(actions) })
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
                    KeyEvent.KEYCODE_B -> { toggleSplit(); return true }
                }
            }
            if (panels.terminal && terminal.isShown && (terminal.hasFocus() || !deck.paired) && terminal.shortcut(event)) return true
            if (panels.files && files.isShown && (files.hasFocus() || !deck.paired) && files.shortcut(event)) return true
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
        if (!ready) updateTheme(Palette(systemDark(), palette.mode))
        renderHeader()
        ViewCompat.requestApplyInsets(container)
        deck.requestLayout()
    }

    override fun onResume() {
        super.onResume()
        browser.resume()
        development.resume()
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
        homeDialogs.dispose()
        observation?.cancel()
        terminal.bind(null)
        browser.dispose()
        development.close()
        files.dispose()
        if (bound) unbindService(connection)
        super.onDestroy()
    }
}
