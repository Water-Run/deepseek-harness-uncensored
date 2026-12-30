package com.dshuai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Binder
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Socket

internal sealed interface HostState {
    data class Preparing(val percent: Int) : HostState
    data object Launching : HostState
    data class Maintaining(val message: Int, val percent: Int? = null) : HostState
    class Ready(val entry: Uri) : HostState
    data class Failed(val reason: String) : HostState
    data class Interrupted(val storage: Boolean) : HostState
    data object Stopped : HostState

    fun description(context: android.content.Context): String = when (this) {
        is Preparing -> context.getString(R.string.preparing, percent)
        Launching -> context.getString(R.string.launching)
        is Maintaining -> context.getString(message)
        is Failed -> context.getString(R.string.failed, reason)
        is Interrupted -> context.getString(if (storage) R.string.storage_interrupted else R.string.runtime_interrupted)
        Stopped -> context.getString(R.string.stopped)
        is Ready -> ""
    }

    // Bootstrap has already verified the shared filesystem before Node starts.
    val toolsReady get() = this === Launching || this is Ready
    val needsRecovery get() = this is Failed || this is Interrupted
}

/**
 * Distinguish an APK upgrade (Android stops the old process cleanly before launching the new APK)
 * from an unexpected runtime kill or an interrupted storage transaction.
 */
internal fun shouldReportInterruptedAfterRestart(
    pendingStorage: Boolean,
    resuming: Boolean,
    wasRunning: Boolean,
    previousPackageUpdateTime: Long,
    currentPackageUpdateTime: Long,
): Boolean {
    if (pendingStorage) return true
    if (resuming || !wasRunning) return false
    if (currentPackageUpdateTime > 0L && previousPackageUpdateTime != currentPackageUpdateTime) return false
    return true
}

/** A single foreground owner for the local Web profile and all human PTYs. */
class RuntimeService : Service() {
    inner class LocalBinder : Binder() {
        val service get() = this@RuntimeService
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val current = MutableStateFlow<HostState>(HostState.Stopped)
    internal val state = current.asStateFlow()
    internal val paths by lazy { RuntimePaths(this) }
    internal val terminals by lazy { Sessions(paths).apply { onCountChanged = { refreshNotification(force = true) } } }
    private val storage by lazy { LocalStorage(this, paths) }
    private var maintenance: Job? = null
    internal val maintaining get() = maintenance?.isActive == true
    private var runner: Job? = null
    private var healthCheck: Job? = null
    private val exclusive = Mutex()
    private var stopping: Job? = null
    private var stopRequested = false
    private var started = false
    private var manualWakeLock = false
    private var updateDownloadActive = false
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private var lastNotificationKey = ""
    private var lastNotifiedPercent = Int.MIN_VALUE
    private val prefs get() = getSharedPreferences("runtime", MODE_PRIVATE)
    internal val wakeLockHeld get() = manualWakeLock

    private fun currentPackageUpdateTime(): Long = try {
        val info = if (Build.VERSION.SDK_INT >= 33) {
            packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            packageManager.getPackageInfo(packageName, 0)
        }
        info.lastUpdateTime
    } catch (_: PackageManager.NameNotFoundException) {
        0L
    }

    private fun updateState(next: HostState) {
        current.value = next
        syncWakeLocks()
        refreshNotification(force = false)
    }

    internal fun setWakeLock(enabled: Boolean) {
        if (manualWakeLock == enabled) return
        manualWakeLock = enabled
        prefs.edit().putBoolean("keepAwake", enabled).apply()
        syncWakeLocks()
        refreshNotification(force = true)
    }

    internal fun setUpdateDownloadActive(active: Boolean) {
        if (updateDownloadActive == active) return
        updateDownloadActive = active
        syncWakeLocks()
        refreshNotification(force = true)
    }

    internal fun ensureNotification() {
        if (started) refreshNotification(force = true)
    }

    private fun shouldHoldWakeLock(): Boolean = started && (
        manualWakeLock ||
            updateDownloadActive ||
            current.value is HostState.Preparing ||
            current.value === HostState.Launching ||
            current.value is HostState.Maintaining
        )

    private fun syncWakeLocks() {
        val hold = shouldHoldWakeLock()
        if (hold) {
            try {
                if (wakeLock == null) {
                    val pm = getSystemService(PowerManager::class.java)
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$packageName:runtime").apply {
                        setReferenceCounted(false)
                    }
                }
                if (wakeLock?.isHeld == false) wakeLock?.acquire()
            } catch (_: SecurityException) {
                // Keep service running even if a ROM restricts wake locks.
            }
            try {
                if (wifiLock == null) {
                    val wm = applicationContext.getSystemService(WifiManager::class.java)
                    val mode = if (Build.VERSION.SDK_INT >= 29) WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                    else @Suppress("DEPRECATION") WifiManager.WIFI_MODE_FULL_HIGH_PERF
                    wifiLock = wm?.createWifiLock(mode, "$packageName:runtime")?.apply {
                        setReferenceCounted(false)
                    }
                }
                if (wifiLock?.isHeld == false) wifiLock?.acquire()
            } catch (_: SecurityException) {
                // WifiLock is best-effort for background downloads and model streams.
            }
        } else {
            releaseWakeLocks()
        }
    }

    private fun releaseWakeLocks() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: RuntimeException) {
            // Wake lock may already be released by the platform.
        }
        try {
            if (wifiLock?.isHeld == true) wifiLock?.release()
        } catch (_: RuntimeException) {
            // Wifi lock may already be released by the platform.
        }
    }

    private fun buildNotification(): Notification {
        val immutable = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), immutable)
        val stop = PendingIntent.getService(this, 1, Intent(this, javaClass).setAction(STOP), immutable)
        val toggleWake = PendingIntent.getService(this, 2, Intent(this, javaClass).setAction(TOGGLE_WAKELOCK), immutable)
        val wakeLabel = getString(if (manualWakeLock) R.string.keep_awake_off else R.string.keep_awake_on)
        val wakeTag = if (shouldHoldWakeLock()) getString(R.string.runtime_wake_tag) else ""
        val activeTerms = terminals.items.count { it.isRunning }
        val text = when (val state = current.value) {
            is HostState.Preparing -> getString(R.string.preparing, state.percent)
            HostState.Launching -> getString(R.string.launching)
            is HostState.Maintaining -> {
                val base = getString(state.message)
                if (state.percent != null) "$base (${state.percent}%)" else base
            }
            is HostState.Ready -> {
                val base = if (activeTerms > 0) getString(R.string.runtime_active_terminals, activeTerms)
                else getString(R.string.runtime_active)
                base + wakeTag
            }
            is HostState.Failed -> getString(R.string.failed_title)
            is HostState.Interrupted -> getString(
                if (state.storage) R.string.storage_interrupted_title else R.string.runtime_interrupted_title,
            )
            HostState.Stopped -> getString(R.string.stopped_title)
        }
        val builder = Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_service)
            .setContentTitle(getString(R.string.product))
            .setContentText(text)
            .setContentIntent(open)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, wakeLabel, toggleWake).build())
            .addAction(Notification.Action.Builder(null, getString(R.string.stop), stop).build())
        when (val state = current.value) {
            is HostState.Preparing -> builder.setProgress(100, state.percent.coerceIn(0, 100), false)
            HostState.Launching -> builder.setProgress(0, 0, true)
            is HostState.Maintaining -> {
                val pct = state.percent
                if (pct != null) builder.setProgress(100, pct.coerceIn(0, 100), false)
                else builder.setProgress(0, 0, true)
            }
            else -> builder.setProgress(0, 0, false)
        }
        if (Build.VERSION.SDK_INT >= 31) {
            builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        }
        return builder.build()
    }

    private fun refreshNotification(force: Boolean) {
        if (!started) return
        val state = current.value
        val percent = when (state) {
            is HostState.Preparing -> state.percent
            is HostState.Maintaining -> state.percent ?: -1
            else -> -1
        }
        val key = "${state.javaClass.simpleName}:${if (state is HostState.Maintaining) state.message else 0}:$manualWakeLock:${terminals.items.count { it.isRunning }}"
        if (!force && key == lastNotificationKey && percent >= 0 && percent < 100 &&
            kotlin.math.abs(percent - lastNotifiedPercent) < 2) {
            return
        }
        lastNotificationKey = key
        lastNotifiedPercent = percent
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, buildNotification())
    }

    override fun onBind(intent: Intent): IBinder = LocalBinder()

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP) {
            stop()
            return START_NOT_STICKY
        }
        if (intent?.action == TOGGLE_WAKELOCK) {
            if (started) setWakeLock(!manualWakeLock)
            return START_NOT_STICKY
        }
        if (started) {
            refreshNotification(force = true)
            return START_NOT_STICKY
        }
        val resuming = stopping?.isActive == true
        stopping?.cancel()
        stopping = null
        started = true
        manualWakeLock = prefs.getBoolean("keepAwake", false)
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, getString(R.string.runtime_channel), NotificationManager.IMPORTANCE_LOW).apply {
                setShowBadge(false)
            }
        )
        startForeground(NOTIFICATION_ID, buildNotification())
        val interruptedStorage = prefs.getBoolean("pendingStorage", false)
        val wasRunning = prefs.getBoolean("running", false)
        val previousUpdateTime = prefs.getLong("packageUpdateTime", 0L)
        val currentUpdateTime = currentPackageUpdateTime()
        if (shouldReportInterruptedAfterRestart(
                pendingStorage = interruptedStorage,
                resuming = resuming,
                wasRunning = wasRunning,
                previousPackageUpdateTime = previousUpdateTime,
                currentPackageUpdateTime = currentUpdateTime,
            )) {
            updateState(HostState.Interrupted(interruptedStorage))
        } else {
            startHost()
        }
        return START_NOT_STICKY
    }

    /** Host bootstrap, teardown and changes to the active directories never run concurrently. */
    internal fun startHost(repair: Boolean = false) {
        if (!started || maintaining || runner?.isActive == true) return
        healthCheck?.cancel()
        healthCheck = null
        prefs.edit()
            .putBoolean("running", true)
            .putLong("packageUpdateTime", currentPackageUpdateTime())
            .remove("pendingStorage")
            .commit()
        updateState(HostState.Preparing(0))
        lateinit var task: Job
        task = scope.launch(start = CoroutineStart.LAZY) {
            try {
                exclusive.withLock {
                    if (runner !== task) return@withLock
                    terminals.awaitClosed()
                    withContext(Dispatchers.IO) {
                        Bootstrap(applicationContext, paths).prepare(repair) { percent ->
                            launch(Dispatchers.Main.immediate) {
                                if (runner === task) updateState(HostState.Preparing(percent))
                            }
                        }
                    }
                    if (runner !== task) return@withLock
                    updateState(HostState.Launching)
                    val code = WebHost(applicationContext, paths::launch).run(120_000) {
                        if (runner === task) updateState(HostState.Ready(it))
                    }
                    ensureActive()
                    if (runner === task) updateState(HostState.Failed("Node · $code"))
                }
            } catch (timeout: TimeoutCancellationException) {
                ensureActive()
                if (runner === task) updateState(HostState.Failed(getString(R.string.storage_timeout)))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                ensureActive()
                if (runner === task) {
                    updateState(HostState.Failed(failure.message?.substringBefore("?token=")?.take(240)
                        ?: failure.javaClass.simpleName))
                }
            }
        }
        runner = task
        task.start()
    }

    internal fun stop() {
        if (!started) {
            if (stopping?.isActive != true) stopSelf()
            return
        }
        if (maintaining) {
            stopRequested = true
            updateState(HostState.Maintaining(R.string.stop_after_storage))
            return
        }
        started = false
        stopRequested = false
        releaseWakeLocks()
        shutdown()
        stopping = scope.launch {
            exclusive.withLock {
                try {
                    terminals.awaitClosed()
                } catch (timeout: TimeoutCancellationException) {
                    notice(getString(R.string.storage_timeout))
                }
            }
            prefs.edit().putBoolean("running", false).commit()
            updateState(HostState.Stopped)
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    internal fun repair() {
        if (maintaining) return notice(getString(R.string.storage_busy))
        shutdown()
        startHost(repair = true)
    }

    /** Probe the active loopback listener after resuming from background so a dead host never stays stuck in Ready. */
    internal fun verifyAlive() {
        val ready = current.value as? HostState.Ready ?: return
        if (!started || maintaining || healthCheck?.isActive == true) return
        val port = ready.entry.port
        if (port !in 1..65535) return
        healthCheck = scope.launch {
            val reachable = withContext(Dispatchers.IO) {
                fun probe(): Boolean = try {
                    Socket().use { socket ->
                        socket.connect(InetSocketAddress("127.0.0.1", port), 1_500)
                        true
                    }
                } catch (_: IOException) {
                    false
                }
                if (probe()) return@withContext true
                delay(300)
                probe()
            }
            if (!reachable && started && !maintaining && current.value === ready) {
                runner?.cancel()
                updateState(HostState.Failed(getString(R.string.host_unreachable)))
            }
        }
    }

    /** The service retains a single operation across rotation or dismissal of its progress view. */
    internal suspend fun maintain(operation: StorageOperation) {
        if (!started || maintaining || (!current.value.toolsReady && !current.value.needsRecovery)) {
            if (operation is StorageOperation.Personal) operation.code.fill('\u0000')
            throw IllegalStateException(getString(R.string.storage_busy))
        }
        val work = scope.async(start = CoroutineStart.LAZY) {
            val failure = current.value.takeIf { it.needsRecovery }
            var resume = failure == null
            try {
                if (operation is StorageOperation.Change) {
                    val label = when (operation) {
                        is StorageOperation.SaveHome -> R.string.home_saving
                        is StorageOperation.LoadHome, is StorageOperation.RestoreHome -> R.string.home_restoring
                        is StorageOperation.Export -> R.string.image_saving
                        is StorageOperation.Import, StorageOperation.Rebuild -> R.string.image_restoring
                        is StorageOperation.Resume, is StorageOperation.Recover -> R.string.image_checking
                    }
                    shutdown()
                    updateState(HostState.Maintaining(label, 0))
                    exclusive.withLock {
                        terminals.awaitClosed()
                        withContext(Dispatchers.IO) {
                            check(prefs.edit().putBoolean("pendingStorage", true).commit()) {
                                getString(R.string.storage_record_failed)
                            }
                            storage.perform(operation) { percent ->
                                launch(Dispatchers.Main.immediate) {
                                    if (!stopRequested) updateState(HostState.Maintaining(label, percent))
                                }
                            }
                            prefs.edit().remove("pendingStorage").apply()
                        }
                    }
                    if (operation !is StorageOperation.Export && operation !is StorageOperation.SaveHome) resume = true
                } else withContext(Dispatchers.IO) { storage.perform(operation) }
            } finally {
                maintenance = null
                if (stopRequested) stop()
                else if (started && operation is StorageOperation.Change) {
                    if (resume) startHost() else updateState(requireNotNull(failure))
                }
            }
        }
        if (operation is StorageOperation.Personal) work.invokeOnCompletion { operation.code.fill('\u0000') }
        maintenance = work
        work.await()
    }

    private fun shutdown() {
        healthCheck?.cancel()
        healthCheck = null
        runner?.cancel()
        terminals.closeAll()
        updateState(HostState.Maintaining(R.string.stopping))
    }

    override fun onDestroy() {
        started = false
        releaseWakeLocks()
        shutdown()
        scope.cancel()
        super.onDestroy()
    }

    private companion object {
        const val CHANNEL = "runtime"
        const val NOTIFICATION_ID = 1
        const val STOP = "com.dshuai.STOP"
        const val TOGGLE_WAKELOCK = "com.dshuai.TOGGLE_WAKELOCK"
    }
}
