package com.dshuai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.net.Uri
import android.os.Binder
import android.os.IBinder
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

/** A single foreground owner for the local Web profile and all human PTYs. */
class RuntimeService : Service() {
    inner class LocalBinder : Binder() {
        val service get() = this@RuntimeService
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val current = MutableStateFlow<HostState>(HostState.Stopped)
    internal val state = current.asStateFlow()
    internal val paths by lazy { RuntimePaths(this) }
    internal val terminals by lazy { Sessions(paths) }
    private val storage by lazy { LocalStorage(this, paths) }
    private var maintenance: Job? = null
    internal val maintaining get() = maintenance?.isActive == true
    private var runner: Job? = null
    private var healthCheck: Job? = null
    private val exclusive = Mutex()
    private var stopping: Job? = null
    private var stopRequested = false
    private var started = false
    private val prefs get() = getSharedPreferences("runtime", MODE_PRIVATE)

    override fun onBind(intent: Intent): IBinder = LocalBinder()

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP) {
            stop()
            return START_NOT_STICKY
        }
        if (started) return START_NOT_STICKY
        val resuming = stopping?.isActive == true
        stopping?.cancel()
        stopping = null
        started = true
        val channel = "runtime"
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(channel, getString(R.string.runtime_channel), NotificationManager.IMPORTANCE_LOW)
        )
        val immutable = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), immutable)
        val stop = PendingIntent.getService(this, 1, Intent(this, javaClass).setAction(STOP), immutable)
        startForeground(1, Notification.Builder(this, channel)
            .setSmallIcon(R.drawable.ic_service)
            .setContentTitle(getString(R.string.product))
            .setContentText(getString(R.string.runtime_active))
            .setContentIntent(open)
            .addAction(Notification.Action.Builder(null, getString(R.string.stop), stop).build())
            .setOngoing(true).build())
        val interrupted = prefs.getBoolean("pendingStorage", false)
        if (interrupted || !resuming && prefs.getBoolean("running", false)) {
            current.value = HostState.Interrupted(interrupted)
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
        prefs.edit().putBoolean("running", true).remove("pendingStorage").apply()
        current.value = HostState.Preparing(0)
        val task = scope.launch(start = CoroutineStart.LAZY) {
            try {
                exclusive.withLock {
                    terminals.awaitClosed()
                    withContext(Dispatchers.IO) {
                        Bootstrap(applicationContext, paths).prepare(repair) { percent ->
                            launch(Dispatchers.Main.immediate) { current.value = HostState.Preparing(percent) }
                        }
                    }
                    current.value = HostState.Launching
                    val code = WebHost(applicationContext, paths::launch).run(120_000) { current.value = HostState.Ready(it) }
                    current.value = HostState.Failed("Node · $code")
                }
            } catch (timeout: TimeoutCancellationException) {
                ensureActive()
                current.value = HostState.Failed(getString(R.string.storage_timeout))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                ensureActive()
                current.value = HostState.Failed(failure.message?.substringBefore("?token=")?.take(240)
                    ?: failure.javaClass.simpleName)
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
            current.value = HostState.Maintaining(R.string.stop_after_storage)
            return
        }
        started = false
        stopRequested = false
        shutdown()
        stopping = scope.launch {
            exclusive.withLock {
                try {
                    terminals.awaitClosed()
                } catch (timeout: TimeoutCancellationException) {
                    notice(getString(R.string.storage_timeout))
                }
            }
            prefs.edit().putBoolean("running", false).apply()
            current.value = HostState.Stopped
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
                current.value = HostState.Failed(getString(R.string.host_unreachable))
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
                    current.value = HostState.Maintaining(label, 0)
                    exclusive.withLock {
                        terminals.awaitClosed()
                        withContext(Dispatchers.IO) {
                            check(prefs.edit().putBoolean("pendingStorage", true).commit()) {
                                getString(R.string.storage_record_failed)
                            }
                            storage.perform(operation) { percent ->
                                launch(Dispatchers.Main.immediate) {
                                    if (!stopRequested) current.value = HostState.Maintaining(label, percent)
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
                    if (resume) startHost() else current.value = requireNotNull(failure)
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
        current.value = HostState.Maintaining(R.string.stopping)
    }

    override fun onDestroy() {
        started = false
        shutdown()
        scope.cancel()
        super.onDestroy()
    }

    private companion object {
        const val STOP = "com.dshuai.STOP"
    }
}
