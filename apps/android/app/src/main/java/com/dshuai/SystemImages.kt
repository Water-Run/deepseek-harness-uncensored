package com.dshuai

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.nio.file.Files
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.ensureActive

/** Stages all I/O in private storage. Only the completed export is copied to the selected document. */
internal class SystemImages(private val context: Context, private val paths: RuntimePaths) {
    private val target = asset("system.target")
    private val base = asset("fedora.sha256")
    private val packages = asset("packages.sha256")
    private val revision = "$target:$base:$packages"

    private fun asset(name: String) = context.assets.open(name).bufferedReader().use { it.readLine() }

    suspend fun prepare(progress: (Int) -> Unit) {
        val active = paths.system
        if (active != null && paths.installed && File(active, "revision").let { it.isFile && it.readText().trim() == revision }) {
            progress(100)
            return
        }
        run("prepare", progress = progress)
    }

    suspend fun exportTo(uri: Uri) = run("export", document = uri)
    suspend fun importFrom(uri: Uri) = run("import", document = uri)
    suspend fun restore(id: String) = run("rollback", requested = id)
    suspend fun rebuild() = run("rebuild")

    private suspend fun transfer(input: InputStream, output: OutputStream, check: String? = null, limit: Long = Long.MAX_VALUE) {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(128 * 1024)
        var remaining = limit
        while (true) {
            coroutineContext.ensureActive()
            val count = input.read(buffer)
            if (count < 0) break
            remaining -= count
            if (remaining < 0) throw IOException(context.getString(R.string.storage_image_space))
            output.write(buffer, 0, count)
            if (check != null) digest.update(buffer, 0, count)
        }
        if (check != null && digest.digest().joinToString("") { "%02x".format(it) } != check)
            throw IOException(context.getString(R.string.fedora_checksum))
    }

    private suspend fun run(action: String, document: Uri? = null, requested: String? = null,
        progress: (Int) -> Unit = {}) {
        val stage = Files.createTempDirectory(paths.cache.toPath(), "dshu-image-").toFile()
        val image = File(stage, "image.dshu")
        try {
            progress(66)
            if (action == "prepare" || action == "rebuild") {
                if (paths.root.usableSpace < 1024L * 1024 * 1024)
                    throw IOException(context.getString(R.string.storage_image_space))
                for ((name, sha) in listOf("fedora.oci.tar.xz" to base, "packages.zip" to packages)) {
                    context.assets.open(name).use { input ->
                        File(stage, name).outputStream().use { output -> transfer(input, output, sha) }
                    }
                }
            } else if (action == "import") {
                val input = context.contentResolver.openInputStream(requireNotNull(document))
                    ?: throw IOException(context.getString(R.string.file_read_error))
                input.use {
                    image.outputStream().use { output ->
                        transfer(it, output, limit = paths.root.usableSpace - 128L * 1024 * 1024)
                    }
                }
            }
            progress(72)
            val log = File(stage, "task.log")
            val command = listOf(paths.python.path, "-I", File(paths.host, "system_image.py").path,
                paths.systems.path, stage.path, action, target, revision) + listOfNotNull(requested)
            val process = ProcessBuilder(command).apply {
                directory(stage)
                environment().apply { clear(); putAll(paths.environment()) }
                redirectErrorStream(true)
                redirectOutput(log)
            }.start()
            try {
                val started = android.os.SystemClock.elapsedRealtime()
                var last = 72
                while (!process.waitFor(500, TimeUnit.MILLISECONDS)) {
                    coroutineContext.ensureActive()
                    if (android.os.SystemClock.elapsedRealtime() - started > 900_000)
                        throw IOException(context.getString(R.string.storage_timeout))
                    if (last < 96) {
                        val next = log.bufferedReader().useLines { lines -> lines.fold(last) { current, line ->
                            when (line) {
                                "DSHU packages" -> 79
                                "DSHU verify" -> 96
                                else -> if (line.startsWith("[") && "Installing " in line) maxOf(current, 87) else current
                            }
                        } }
                        if (next > last) { last = next; progress(next) }
                    }
                }
                if (process.exitValue() != 0) {
                    val message = log.bufferedReader().useLines { lines -> lines.lastOrNull { it.isNotBlank() } }.orEmpty()
                    val reason = when {
                        message.contains("Insufficient space") -> R.string.storage_image_space
                        action == "import" -> R.string.image_invalid
                        action == "export" -> R.string.image_export_failed
                        else -> R.string.fedora_incomplete
                    }
                    throw IOException(context.getString(reason))
                }
            } finally {
                if (process.isAlive) {
                    process.destroy()
                    if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroyForcibly().waitFor()
                }
            }
            if (action == "export") {
                val output = context.contentResolver.openOutputStream(requireNotNull(document), "wt")
                    ?: throw IOException(context.getString(R.string.image_export_failed))
                output.use { image.inputStream().use { input -> transfer(input, it) } }
            }
            progress(100)
        } finally {
            if (stage.parentFile == paths.cache) Files.walkFileTree(stage.toPath(), DeleteTree())
        }
    }
}
