/*
 * Based on the directory trail, multi-selection and paste flow of Material Files,
 * copyright 2018 Hai Zhang. GPL-3.0-or-later.
 */
package com.dshuai

import android.animation.ValueAnimator
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.TextUtils
import android.text.format.Formatter
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.MimeTypeMap
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.ScrollView
import androidx.core.graphics.ColorUtils
import androidx.core.widget.doAfterTextChanged
import androidx.drawerlayout.widget.DrawerLayout
import androidx.lifecycle.lifecycleScope
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import java.text.DateFormat
import java.text.Normalizer
import java.util.Date
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

internal class FilesPanel(
    private val activity: MainActivity,
    paths: RuntimePaths,
    private var palette: Palette,
    private val directories: DirectoryActions,
    private val requestImport: () -> Unit,
    private val requestExport: (String) -> Unit,
    private val openStorage: () -> Unit = {},
) : DrawerLayout(activity) {
    private val store = FileStore(context, paths)
    private val prefs = context.getSharedPreferences("files", android.content.Context.MODE_PRIVATE)
    private val contentHost = FrameLayout(context)
    private val browser = context.column()
    private val bar = context.row()
    private val barDivider = context.divider(palette)
    private val shortcuts = context.row()
    private val searchContainer = context.row()
    private val searchDivider = context.divider(palette)
    private val searchBox = context.row()
    private val searchIcon = ImageView(context)
    private val search = EditText(context)
    private val searchClear = context.icon(R.drawable.ic_close, R.string.cancel, palette) { closeSearch() }
    private val list = ListView(context)
    private val emptyState = context.column().apply {
        gravity = Gravity.CENTER
        setPadding(context.dp(24), context.dp(20), context.dp(24), context.dp(20))
    }
    private val emptyBadge = FrameLayout(context).apply { visibility = GONE }
    private val emptyIcon = ImageView(context)
    private val hint = context.label("", palette.minor).apply {
        gravity = Gravity.CENTER
        setLineSpacing(context.dp(3).toFloat(), 1f)
    }
    private val emptySubHint = context.label("", palette.minor, 12.5f).apply {
        gravity = Gravity.CENTER
        setLineSpacing(context.dp(3).toFloat(), 1f)
        setPadding(0, context.dp(6), 0, 0)
        visibility = GONE
    }
    private val emptyActions = context.row().apply {
        gravity = Gravity.CENTER
        setPadding(0, context.dp(14), 0, 0)
        visibility = GONE
    }
    private val emptyPrimary = context.button("", palette, true) {}
    private val emptySecondary = context.button("", palette) {}
    private val drawerRoot = context.column()
    private val drawerHeader = context.row()
    private val drawerHeaderDivider = context.divider(palette)
    private val drawerBody = context.column()
    private val drawerScroll = ScrollView(context).apply { addView(drawerBody) }
    private val selection = linkedSetOf<Path>()
    private var clipboard = emptyList<Path>()
    private var moving = false
    private var directory = store.home
    private var exporting: Path? = null
    private var importing: Path? = null
    private var all = emptyList<FileItem>()
    private var visible = emptyList<FileItem>()
    private val positions = mutableMapOf<Path, Pair<Int, Int>>()
    private var load: Job? = null
    private var busy = false
    private var ready = false
    private var displayDensity = resources.displayMetrics.densityDpi
    private var chrome = filesChromeSpec(ready = false, atHome = true, hasSelection = false, searching = false, heightDp = 640)
    private var renderedShortcutStyle = FilesShortcutStyle.FULL
    private var shortcutWidthBucket = 1
    private var hidden = prefs.getBoolean("hidden", false)
    private var descending = prefs.getBoolean("descending", false)
    private var sort = Sort.entries.firstOrNull { it.name == prefs.getString("sort", "") } ?: Sort.NAME
    private var viewer: Viewer? = null
    private var exitingViewer: Viewer? = null
    private var searchOpen = false
    private val emphasizedDecelerate = PathInterpolator(0.05f, 0.7f, 0.1f, 1f)
    private val emphasizedAccelerate = PathInterpolator(0.3f, 0f, 0.8f, 0.15f)
    private var pendingReveal: Path? = null
    private var navigationActive = false
    var onChromeChanged: () -> Unit = {}
    val isNavigationOpen get() = navigationActive
    val hasToolbarMenu get() = ready && viewer == null
    val viewing get() = viewer != null
    val editing get() = viewer?.editing == true
    val searching get() = searchContainer.visibility == VISIBLE
    val blocksSwipe get() = isShown && (viewer != null || isDrawerVisible(drawerRoot))
    private val adapter = FileRows()

    init {
        setDrawerLockMode(LOCK_MODE_LOCKED_CLOSED)
        setScrimColor(0x55232934)
        addDrawerListener(object : SimpleDrawerListener() {
            override fun onDrawerSlide(drawerView: View, slideOffset: Float) {
                val active = slideOffset > 0.05f
                if (navigationActive != active) {
                    navigationActive = active
                    onChromeChanged()
                }
            }
            override fun onDrawerOpened(drawerView: View) {
                setDrawerLockMode(LOCK_MODE_UNLOCKED)
                if (!navigationActive) {
                    navigationActive = true
                    onChromeChanged()
                }
            }
            override fun onDrawerClosed(drawerView: View) {
                setDrawerLockMode(LOCK_MODE_LOCKED_CLOSED)
                if (navigationActive) {
                    navigationActive = false
                    onChromeChanged()
                }
            }
        })

        contentHost.addView(browser, FrameLayout.LayoutParams(FILL, FILL))
        addView(contentHost, LayoutParams(FILL, FILL))

        drawerRoot.item(drawerHeader, FILL, context.dp(52))
        drawerRoot.item(drawerHeaderDivider, FILL, context.dp(1))
        drawerRoot.item(drawerScroll, FILL, 0, 1f)
        addView(drawerRoot, LayoutParams(context.dp(304), FILL, Gravity.START))

        bar.setPadding(context.dp(10), 0, context.dp(4), 0)
        browser.item(bar, FILL, context.dp(48))
        browser.item(barDivider, FILL, context.dp(1))
        browser.item(shortcuts, FILL, context.dp(84))

        searchIcon.setImageResource(R.drawable.ic_search)
        search.apply {
            setHint(R.string.find_in)
            isSingleLine = true
            textSize = 15f
            background = null
            setPadding(context.dp(8), 0, context.dp(4), 0)
            imeOptions = EditorInfo.IME_ACTION_SEARCH or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            setOnEditorActionListener { _, actionId, _ ->
                if (actionId == EditorInfo.IME_ACTION_SEARCH) {
                    hideIme()
                    true
                } else false
            }
            doAfterTextChanged { filter() }
        }
        searchBox.apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(context.dp(12), 0, context.dp(2), 0)
            item(searchIcon, context.dp(18), context.dp(18))
            item(search, 0, FILL, 1f)
            item(searchClear, context.dp(38), context.dp(38))
        }
        searchContainer.apply {
            setPadding(context.dp(12), context.dp(6), context.dp(12), context.dp(6))
            item(searchBox, FILL, context.dp(40))
            visibility = GONE
        }
        searchDivider.visibility = GONE
        browser.item(searchContainer, FILL, WRAP)
        browser.item(searchDivider, FILL, context.dp(1))

        list.apply {
            adapter = this@FilesPanel.adapter
            divider = null
            clipToPadding = false
            setPadding(0, context.dp(4), 0, context.dp(16))
            setOnItemClickListener { _, _, index, _ ->
                val item = visible[index]
                if (selection.isNotEmpty()) toggle(item.path)
                else {
                    hideIme()
                    perform {
                        val path = store.checked(item.path)
                        val isDir = Files.isDirectory(path)
                        if (!isDir && !Files.isRegularFile(path)) throw java.io.IOException(context.getString(R.string.invalid_file))
                        withContext(Dispatchers.Main) {
                            if (isDir) navigate(path) else open(path)
                        }
                    }
                }
            }
            setOnItemLongClickListener { _, view, index, _ ->
                view?.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                hideIme()
                toggle(visible[index].path)
                true
            }
        }
        emptyBadge.addView(emptyIcon, FrameLayout.LayoutParams(context.dp(22), context.dp(22), Gravity.CENTER))
        emptyPrimary.setPadding(context.dp(16), 0, context.dp(16), 0)
        emptySecondary.setPadding(context.dp(14), 0, context.dp(14), 0)
        emptyActions.item(emptyPrimary, WRAP, context.dp(40))
        emptyActions.item(emptySecondary, WRAP, context.dp(40))
        (emptySecondary.layoutParams as LinearLayout.LayoutParams).marginStart = context.dp(8)
        emptyState.item(emptyBadge, context.dp(44), context.dp(44))
        (emptyBadge.layoutParams as LinearLayout.LayoutParams).bottomMargin = context.dp(10)
        emptyState.item(hint)
        emptyState.item(emptySubHint)
        emptyState.item(emptyActions, WRAP)
        browser.item(FrameLayout(context).apply { addView(list); addView(emptyState) }, FILL, 0, 1f)
        showEmptyText(context.getString(R.string.unavailable))
        theme(palette)
    }

    private fun hideIme() {
        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(windowToken, 0)
    }

    fun toggleNavigation() {
        if (!ready || viewer != null) return
        if (isDrawerVisible(drawerRoot)) {
            if (navigationActive) {
                navigationActive = false
                onChromeChanged()
            }
            closeDrawer(drawerRoot)
        } else {
            hideIme()
            renderNavigationDrawer()
            if (!navigationActive) {
                navigationActive = true
                onChromeChanged()
            }
            openDrawer(drawerRoot)
        }
    }

    fun hideNavigation(): Boolean {
        if (!isDrawerVisible(drawerRoot)) return false
        if (navigationActive) {
            navigationActive = false
            onChromeChanged()
        }
        closeDrawer(drawerRoot)
        return true
    }

    /** Open the selection or directory options menu from the native top-right action button. */
    fun showToolbarMenu(anchor: View) {
        if (!hasToolbarMenu) return
        if (selection.isNotEmpty()) menuFor(anchor, selection.toList()) else locations(anchor)
    }

    private fun showEmptyText(text: String) {
        emptyBadge.visibility = GONE
        emptySubHint.visibility = GONE
        emptyActions.visibility = GONE
        hint.textSize = 14f
        hint.setTextColor(palette.minor)
        hint.text = text
        emptyState.visibility = VISIBLE
    }

    private fun showReadError() {
        emptyBadge.visibility = VISIBLE
        emptyBadge.round(palette.warningBg, 12)
        emptyIcon.setImageResource(R.drawable.ic_warning)
        emptyIcon.setColorFilter(palette.warning)
        hint.textSize = 15.5f
        hint.setTextColor(palette.ink)
        hint.setText(R.string.files_error_title)
        emptySubHint.setText(R.string.files_error_hint)
        emptySubHint.visibility = VISIBLE
        emptyPrimary.setText(R.string.back_to_home)
        emptyPrimary.setTextColor(palette.onAccent)
        emptyPrimary.round(palette.accent, 10, ripple = true)
        emptyPrimary.setOnClickListener { navigate(store.home) }
        emptySecondary.setText(R.string.retry)
        emptySecondary.setTextColor(palette.ink)
        emptySecondary.round(palette.paper, 10, ripple = true, strokeColor = palette.hairline, strokeDp = 1f)
        emptySecondary.setOnClickListener { navigate(directory) }
        emptySecondary.visibility = VISIBLE
        emptyActions.visibility = VISIBLE
        emptyState.visibility = VISIBLE
    }

    private fun showSearchNoMatches() {
        emptyBadge.visibility = GONE
        emptySubHint.visibility = GONE
        hint.textSize = 14f
        hint.setTextColor(palette.minor)
        hint.setText(R.string.not_found)
        emptyPrimary.setText(R.string.clear_search)
        emptyPrimary.setTextColor(palette.accent)
        emptyPrimary.round(palette.selected, 10, ripple = true)
        emptyPrimary.setOnClickListener { closeSearch() }
        emptySecondary.visibility = GONE
        emptyActions.visibility = VISIBLE
        emptyState.visibility = VISIBLE
    }

    fun setReady(value: Boolean) {
        if (!value && !directory.startsWith(store.home)) resetLocation()
        ready = value
        if (ready) navigate(directory) else {
            load?.cancel()
            hideNavigation()
            showEmptyText(context.getString(R.string.unavailable))
            list.visibility = INVISIBLE
        }
        toolbar()
        onChromeChanged()
    }

    fun waiting(message: String) {
        if (!ready) showEmptyText(message)
    }

    fun resetLocation() {
        directory = store.home
        selection.clear()
        clipboard = emptyList()
        positions.clear()
        importing = null
        exporting = null
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (displayDensity == newConfig.densityDpi) return
        displayDensity = newConfig.densityDpi
        val index = list.firstVisiblePosition
        bar.setPadding(context.dp(10), 0, context.dp(4), 0)
        bar.layoutParams.height = context.dp(chrome.toolbarHeightDp)
        shortcuts.layoutParams.height = context.dp(chrome.shortcutBarHeightDp)
        drawerRoot.layoutParams.width = context.dp(304)
        search.textSize = 15f
        hint.textSize = 14f
        list.adapter = adapter
        list.setSelection(index)
        theme(palette)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val widthPx = MeasureSpec.getSize(widthMeasureSpec)
        val drawerWidth = minOf(context.dp(304), (widthPx * 0.84f).roundToInt()).coerceAtLeast(context.dp(220))
        if (drawerRoot.layoutParams.width != drawerWidth) drawerRoot.layoutParams.width = drawerWidth
        val heightDp = (MeasureSpec.getSize(heightMeasureSpec) / resources.displayMetrics.density).roundToInt()
        val spec = filesChromeSpec(
            ready = ready,
            atHome = directory == store.home,
            hasSelection = selection.isNotEmpty(),
            searching = searchContainer.visibility == VISIBLE,
            heightDp = heightDp,
        )
        val rowHeightChanged = spec.rowMinHeightDp != chrome.rowMinHeightDp
        chrome = spec
        bar.layoutParams.height = context.dp(spec.toolbarHeightDp)
        searchContainer.setPadding(
            context.dp(12),
            context.dp(spec.searchVerticalPadDp),
            context.dp(12),
            context.dp(spec.searchVerticalPadDp),
        )
        if (searchBox.layoutParams.height != context.dp(spec.searchHeightDp)) {
            searchBox.layoutParams.height = context.dp(spec.searchHeightDp)
        }
        val clearSize = context.dp((spec.searchHeightDp - 2).coerceAtLeast(32))
        if (searchClear.layoutParams.width != clearSize || searchClear.layoutParams.height != clearSize) {
            searchClear.layoutParams.width = clearSize
            searchClear.layoutParams.height = clearSize
            searchClear.minimumWidth = clearSize
            searchClear.minimumHeight = clearSize
            val clearPad = context.dp(if (spec.searchHeightDp < 36) 7 else 9)
            searchClear.setPadding(clearPad, clearPad, clearPad, clearPad)
        }
        val widthDp = (widthPx / resources.displayMetrics.density).roundToInt()
        val widthBucket = when {
            widthDp in 1..329 -> 0
            widthDp >= 560 -> 2
            else -> 1
        }
        val bucketChanged = widthBucket != shortcutWidthBucket
        shortcutWidthBucket = widthBucket
        if (spec.shortcutStyle == FilesShortcutStyle.HIDDEN) {
            shortcuts.visibility = GONE
        } else {
            shortcuts.visibility = VISIBLE
            shortcuts.layoutParams.height = context.dp(spec.shortcutBarHeightDp)
            if (renderedShortcutStyle != spec.shortcutStyle || bucketChanged || shortcuts.childCount == 0) {
                places(spec.shortcutStyle)
            }
        }
        if (rowHeightChanged) list.post { adapter.notifyDataSetChanged() }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    private fun renderNavigationDrawer() {
        drawerRoot.setBackgroundColor(palette.surface)
        drawerHeaderDivider.setBackgroundColor(palette.hairline)
        drawerHeader.removeAllViews()
        drawerHeader.setPadding(context.dp(18), 0, context.dp(6), 0)
        drawerHeader.item(context.label(context.getString(R.string.files_navigation), palette.ink, 16.5f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }, 0, FILL, 1f)
        drawerHeader.item(context.icon(R.drawable.ic_close, R.string.close, palette) {
            closeDrawer(drawerRoot)
        }.apply { imageTintList = android.content.res.ColorStateList.valueOf(palette.minor) }, WRAP)

        drawerBody.removeAllViews()
        drawerBody.setPadding(context.dp(12), context.dp(10), context.dp(12), context.dp(20))

        fun sectionHeading(titleRes: Int) {
            drawerBody.item(context.label(context.getString(titleRes), palette.minor, 12f).apply {
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                setPadding(context.dp(10), context.dp(12), context.dp(10), context.dp(6))
            })
        }

        fun navRow(
            iconRes: Int,
            title: String,
            subtitle: String? = null,
            selected: Boolean = false,
            toggleState: Boolean? = null,
            action: () -> Unit,
        ) {
            val row = context.row().apply {
                isSelected = selected
                isFocusable = true
                minimumHeight = context.dp(44)
                round(if (selected) palette.selected else Color.TRANSPARENT, 12, ripple = true)
                setPadding(context.dp(12), context.dp(8), context.dp(10), context.dp(8))
                setOnClickListener { action() }
            }
            val glyph = ImageView(context).apply {
                setImageResource(iconRes)
                setColorFilter(if (selected) palette.accent else palette.minor)
            }
            row.item(glyph, context.dp(20), context.dp(20))
            val textCol = context.column().apply {
                setPadding(context.dp(12), 0, context.dp(6), 0)
                item(context.label(title, if (selected) palette.accent else palette.ink, 14f).apply {
                    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                    setSingleLine()
                    ellipsize = TextUtils.TruncateAt.END
                })
                if (!subtitle.isNullOrBlank()) {
                    item(context.label(subtitle, palette.minor, 11.5f).apply {
                        setPadding(0, context.dp(2), 0, 0)
                        setSingleLine()
                        ellipsize = TextUtils.TruncateAt.MIDDLE
                    })
                }
            }
            row.item(textCol, 0, WRAP, 1f)
            if (toggleState != null) {
                val box = FrameLayout(context).apply {
                    round(
                        fill = if (toggleState) palette.accent else Color.TRANSPARENT,
                        radius = 6,
                        strokeColor = if (toggleState) palette.accent else palette.minor,
                        strokeDp = 1.5f,
                    )
                    if (toggleState) {
                        addView(
                            ImageView(context).apply {
                                setImageResource(R.drawable.ic_check)
                                setColorFilter(palette.onAccent)
                            },
                            FrameLayout.LayoutParams(context.dp(13), context.dp(13), Gravity.CENTER),
                        )
                    }
                }
                row.item(box, context.dp(18), context.dp(18))
            }
            drawerBody.item(row)
            drawerBody.item(View(context), FILL, context.dp(2))
        }

        sectionHeading(R.string.files_locations)
        navRow(
            iconRes = R.drawable.ic_file_directory,
            title = context.getString(R.string.home),
            subtitle = "~",
            selected = directory == store.home,
        ) {
            closeDrawer(drawerRoot)
            navigate(store.home)
        }
        val activeWorkspace = directories.current
        if (activeWorkspace != null) {
            navRow(
                iconRes = R.drawable.ic_directory,
                title = context.getString(R.string.current_workspace),
                subtitle = store.paths.guestPath(activeWorkspace).replaceFirst(store.paths.home.path, "~"),
                selected = directory == activeWorkspace.toPath(),
            ) {
                closeDrawer(drawerRoot)
                navigate(activeWorkspace.toPath())
            }
        }
        val entries = directories.entries
        for (entry in entries) {
            val localDir = directories.localDirectory(entry) ?: continue
            if (activeWorkspace != null && localDir == activeWorkspace) continue
            navRow(
                iconRes = R.drawable.ic_directory,
                title = entry.labelAmong(entries),
                subtitle = entry.path.path.replaceFirst(store.paths.home.path, "~"),
                selected = directory == localDir.toPath(),
            ) {
                closeDrawer(drawerRoot)
                navigate(localDir.toPath())
            }
        }
        navRow(
            iconRes = R.drawable.ic_service,
            title = context.getString(R.string.system),
            subtitle = "/usr",
            selected = directory.startsWith(store.prefix),
        ) {
            closeDrawer(drawerRoot)
            navigate(store.prefix)
        }

        drawerBody.item(View(context), FILL, context.dp(6))
        drawerBody.item(context.divider(palette), FILL, context.dp(1))
        sectionHeading(R.string.files_view_options)

        navRow(
            iconRes = R.drawable.ic_filter,
            title = context.getString(R.string.show_hidden),
            selected = hidden,
            toggleState = hidden,
        ) {
            hidden = !hidden
            prefs.edit().putBoolean("hidden", hidden).apply()
            navigate(directory)
            renderNavigationDrawer()
        }

        val sortGrid1 = context.row().apply { setPadding(context.dp(4), context.dp(4), context.dp(4), context.dp(4)) }
        val sortGrid2 = context.row().apply { setPadding(context.dp(4), 0, context.dp(4), context.dp(4)) }
        fun sortChip(parent: LinearLayout, labelRes: Int, active: Boolean, onClick: () -> Unit) {
            val chip = context.button(context.getString(labelRes), palette, active, onClick).apply {
                textSize = 12.5f
                minHeight = context.dp(36)
                setPadding(context.dp(8), 0, context.dp(8), 0)
                round(
                    fill = if (active) palette.selected else palette.paper,
                    radius = 10,
                    ripple = true,
                    strokeColor = if (active) palette.accent else palette.hairline,
                    strokeDp = 1f,
                )
            }
            parent.item(chip, 0, context.dp(36), 1f)
            (chip.layoutParams as LinearLayout.LayoutParams).setMargins(context.dp(3), 0, context.dp(3), 0)
        }
        for ((idx, by) in Sort.entries.withIndex()) {
            sortChip(if (idx < 2) sortGrid1 else sortGrid2, by.label, by == sort) {
                sort = by
                prefs.edit().putString("sort", by.name).apply()
                navigate(directory)
                renderNavigationDrawer()
            }
        }
        drawerBody.item(sortGrid1)
        drawerBody.item(sortGrid2)
        navRow(
            iconRes = R.drawable.ic_sort,
            title = context.getString(R.string.descending),
            selected = descending,
            toggleState = descending,
        ) {
            descending = !descending
            prefs.edit().putBoolean("descending", descending).apply()
            navigate(directory)
            renderNavigationDrawer()
        }

        drawerBody.item(View(context), FILL, context.dp(6))
        drawerBody.item(context.divider(palette), FILL, context.dp(1))
        sectionHeading(R.string.files_quick_actions)
        navRow(
            iconRes = R.drawable.ic_paste,
            title = context.getString(R.string.import_docs),
        ) {
            closeDrawer(drawerRoot)
            importing = directory
            requestImport()
        }
        navRow(
            iconRes = R.drawable.ic_settings,
            title = context.getString(R.string.storage),
        ) {
            closeDrawer(drawerRoot)
            openStorage()
        }
    }

    private fun places(style: FilesShortcutStyle = renderedShortcutStyle) {
        val resolved = if (style == FilesShortcutStyle.HIDDEN) FilesShortcutStyle.FULL else style
        renderedShortcutStyle = resolved
        shortcuts.removeAllViews()
        val wideCards = shortcutWidthBucket == 2
        val narrowCards = shortcutWidthBucket == 0
        val pad = context.dp(if (wideCards) 14 else 10)
        val compact = resolved == FilesShortcutStyle.COMPACT
        shortcuts.gravity = Gravity.CENTER_VERTICAL or if (wideCards) Gravity.START else Gravity.FILL_HORIZONTAL
        shortcuts.setPadding(pad, if (compact) context.dp(4) else context.dp(8), pad, if (compact) context.dp(4) else context.dp(6))
        fun place(icon: Int, name: Int, action: () -> Unit) {
            if (compact) {
                val pill = context.row().apply {
                    gravity = Gravity.CENTER
                    minimumHeight = context.dp(36)
                    setPadding(context.dp(10), 0, context.dp(10), 0)
                    round(palette.surface, 10, true, strokeColor = palette.hairline, strokeDp = 1f)
                    isFocusable = true
                    contentDescription = context.getString(name)
                    setOnClickListener { action() }
                    accessibilityDelegate = object : View.AccessibilityDelegate() {
                        override fun onInitializeAccessibilityNodeInfo(
                            host: View,
                            info: android.view.accessibility.AccessibilityNodeInfo,
                        ) {
                            super.onInitializeAccessibilityNodeInfo(host, info)
                            info.className = android.widget.Button::class.java.name
                        }
                    }
                    val glyph = ImageView(context).apply {
                        setImageResource(icon)
                        setColorFilter(palette.accent)
                    }
                    item(glyph, context.dp(17), context.dp(17))
                    val caption = context.label(context.getString(name), palette.ink, if (narrowCards) 12f else 13f).apply {
                        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                        setSingleLine()
                        ellipsize = TextUtils.TruncateAt.END
                        setPadding(context.dp(6), 0, 0, 0)
                    }
                    item(caption, WRAP, WRAP)
                }
                if (wideCards) shortcuts.item(pill, context.dp(168), context.dp(36))
                else shortcuts.item(pill, 0, context.dp(36), 1f)
                val space = context.dp(4)
                (pill.layoutParams as LinearLayout.LayoutParams).setMargins(space, 0, space, 0)
                return
            }
            val button = context.button(context.getString(name), palette, action = action)
            val mark = context.getDrawable(icon)?.mutate()
            mark?.setTint(palette.accent)
            mark?.setBounds(0, 0, context.dp(22), context.dp(22))
            button.setCompoundDrawables(null, mark, null, null)
            button.compoundDrawablePadding = context.dp(6)
            button.textSize = if (narrowCards) 12f else 13f
            button.minHeight = context.dp(44)
            button.setPadding(context.dp(4), context.dp(10), context.dp(4), context.dp(8))
            button.round(palette.surface, 12, true, strokeColor = palette.hairline, strokeDp = 1f)
            if (wideCards) shortcuts.item(button, context.dp(168), context.dp(68))
            else shortcuts.item(button, 0, context.dp(68), 1f)
            val space = context.dp(4)
            (button.layoutParams as LinearLayout.LayoutParams).setMargins(space, 0, space, 0)
        }
        place(R.drawable.ic_file_directory, R.string.workspaces, directories::list)
        place(R.drawable.ic_service, R.string.system) { navigate(store.prefix) }
        place(R.drawable.ic_paste, R.string.import_short) { importing = directory; requestImport() }
    }

    fun refreshVisibleDirectory() {
        if (viewer == null && !busy && selection.isEmpty() && load?.isActive != true) navigate(directory)
    }

    fun workspaceLabelsChanged() {
        adapter.notifyDataSetChanged()
        if (isDrawerVisible(drawerRoot)) renderNavigationDrawer()
    }

    private fun clearExitingViewer() {
        val leaving = exitingViewer ?: return
        exitingViewer = null
        leaving.animate().cancel()
        leaving.dispose()
        contentHost.removeView(leaving)
    }

    private fun disposeActiveViewer() {
        clearExitingViewer()
        viewer?.let {
            it.animate().cancel()
            it.dispose()
            contentHost.removeView(it)
        }
        viewer = null
    }

    fun showDirectory(directory: File) {
        beforeStop {
            hideNavigation()
            disposeActiveViewer()
            browser.visibility = VISIBLE
            onChromeChanged()
            navigate(directory.toPath())
        }
    }

    /** Reveal a directory or highlight a file inside its parent directory. */
    fun revealPath(target: File): Boolean {
        if (!ready) return false
        val verified = try {
            store.checked(target.toPath())
        } catch (_: Exception) {
            return false
        }
        val dir = if (Files.isDirectory(verified)) verified else verified.parent ?: return false
        pendingReveal = if (Files.isDirectory(verified)) null else verified
        showDirectory(dir.toFile())
        return true
    }

    /** Open a regular file in the built-in Viewer, or browse a directory in the Files panel. */
    fun openPath(target: File): Boolean {
        if (!ready) return false
        val verified = try {
            store.checked(target.toPath())
        } catch (_: Exception) {
            return false
        }
        if (Files.isDirectory(verified)) {
            showDirectory(verified.toFile())
            return true
        }
        if (!Files.isRegularFile(verified)) return false
        beforeStop {
            hideNavigation()
            disposeActiveViewer()
            browser.visibility = VISIBLE
            val parent = verified.parent
            if (parent != null) directory = parent
            open(verified)
        }
        return true
    }

    /** Share/open a regular file via Android's system app chooser using FileProvider. */
    fun openExternalPath(target: File): Boolean {
        val verified = try {
            store.checked(target.toPath())
        } catch (_: Exception) {
            return false
        }
        if (!Files.isRegularFile(verified)) return false
        external(verified, share = false)
        return true
    }

    fun theme(value: Palette) {
        palette = value
        setBackgroundColor(value.paper)
        contentHost.setBackgroundColor(value.paper)
        bar.setBackgroundColor(if (selection.isNotEmpty()) value.selected else value.paper)
        barDivider.setBackgroundColor(value.hairline)
        searchContainer.setBackgroundColor(value.paper)
        searchDivider.setBackgroundColor(value.hairline)
        searchBox.round(value.surface, 10, strokeColor = value.hairline, strokeDp = 1f)
        searchIcon.setColorFilter(value.minor)
        search.setTextColor(value.ink)
        search.setHintTextColor(value.minor)
        searchClear.imageTintList = android.content.res.ColorStateList.valueOf(value.minor)
        hint.setTextColor(if (emptyBadge.visibility == VISIBLE) value.ink else value.minor)
        emptySubHint.setTextColor(value.minor)
        if (emptyBadge.visibility == VISIBLE) {
            emptyBadge.round(value.warningBg, 12)
            emptyIcon.setColorFilter(value.warning)
            emptyPrimary.setTextColor(value.onAccent)
            emptyPrimary.round(value.accent, 10, ripple = true)
            emptySecondary.setTextColor(value.ink)
            emptySecondary.round(value.paper, 10, ripple = true, strokeColor = value.hairline, strokeDp = 1f)
        } else if (emptyActions.visibility == VISIBLE) {
            emptyPrimary.setTextColor(value.accent)
            emptyPrimary.round(value.selected, 10, ripple = true)
        }
        places()
        adapter.notifyDataSetChanged()
        toolbar()
        if (isDrawerVisible(drawerRoot)) renderNavigationDrawer()
        viewer?.theme(value)
    }

    private fun navigate(target: Path) {
        if (!ready) return
        load?.cancel()
        if (list.childCount > 0) positions[directory] = list.firstVisiblePosition to list.getChildAt(0).top
        load = activity.lifecycleScope.launch {
            showEmptyText(context.getString(R.string.loading))
            try {
                val (path, items) = withContext(Dispatchers.IO) {
                    val actual = store.checked(target)
                    actual to store.list(actual, hidden, sort, descending)
                }
                if (path != directory) closeSearch()
                directory = path
                selection.clear()
                all = items
                list.visibility = VISIBLE
                filter()
                toolbar()
                val reveal = pendingReveal
                pendingReveal = null
                val revealIndex = if (reveal != null) visible.indexOfFirst { it.path == reveal } else -1
                if (revealIndex >= 0) {
                    list.setSelectionFromTop(revealIndex, context.dp(48))
                } else {
                    val position = positions[path] ?: (0 to 0)
                    list.setSelectionFromTop(position.first, position.second)
                }
            } catch (cancel: CancellationException) { throw cancel }
            catch (failure: Exception) {
                all = emptyList()
                visible = emptyList()
                adapter.notifyDataSetChanged()
                showReadError()
                report(failure)
            }
        }
    }

    private fun filter() {
        fun normalized(value: String) = Normalizer.normalize(value, Normalizer.Form.NFKC).lowercase()
        val query = normalized(search.text.toString().trim())
        visible = if (query.isEmpty()) all else all.filter { normalized(it.name).contains(query) }
        if (visible.isEmpty()) {
            if (query.isEmpty()) showEmptyText(context.getString(R.string.empty)) else showSearchNoMatches()
        } else {
            emptyState.visibility = GONE
        }
        adapter.notifyDataSetChanged()
    }

    private fun open(path: Path) {
        hideNavigation()
        clearExitingViewer()
        lateinit var view: Viewer
        view = Viewer(activity, store, path, palette, all.map { it.path }, ::menuFor) {
            if (viewer === view) {
                viewer = null
                browser.visibility = VISIBLE
                onChromeChanged()
                navigate(directory)
                if (view.isAttachedToWindow && ValueAnimator.areAnimatorsEnabled()) {
                    clearExitingViewer()
                    exitingViewer = view
                    view.animate().cancel()
                    view.animate()
                        .alpha(0f)
                        .translationX(context.dp(30).toFloat())
                        .setDuration(180L)
                        .setInterpolator(emphasizedAccelerate)
                        .withEndAction {
                            if (exitingViewer === view) clearExitingViewer()
                        }
                        .start()
                } else {
                    view.dispose()
                    contentHost.removeView(view)
                }
            }
        }
        viewer = view
        contentHost.addView(view, FrameLayout.LayoutParams(FILL, FILL))
        if (isAttachedToWindow && ValueAnimator.areAnimatorsEnabled()) {
            view.alpha = 0f
            view.translationX = context.dp(30).toFloat()
            view.animate()
                .alpha(1f)
                .translationX(0f)
                .setDuration(250L)
                .setInterpolator(emphasizedDecelerate)
                .withEndAction {
                    if (viewer === view) browser.visibility = INVISIBLE
                }
                .start()
        } else {
            browser.visibility = INVISIBLE
        }
        onChromeChanged()
        view.load()
    }

    private fun report(failure: Exception) {
        context.notice(context.getString(R.string.error_io, failure.message ?: failure.javaClass.simpleName))
    }

    private fun perform(refresh: Boolean = false, block: suspend () -> Unit) {
        if (busy) return
        busy = true
        activity.lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) { block() }
            } catch (cancel: CancellationException) { throw cancel }
            catch (failure: Exception) { report(failure) }
            finally {
                busy = false
                if (refresh) navigate(directory)
            }
        }
    }

    private fun toggle(path: Path) {
        if (!selection.add(path)) selection.remove(path)
        toolbar()
        requestLayout()
        adapter.notifyDataSetChanged()
    }

    private fun clear() {
        selection.clear()
        clipboard = emptyList()
        toolbar()
        requestLayout()
        adapter.notifyDataSetChanged()
    }

    private fun toolbar() {
        bar.removeAllViews()
        bar.setBackgroundColor(if (selection.isNotEmpty()) palette.selected else palette.paper)
        if (!ready) return
        if (selection.isNotEmpty() || clipboard.isNotEmpty()) {
            bar.item(context.icon(R.drawable.ic_close, R.string.cancel, palette) { clear() }, WRAP)
            if (selection.isNotEmpty()) {
                bar.item(context.label(context.getString(R.string.selected_count, selection.size), palette.ink, 15f).apply {
                    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                    setPadding(context.dp(4), 0, 0, 0)
                }, 0, FILL, 1f)
                val allSelected = visible.isNotEmpty() && visible.all { it.path in selection }
                bar.item(context.button(context.getString(R.string.select_all), palette, allSelected) {
                    if (allSelected) {
                        clear()
                    } else {
                        selection.addAll(visible.map { it.path })
                        toolbar()
                        adapter.notifyDataSetChanged()
                    }
                }.apply {
                    textSize = 13f
                    minHeight = context.dp(36)
                    setPadding(context.dp(10), 0, context.dp(10), 0)
                    round(if (allSelected) palette.paper else Color.TRANSPARENT, 8, ripple = true)
                }, WRAP, context.dp(36))
                bar.item(context.icon(R.drawable.ic_copy, R.string.copy, palette) { collect(false) }, WRAP)
                bar.item(context.icon(R.drawable.ic_delete, R.string.remove, palette) { remove(selection.toList()) }, WRAP)
                return
            }
        }
        val canGoUp = directory !in store.roots && directory.parent != null
        if (canGoUp && clipboard.isEmpty()) {
            bar.item(context.icon(R.drawable.ic_back, R.string.parent_directory, palette) {
                hideIme()
                navigate(directory.parent)
            }.apply {
                imageTintList = android.content.res.ColorStateList.valueOf(palette.ink)
                minimumWidth = context.dp(44)
                minimumHeight = context.dp(44)
            }, WRAP)
        }
        val crumbs = context.row()
        val scroll = HorizontalScrollView(context).apply { addView(crumbs); isHorizontalScrollBarEnabled = false }
        bar.item(scroll, 0, FILL, 1f)
        val base = store.roots.first { directory.startsWith(it) }
        val trail = generateSequence(directory) { it.parent }.takeWhile { it.startsWith(base) }.toList().asReversed()
        for ((i, part) in trail.withIndex()) {
            if (i > 0) crumbs.item(context.label("›", palette.minor, 15f).apply {
                setPadding(context.dp(2), 0, context.dp(2), 0)
            }, WRAP)
            val name = when (part) {
                store.home -> context.getString(R.string.home)
                store.prefix -> context.getString(R.string.system)
                else -> part.fileName.toString()
            }
            val current = part == directory
            crumbs.item(context.button(name, palette, current) {
                if (current) locations(scroll) else navigate(part)
            }.apply {
                textSize = 13.5f
                minHeight = context.dp(38)
                setPadding(context.dp(12), 0, context.dp(12), 0)
                if (!current) setTextColor(palette.minor)
                round(if (current) palette.selected else Color.TRANSPARENT, 10, ripple = true)
            }, WRAP, context.dp(38))
        }
        scroll.post { scroll.fullScroll(HorizontalScrollView.FOCUS_RIGHT) }
        if (clipboard.isNotEmpty()) {
            bar.item(context.button(context.getString(R.string.paste_files, clipboard.size), palette, true) {
                val items = clipboard
                val target = directory
                val move = moving
                perform(true) {
                    store.transfer(items, target, move)
                    withContext(Dispatchers.Main) { clear() }
                }
            }.apply {
                minHeight = context.dp(36)
                round(palette.accent, 10, ripple = true)
                setTextColor(palette.onAccent)
            }, WRAP, context.dp(36))
        } else {
            bar.item(context.icon(R.drawable.ic_search, R.string.search, palette) { toggleSearch() }.apply {
                imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
            }, WRAP)
            bar.item(context.icon(R.drawable.ic_add, R.string.create_file, palette) { anchor ->
                context.popup(anchor, palette) {
                    option(context.getString(R.string.create_file)) { create(false) }
                    option(context.getString(R.string.create_dir)) { create(true) }
                    option(context.getString(R.string.import_docs)) { importing = directory; requestImport() }
                }
            }.apply {
                imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
            }, WRAP)
        }
    }

    private fun locations(anchor: View) = context.popup(anchor, palette) {
        option(context.getString(R.string.home)) { navigate(store.home) }
        directories.current?.let { current -> option(context.getString(R.string.current_workspace)) { navigate(current.toPath()) } }
        option(context.getString(R.string.workspaces), action = directories::list)
        option(context.getString(R.string.system)) { navigate(store.prefix) }
        directories.menu(this, directory.toFile())
        option(context.getString(R.string.copy_path)) { copyPath(directory) }
        option(context.getString(R.string.show_hidden), hidden) {
            hidden = !hidden
            prefs.edit().putBoolean("hidden", hidden).apply()
            navigate(directory)
        }
        option(context.getString(R.string.sort)) {
            context.popup(anchor, palette) {
                for (by in Sort.entries) option(context.getString(by.label), by == sort) {
                    sort = by
                    prefs.edit().putString("sort", by.name).apply()
                    navigate(directory)
                }
                option(context.getString(R.string.descending), descending) {
                    descending = !descending
                    prefs.edit().putBoolean("descending", descending).apply()
                    navigate(directory)
                }
            }
        }
        option(context.getString(R.string.refresh)) { navigate(directory) }
    }

    private fun collect(move: Boolean, items: List<Path> = selection.toList()) {
        clipboard = items
        moving = move
        selection.clear()
        adapter.notifyDataSetChanged()
        toolbar()
        onChromeChanged()
    }

    private fun copyPath(path: Path) {
        context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(null, store.paths.guestPath(path.toFile())))
        context.notice(context.getString(R.string.copied))
    }

    private fun menuFor(anchor: View, items: List<Path>) = context.popup(anchor, palette) {
        val item = items.singleOrNull()
        val viewing = viewer != null
        if (item != null) {
            if (Files.isDirectory(item)) directories.menu(this, item.toFile())
            option(context.getString(R.string.copy_path)) { copyPath(item) }
            if (!Files.isDirectory(item) && !Files.isSymbolicLink(item)) {
                option(context.getString(R.string.export_doc)) { exporting = item; requestExport(item.fileName.toString()) }
                option(context.getString(R.string.open_with)) { external(item, false) }
                option(context.getString(R.string.share)) { external(item, true) }
            }
            if (viewing) return@popup
            option(context.getString(R.string.rename)) {
                nameDialog(R.string.rename, item.fileName.toString()) { name ->
                    if (name == item.fileName.toString()) return@nameDialog
                    perform(true) {
                        store.checkSource(item)
                        Files.move(item, store.child(item.parent, name))
                    }
                }
            }
            if (!Files.isSymbolicLink(item)) option(context.getString(R.string.permissions_file)) {
                perform {
                    val mode = store.permissions(item)
                    withContext(Dispatchers.Main) {
                        nameDialog(R.string.permissions_file, mode) { new -> perform(true) { store.chmod(item, new) } }
                    }
                }
            }
            if (isArchive(item)) option(context.getString(R.string.extract)) {
                nameDialog(R.string.extract, item.fileName.toString().substringBeforeLast('.')) { name ->
                    perform(true) { store.archive(item.parent, "unpack", name, listOf(item.fileName.toString())) }
                }
            }
        }
        option(context.getString(R.string.copy)) { collect(false, items) }
        option(context.getString(R.string.move)) { collect(true, items) }
        option(context.getString(R.string.archive)) {
            nameDialog(R.string.archive, items.first().fileName.toString() + ".zip") { name ->
                perform(true) { store.archive(items.first().parent, "pack", name, items.map { it.fileName.toString() }) }
            }
        }
        option(context.getString(R.string.remove)) { remove(items) }
    }

    private fun external(path: Path, share: Boolean) = perform {
        val uri = store.share(path)
        val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(path.toFile().extension.lowercase()) ?: "application/octet-stream"
        val intent = if (share) Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri)
            else Intent(Intent.ACTION_VIEW).setDataAndType(uri, type)
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        withContext(Dispatchers.Main) {
            try {
                activity.startActivity(Intent.createChooser(intent, null))
            } catch (missing: android.content.ActivityNotFoundException) {
                context.notice(context.getString(R.string.external_error))
            }
        }
    }

    private fun create(folder: Boolean) {
        val parent = directory
        nameDialog(if (folder) R.string.create_dir else R.string.create_file, "") { name ->
            perform(true) {
                val target = store.child(parent, name)
                if (folder) Files.createDirectory(target) else Files.createFile(target)
            }
        }
    }

    private fun nameDialog(title: Int, initial: String, action: (String) -> Unit) {
        val input = EditText(palette.themed(context)).apply {
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            setText(initial)
            selectAll()
            if (title == R.string.permissions_file) setHint(R.string.permission_hint)
        }
        val dialog = palette.dialog(context).setTitle(title).setView(context.form(input))
            .setNegativeButton(android.R.string.cancel, null).setPositiveButton(android.R.string.ok) { _, _ ->
                action(input.text.toString())
            }.create()
        input.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                dialog.dismiss()
                action(input.text.toString())
                true
            } else false
        }
        dialog.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        dialog.show()
        input.requestFocus()
    }

    private fun remove(items: List<Path>) {
        fun commit() = perform(true) { store.delete(items) }
        palette.dialog(context).setMessage(context.resources.getQuantityString(R.plurals.delete_prompt, items.size, items.size))
            .setNegativeButton(android.R.string.cancel, null).setPositiveButton(R.string.remove) { _, _ ->
                val warning = when {
                    items.any { it.startsWith(store.prefix) } -> R.string.system_prompt
                    items.any { it.startsWith(store.appData) } -> R.string.app_data_prompt
                    else -> null
                }
                if (warning != null) {
                    palette.dialog(context).setMessage(warning).setNegativeButton(android.R.string.cancel, null)
                        .setPositiveButton(R.string.remove) { _, _ -> commit() }.show()
                } else commit()
            }.show()
    }

    fun importDocuments(uris: List<Uri>) {
        val target = importing ?: return
        importing = null
        if (uris.isNotEmpty()) perform(true) { store.importDocuments(target, uris) }
    }

    fun export(uri: Uri?) {
        val path = exporting ?: return
        exporting = null
        if (uri != null) perform { store.export(path, uri) }
    }

    private fun closeSearch() {
        val wasOpen = searchOpen || searchContainer.visibility == VISIBLE
        searchOpen = false
        search.text.clear()
        hideIme()
        searchContainer.animate().cancel()
        if (wasOpen && isAttachedToWindow && ValueAnimator.areAnimatorsEnabled()) {
            searchContainer.animate()
                .alpha(0f)
                .translationY(-context.dp(6).toFloat())
                .setDuration(140L)
                .setInterpolator(emphasizedAccelerate)
                .withEndAction {
                    if (!searchOpen) {
                        searchContainer.visibility = GONE
                        searchDivider.visibility = GONE
                        searchContainer.alpha = 1f
                        searchContainer.translationY = 0f
                        requestLayout()
                    }
                }
                .start()
        } else {
            searchContainer.visibility = GONE
            searchDivider.visibility = GONE
            searchContainer.alpha = 1f
            searchContainer.translationY = 0f
            requestLayout()
        }
    }

    private fun toggleSearch() {
        if (searchOpen) closeSearch() else {
            searchOpen = true
            searchContainer.animate().cancel()
            searchContainer.visibility = VISIBLE
            searchDivider.visibility = VISIBLE
            if (isAttachedToWindow && ValueAnimator.areAnimatorsEnabled()) {
                searchContainer.alpha = 0f
                searchContainer.translationY = -context.dp(8).toFloat()
                searchContainer.animate()
                    .alpha(1f)
                    .translationY(0f)
                    .setDuration(180L)
                    .setInterpolator(emphasizedDecelerate)
                    .start()
            } else {
                searchContainer.alpha = 1f
                searchContainer.translationY = 0f
            }
            requestLayout()
            search.requestFocus()
            search.post {
                context.getSystemService(InputMethodManager::class.java)?.showSoftInput(search, InputMethodManager.SHOW_IMPLICIT)
            }
        }
    }

    fun shortcut(event: KeyEvent): Boolean {
        viewer?.let { return it.shortcut(event) }
        return when {
            event.isCtrlPressed && event.keyCode == KeyEvent.KEYCODE_F -> { toggleSearch(); true }
            event.keyCode == KeyEvent.KEYCODE_ESCAPE -> back()
            event.keyCode == KeyEvent.KEYCODE_DEL && selection.isNotEmpty() -> { remove(selection.toList()); true }
            else -> false
        }
    }

    fun back(): Boolean {
        when {
            hideNavigation() -> Unit
            viewer != null -> viewer?.back()
            selection.isNotEmpty() || clipboard.isNotEmpty() -> clear()
            searchOpen || searchContainer.visibility == VISIBLE -> closeSearch()
            directory !in store.roots -> navigate(directory.parent)
            else -> return false
        }
        return true
    }

    fun pause() = viewer?.pause()
    fun beforeStop(stop: () -> Unit) {
        if (busy) return context.notice(context.getString(R.string.storage_busy))
        val current = viewer
        if (current == null) stop() else current.confirmStop(stop)
    }

    fun closePanel(disable: () -> Unit) {
        beforeStop {
            hideNavigation()
            disposeActiveViewer()
            browser.visibility = VISIBLE
            onChromeChanged()
            clear()
            disable()
        }
    }
    fun dispose() { load?.cancel(); disposeActiveViewer() }

    private fun iconTintFor(item: FileItem): Pair<Int, Int> {
        if (item.directory) return palette.selected to palette.accent
        val iconRes = iconFor(item)
        val fg = when (iconRes) {
            R.drawable.ic_file_code -> if (palette.dark) Color.parseColor("#93C5FD") else Color.parseColor("#2563EB")
            R.drawable.ic_file_image, R.drawable.ic_file_video -> if (palette.dark) Color.parseColor("#5EEAD4") else Color.parseColor("#0F766E")
            R.drawable.ic_file_audio -> if (palette.dark) Color.parseColor("#FCD34D") else Color.parseColor("#B45309")
            R.drawable.ic_file_pdf -> if (palette.dark) Color.parseColor("#FCA5A5") else Color.parseColor("#DC2626")
            R.drawable.ic_file_archive -> if (palette.dark) Color.parseColor("#D8B4FE") else Color.parseColor("#7E22CE")
            else -> palette.minor
        }
        val bg = if (fg == palette.minor) palette.surface
            else ColorUtils.blendARGB(palette.paper, fg, if (palette.dark) 0.18f else 0.10f)
        return bg to fg
    }

    private inner class FileRows : BaseAdapter() {
        private val date = DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT)
        override fun getCount() = visible.size
        override fun getItem(position: Int) = visible[position]
        override fun getItemId(position: Int) = position.toLong()
        override fun getView(position: Int, reuse: View?, parent: ViewGroup): View {
            val row = reuse as? Row ?: Row()
            val item = getItem(position)
            row.applyDensity(chrome.rowMinHeightDp)
            row.name.text = item.name
            row.name.setTextColor(palette.ink)
            val selected = item.directory && item.path.toFile() == directories.current
            val isWorkspace = item.directory && directories.registered(item.path.toFile())
            val modified = date.format(Date(item.modified))
            row.meta.text = if (item.directory) modified
                else context.getString(R.string.terminal_status, Formatter.formatShortFileSize(context, item.size), modified)
            row.meta.setTextColor(palette.minor)
            if (selected || isWorkspace) {
                row.badge.visibility = VISIBLE
                row.badge.text = context.getString(if (selected) R.string.current_workspace else R.string.workspace)
                row.badge.setTextColor(if (selected) palette.accent else palette.minor)
                row.badge.round(if (selected) palette.selected else palette.surface, 6)
            } else {
                row.badge.visibility = GONE
            }
            val (badgeBg, iconFg) = iconTintFor(item)
            row.iconBox.round(badgeBg, 10)
            row.image.setImageResource(iconFor(item))
            row.image.setColorFilter(iconFg)
            row.isActivated = item.path in selection
            row.round(if (row.isActivated) palette.selected else Color.TRANSPARENT, 0, ripple = true)
            row.more.imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
            row.more.setOnClickListener { menuFor(it, listOf(item.path)) }
            return row
        }
    }

    private inner class Row : LinearLayout(activity) {
        val name = context.label("", palette.ink, 14.5f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        val meta = context.label("", palette.minor, 12f)
        val badge = context.label("", palette.accent, 11f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setPadding(context.dp(6), context.dp(2), context.dp(6), context.dp(2))
            visibility = GONE
        }
        val iconBox = FrameLayout(context)
        val image = ImageView(context)
        val more = context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) {}
        private val textColumn = context.column()
        private val titleRow = context.row()
        private var currentMinHeightDp = 60
        init {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = context.dp(60)
            setPadding(context.dp(14), 0, context.dp(4), 0)
            iconBox.addView(image, FrameLayout.LayoutParams(context.dp(20), context.dp(20), Gravity.CENTER))
            item(iconBox, context.dp(38), context.dp(38))
            textColumn.apply {
                setPadding(context.dp(12), context.dp(6), context.dp(4), context.dp(6))
                name.setSingleLine()
                name.ellipsize = TextUtils.TruncateAt.MIDDLE
                titleRow.item(name, 0, WRAP, 1f)
                titleRow.item(badge, WRAP)
                (badge.layoutParams as LayoutParams).marginStart = context.dp(6)
                item(titleRow)
                meta.setPadding(0, context.dp(3), 0, 0)
                meta.setSingleLine()
                meta.ellipsize = TextUtils.TruncateAt.END
                item(meta)
            }
            item(textColumn, 0, WRAP, 1f)
            more.isFocusable = false
            item(more, WRAP)
        }
        fun applyDensity(minHeightDp: Int) {
            if (currentMinHeightDp == minHeightDp) return
            currentMinHeightDp = minHeightDp
            minimumHeight = context.dp(minHeightDp)
            val vertical = context.dp(if (minHeightDp < 56) 4 else 6)
            textColumn.setPadding(context.dp(12), vertical, context.dp(4), vertical)
            meta.setPadding(0, context.dp(if (minHeightDp < 56) 2 else 3), 0, 0)
        }
    }
}
