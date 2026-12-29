package com.dshuai

import android.content.Context
import android.net.Uri
import android.util.Log
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

private val TOKEN_QUERY_PATTERN = Regex("([?&]token=)[^&\\s]+", RegexOption.IGNORE_CASE)
private val BEARER_PATTERN = Regex("(Bearer\\s+)[^\\s\"']+", RegexOption.IGNORE_CASE)
private val AUTH_HEADER_PATTERN = Regex("(x-dsh-auth-token\\s*[:=]\\s*)[^\\s,;\"']+", RegexOption.IGNORE_CASE)
private val API_KEY_PATTERN = Regex("\\bsk-[A-Za-z0-9_-]{8,}")

/** Strip loopback tokens and credentials before writing Host output to Android logs. */
internal fun redactHostLogLine(line: String, maxLength: Int = 500): String {
    val sanitized = line
        .replace(TOKEN_QUERY_PATTERN, "$1<redacted>")
        .replace(BEARER_PATTERN, "$1<redacted>")
        .replace(AUTH_HEADER_PATTERN, "$1<redacted>")
        .replace(API_KEY_PATTERN, "sk-<redacted>")
        .trim()
    return if (sanitized.length <= maxLength) sanitized else sanitized.take(maxLength) + "…"
}

/**
 * Supervises one local Web Host process.
 * A daemon thread drains stdout so the pipe buffer cannot stall Node, while exit detection waits
 * on the process itself rather than pipe EOF so an orphaned grandchild cannot leave the service
 * stuck in Ready. Its owner closes the supervisor control pipe independently on cancellation.
 */
internal class WebHost(private val context: Context, private val start: () -> Process) {
    suspend fun run(timeoutMillis: Long, ready: (Uri) -> Unit): Int = withContext(Dispatchers.IO) {
        val entry = CompletableDeferred<Uri>()
        val child = start()
        val drainer = Thread({
            try {
                child.inputStream.bufferedReader().useLines { lines ->
                    for (line in lines) {
                        if (Thread.currentThread().isInterrupted) break
                        if (entry.isCompleted) {
                            if (line.isNotBlank() && !line.startsWith("dsh web: http://")) {
                                Log.w(LOG_TAG, redactHostLogLine(line))
                            }
                            continue
                        }
                        if (line.startsWith("dsh: warning:") && line.contains("did not activate")) {
                            Log.w(LOG_TAG, redactHostLogLine(line))
                            entry.completeExceptionally(IOException(context.getString(R.string.plugin_failed)))
                            continue
                        }
                        if (!line.startsWith("dsh web: http://")) {
                            if (line.isNotBlank()) Log.w(LOG_TAG, redactHostLogLine(line))
                            continue
                        }
                        val url = Uri.parse(line.removePrefix("dsh web: "))
                        if (url.host != "127.0.0.1" || url.port !in 1..65535 || url.path != "/" || url.userInfo != null ||
                            url.getQueryParameter("token").isNullOrBlank()) {
                            entry.completeExceptionally(IOException(context.getString(R.string.host_invalid)))
                            continue
                        }
                        entry.complete(url)
                    }
                }
            } catch (_: IOException) {
                // Closing the pipe during teardown or after child exit ends the drainer.
            }
        }, "dshu-host-output").apply {
            isDaemon = true
            start()
        }
        val exit = async {
            val code = child.waitFor()
            if (code != 0) Log.w(LOG_TAG, "dsh host exited with code $code")
            if (!entry.isCompleted) {
                drainer.join(500)
                if (!entry.isCompleted) entry.completeExceptionally(IOException("Node · $code"))
            }
            code
        }
        try {
            val url = withTimeoutOrNull(timeoutMillis) { entry.await() }
                ?: throw IOException(context.getString(R.string.host_timeout))
            withContext(Dispatchers.Main.immediate) { ready(url) }
            exit.await()
        } finally {
            withContext(NonCancellable) {
                try {
                    child.outputStream.close()
                } catch (_: IOException) {
                    // Control pipe is already closed when the supervisor exited first.
                } finally {
                    if (!child.waitFor(20, TimeUnit.SECONDS)) child.destroyForcibly().waitFor()
                    try {
                        child.inputStream.close()
                    } catch (_: IOException) {
                        // Pipe is already closed.
                    }
                    drainer.interrupt()
                    drainer.join(200)
                    exit.cancel()
                }
            }
        }
    }

    private companion object {
        const val LOG_TAG = "dshu-host"
    }
}
