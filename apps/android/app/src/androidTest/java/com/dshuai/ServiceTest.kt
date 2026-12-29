package com.dshuai

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.net.Uri
import android.os.IBinder
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.io.IOException
import java.net.ConnectException
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.file.Files
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** The real launcher keeps a binding while the notification requests a stop. Use an isolated emulator. */
@RunWith(AndroidJUnit4::class)
class ServiceTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val intent = Intent(context, RuntimeService::class.java)

    @Test fun failedAndCancelledHostStartsCloseTheirControlPipe() = runBlocking {
        suspend fun failure(script: String, timeout: Long, expected: String) {
            val child = ProcessBuilder("/system/bin/sh", "-c", script).start()
            try {
                val problem = runCatching {
                    WebHost(context) { child }.run(timeout) { fail("This process must never become ready") }
                }.exceptionOrNull()
                assertFalse(child.isAlive)
                assertTrue(problem is IOException)
                assertEquals(expected, problem?.message)
            } finally {
                if (child.isAlive) child.destroyForcibly().waitFor()
            }
        }
        failure("read line", 200, context.getString(R.string.host_timeout))
        failure("exit 3", 5_000, "Node · 3")
        failure("echo 'dsh: warning: component did not activate'; read line", 5_000, context.getString(R.string.plugin_failed))
        failure("echo 'dsh web: http://127.0.0.1:12345/'; read line", 5_000, context.getString(R.string.host_invalid))
        val script = "echo 'dsh web: http://127.0.0.1:12345/?token=fixture'; read line"
        val child = ProcessBuilder("/system/bin/sh", "-c", script).start()
        try {
            val ready = CompletableDeferred<Int>()
            val running = async { WebHost(context) { child }.run(5_000) { ready.complete(it.port) } }
            assertEquals(12345, withTimeout(10_000) { ready.await() })
            running.cancelAndJoin()
            assertFalse(child.isAlive)
        } finally {
            if (child.isAlive) child.destroyForcibly().waitFor()
        }
        val orphanScript = "echo 'dsh web: http://127.0.0.1:12346/?token=fixture'; (sleep 30) & exit 7"
        val orphanChild = ProcessBuilder("/system/bin/sh", "-c", orphanScript).start()
        try {
            val ready = CompletableDeferred<Int>()
            val exitCode = withTimeout(5_000) {
                WebHost(context) { orphanChild }.run(5_000) { ready.complete(it.port) }
            }
            assertEquals(12346, withTimeout(1_000) { ready.await() })
            assertEquals(7, exitCode)
        } finally {
            if (orphanChild.isAlive) orphanChild.destroyForcibly().waitFor()
        }
    }

    private suspend fun ready(owner: RuntimeService): HostState.Ready {
        val state = withTimeout(120_000) {
            owner.state.first { it is HostState.Ready || it is HostState.Failed }
        }
        assertTrue(state.description(context), state is HostState.Ready)
        return state as HostState.Ready
    }

    private suspend fun withService(block: suspend (RuntimeService) -> Unit) {
        val connected = CompletableDeferred<RuntimeService>()
        val connection = object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName, binder: IBinder) {
                connected.complete((binder as RuntimeService.LocalBinder).service)
            }
            override fun onServiceDisconnected(name: ComponentName) = Unit
        }
        ActivityScenario.launch(MainActivity::class.java).use {
            assertTrue(context.bindService(intent, connection, Context.BIND_AUTO_CREATE))
            try {
                val owner = withTimeout(10_000) { connected.await() }
                try {
                    val initial = withTimeout(10_000) { owner.state.first { state -> state !== HostState.Stopped } }
                    if (initial is HostState.Interrupted) withContext(Dispatchers.Main) { owner.startHost() }
                    ready(owner)
                    block(owner)
                } finally {
                    withContext(NonCancellable + Dispatchers.Main) {
                        owner.stop()
                        withTimeout(45_000) { owner.state.first { state -> state === HostState.Stopped } }
                    }
                }
            } finally {
                context.unbindService(connection)
            }
        }
    }

    @Test fun rapidRestartReplacesTheOldListenerAndStopWaitsForExit() = runBlocking {
        withService { owner ->
            val previous = ready(owner)
            withContext(Dispatchers.Main) {
                owner.stop()
                context.startForegroundService(intent)
                context.startForegroundService(intent)
            }
            val replacement = ready(owner)
            assertFalse(previous.entry == replacement.entry)
            withContext(Dispatchers.Main) { owner.stop() }
            withTimeout(40_000) { owner.state.first { it === HostState.Stopped } }
            for (port in setOf(previous.entry.port, replacement.entry.port)) {
                assertThrows(ConnectException::class.java) {
                    Socket().use { it.connect(InetSocketAddress("127.0.0.1", port), 2_000) }
                }
            }
        }
    }

    @Test fun stopDuringExportWaitsForTheVerifiedFileAndDoesNotRelaunch() = runBlocking {
        withService { owner ->
            val original = owner.paths.system
            val export = File.createTempFile("test-running-", ".dshu", context.cacheDir)
            try {
                coroutineScope {
                    val backup = async(Dispatchers.Main) { owner.maintain(StorageOperation.Export(Uri.fromFile(export))) }
                    withTimeout(10_000) { owner.state.first { it is HostState.Maintaining } }
                    val blocked = withContext(Dispatchers.Main) {
                        assertTrue(owner.maintaining)
                        val rejectedCode = HomeArchive.newCode()
                        val refused = runCatching { owner.maintain(StorageOperation.SaveHome(Uri.fromFile(export), rejectedCode)) }
                        assertTrue(refused.exceptionOrNull() is IllegalStateException)
                        assertTrue(rejectedCode.all { it == '\u0000' })
                        owner.stop()
                        owner.startHost()
                        owner.state.value is HostState.Maintaining
                    }
                    withTimeout(180_000) { backup.await() }
                    assertTrue("The pending export lost exclusive use of the runtime", blocked)
                }
                assertTrue(export.inputStream().bufferedReader().use { it.readLine() } == "DSHU-FEDORA-1")
                assertEquals(original, owner.paths.system)
                withTimeout(10_000) { owner.state.first { it === HostState.Stopped } }
                assertFalse(owner.maintaining)
                context.startForegroundService(intent)
                ready(owner)
            } finally {
                Files.deleteIfExists(export.toPath())
            }
        }
    }
}
