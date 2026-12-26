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
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal sealed interface HostState {
    data class Preparing(val percent: Int) : HostState
    data object Launching : HostState
    data class Maintaining(val message: Int) : HostState
    class Ready(val entry: Uri) : HostState
    data class Failed(val reason: String) : HostState
    data object Stopped : HostState

    fun description(context: android.content.Context): String = when (this) {
        is Preparing -> context.getString(R.string.preparing, percent)
        Launching -> context.getString(R.string.launching)
        is Maintaining -> context.getString(message)
        is Failed -> context.getString(R.string.failed, reason)
        Stopped -> context.getString(R.string.stopped)
        is Ready -> ""
    }

    // Bootstrap has already verified the shared filesystem before Node starts.
    val toolsReady get() = this === Launching || this is Ready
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
    private var child: Process? = null
    private val guard = Any()
    private var started = false
    private val prefs get() = getSharedPreferences("runtime", MODE_PRIVATE)

    override fun onBind(intent: Intent): IBinder = LocalBinder()

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP) {
            stop()
            return START_NOT_STICKY
        }
        if (started) return START_NOT_STICKY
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
        if (prefs.getBoolean("running", false)) {
            current.value = HostState.Failed(getString(R.string.stopped))
        } else {
            startHost()
        }
        return START_NOT_STICKY
    }

    internal fun startHost(repair: Boolean = false) {
        if (!started || runner?.isActive == true) return
        prefs.edit().putBoolean("running", true).apply()
        current.value = HostState.Preparing(0)
        runner = scope.launch(Dispatchers.IO) {
            try {
                Bootstrap(applicationContext, paths).prepare(repair) { current.value = HostState.Preparing(it) }
                ensureActive()
                current.value = HostState.Launching
                val process = synchronized(guard) {
                    ensureActive()
                    paths.launch().also { child = it }
                }
                try {
                    process.inputStream.bufferedReader().useLines { lines ->
                        for (line in lines) {
                            ensureActive()
                            if (current.value == HostState.Launching && line.startsWith("dsh: warning:") &&
                                line.contains("did not activate")) throw IllegalStateException(getString(R.string.plugin_failed))
                            if (current.value != HostState.Launching || !line.startsWith("dsh web: http://")) continue
                            val entry = Uri.parse(line.removePrefix("dsh web: "))
                            check(entry.host == "127.0.0.1" && entry.port > 0 && entry.path == "/" &&
                                !entry.getQueryParameter("token").isNullOrBlank())
                            current.value = HostState.Ready(entry)
                        }
                    }
                    val code = process.waitFor()
                    ensureActive()
                    current.value = HostState.Failed("Node · $code")
                } finally {
                    synchronized(guard) { if (child === process) child = null }
                    withContext(NonCancellable) {
                        process.outputStream.close()
                        if (!process.waitFor(20, TimeUnit.SECONDS)) process.destroyForcibly().waitFor()
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                ensureActive()
                current.value = HostState.Failed(failure.message?.substringBefore("?token=")?.take(240)
                    ?: failure.javaClass.simpleName)
            }
        }
    }

    internal fun stop() {
        started = false
        prefs.edit().putBoolean("running", false).apply()
        shutdown()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    internal fun repair() {
        if (maintaining) return notice(getString(R.string.storage_busy))
        val previous = runner
        shutdown()
        scope.launch {
            previous?.join()
            if (started) startHost(repair = true)
        }
    }

    /** The service retains a single operation across rotation or dismissal of its progress view. */
    internal suspend fun maintain(operation: StorageOperation) {
        if (!started || maintaining || (!current.value.toolsReady && current.value !is HostState.Failed)) {
            if (operation is StorageOperation.Personal) operation.code.fill('\u0000')
            throw IllegalStateException(getString(R.string.storage_busy))
        }
        val work = scope.async(start = CoroutineStart.LAZY) {
            if (operation is StorageOperation.Change) {
                val previous = runner
                val failure = current.value as? HostState.Failed
                var resume = failure == null
                shutdown()
                current.value = HostState.Maintaining(when (operation) {
                    is StorageOperation.SaveHome -> R.string.home_saving
                    is StorageOperation.LoadHome, is StorageOperation.RestoreHome -> R.string.home_restoring
                    is StorageOperation.Export -> R.string.image_saving
                    is StorageOperation.Import, StorageOperation.Rebuild -> R.string.image_restoring
                    is StorageOperation.Resume, is StorageOperation.Recover -> R.string.image_checking
                })
                try {
                    previous?.join()
                    terminals.awaitClosed()
                    withContext(Dispatchers.IO) { storage.perform(operation) }
                    if (operation !is StorageOperation.Export && operation !is StorageOperation.SaveHome) resume = true
                } finally {
                    if (started) {
                        if (resume) startHost() else current.value = requireNotNull(failure)
                    }
                }
            } else withContext(Dispatchers.IO) { storage.perform(operation) }
        }
        if (operation is StorageOperation.Personal) work.invokeOnCompletion { operation.code.fill('\u0000') }
        maintenance = work
        work.await()
    }

    private fun shutdown() {
        runner?.cancel()
        synchronized(guard) { child?.outputStream?.close() }
        terminals.closeAll()
        current.value = HostState.Stopped
    }

    override fun onDestroy() {
        shutdown()
        scope.cancel()
        super.onDestroy()
    }

    private companion object {
        const val STOP = "com.dshuai.STOP"
    }
}
