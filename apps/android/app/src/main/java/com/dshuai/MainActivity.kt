package com.dshuai

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.os.IBinder
import android.text.InputType
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.webkit.ValueCallback
import android.widget.EditText
import android.widget.LinearLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.WindowCompat
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.math.abs

/** Owns the three attached panels. Only RuntimeService owns processes. */
class MainActivity : ComponentActivity() {
    private val preferences by lazy { getSharedPreferences("panels", MODE_PRIVATE) }
    private val paths by lazy { RuntimePaths(applicationContext) }
    private lateinit var palette: Palette
    private lateinit var root: LinearLayout
    private lateinit var rail: android.widget.ScrollView
    private lateinit var tabs: PanelTabs
    private lateinit var header: LinearLayout
    private lateinit var deck: PanelDeck
    private lateinit var development: Development
    private lateinit var terminal: TerminalPanel
    private lateinit var files: FilesPanel
    private var service: RuntimeService? = null
    private var observation: Job? = null
    private var bound = false
    private var ready = false
    private var miniRail = false
    private var webPick: ValueCallback<Array<Uri>>? = null
    private val webSingle = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        webPick?.onReceiveValue(uri?.let { arrayOf(it) })
        webPick = null
    }
    private val webMultiple = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        webPick?.onReceiveValue(uris.takeIf { it.isNotEmpty() }?.toTypedArray())
        webPick = null
    }
    private val importer = registerForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) files.importDocuments(uris)
    }
    private val exporter = registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) {
        files.export(it)
    }
    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName, binder: IBinder) {
            val owner = (binder as RuntimeService.LocalBinder).service
            service = owner
            observation?.cancel()
            observation = lifecycleScope.launch {
                owner.state.collect { state ->
                    development.render(state)
                    val installed = state is HostState.Ready ||
                        state is HostState.Failed && paths.bash.canExecute()
                    if (ready != installed) {
                        ready = installed
                        terminal.bind(if (installed) owner.terminals else null)
                        files.setReady(installed)
                        if (ready) updatePanels()
                    }
                }
            }
        }
        override fun onServiceDisconnected(name: ComponentName) {
            service = null
            ready = false
            observation?.cancel()
            terminal.bind(null)
            development.render(HostState.Stopped)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        palette = Palette(systemDark())
        header = row()
        tabs = PanelTabs(this)
        terminal = TerminalPanel(this, palette, paths) { directory ->
            deck.show(2)
            files.showDirectory(directory)
        }
        development = Development(this, palette, ::updateTheme, { callback, multiple ->
            webPick?.onReceiveValue(null)
            webPick = callback
            if (multiple) webMultiple.launch(arrayOf("*/*")) else webSingle.launch(arrayOf("*/*"))
        }) {
            val owner = service
            if (owner == null || owner.state.value === HostState.Stopped) startLocal() else owner.startHost()
        }
        files = FilesPanel(this, paths, palette, { development.workspace },
            { directory -> terminal.newWindow(directory); deck.show(1) },
            { directory ->
                if (development.openWorkspace(directory)) deck.show(0)
                else notice(getString(R.string.workspace_failed))
            }, { importer.launch(arrayOf("*/*")) }, { name -> exporter.launch(name) })
        deck = PanelDeck(this).apply {
            addView(development)
            addView(terminal)
            addView(files)
            splitEnabled = preferences.getBoolean("paired", false)
            allowFullSwipe = preferences.getBoolean("fullSwipe", true)
            canSwipe = { page -> when (page) {
                0 -> !development.blocksSwipe
                1 -> !terminal.blocksSwipe
                else -> !files.blocksSwipe
            } }
            onOffset = { tabs.position = it }
            onLayoutChanged = ::updatePanels
        }
        // A weighted horizontal layout otherwise measures its children with no width to find text baselines.
        root = column().apply { isBaselineAligned = false }
        rail = android.widget.ScrollView(this).apply { isVerticalScrollBarEnabled = false; addView(header) }
        root.item(rail)
        root.item(deck)
        root.addOnLayoutChangeListener { _, _, top, _, bottom, _, _, _, _ ->
            val compact = deck.compactLandscape && bottom - top < dp(192)
            if (compact != miniRail) {
                miniRail = compact
                arrangeWindow()
                renderHeader()
            }
        }
        arrangeWindow()
        setContentView(root)
        updateTheme(palette)
        deck.show(0)
        onBackPressedDispatcher.addCallback(this) {
            when {
                terminal.isShown && terminal.hideWindows() -> Unit
                files.isShown && (deck.active == 2 || files.hasFocus()) && files.back() -> Unit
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

    private fun arrangeWindow() {
        val config = resources.configuration
        val compact = config.orientation == Configuration.ORIENTATION_LANDSCAPE && config.screenHeightDp < 480
        root.orientation = if (compact) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
        header.orientation = if (compact) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
        rail.isFillViewport = !compact
        rail.layoutParams = if (compact) LinearLayout.LayoutParams(dp(if (miniRail) 92 else 48), FILL)
            else LinearLayout.LayoutParams(FILL, dp(56))
        deck.layoutParams = if (compact) LinearLayout.LayoutParams(0, FILL, 1f) else LinearLayout.LayoutParams(FILL, 0, 1f)
        deck.compactLandscape = compact
    }

    private fun updateTheme(value: Palette) {
        palette = value
        window.statusBarColor = value.paper
        window.navigationBarColor = value.paper
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !value.dark
            isAppearanceLightNavigationBars = !value.dark
        }
        deck.setBackgroundColor(value.hairline)
        rail.setBackgroundColor(value.paper)
        development.theme(value)
        terminal.theme(value)
        files.theme(value)
        renderHeader()
    }

    private fun updatePanels() {
        if (ready && deck.active == 1 && service?.terminals?.items?.isEmpty() == true) terminal.newWindow()
        if (deck.active == 1) terminal.focusTerminal()
        if (ready && files.isShown) files.refreshVisibleDirectory()
        if (deck.active == 2 && !files.editing) {
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(header.windowToken, 0)
        }
        if (deck.active != 2 && (!deck.paired || deck.secondary != 2)) files.pause()
        if (deck.active != 1) terminal.hideWindows()
        renderHeader()
    }

    private fun renderHeader() {
        header.removeAllViews()
        header.setBackgroundColor(palette.paper)
        val labels = listOf(if (development.isRemote) R.string.remote else R.string.develop, R.string.terminal, R.string.files)
        if (deck.compactLandscape) {
            header.setPadding(dp(2), dp(4), dp(2), dp(4))
            val symbols = listOf(R.drawable.ic_computer, R.drawable.ic_service, R.drawable.ic_file_directory)
            val rows = if (miniRail) List(2) { row().also { header.item(it) } } else emptyList()
            fun addTab(view: View, index: Int) {
                if (miniRail) rows[index / 2].item(view, dp(44), dp(46))
                else header.item(view, FILL, dp(46))
            }
            labels.forEachIndexed { index, label ->
                val tab = icon(symbols[index], label, palette) { deck.show(index) }
                if (deck.active == index) {
                    tab.isSelected = true
                    tab.setColorFilter(palette.accent)
                    tab.round(palette.selected, ripple = true)
                }
                addTab(tab, index)
            }
            addTab(icon(R.drawable.ic_more_vertical, R.string.actions, palette, ::showMenu), 3)
            return
        }
        header.setPadding(dp(10), dp(5), dp(4), dp(5))
        tabs.configure(labels, deck.active, palette) { deck.show(it) }
        if (deck.wide) header.item(tabs, dp(420), dp(44)) else header.item(tabs, 0, dp(44), 1f)
        if (deck.wide) {
            header.item(View(this), 0, FILL, 1f)
            header.item(button(getString(R.string.split), palette, deck.splitEnabled) { toggleSplit() }, WRAP)
        }
        header.item(icon(R.drawable.ic_more_vertical, R.string.actions, palette, ::showMenu), WRAP)
    }

    private fun toggleSplit() {
        if (!deck.wide) return notice(getString(R.string.wide))
        deck.splitEnabled = !deck.splitEnabled
        preferences.edit().putBoolean("paired", deck.splitEnabled).apply()
        deck.show(if (deck.splitEnabled && deck.active == 0) deck.secondary else deck.active)
    }

    internal fun fullscreen(enabled: Boolean) {
        rail.visibility = if (enabled) View.GONE else View.VISIBLE
        val bars = androidx.core.view.WindowInsetsCompat.Type.systemBars()
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        if (enabled) controller.hide(bars) else controller.show(bars)
        deck.splitEnabled = !enabled && preferences.getBoolean("paired", false)
        deck.show(2)
    }

    private var tabStart: Float? = null
    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            val bounds = android.graphics.Rect()
            header.getGlobalVisibleRect(bounds)
            tabStart = if (bounds.contains(event.rawX.toInt(), event.rawY.toInt())) event.x else null
        }
        val start = tabStart
        if (start != null && event.actionMasked == MotionEvent.ACTION_MOVE && abs(event.x - start) > dp(12)) {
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
            deck.show((deck.active + if (event.x < start) 1 else -1).coerceIn(0, 2))
            tabStart = null
            return true
        }
        return super.dispatchTouchEvent(event)
    }

    private fun showMenu(anchor: View) = popup(anchor, palette) {
        if (development.isRemote) option(getString(R.string.local)) { development.connect(null); deck.show(0) }
        option(getString(R.string.connect)) { connectDialog() }
        if (deck.wide) option(getString(R.string.split), deck.splitEnabled) { toggleSplit() }
        option(getString(R.string.swipe), deck.allowFullSwipe) {
            deck.allowFullSwipe = !deck.allowFullSwipe
            preferences.edit().putBoolean("fullSwipe", deck.allowFullSwipe).apply()
        }
        option(getString(R.string.shortcuts)) { palette.dialog(this@MainActivity).setTitle(R.string.shortcuts)
            .setMessage(getString(R.string.help_keys) + "\n" + getString(R.string.window_shortcuts))
            .setPositiveButton(android.R.string.ok, null).show() }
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
            if (ready) item(button(getString(R.string.local_tools), palette) {
                showNotice(getString(R.string.local_tools)) { File(paths.prefix, "share/dshu/packages.txt").readText() }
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
            isSingleLine = true
            isSaveEnabled = false
        }
        val dialog = palette.dialog(this).setTitle(R.string.connect).setMessage(R.string.remote_hint)
            .setView(form(input)).setPositiveButton(R.string.connect, null)
            .setNegativeButton(android.R.string.cancel, null).show()
        dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            val address = desktopAddress(input.text.toString())
            if (address == null) input.error = getString(R.string.invalid_address)
            else {
                dialog.dismiss()
                development.connect(address)
                deck.show(0)
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            if (event.isCtrlPressed && event.isAltPressed && !event.isShiftPressed) {
                when (event.keyCode) {
                    in KeyEvent.KEYCODE_1..KeyEvent.KEYCODE_3 -> {
                        deck.show(event.keyCode - KeyEvent.KEYCODE_1)
                        deck.getChildAt(deck.active).requestFocus()
                        return true
                    }
                    KeyEvent.KEYCODE_B -> { toggleSplit(); return true }
                }
            }
            if (terminal.isShown && terminal.hasFocus() && terminal.shortcut(event)) return true
            if (files.isShown && (files.hasFocus() || !deck.paired) && files.shortcut(event)) return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        arrangeWindow()
        development.systemThemeChanged()
        if (!ready) updateTheme(Palette(systemDark(), palette.mode))
        renderHeader()
        deck.requestLayout()
    }

    override fun onPause() {
        files.pause()
        super.onPause()
    }

    override fun onDestroy() {
        observation?.cancel()
        terminal.bind(null)
        webPick?.onReceiveValue(null)
        development.close()
        files.dispose()
        if (bound) unbindService(connection)
        super.onDestroy()
    }
}
