package com.dshuai

import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.provider.Settings
import android.text.format.Formatter
import android.view.View
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import androidx.core.content.FileProvider
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.text.DateFormat
import java.util.Date

/** Native Material update dialog coordinating check, resumable download, verification, and APK install handoff. */
internal class UpdateController(
    private val activity: MainActivity,
    private val palette: () -> Palette,
    private val service: () -> RuntimeService?,
    private val openBrowser: (Uri) -> Unit,
    private val openBackup: () -> Unit,
) {
    private val updater = AppUpdater(activity.applicationContext)
    private var activeDialog: AlertDialog? = null
    private var checkJob: Job? = null
    private var downloadJob: Job? = null
    private var startupChecked = false
    private var awaitingUnknownSourcesApk: File? = null

    fun isDownloading(): Boolean = downloadJob?.isActive == true

    /** Purge obsolete cached APKs on startup without blocking the UI thread. */
    fun cleanupOnStart() {
        activity.lifecycleScope.launch(Dispatchers.IO) {
            updater.cleanupStaleUpdates()
        }
    }

    /** Run one quiet startup check per 6h after the local Host is ready; stay silent unless a newer release exists. */
    fun maybeCheckOnStartup() {
        if (startupChecked || checkJob?.isActive == true || downloadJob?.isActive == true) return
        if (!updater.shouldRunSilentStartupCheck()) return
        startupChecked = true
        checkJob = activity.lifecycleScope.launch {
            val outcome = updater.checkForUpdate(manual = false)
            if (activity.isFinishing || activity.isDestroyed) return@launch
            when (outcome) {
                is UpdateCheckOutcome.ApkAvailable -> {
                    if (!updater.isDismissed(outcome.version) && activeDialog?.isShowing != true) {
                        showOutcome(outcome)
                    }
                }
                is UpdateCheckOutcome.ReleasePageOnly -> {
                    if (!updater.isDismissed(outcome.version) && activeDialog?.isShowing != true) {
                        showOutcome(outcome)
                    }
                }
                else -> Unit
            }
        }
    }

    /** Resume package-installer handoff automatically after the user grants unknown-sources permission. */
    fun onResume() {
        val pending = awaitingUnknownSourcesApk ?: return
        if (!activity.packageManager.canRequestPackageInstalls()) return
        awaitingUnknownSourcesApk = null
        if (pending.isFile) {
            launchVerifiedInstall(pending)
        }
    }

    /** Open the interactive Update dialog triggered from Settings → General or About. */
    fun openInteractiveCheck() {
        if (downloadJob?.isActive == true) {
            activeDialog?.show()
            return
        }
        dismissActive()
        val colors = palette()
        val body = activity.column().apply {
            setPadding(activity.dp(20), activity.dp(10), activity.dp(20), activity.dp(8))
            item(activity.label(activity.getString(R.string.update_current_version, updater.installedVersionName()), colors.minor, 13f))
            item(ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
                isIndeterminate = true
            }, FILL, activity.dp(22))
            item(activity.label(activity.getString(R.string.update_checking), colors.ink, 14f))
        }
        val dialog = colors.dialog(activity)
            .setTitle(R.string.update_title)
            .setView(body)
            .setNegativeButton(R.string.cancel) { _, _ -> checkJob?.cancel() }
            .create()
        // Back and an outside tap cancel the dialog without pressing its Cancel button.
        dialog.setOnCancelListener { checkJob?.cancel() }
        dialog.setOnDismissListener {
            if (activeDialog === dialog) activeDialog = null
        }
        activeDialog = dialog
        dialog.show()
        checkJob?.cancel()
        checkJob = activity.lifecycleScope.launch {
            val outcome = updater.checkForUpdate(manual = true)
            if (!dialog.isShowing) return@launch
            dialog.dismiss()
            if (!activity.isFinishing && !activity.isDestroyed) {
                showOutcome(outcome)
            }
        }
    }

    private fun showOutcome(outcome: UpdateCheckOutcome) {
        dismissActive()
        val colors = palette()
        when (outcome) {
            is UpdateCheckOutcome.UpToDate -> {
                val body = buildBody(
                    colors = colors,
                    heading = activity.getString(R.string.update_up_to_date),
                    meta = activity.getString(
                        R.string.update_version_summary,
                        outcome.installedVersion,
                        outcome.latestVersion,
                    ),
                    notes = "",
                )
                val dialog = colors.dialog(activity)
                    .setTitle(R.string.update_title)
                    .setView(ScrollView(activity).apply { addView(body) })
                    .setPositiveButton(R.string.done, null)
                    .setNeutralButton(R.string.update_open_releases) { _, _ ->
                        openBrowser(Uri.parse(DSHU_RELEASES_PAGE_URL))
                    }
                    .setNegativeButton(R.string.update_recheck) { _, _ -> openInteractiveCheck() }
                    .show()
                track(dialog)
            }
            is UpdateCheckOutcome.ApkAvailable -> {
                val sizeLabel = Formatter.formatFileSize(activity, outcome.sizeBytes)
                val cached = updater.cachedApkFile(outcome.version, outcome.sha256)
                val alreadyDownloaded = cached.isFile && cached.length() == outcome.sizeBytes
                val meta = buildString {
                    append(activity.getString(R.string.update_transition, updater.installedVersionName(), outcome.version))
                    append('\n')
                    append(activity.getString(R.string.update_package_meta, outcome.assetName, sizeLabel))
                    append('\n')
                    append("SHA-256: ${outcome.sha256.take(16)}…")
                    append("\n\n")
                    append(activity.getString(R.string.update_preserve_hint))
                }
                val body = buildBody(
                    colors = colors,
                    heading = activity.getString(R.string.update_available_title, outcome.version),
                    meta = meta,
                    notes = outcome.releaseNotes,
                )
                val actionLabel = if (alreadyDownloaded) R.string.update_install_now else R.string.update_download_install
                val dialog = colors.dialog(activity)
                    .setTitle(R.string.update_title)
                    .setView(ScrollView(activity).apply { addView(body) })
                    .setPositiveButton(actionLabel) { _, _ -> startDownload(outcome) }
                    .setNeutralButton(R.string.update_open_releases) { _, _ ->
                        openBrowser(Uri.parse(outcome.releaseUrl))
                    }
                    .setNegativeButton(R.string.update_ignore_version) { _, _ ->
                        updater.dismissVersion(outcome.version)
                    }
                    .show()
                track(dialog)
            }
            is UpdateCheckOutcome.ReleasePageOnly -> {
                val meta = buildString {
                    append(activity.getString(R.string.update_transition, updater.installedVersionName(), outcome.version))
                    append("\n\n")
                    append(activity.getString(R.string.update_no_verified_apk, updater.activeAbi()))
                }
                val body = buildBody(
                    colors = colors,
                    heading = activity.getString(R.string.update_available_title, outcome.version),
                    meta = meta,
                    notes = outcome.releaseNotes,
                )
                val dialog = colors.dialog(activity)
                    .setTitle(R.string.update_title)
                    .setView(ScrollView(activity).apply { addView(body) })
                    .setPositiveButton(R.string.update_open_releases) { _, _ ->
                        openBrowser(Uri.parse(outcome.releaseUrl))
                    }
                    .setNegativeButton(R.string.update_ignore_version) { _, _ ->
                        updater.dismissVersion(outcome.version)
                    }
                    .show()
                track(dialog)
            }
            is UpdateCheckOutcome.RateLimited -> {
                val until = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(outcome.retryAtMs))
                val dialog = colors.dialog(activity)
                    .setTitle(R.string.update_title)
                    .setMessage(activity.getString(R.string.update_rate_limited, until))
                    .setPositiveButton(R.string.update_open_releases) { _, _ ->
                        openBrowser(Uri.parse(outcome.releaseUrl))
                    }
                    .setNegativeButton(R.string.close, null)
                    .show()
                track(dialog)
            }
            is UpdateCheckOutcome.Failed -> {
                val msg = when (outcome.code) {
                    "network" -> activity.getString(R.string.update_network_error)
                    "checksum-conflict", "invalid-receipt", "invalid-digest" -> activity.getString(R.string.update_checksum_conflict)
                    else -> activity.getString(R.string.update_check_failed, outcome.code)
                }
                val dialog = colors.dialog(activity)
                    .setTitle(R.string.update_title)
                    .setMessage(msg)
                    .setPositiveButton(R.string.retry) { _, _ -> openInteractiveCheck() }
                    .setNeutralButton(R.string.update_open_releases) { _, _ ->
                        openBrowser(Uri.parse("$DSHU_RELEASES_PAGE_URL/latest"))
                    }
                    .setNegativeButton(R.string.close, null)
                    .show()
                track(dialog)
            }
        }
    }

    private fun startDownload(release: UpdateCheckOutcome.ApkAvailable) {
        dismissActive()
        val colors = palette()
        val statusText = activity.label(activity.getString(R.string.update_downloading, 0), colors.ink, 14f)
        val detailText = activity.label(
            "0 B / ${Formatter.formatFileSize(activity, release.sizeBytes)}",
            colors.minor,
            12.5f,
        ).apply { setPadding(0, activity.dp(4), 0, 0) }
        val progressBar = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            isIndeterminate = false
        }
        val body = activity.column().apply {
            setPadding(activity.dp(20), activity.dp(10), activity.dp(20), activity.dp(8))
            item(activity.label(activity.getString(R.string.update_available_title, release.version), colors.ink, 15f).apply {
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                setPadding(0, 0, 0, activity.dp(8))
            })
            item(progressBar, FILL, activity.dp(20))
            item(statusText)
            item(detailText)
            item(activity.label(activity.getString(R.string.update_preserve_hint), colors.minor, 12.5f).apply {
                setPadding(0, activity.dp(10), 0, 0)
            })
        }
        val dialog = colors.dialog(activity)
            .setTitle(R.string.update_title)
            .setView(body)
            .setCancelable(false)
            .setNegativeButton(R.string.cancel) { _, _ -> downloadJob?.cancel() }
            .create()
        track(dialog)
        dialog.show()

        downloadJob?.cancel()
        downloadJob = activity.lifecycleScope.launch {
            service()?.setUpdateDownloadActive(true)
            val result = try {
                updater.downloadAndVerify(release) { progress ->
                    activity.runOnUiThread {
                        if (!dialog.isShowing) return@runOnUiThread
                        if (progress.verifying) {
                            progressBar.isIndeterminate = true
                            statusText.text = activity.getString(R.string.update_verifying)
                        } else {
                            progressBar.isIndeterminate = false
                            progressBar.progress = progress.percent
                            statusText.text = activity.getString(R.string.update_downloading, progress.percent)
                            val done = Formatter.formatFileSize(activity, progress.downloadedBytes)
                            val total = Formatter.formatFileSize(activity, progress.totalBytes)
                            val speed = if (progress.bytesPerSecond > 0L) {
                                " · ${Formatter.formatFileSize(activity, progress.bytesPerSecond)}/s"
                            } else ""
                            detailText.text = "$done / $total$speed"
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } finally {
                service()?.setUpdateDownloadActive(false)
            }
            if (dialog.isShowing) dialog.dismiss()
            if (activity.isFinishing || activity.isDestroyed) return@launch
            when (result) {
                is DownloadOutcome.Verified -> verifyAndPromptInstall(release, result.apkFile)
                is DownloadOutcome.LowSpace -> showDownloadError(
                    release,
                    activity.getString(R.string.storage_low, result.requiredMb),
                )
                is DownloadOutcome.Failed -> {
                    val text = when (result.reason) {
                        "checksum-mismatch", "size-mismatch" -> activity.getString(R.string.update_integrity_failed)
                        "network" -> activity.getString(R.string.update_download_network_error)
                        else -> activity.getString(R.string.update_download_failed, result.reason)
                    }
                    showDownloadError(release, text)
                }
            }
        }
    }

    private fun showDownloadError(release: UpdateCheckOutcome.ApkAvailable, message: String) {
        dismissActive()
        val dialog = palette().dialog(activity)
            .setTitle(R.string.update_title)
            .setMessage(message)
            .setPositiveButton(R.string.retry) { _, _ -> startDownload(release) }
            .setNeutralButton(R.string.update_open_releases) { _, _ ->
                openBrowser(Uri.parse(release.releaseUrl))
            }
            .setNegativeButton(R.string.close, null)
            .show()
        track(dialog)
    }

    private fun verifyAndPromptInstall(release: UpdateCheckOutcome.ApkAvailable, apkFile: File) {
        activity.lifecycleScope.launch {
            val compatibility = withContext(Dispatchers.IO) { updater.verifyApkCompatibility(apkFile) }
            if (activity.isFinishing || activity.isDestroyed) return@launch
            dismissActive()
            val colors = palette()
            when (compatibility) {
                ApkCompatibility.Compatible -> {
                    val dialog = colors.dialog(activity)
                        .setTitle(R.string.update_ready_title)
                        .setMessage(
                            activity.getString(
                                R.string.update_ready_message,
                                release.version,
                                release.sha256.take(16),
                            ),
                        )
                        .setPositiveButton(R.string.update_install_now) { _, _ -> launchVerifiedInstall(apkFile) }
                        .setNegativeButton(R.string.close, null)
                        .show()
                    track(dialog)
                }
                is ApkCompatibility.SignatureMismatch -> {
                    val dialog = colors.dialog(activity)
                        .setTitle(R.string.update_signature_mismatch_title)
                        .setMessage(
                            activity.getString(
                                R.string.update_signature_mismatch_message,
                                compatibility.installedFingerprint,
                                compatibility.incomingFingerprint,
                            ),
                        )
                        .setPositiveButton(R.string.update_open_backup) { _, _ -> openBackup() }
                        .setNeutralButton(R.string.update_open_releases) { _, _ ->
                            openBrowser(Uri.parse(release.releaseUrl))
                        }
                        .setNegativeButton(R.string.close, null)
                        .show()
                    track(dialog)
                }
                is ApkCompatibility.Downgrade -> {
                    apkFile.delete()
                    val dialog = colors.dialog(activity)
                        .setTitle(R.string.update_title)
                        .setMessage(activity.getString(R.string.update_downgrade_blocked))
                        .setPositiveButton(R.string.close, null)
                        .show()
                    track(dialog)
                }
                is ApkCompatibility.PackageMismatch, ApkCompatibility.InvalidArchive -> {
                    apkFile.delete()
                    showDownloadError(release, activity.getString(R.string.update_integrity_failed))
                }
            }
        }
    }

    internal fun launchVerifiedInstall(apkFile: File): Boolean {
        if (service()?.maintaining == true) {
            activity.notice(activity.getString(R.string.storage_busy))
            return false
        }
        if (!apkFile.isFile) {
            activity.notice(activity.getString(R.string.update_integrity_failed))
            return false
        }
        if (!activity.packageManager.canRequestPackageInstalls()) {
            awaitingUnknownSourcesApk = apkFile
            dismissActive()
            val dialog = palette().dialog(activity)
                .setTitle(R.string.update_permission_title)
                .setMessage(activity.getString(R.string.update_permission_message))
                .setPositiveButton(R.string.update_open_permission) { _, _ ->
                    val intent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${activity.packageName}"),
                    )
                    try {
                        activity.startActivity(intent)
                    } catch (_: ActivityNotFoundException) {
                        activity.startActivity(
                            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${activity.packageName}")),
                        )
                    }
                }
                .setNegativeButton(R.string.cancel) { _, _ -> awaitingUnknownSourcesApk = null }
                .show()
            track(dialog)
            return false
        }
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.shared", apkFile)
        val install = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            activity.startActivity(install)
            true
        } catch (_: ActivityNotFoundException) {
            activity.notice(activity.getString(R.string.update_installer_unavailable))
            false
        } catch (_: SecurityException) {
            activity.notice(activity.getString(R.string.update_installer_unavailable))
            false
        }
    }

    private fun buildBody(colors: Palette, heading: String, meta: String, notes: String): LinearLayout =
        activity.column().apply {
            setPadding(activity.dp(20), activity.dp(8), activity.dp(20), activity.dp(8))
            item(activity.label(heading, colors.ink, 16f).apply {
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                setPadding(0, 0, 0, activity.dp(6))
            })
            item(activity.label(meta, colors.minor, 13f).apply {
                setLineSpacing(activity.dp(3).toFloat(), 1f)
            })
            if (notes.isNotBlank()) {
                item(activity.divider(colors), FILL, activity.dp(1))
                (getChildAt(childCount - 1).layoutParams as LinearLayout.LayoutParams)
                    .setMargins(0, activity.dp(12), 0, activity.dp(10))
                item(activity.label(notes, colors.ink, 13f).apply {
                    setLineSpacing(activity.dp(3).toFloat(), 1f)
                })
            }
        }

    private fun track(dialog: AlertDialog) {
        activeDialog = dialog
        val keepCase = {
            for (which in intArrayOf(AlertDialog.BUTTON_POSITIVE, AlertDialog.BUTTON_NEGATIVE, AlertDialog.BUTTON_NEUTRAL)) {
                dialog.getButton(which)?.isAllCaps = false
            }
        }
        keepCase()
        dialog.setOnShowListener { keepCase() }
        dialog.setOnDismissListener {
            if (activeDialog === dialog) activeDialog = null
        }
    }

    private fun dismissActive() {
        val current = activeDialog
        activeDialog = null
        if (current?.isShowing == true) current.dismiss()
    }

    fun dispose() {
        checkJob?.cancel()
        downloadJob?.cancel()
        awaitingUnknownSourcesApk = null
        dismissActive()
    }
}
