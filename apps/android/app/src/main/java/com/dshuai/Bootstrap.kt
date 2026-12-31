package com.dshuai

import android.content.Context
import android.system.Os
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardOpenOption
import java.security.DigestInputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.zip.ZipInputStream
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.ensureActive

/** Only signed APK assets can supply executables. A failed extraction never replaces a working tree. */
internal class Bootstrap(private val context: Context, private val paths: RuntimePaths) {
    private data class Payload(val dir: File, val hash: String, val bytes: Long)

    private fun payload(dir: File): Payload {
        val line = context.assets.open("${dir.name}.sha256").bufferedReader().use { it.readLine() }
        val (digest, bytes) = line.split(' ')
        return Payload(dir, digest, bytes.toLong())
    }

    suspend fun prepare(repair: Boolean, progress: (Int) -> Unit) {
        paths.checkRoot()
        LocalStorage(context, paths).clearStaging()
        val pending = listOf(payload(paths.prefix), payload(paths.host)).filter {
            val marker = File(it.dir, ".installed")
            val complete = if (it.dir == paths.host) paths.cli.isFile && paths.launcher.canExecute() &&
                File(paths.host, "home_backup.py").isFile && File(paths.host, "system_image.py").isFile &&
                File(paths.host, "supervise.py").isFile && File(paths.host, "android.overlay.yml").isFile
                else paths.python.canExecute()
            check(!Files.isSymbolicLink(it.dir.toPath()))
            repair || !complete || !Files.isRegularFile(marker.toPath(), java.nio.file.LinkOption.NOFOLLOW_LINKS) ||
                marker.length() != it.hash.length.toLong() || marker.readText() != it.hash
        }
        val total = pending.sumOf { it.bytes }
        if (pending.isNotEmpty()) {
            val required = total + 128L * 1024 * 1024
            if (paths.root.usableSpace < required) {
                throw IOException(context.getString(R.string.storage_low, required / 1_000_000))
            }
        }
        var completed = 0L
        var percent = -1
        for (item in pending) {
            val stage = Files.createTempDirectory(paths.root.toPath(), ".${item.dir.name}-").toFile()
            try {
                unpack(item, stage) {
                    completed += it
                    val next = (completed * 65 / total).toInt()
                    if (next != percent) {
                        percent = next
                        progress(percent)
                    }
                }
                File(stage, ".installed").writeText(item.hash)
                coroutineContext.ensureActive()
                val old = File(paths.root, ".${item.dir.name}-backup-${UUID.randomUUID()}")
                if (item.dir.exists()) Os.rename(item.dir.path, old.path)
                try {
                    Os.rename(stage.path, item.dir.path)
                } catch (failure: Exception) {
                    if (old.exists()) Os.rename(old.path, item.dir.path)
                    throw failure
                }
                // A replaced prefix may contain user packages and PRoot distributions.
                if (item.dir == paths.host && old.exists()) removeTree(old)
            } finally {
                if (stage.exists()) removeTree(stage)
            }
        }
        SystemImages(context, paths).prepare(progress)
    }

    private suspend fun unpack(payload: Payload, stage: File, advance: (Int) -> Unit) {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        val links = mutableListOf<Pair<File, String>>()
        var total = 0L
        context.assets.open("${payload.dir.name}.zip").buffered(buffer.size).use { input ->
            val stream = DigestInputStream(input, digest)
            ZipInputStream(stream).use { archive ->
                while (true) {
                    coroutineContext.ensureActive()
                    val entry = archive.nextEntry ?: break
                    val relative = entry.name.drop(2)
                    require(entry.name.getOrNull(1) == '/' && relative.split('/').none { it in listOf("", ".", "..") })
                    val target = File(stage, relative)
                    val parent = target.parentFile!!
                    if (!parent.isDirectory && !parent.mkdirs()) throw IOException(parent.path)
                    when (entry.name.first()) {
                        'l' -> {
                            val link = archive.readBytes()
                            require(link.size <= 4096)
                            val destination = link.toString(Charsets.UTF_8)
                            require(!File(destination).isAbsolute && File(parent, destination).normalize().startsWith(stage))
                            links.add(target to destination)
                            total += link.size
                            advance(link.size)
                        }
                        'x', 'f' -> {
                            Files.newOutputStream(target.toPath(), StandardOpenOption.CREATE_NEW).use { output ->
                                while (true) {
                                    val count = archive.read(buffer)
                                    if (count == -1) break
                                    total += count
                                    require(total <= payload.bytes)
                                    output.write(buffer, 0, count)
                                    advance(count)
                                }
                            }
                            Os.chmod(target.path, if (entry.name[0] == 'x') 448 else 384)
                        }
                        else -> throw IOException(entry.name)
                    }
                }
                // ZipInputStream stops at the central directory. Hash the remaining archive bytes too.
                while (stream.read(buffer) != -1) coroutineContext.ensureActive()
            }
        }
        require(total == payload.bytes && digest.digest().joinToString("") { "%02x".format(it) } == payload.hash)
        for ((link, destination) in links) Os.symlink(destination, link.path)
    }

    private fun removeTree(dir: File) {
        require(dir.parentFile == paths.root && dir.name.startsWith("."))
        Files.walkFileTree(dir.toPath(), DeleteTree())
    }
}

/** Only files removed from a live home or system give up a hard link. An old copy still names the live contents. */
internal class DeleteTree(private val live: Boolean = false) : java.nio.file.SimpleFileVisitor<java.nio.file.Path>() {
    override fun visitFileFailed(file: java.nio.file.Path, exc: IOException): java.nio.file.FileVisitResult {
        // A failed PRoot transaction can leave an empty, mode-000 bind point. Never follow or chmod it.
        if (exc !is java.nio.file.AccessDeniedException ||
            !Files.isDirectory(file, java.nio.file.LinkOption.NOFOLLOW_LINKS)) throw exc
        Files.delete(file)
        return java.nio.file.FileVisitResult.CONTINUE
    }

    override fun visitFile(file: java.nio.file.Path, attrs: java.nio.file.attribute.BasicFileAttributes): java.nio.file.FileVisitResult {
        if (live) HardLinks.delete(file) else Files.delete(file)
        return java.nio.file.FileVisitResult.CONTINUE
    }

    override fun postVisitDirectory(dir: java.nio.file.Path, error: IOException?): java.nio.file.FileVisitResult {
        if (error != null) throw error
        Files.delete(dir)
        return java.nio.file.FileVisitResult.CONTINUE
    }
}
