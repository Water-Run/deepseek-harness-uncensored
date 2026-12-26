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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ensureActive

/** Stages all I/O in private storage. Only the completed export is copied to the selected document. */
internal class SystemImages(private val context: Context, private val paths: RuntimePaths) {
    private val target = asset("system.target")
    private val base = asset("fedora.sha256")
    private val packages = asset("packages.sha256")
    private val revision = "$target:$base:$packages"

    private fun asset(name: String) = context.assets.open(name).bufferedReader().use { it.readLine() }

    fun updatePending(active: File): Boolean {
        val marker = File(active, "revision")
        return Files.isSymbolicLink(marker.toPath()) || !marker.isFile || marker.length() > 256 ||
            marker.readText().trim() != revision
    }

    suspend fun prepare(progress: (Int) -> Unit) {
        if (!paths.portableHome.isFile) {
            run("home-migrate")
            paths.portableHome.createNewFile()
        }
        val active = paths.system
        if (active != null && paths.installed && !updatePending(active)) {
            progress(100)
            return
        }
        run("prepare", progress = progress)
    }

    suspend fun exportTo(uri: Uri) = run("export", document = uri)
    suspend fun importFrom(uri: Uri) = run("import", document = uri)
    suspend fun restore(id: String) = run("rollback", requested = id)
    suspend fun resume(id: String) = run("resume", requested = id)
    suspend fun rebuild() = run("rebuild")
    suspend fun restoreHome(id: String) = run("home-recover", requested = id)
    suspend fun checkUnused(id: String) = run("home-check", requested = id)

    suspend fun personal(operation: StorageOperation.Personal) {
        val action = if (operation is StorageOperation.SaveHome) "home-export" else "home-import"
        run(action, operation.document, code = operation.code)
    }

    private suspend fun transfer(input: InputStream, output: OutputStream?, digest: MessageDigest? = null,
        limit: Long = Long.MAX_VALUE): Long {
        val buffer = ByteArray(128 * 1024)
        var remaining = limit
        while (true) {
            coroutineContext.ensureActive()
            val count = input.read(buffer)
            if (count < 0) break
            remaining -= count
            if (remaining < 0) throw IOException(context.getString(R.string.storage_image_space))
            output?.write(buffer, 0, count)
            digest?.update(buffer, 0, count)
        }
        return limit - remaining
    }

    /** Closing a document can finish a provider-side write. Check the published bytes through a fresh handle. */
    internal suspend fun writeVerified(source: File, output: OutputStream, reopen: () -> InputStream?) {
        val digest = MessageDigest.getInstance("SHA-256")
        val size = output.use { destination ->
            source.inputStream().use { input -> transfer(input, destination, digest) }
        }
        val expected = digest.digest()
        val verified = try {
            coroutineContext.ensureActive()
            val stored = reopen()?.use { transfer(it, null, digest, limit = size) }
            size > 0L && size == source.length() && stored == size && digest.digest().contentEquals(expected)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            throw IOException(context.getString(R.string.backup_unverified), failure)
        }
        if (!verified) throw IOException(context.getString(R.string.backup_unverified))
    }

    private suspend fun run(action: String, document: Uri? = null, requested: String? = null, code: CharArray? = null,
        progress: (Int) -> Unit = {}) {
        val stage = Files.createTempDirectory(paths.cache.toPath(), "dshu-image-").toFile()
        val home = action.startsWith("home-")
        val image = File(stage, if (home) "home.zip" else "image.dshu")
        try {
            progress(66)
            if (action == "prepare" || action == "rebuild") {
                if (paths.root.usableSpace < 1024L * 1024 * 1024)
                    throw IOException(context.getString(R.string.storage_image_space))
                for ((name, sha) in listOf("fedora.oci.tar.xz" to base, "packages.zip" to packages)) {
                    val digest = MessageDigest.getInstance("SHA-256")
                    context.assets.open(name).use { input ->
                        File(stage, name).outputStream().use { output -> transfer(input, output, digest) }
                    }
                    if (digest.digest().joinToString("") { "%02x".format(it) } != sha)
                        throw IOException(context.getString(R.string.fedora_checksum))
                }
            } else if (action == "import" || action == "home-import") {
                val input = context.contentResolver.openInputStream(requireNotNull(document))
                    ?: throw IOException(context.getString(R.string.file_read_error))
                input.use {
                    image.outputStream().use { output ->
                        transfer(it, output, limit = paths.root.usableSpace - 128L * 1024 * 1024)
                    }
                }
                if (home) {
                    try {
                        HomeArchive.decrypt(stage, image, requireNotNull(code))
                    } catch (cancel: CancellationException) {
                        throw cancel
                    } catch (full: HomeArchive.NoSpace) {
                        throw full
                    } catch (invalid: Exception) {
                        throw IOException(context.getString(R.string.home_invalid), invalid)
                    }
                }
            }
            progress(72)
            val log = File(stage, "task.log")
            val worker = if (home) listOf(File(paths.host, "home_backup.py").path, paths.root.path, stage.path, action)
                else listOf(File(paths.host, "system_image.py").path, paths.systems.path, stage.path, action, target, revision)
            val command = listOf(paths.python.path, "-I") + worker + listOfNotNull(requested)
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
                        message.contains("Insufficient space") || message.contains("No space left") ->
                            if (home) R.string.home_space else R.string.storage_image_space
                        action == "home-check" -> R.string.system_in_use
                        message.contains("MissingContent:") -> R.string.home_missing_content
                        action == "home-export" -> R.string.home_export_failed
                        home -> R.string.home_restore_failed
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
            if (action == "export" || action == "home-export") {
                if (home) HomeArchive.encrypt(stage, image, requireNotNull(code))
                coroutineContext.ensureActive()
                val uri = requireNotNull(document)
                val output = context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException(
                    context.getString(if (home) R.string.home_export_failed else R.string.image_export_failed))
                writeVerified(image, output) { context.contentResolver.openInputStream(uri) }
            }
            progress(100)
        } catch (full: HomeArchive.NoSpace) {
            throw IOException(context.getString(R.string.home_space), full)
        } finally {
            if (stage.parentFile == paths.cache) Files.walkFileTree(stage.toPath(), DeleteTree())
        }
    }
}
