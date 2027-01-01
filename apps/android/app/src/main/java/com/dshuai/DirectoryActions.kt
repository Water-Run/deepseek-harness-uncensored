package com.dshuai

import android.text.TextUtils
import android.view.View
import android.widget.PopupMenu
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path

/** An immutable entry from the local Host, captured again when requesting removal. */
internal data class LocalWorkspace(val id: String, val path: File, val title: String)

/** Older Hosts publish only the path. It identifies a workspace only when the match is unique. */
internal fun List<LocalWorkspace>.selectedWorkspaceId(path: File?, id: String): String? =
    singleOrNull { it.path == path && (id.isBlank() || it.id == id) }?.id

/** Show the identity in both the row and its confirmation when a name and a path are ambiguous. */
internal fun LocalWorkspace.labelAmong(entries: List<LocalWorkspace>): String =
    if (entries.any { it.id != id && it.path == path && it.title == title }) "$title · $id" else title

/** File rows, terminal windows and the development menu resolve directories through the same private roots. */
internal class DirectoryActions(
    private val activity: MainActivity,
    private val paths: RuntimePaths,
    private val development: Development,
    private val palette: () -> Palette,
    private val preferences: () -> PanelPreferences,
    private val showDevelopment: () -> Unit,
    private val showDirectory: (File) -> Unit,
    private val openFile: (File) -> Unit,
    private val revealFile: (File) -> Unit,
    private val start: (File) -> Unit,
) {
    private val store = FileStore(activity, paths)
    val current get() = development.workspace?.let { paths.localFile(it.path) }
    val entries get() = development.workspaces
    val activeId get() = development.workspaceId
    fun localDirectory(entry: LocalWorkspace): File? = paths.localFile(entry.path.path)
    val canBrowse get() = preferences().files
    val canStart get() = preferences().terminal
    fun registered(directory: File): Boolean = development.workspaces.any { it.path == directory }

    private fun inDirectory(target: File, perform: (File) -> Unit) {
        activity.lifecycleScope.launch {
            val directory = try {
                withContext(Dispatchers.IO) {
                    val path = store.checked(target.toPath())
                    if (!Files.isDirectory(path)) throw IOException()
                    path.toFile()
                }
            } catch (failure: IOException) {
                activity.notice(activity.getString(R.string.directory_missing))
                return@launch
            }
            perform(directory)
        }
    }

    fun openTerminal(target: File) = inDirectory(target) {
        if (canStart) start(it)
    }

    fun browse(target: File) = inDirectory(target) {
        if (canBrowse) showDirectory(it)
    }

    /** Open a file in the built-in viewer, or select it in its directory. */
    fun openFile(target: File, reveal: Boolean) {
        if (canBrowse) (if (reveal) revealFile else openFile)(target)
    }

    private fun existing(guest: String): Path? = try {
        paths.localFile(guest)?.let { store.checked(it.toPath()) }
    } catch (_: IOException) {
        null // The spelling names nothing, or something outside the app's own roots.
    } catch (_: java.nio.file.InvalidPathException) {
        null // The terminal printed bytes that cannot form a path.
    }

    /**
     * Find the first spelling printed in a terminal that names an existing file or directory.
     * @param directory The terminal's current directory, which relative spellings start from.
     * @param found Receives the verified path and whether it is a directory, or null when nothing matched.
     */
    fun locate(spellings: List<String>, directory: File, found: (File?, Boolean) -> Unit): Job =
        activity.lifecycleScope.launch {
            val guest = paths.guestPath(directory)
            val (target, isDirectory) = withContext(Dispatchers.IO) {
                val match = spellings.firstNotNullOfOrNull { existing(resolveTerminalPath(it, paths.home.path, guest)) }
                match?.toFile() to (match != null && Files.isDirectory(match))
            }
            found(target, isDirectory)
        }

    private fun send(action: String, dir: File, expected: LocalWorkspace?) {
        if (!development.workspaceAction(action, expected?.path ?: File(paths.guestPath(dir)), expected)) {
            activity.notice(activity.getString(R.string.workspace_failed))
        } else if (action == "open") showDevelopment()
    }

    private fun confirmRemoval(entry: LocalWorkspace) {
        palette().dialog(activity).setTitle(R.string.remove_workspace)
            .setMessage(activity.getString(R.string.remove_workspace_prompt, entry.labelAmong(development.workspaces), entry.path.path))
            .setNegativeButton(android.R.string.cancel, null)
            .setPositiveButton(R.string.remove_workspace) { _, _ -> send("remove", entry.path, entry) }.show()
    }

    fun menu(menu: PopupMenu, dir: File, fromTerminal: Boolean = false) {
        val directory = paths.guestPath(dir)
        val matches = development.workspaces.filter { it.path.path == directory }
        if (canStart && !fromTerminal) menu.option(activity.getString(R.string.open_terminal)) { openTerminal(dir) }
        if (canBrowse && fromTerminal) menu.option(activity.getString(R.string.open_files)) { browse(dir) }
        if (development.workspaceReady) {
            if (matches.size > 1) {
                menu.option(activity.getString(R.string.workspaces)) { list(matches) }
                return
            }
            val entry = matches.singleOrNull()
            if (entry == null) menu.option(activity.getString(R.string.add_workspace)) {
                inDirectory(dir) { send("add", it, null) }
            }
            menu.option(activity.getString(if (entry == null) R.string.set_workspace else R.string.open_development)) {
                inDirectory(dir) { send("open", it, entry) }
            }
            if (entry != null) menu.option(activity.getString(R.string.remove_workspace)) { confirmRemoval(entry) }
        }
    }

    fun list() = list(development.workspaces)

    private fun list(entries: List<LocalWorkspace>) {
        val colors = palette()
        val form = activity.column().apply { setPadding(activity.dp(12), activity.dp(8), activity.dp(12), 0) }
        val dialog = colors.dialog(activity).setTitle(R.string.workspaces)
            .setView(activity.scrolling(form))
            .setPositiveButton(R.string.done, null).create()
        if (entries.isEmpty()) {
            val hint = if (development.workspaceReady) R.string.no_workspaces else R.string.workspace_failed
            form.item(activity.label(activity.getString(hint), colors.minor).apply {
                setPadding(context.dp(12), context.dp(8), context.dp(12), context.dp(16))
            })
        }
        for (entry in entries) {
            val directory = paths.localFile(entry.path.path) ?: continue
            val selected = entry.id == development.workspaceId
            val row = activity.row().apply {
                isSelected = selected
                isFocusable = true
                round(if (selected) colors.selected else android.graphics.Color.TRANSPARENT, 12, ripple = true)
                setPadding(context.dp(12), context.dp(10), context.dp(4), context.dp(10))
                setOnClickListener { dialog.dismiss(); browse(directory) }
            }
            val label = activity.column().apply {
                item(context.label(entry.labelAmong(entries), if (selected) colors.accent else colors.ink, 15f).apply {
                    maxLines = 2
                    ellipsize = TextUtils.TruncateAt.END
                })
                item(context.label(entry.path.path.replaceFirst(paths.home.path, "~"), colors.minor, 12f).apply {
                    setPadding(0, context.dp(4), 0, 0)
                    setSingleLine()
                    ellipsize = TextUtils.TruncateAt.MIDDLE
                })
            }
            row.item(label, 0, WRAP, 1f)
            row.item(activity.icon(R.drawable.ic_more_vertical, R.string.actions, colors) { anchor ->
                val popup = PopupMenu(colors.themed(activity), anchor)
                fun item(title: Int, action: () -> Unit) = popup.option(activity.getString(title)) {
                    dialog.dismiss()
                    action()
                }
                item(R.string.open_development) { inDirectory(directory) { send("open", it, entry) } }
                if (canStart) item(R.string.open_terminal) { openTerminal(directory) }
                item(R.string.remove_workspace) { confirmRemoval(entry) }
                popup.show()
            }, WRAP)
            form.item(row)
            form.item(View(activity), FILL, activity.dp(4))
        }
        dialog.show()
    }
}
