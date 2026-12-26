package com.dshuai

import android.content.Context
import android.net.Uri
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/** The reader may block in readLine. Its owner closes the supervisor control pipe independently on cancellation. */
internal class WebHost(private val context: Context, private val start: () -> Process) {
    suspend fun run(timeoutMillis: Long, ready: (Uri) -> Unit): Int = withContext(Dispatchers.IO) {
        val entry = CompletableDeferred<Uri>()
        val child = start()
        try {
            val exit = async {
                child.inputStream.bufferedReader().useLines { lines ->
                    for (line in lines) {
                        ensureActive()
                        if (entry.isCompleted) continue
                        if (line.startsWith("dsh: warning:") && line.contains("did not activate"))
                            throw IOException(context.getString(R.string.plugin_failed))
                        if (!line.startsWith("dsh web: http://")) continue
                        val url = Uri.parse(line.removePrefix("dsh web: "))
                        if (url.host != "127.0.0.1" || url.port !in 1..65535 || url.path != "/" || url.userInfo != null ||
                            url.getQueryParameter("token").isNullOrBlank()) throw IOException(context.getString(R.string.host_invalid))
                        entry.complete(url)
                    }
                }
                val code = child.waitFor()
                if (!entry.isCompleted) entry.completeExceptionally(IOException("Node · $code"))
                code
            }
            val url = withTimeoutOrNull(timeoutMillis) { entry.await() }
                ?: throw IOException(context.getString(R.string.host_timeout))
            withContext(Dispatchers.Main.immediate) { ready(url) }
            exit.await()
        } finally {
            withContext(NonCancellable) {
                try {
                    child.outputStream.close()
                } finally {
                    if (!child.waitFor(20, TimeUnit.SECONDS)) child.destroyForcibly().waitFor()
                }
            }
        }
    }
}
