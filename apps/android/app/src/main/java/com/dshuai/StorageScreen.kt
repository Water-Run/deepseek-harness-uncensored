package com.dshuai

import android.app.AlertDialog
import android.graphics.Typeface
import android.text.format.Formatter
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.lifecycle.lifecycleScope
import java.io.File
import java.text.DateFormat
import java.util.Date
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Local-only storage inventory. Scanning the toolchain never blocks the main thread. */
internal class StorageScreen(
    private val activity: MainActivity,
    private val owner: RuntimeService,
    private val colors: Palette,
    private val directories: DirectoryActions,
) {
    private val paths get() = owner.paths
    private val format = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)
    private fun size(bytes: Long) = Formatter.formatFileSize(activity, bytes)

    private fun run(operation: StorageOperation, after: () -> Unit) {
        val progress = if (operation is StorageOperation.Change) null else
            colors.dialog(activity).setMessage(R.string.storage_working).setCancelable(false).show()
        activity.lifecycleScope.launch {
            val failure = try {
                owner.maintain(operation)
                if (operation == StorageOperation.ClearCache) activity.clearResourceCache()
                null
            } catch (timeout: TimeoutCancellationException) {
                activity.getString(R.string.storage_timeout)
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (error: Exception) {
                activity.getString(R.string.storage_error, error.message ?: error.javaClass.simpleName)
            } finally {
                if (progress?.isShowing == true) progress.dismiss()
            }
            if (failure == null) after()
            else colors.dialog(activity).setMessage(failure).setPositiveButton(android.R.string.ok, null).show()
        }
    }

    fun change(operation: StorageOperation.Change) = run(operation) {
        activity.notice(activity.getString(if (operation is StorageOperation.Export)
            R.string.image_exported else R.string.image_restored))
    }

    fun show() {
        if (owner.maintaining) return activity.notice(activity.getString(R.string.storage_busy))
        val body = activity.column().apply {
            setPadding(context.dp(20), context.dp(8), context.dp(20), context.dp(8))
            item(context.label(context.getString(R.string.storage_free, size(paths.root.usableSpace)), colors.ink, 19f))
            item(android.widget.ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply {
                isIndeterminate = true
            }, FILL, context.dp(24))
            item(context.label(context.getString(R.string.storage_counting), colors.minor))
        }
        val dialog = colors.dialog(activity).setTitle(R.string.storage)
            .setView(ScrollView(activity).apply { addView(body) })
            .setPositiveButton(R.string.done, null).show()
        val scan = activity.lifecycleScope.launch {
            try {
                val usage = withContext(Dispatchers.IO) { LocalStorage(activity, paths).usage() }
                if (dialog.isShowing) render(dialog, body, usage)
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (error: Exception) {
                body.removeAllViews()
                body.item(activity.label(activity.getString(R.string.storage_error, error.message
                    ?: error.javaClass.simpleName), colors.error))
            }
        }
        dialog.setOnDismissListener { scan.cancel() }
    }

    private fun render(dialog: AlertDialog, body: LinearLayout, usage: StorageUsage) = with(activity) {
        body.removeAllViews()
        fun heading(title: Int) {
            body.item(label(getString(title), colors.accent, 14f).apply {
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                setPadding(0, dp(15), 0, dp(6))
            })
        }
        fun detail(title: String, bytes: Long, browse: File? = null) {
            val accessible = browse != null && directories.canBrowse
            val line = row().apply {
                minimumHeight = dp(if (accessible) 46 else 34)
                item(label(title, colors.ink, 14f), 0, WRAP, 1f)
                item(label(size(bytes), colors.minor, 13f), WRAP)
                if (browse != null && accessible) {
                    isFocusable = true
                    round(android.graphics.Color.TRANSPARENT, ripple = true)
                    item(label("  ›", colors.minor, 17f), WRAP)
                    setOnClickListener { dialog.dismiss(); directories.browse(browse) }
                }
            }
            body.item(line)
        }
        fun action(title: Int, danger: Boolean = false, run: () -> Unit) {
            body.item(button(getString(title), colors) { dialog.dismiss(); run() }.apply {
                gravity = Gravity.CENTER_VERTICAL
                setTextColor(if (danger) colors.error else colors.accent)
                setPadding(0, dp(6), 0, dp(6))
                setSingleLine(false)
            })
        }
        fun confirm(title: Int, message: String, operation: StorageOperation) {
            colors.dialog(activity).setTitle(title).setMessage(message)
                .setNegativeButton(android.R.string.cancel) { _, _ -> show() }
                .setPositiveButton(title) { _, _ -> run(operation, ::show) }.show()
        }

        val components = usage.apk + usage.tools + usage.host
        val backups = (usage.backups + usage.history).sumOf { it.bytes }
        val total = components + backups + usage.system + usage.home + usage.cache + usage.shares
        body.item(label(getString(R.string.storage_total, size(total)), colors.ink, 20f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        })
        body.item(label(getString(R.string.storage_free, size(usage.free)), colors.minor, 13f))
        val segments = row().apply { setPadding(0, dp(12), 0, dp(4)) }
        fun segment(bytes: Long, tint: Int) {
            if (bytes <= 0) return
            segments.item(View(activity).apply { setBackgroundColor(tint) }, 0, dp(7), bytes.toFloat() / total)
        }
        segment(usage.home, colors.ink)
        segment(components, colors.accent)
        segment(usage.system, Palette(colors.dark, "reverse").accent)
        segment(usage.shares + usage.cache, colors.minor)
        segment(backups, Palette(colors.dark, "writing").accent)
        body.item(segments)
        body.item(label(getString(R.string.storage_scope), colors.minor, 13f).apply { setPadding(0, dp(6), 0, 0) })
        detail(getString(R.string.storage_home), usage.home, paths.home)
        detail(getString(R.string.storage_runtime), components)
        heading(R.string.image_title)
        detail(getString(R.string.fedora_label), usage.system, paths.linux)
        body.item(label(getString(R.string.image_description), colors.minor, 13f))
        val imageActions = row().apply { setPadding(0, dp(8), 0, dp(2)) }
        fun imageAction(title: Int, invoke: () -> Unit) {
            imageActions.item(button(getString(title), colors, action = { dialog.dismiss(); invoke() }).apply {
                setTextColor(colors.accent)
                round(colors.selected, 10, ripple = true)
                setPadding(dp(4), dp(6), dp(4), dp(6))
                setSingleLine(false)
            }, 0, WRAP, 1f)
        }
        if (paths.installed) {
            imageAction(R.string.export_image) { saveImage() }
            imageActions.item(View(activity), dp(8))
        }
        imageAction(R.string.import_image) { pickImage() }
        body.item(imageActions)
        action(R.string.rebuild_image) { confirmImage(StorageOperation.Rebuild) }
        heading(R.string.storage_cache)
        detail(getString(R.string.storage_web), usage.cache)
        action(R.string.clear_web) {
            confirm(R.string.clear_web, getString(R.string.clear_web_prompt), StorageOperation.ClearCache)
        }
        if (usage.shares > 0) {
            detail(getString(R.string.storage_shares), usage.shares)
            action(R.string.clear_shares) {
                confirm(R.string.clear_shares, getString(R.string.clear_shares_prompt), StorageOperation.ClearShares)
            }
        }
        if (usage.backups.isNotEmpty() || usage.history.isNotEmpty()) {
            heading(R.string.storage_backups)
            for (backup in usage.history + usage.backups) {
                val previousSystem = backup.file.parentFile == paths.systems
                val label = if (previousSystem) R.string.previous_image else R.string.previous_tools
                val date = getString(label, format.format(Date(backup.file.lastModified())))
                detail(date, backup.bytes)
                if (previousSystem && File(backup.file, "revision").isFile) {
                    action(R.string.restore_image) { confirmImage(StorageOperation.Recover(backup)) }
                }
                action(R.string.remove_backup, danger = true) {
                    confirm(R.string.remove_backup, getString(R.string.remove_backup_prompt, date, size(backup.bytes)),
                        StorageOperation.RemoveBackup(backup))
                }
            }
        }
        action(R.string.refresh) { show() }
    }
}
