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
        activity.notice(activity.getString(when (operation) {
            is StorageOperation.Export -> R.string.image_exported
            is StorageOperation.SaveHome -> R.string.home_exported
            is StorageOperation.LoadHome, is StorageOperation.RestoreHome -> R.string.home_restored
            else -> R.string.image_restored
        }))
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
                val storage = LocalStorage(activity, paths)
                val inventory = withContext(Dispatchers.IO) { storage.inventory() }
                if (!dialog.isShowing) return@launch
                val measured = render(dialog, body, inventory)
                val sizes = withContext(Dispatchers.IO) { storage.measure(inventory) }
                if (dialog.isShowing) measured(sizes)
            } catch (cancel: CancellationException) {
                throw cancel
            } catch (error: Exception) {
                body.addView(activity.label(activity.getString(R.string.storage_error, error.message
                    ?: error.javaClass.simpleName), colors.error), 0)
            }
        }
        dialog.setOnDismissListener { scan.cancel() }
    }

    private fun render(dialog: AlertDialog, body: LinearLayout, usage: StorageInventory): (StorageSizes) -> Unit = with(activity) {
        body.removeAllViews()
        val rows = mutableListOf<(StorageSizes) -> Unit>()
        fun heading(title: Int) {
            body.item(label(getString(title), colors.accent, 14f).apply {
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                setPadding(0, dp(15), 0, dp(6))
            })
        }
        fun detail(title: String, browse: File? = null, bytes: (StorageSizes) -> Long) {
            val accessible = browse != null && directories.canBrowse
            val line = row().apply {
                minimumHeight = dp(if (accessible) 46 else 34)
                item(label(title, colors.ink, 14f), 0, WRAP, 1f)
                val amount = label("…", colors.minor, 13f)
                item(amount, WRAP)
                rows += { amount.text = size(bytes(it)) }
                if (browse != null && accessible) {
                    isFocusable = true
                    round(android.graphics.Color.TRANSPARENT, ripple = true)
                    item(label("  ›", colors.minor, 17f), WRAP)
                    setOnClickListener { dialog.dismiss(); directories.browse(browse) }
                }
            }
            body.item(line)
        }
        fun action(title: Int, danger: Boolean = false, run: () -> Unit): View {
            val view = button(getString(title), colors) { dialog.dismiss(); run() }.apply {
                gravity = Gravity.CENTER_VERTICAL
                setTextColor(if (danger) colors.error else colors.accent)
                setPadding(0, dp(6), 0, dp(6))
                setSingleLine(false)
            }
            body.item(view)
            return view
        }
        fun confirm(title: Int, message: String, operation: StorageOperation) {
            colors.dialog(activity).setTitle(title).setMessage(message)
                .setNegativeButton(android.R.string.cancel) { _, _ -> show() }
                .setPositiveButton(title) { _, _ -> run(operation, ::show) }.show()
        }

        val summary = label(getString(R.string.storage_counting), colors.ink, 20f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        body.item(summary)
        body.item(label(getString(R.string.storage_free, size(usage.free)), colors.minor, 13f))
        val segments = row().apply {
            setPadding(0, dp(12), 0, dp(4))
            item(View(activity).apply { setBackgroundColor(colors.hairline) }, FILL, dp(7))
        }
        body.item(segments)
        rows += { sizes ->
            summary.text = getString(R.string.storage_total, size(sizes.total))
            segments.removeAllViews()
            fun segment(bytes: Long, tint: Int) {
                if (bytes <= 0) return
                segments.item(View(activity).apply { setBackgroundColor(tint) }, 0, dp(7), bytes.toFloat() / sizes.total)
            }
            segment(sizes.home, colors.ink)
            segment(sizes.components, colors.accent)
            segment(sizes.system, Palette(colors.dark, "reverse").accent)
            segment(sizes.shares + sizes.cache, colors.minor)
            segment(sizes.backups.values.sum(), Palette(colors.dark, "writing").accent)
        }
        body.item(label(getString(R.string.storage_scope), colors.minor, 13f).apply { setPadding(0, dp(6), 0, 0) })
        detail(getString(R.string.storage_home), paths.home) { it.home }
        detail(getString(R.string.storage_runtime)) { it.components }
        if (paths.python.canExecute() && File(paths.host, "home_backup.py").isFile) {
            action(R.string.home_title) { homeDialogs.show() }
        }
        heading(R.string.image_title)
        detail(getString(R.string.fedora_label), paths.linux) { it.system }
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
        if (owner.state.value is HostState.Failed && usage.pendingUpgrade != null) {
            action(R.string.resume_image) { confirmImage(StorageOperation.Resume(usage.pendingUpgrade)) }
        }
        action(R.string.rebuild_image) { confirmImage(StorageOperation.Rebuild) }
        heading(R.string.storage_cache)
        detail(getString(R.string.storage_web)) { it.cache }
        action(R.string.clear_web) {
            confirm(R.string.clear_web, getString(R.string.clear_web_prompt), StorageOperation.ClearCache)
        }
        if (usage.shares) {
            detail(getString(R.string.storage_shares)) { it.shares }
            action(R.string.clear_shares) {
                confirm(R.string.clear_shares, getString(R.string.clear_shares_prompt), StorageOperation.ClearShares)
            }
        }
        if (usage.allBackups.isNotEmpty()) {
            heading(R.string.storage_backups)
            for (backup in usage.allBackups) {
                val previousSystem = backup.file.parentFile == paths.systems
                val label = when {
                    previousSystem -> R.string.previous_image
                    backup in usage.homes -> R.string.previous_home
                    else -> R.string.previous_tools
                }
                val date = getString(label, format.format(Date(backup.file.lastModified())))
                detail(date) { it.backups.getValue(backup) }
                if (previousSystem && File(backup.file, "revision").isFile) {
                    action(R.string.restore_image) { confirmImage(StorageOperation.Recover(backup)) }
                } else if (backup in usage.homes) {
                    action(R.string.home_restore) { confirmImage(StorageOperation.RestoreHome(backup)) }
                }
                var amount = ""
                val remove = action(R.string.remove_backup, danger = true) {
                    confirm(R.string.remove_backup, getString(R.string.remove_backup_prompt, date, amount),
                        StorageOperation.RemoveBackup(backup))
                }
                remove.isEnabled = false
                remove.alpha = .5f
                rows += { sizes ->
                    amount = size(sizes.backups.getValue(backup))
                    remove.isEnabled = true
                    remove.alpha = 1f
                }
            }
        }
        action(R.string.refresh) { show() }
        return@with { sizes -> rows.forEach { it(sizes) } }
    }
}
