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
    private val nim = asset("nim.sha256")
    private val revision = "$target:$base:$packages:$nim"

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

    suspend fun exportTo(uri: Uri, progress: (Int) -> Unit = {}) = run("export", document = uri, progress = progress)
    suspend fun importFrom(uri: Uri, progress: (Int) -> Unit = {}) = run("import", document = uri, progress = progress)
    suspend fun restore(id: String, progress: (Int) -> Unit = {}) = run("rollback", requested = id, progress = progress)
    suspend fun resume(id: String, progress: (Int) -> Unit = {}) = run("resume", requested = id, progress = progress)
    suspend fun rebuild(progress: (Int) -> Unit = {}) = run("rebuild", progress = progress)
    suspend fun restoreHome(id: String, progress: (Int) -> Unit = {}) = run("home-recover", requested = id, progress = progress)
    suspend fun checkUnused(id: String) = run("home-check", requested = id)

    suspend fun personal(operation: StorageOperation.Personal, progress: (Int) -> Unit = {}) {
        val action = if (operation is StorageOperation.SaveHome) "home-export" else "home-import"
        run(action, operation.document, code = operation.code, progress = progress)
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
        // Bootstrap owns 0..65% during initial prepare; standalone storage tasks span the full 0..100% range.
        val prepareRange = action == "prepare"
        fun mapProgress(raw: Int): Int {
            val clamped = raw.coerceIn(0, 100)
            if (prepareRange) return clamped
            return (((clamped - 66).coerceAtLeast(0)) * 100 / 34).coerceIn(0, 100)
        }
        try {
            progress(if (prepareRange) 66 else 4)
            if (action == "prepare" || action == "rebuild") {
                if (paths.root.usableSpace < 3072L * 1024 * 1024)
                    throw IOException(context.getString(R.string.storage_image_space))
                // Skip staging the 52 MiB base OCI archive when upgrading an existing Fedora system in place.
                val needsBase = action == "rebuild" || paths.system == null
                val assets = buildList {
                    if (needsBase) add("fedora.oci.tar.xz" to base)
                    add("nim.tar.xz" to nim)
                    add("packages.zip" to packages)
                }
                for ((index, item) in assets.withIndex()) {
                    val (name, sha) = item
                    val digest = MessageDigest.getInstance("SHA-256")
                    context.assets.open(name).use { input ->
                        File(stage, name).outputStream().use { output -> transfer(input, output, digest) }
                    }
                    if (digest.digest().joinToString("") { "%02x".format(it) } != sha)
                        throw IOException(context.getString(R.string.fedora_checksum))
                    if (index == 0) progress(if (prepareRange) 68 else 8)
                    else if (index == 1) progress(if (prepareRange) 70 else 14)
                }
            } else if (action == "import" || action == "home-import") {
                val input = context.contentResolver.openInputStream(requireNotNull(document))
                    ?: throw IOException(context.getString(R.string.file_read_error))
                input.use {
                    image.outputStream().use { output ->
                        transfer(it, output, limit = paths.root.usableSpace - 128L * 1024 * 1024)
                    }
                }
                progress(28)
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
                    progress(42)
                }
            }
            progress(if (prepareRange) 72 else if (action == "rebuild") 20 else if (action == "import" || action == "home-import") 48 else 24)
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
                    if (android.os.SystemClock.elapsedRealtime() - started > 1_800_000)
                        throw IOException(context.getString(R.string.storage_timeout))
                    if (last < 97) {
                        val next = log.bufferedReader().useLines { lines ->
                            lines.fold(last) { current, line -> InkMotion.parsePrepareLogProgress(line, current) }
                        }
                        if (next > last) {
                            last = next
                            progress(mapProgress(next))
                        }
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
                    val damaged = Regex("DamagedFiles: (\\d+) (.*)").find(message)?.groupValues
                    throw IOException(if (damaged == null) context.getString(reason)
                        else context.getString(R.string.home_damaged, damaged[1].toInt(), damaged[2]))
                }
            } finally {
                if (process.isAlive) {
                    process.destroy()
                    if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroyForcibly().waitFor()
                }
            }
            if (action == "export" || action == "home-export") {
                progress(68)
                if (home) HomeArchive.encrypt(stage, image, requireNotNull(code))
                progress(80)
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
