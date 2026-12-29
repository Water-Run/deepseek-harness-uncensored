/*
 * Based on the directory trail, multi-selection and paste flow of Material Files,
 * copyright 2018 Hai Zhang. GPL-3.0-or-later.
 */
package com.dshuai

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.text.TextUtils
import android.text.format.Formatter
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.MimeTypeMap
import android.widget.BaseAdapter
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import androidx.core.widget.doAfterTextChanged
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
) : FrameLayout(activity) {
    private val store = FileStore(context, paths)
    private val prefs = context.getSharedPreferences("files", android.content.Context.MODE_PRIVATE)
    private val browser = context.column()
    private val bar = context.row()
    private val shortcuts = context.row()
    private val search = EditText(context)
    private val list = ListView(context)
    private val hint = context.label("", palette.minor).apply { gravity = Gravity.CENTER }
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
    private var hidden = prefs.getBoolean("hidden", false)
    private var descending = prefs.getBoolean("descending", false)
    private var sort = Sort.entries.firstOrNull { it.name == prefs.getString("sort", "") } ?: Sort.NAME
    private var viewer: Viewer? = null
    val editing get() = viewer?.editing == true
    val blocksSwipe get() = isShown && viewer != null
    private val adapter = FileRows()

    init {
        addView(browser)
        bar.setPadding(context.dp(8), 0, context.dp(4), 0)
        browser.item(bar, FILL, context.dp(48))
        browser.item(shortcuts, FILL, context.dp(88))
        search.setHint(R.string.find_in)
        search.isSingleLine = true
        search.visibility = GONE
        search.doAfterTextChanged { filter() }
        browser.item(search, FILL, context.dp(48))
        list.adapter = adapter
        list.divider = null
        list.setOnItemClickListener { _, _, index, _ ->
            val item = visible[index]
            if (selection.isNotEmpty()) toggle(item.path)
            else perform {
                val path = store.checked(item.path)
                val isDir = Files.isDirectory(path)
                if (!isDir && !Files.isRegularFile(path)) throw java.io.IOException(context.getString(R.string.invalid_file))
                withContext(Dispatchers.Main) {
                    if (isDir) navigate(path) else open(path)
                }
            }
        }
        list.setOnItemLongClickListener { _, _, index, _ -> toggle(visible[index].path); true }
        browser.item(FrameLayout(context).apply { addView(list); addView(hint) }, FILL, 0, 1f)
        hint.setText(R.string.unavailable)
    }

    fun setReady(value: Boolean) {
        if (!value && !directory.startsWith(store.home)) resetLocation()
        ready = value
        if (ready) navigate(directory) else {
            load?.cancel()
            hint.setText(R.string.unavailable)
            hint.visibility = VISIBLE
            list.visibility = INVISIBLE
        }
        toolbar()
    }

    fun waiting(message: String) {
        if (!ready) hint.text = message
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
        val inset = context.dp(4)
        bar.setPadding(inset, 0, inset, 0)
        bar.layoutParams.height = context.dp(chrome.toolbarHeightDp)
        shortcuts.layoutParams.height = context.dp(chrome.shortcutBarHeightDp)
        search.layoutParams.height = context.dp(48)
        search.textSize = 16f
        hint.textSize = 14f
        list.adapter = adapter
        list.setSelection(index)
        theme(palette)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val heightDp = (MeasureSpec.getSize(heightMeasureSpec) / resources.displayMetrics.density).roundToInt()
        val spec = filesChromeSpec(
            ready = ready,
            atHome = directory == store.home,
            hasSelection = selection.isNotEmpty(),
            searching = search.visibility == VISIBLE,
            heightDp = heightDp,
        )
        val rowHeightChanged = spec.rowMinHeightDp != chrome.rowMinHeightDp
        chrome = spec
        bar.layoutParams.height = context.dp(spec.toolbarHeightDp)
        if (spec.shortcutStyle == FilesShortcutStyle.HIDDEN) {
            shortcuts.visibility = GONE
        } else {
            shortcuts.visibility = VISIBLE
            shortcuts.layoutParams.height = context.dp(spec.shortcutBarHeightDp)
            if (renderedShortcutStyle != spec.shortcutStyle || shortcuts.childCount == 0) {
                places(spec.shortcutStyle)
            }
        }
        if (rowHeightChanged) list.post { adapter.notifyDataSetChanged() }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    private fun places(style: FilesShortcutStyle = renderedShortcutStyle) {
        val resolved = if (style == FilesShortcutStyle.HIDDEN) FilesShortcutStyle.FULL else style
        renderedShortcutStyle = resolved
        shortcuts.removeAllViews()
        val pad = context.dp(8)
        val compact = resolved == FilesShortcutStyle.COMPACT
        shortcuts.setPadding(pad, if (compact) context.dp(4) else 0, pad, if (compact) context.dp(4) else 0)
        fun place(icon: Int, name: Int, action: () -> Unit) {
            if (compact) {
                val pill = context.row().apply {
                    gravity = Gravity.CENTER
                    minimumHeight = context.dp(36)
                    setPadding(context.dp(10), 0, context.dp(10), 0)
                    round(palette.surface, 10, true)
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
                    val caption = context.label(context.getString(name), palette.ink, 13f).apply {
                        typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                        setSingleLine()
                        ellipsize = TextUtils.TruncateAt.END
                        setPadding(context.dp(6), 0, 0, 0)
                    }
                    item(caption, WRAP, WRAP)
                }
                shortcuts.item(pill, 0, context.dp(36), 1f)
                val space = context.dp(4)
                (pill.layoutParams as LinearLayout.LayoutParams).setMargins(space, 0, space, 0)
                return
            }
            val button = context.button(context.getString(name), palette, action = action)
            val mark = context.getDrawable(icon)?.mutate()
            mark?.setTint(palette.accent)
            mark?.setBounds(0, 0, context.dp(23), context.dp(23))
            button.setCompoundDrawables(null, mark, null, null)
            button.compoundDrawablePadding = context.dp(7)
            button.textSize = 13f
            button.minHeight = context.dp(44)
            button.setPadding(context.dp(3), context.dp(10), context.dp(3), context.dp(8))
            button.round(palette.surface, 12, true)
            shortcuts.item(button, 0, context.dp(68), 1f)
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

    fun workspaceLabelsChanged() = adapter.notifyDataSetChanged()

    fun showDirectory(directory: File) {
        beforeStop {
            viewer?.let { it.dispose(); removeView(it) }
            viewer = null
            browser.visibility = VISIBLE
            navigate(directory.toPath())
        }
    }

    fun theme(value: Palette) {
        palette = value
        setBackgroundColor(value.paper)
        bar.setBackgroundColor(value.surface)
        places()
        search.setTextColor(value.ink)
        search.setHintTextColor(value.minor)
        hint.setTextColor(value.minor)
        adapter.notifyDataSetChanged()
        toolbar()
        viewer?.theme(value)
    }

    private fun navigate(target: Path) {
        if (!ready) return
        load?.cancel()
        if (list.childCount > 0) positions[directory] = list.firstVisiblePosition to list.getChildAt(0).top
        load = activity.lifecycleScope.launch {
            hint.setText(R.string.loading)
            hint.visibility = VISIBLE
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
                val position = positions[path] ?: (0 to 0)
                list.setSelectionFromTop(position.first, position.second)
            } catch (cancel: CancellationException) { throw cancel }
            catch (failure: Exception) {
                hint.visibility = if (all.isEmpty()) VISIBLE else GONE
                hint.setText(R.string.file_read_error)
                report(failure)
            }
        }
    }

    private fun filter() {
        fun normalized(value: String) = Normalizer.normalize(value, Normalizer.Form.NFKC).lowercase()
        val query = normalized(search.text.toString().trim())
        visible = if (query.isEmpty()) all else all.filter { normalized(it.name).contains(query) }
        hint.visibility = if (visible.isEmpty()) VISIBLE else GONE
        hint.setText(if (query.isEmpty()) R.string.empty else R.string.not_found)
        adapter.notifyDataSetChanged()
    }

    private fun open(path: Path) {
        val view = Viewer(activity, store, path, palette, all.map { it.path }, ::menuFor) {
            viewer?.let { it.dispose(); removeView(it) }
            viewer = null
            browser.visibility = VISIBLE
            navigate(directory)
        }
        viewer = view
        browser.visibility = INVISIBLE
        addView(view)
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
        if (!ready) return
        if (selection.isNotEmpty() || clipboard.isNotEmpty()) {
            bar.item(context.icon(R.drawable.ic_close, R.string.cancel, palette) { clear() }, WRAP)
            if (selection.isNotEmpty()) {
                bar.item(context.label(context.getString(R.string.selected_count, selection.size), palette.ink), 0, FILL, 1f)
                bar.item(context.icon(R.drawable.ic_copy, R.string.copy, palette) { collect(false) }, WRAP)
                bar.item(context.icon(R.drawable.ic_delete, R.string.remove, palette) { remove(selection.toList()) }, WRAP)
                bar.item(context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) { menuFor(it, selection.toList()) }, WRAP)
                return
            }
        }
        val crumbs = context.row()
        val scroll = HorizontalScrollView(context).apply { addView(crumbs); isHorizontalScrollBarEnabled = false }
        bar.item(scroll, 0, FILL, 1f)
        val base = store.roots.first { directory.startsWith(it) }
        val trail = generateSequence(directory) { it.parent }.takeWhile { it.startsWith(base) }.toList().asReversed()
        for ((i, part) in trail.withIndex()) {
            if (i > 0) crumbs.item(context.label("›", palette.minor), WRAP)
            val name = when (part) {
                store.home -> context.getString(R.string.home)
                store.prefix -> context.getString(R.string.system)
                else -> part.fileName.toString()
            }
            crumbs.item(context.button(name, palette, part == directory) {
                if (part == directory) locations(scroll) else navigate(part)
            }, WRAP)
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
            }, WRAP)
        } else {
            bar.item(context.icon(R.drawable.ic_search, R.string.search, palette) { toggleSearch() }, WRAP)
            bar.item(context.icon(R.drawable.ic_add, R.string.create_file, palette) { anchor ->
                context.popup(anchor, palette) {
                    option(context.getString(R.string.create_file)) { create(false) }
                    option(context.getString(R.string.create_dir)) { create(true) }
                    option(context.getString(R.string.import_docs)) { importing = directory; requestImport() }
                }
            }, WRAP)
        }
        bar.item(context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) { locations(it) }, WRAP)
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
            setText(initial)
            selectAll()
            if (title == R.string.permissions_file) setHint(R.string.permission_hint)
        }
        palette.dialog(context).setTitle(title).setView(context.form(input))
            .setNegativeButton(android.R.string.cancel, null).setPositiveButton(android.R.string.ok) { _, _ ->
                action(input.text.toString())
            }.show()
    }

    private fun remove(items: List<Path>) {
        fun commit() = perform(true) { store.delete(items) }
        palette.dialog(context).setMessage(context.resources.getQuantityString(R.plurals.delete_prompt, items.size, items.size))
            .setNegativeButton(android.R.string.cancel, null).setPositiveButton(R.string.remove) { _, _ ->
                if (items.any { it.startsWith(store.prefix) }) {
                    palette.dialog(context).setMessage(R.string.system_prompt).setNegativeButton(android.R.string.cancel, null)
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
        search.visibility = GONE
        search.text.clear()
    }

    private fun toggleSearch() {
        if (search.visibility == VISIBLE) closeSearch() else {
            search.visibility = VISIBLE
            search.requestFocus()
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
            viewer != null -> viewer?.back()
            selection.isNotEmpty() || clipboard.isNotEmpty() -> clear()
            search.visibility == VISIBLE -> closeSearch()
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
            viewer?.let { it.dispose(); removeView(it) }
            viewer = null
            browser.visibility = VISIBLE
            clear()
            disable()
        }
    }
    fun dispose() { load?.cancel(); viewer?.dispose() }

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
            val prefix = when {
                selected -> context.getString(R.string.current_workspace)
                item.directory && directories.registered(item.path.toFile()) -> context.getString(R.string.workspace)
                item.directory -> ""
                else -> Formatter.formatShortFileSize(context, item.size)
            }
            val modified = date.format(Date(item.modified))
            row.meta.text = if (prefix.isEmpty()) modified else context.getString(R.string.terminal_status, prefix, modified)
            row.meta.setTextColor(if (selected) palette.accent else palette.minor)
            row.image.setImageResource(iconFor(item))
            row.image.setColorFilter(if (item.directory) palette.accent else palette.minor)
            row.isActivated = item.path in selection
            row.setBackgroundColor(if (row.isActivated) palette.selected else palette.paper)
            row.more.setColorFilter(palette.minor)
            row.more.setOnClickListener { menuFor(it, listOf(item.path)) }
            return row
        }
    }

    private inner class Row : LinearLayout(activity) {
        val name = context.label("", palette.ink, 15f)
        val meta = context.label("", palette.minor, 12f)
        val image = ImageView(context)
        val more = context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) {}
        private val textColumn = context.column()
        private var currentMinHeightDp = 60
        init {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = context.dp(60)
            setPadding(context.dp(14), 0, context.dp(4), 0)
            item(image, context.dp(24), context.dp(24))
            textColumn.apply {
                setPadding(context.dp(14), context.dp(6), 0, context.dp(6))
                name.setSingleLine()
                name.ellipsize = TextUtils.TruncateAt.MIDDLE
                item(name)
                meta.setPadding(0, context.dp(4), 0, 0)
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
            textColumn.setPadding(context.dp(14), vertical, 0, vertical)
            meta.setPadding(0, context.dp(if (minHeightDp < 56) 2 else 4), 0, 0)
        }
    }
}
