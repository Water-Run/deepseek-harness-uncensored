package com.dshuai

import android.content.Context
import android.system.Os
import java.io.File
import java.io.IOException
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes
import kotlinx.coroutines.ensureActive
import kotlin.coroutines.coroutineContext

internal data class PrefixBackup(val file: File, val bytes: Long, val device: Long, val inode: Long)

internal data class StorageUsage(
    val free: Long, val apk: Long, val home: Long, val tools: Long, val host: Long,
    val system: Long, val shares: Long, val cache: Long, val history: List<PrefixBackup>,
    val backups: List<PrefixBackup>,
)

internal sealed interface StorageOperation {
    sealed interface Change : StorageOperation
    data class Export(val destination: android.net.Uri) : Change
    data class Import(val source: android.net.Uri) : Change
    data class Recover(val generation: PrefixBackup) : Change
    data object Rebuild : Change
    data object ClearShares : StorageOperation
    data object ClearCache : StorageOperation
    data class RemoveBackup(val backup: PrefixBackup) : StorageOperation
}

/** All paths are app-owned. Neither the WebView nor the calling file row can supply a deletion path. */
internal class LocalStorage(private val context: Context, private val paths: RuntimePaths) {
    private val backupPattern = Regex("""\.usr-backup-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}""")
    private val temporaryImage = Regex("""dshu-image-[A-Za-z0-9_-]+""")

    private fun scratchDirectories() = paths.cache.listFiles().orEmpty().filter {
        temporaryImage.matches(it.name) && Files.isDirectory(it.toPath(), NOFOLLOW_LINKS)
    }

    private suspend fun bytes(dir: File): Long {
        if (Files.notExists(dir.toPath(), NOFOLLOW_LINKS)) return 0
        val scope = coroutineContext
        var size = 0L
        Files.walkFileTree(dir.toPath(), object : SimpleFileVisitor<Path>() {
            override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
                scope.ensureActive()
                size += attrs.size()
                return FileVisitResult.CONTINUE
            }
            override fun visitFileFailed(file: Path, exc: IOException): FileVisitResult {
                if (exc is java.nio.file.NoSuchFileException || exc is java.nio.file.AccessDeniedException)
                    return FileVisitResult.CONTINUE
                throw exc
            }
        })
        return size
    }

    suspend fun usage(): StorageUsage {
        val backups = paths.root.listFiles().orEmpty().filter {
            backupPattern.matches(it.name) && Files.isDirectory(it.toPath(), NOFOLLOW_LINKS)
        }.map { file ->
            val stat = Os.lstat(file.path)
            PrefixBackup(file, bytes(file), stat.st_dev, stat.st_ino)
        }.sortedByDescending { it.file.lastModified() }
        val active = paths.system
        val history = paths.systems.listFiles().orEmpty().filter {
            it != active && Regex("system-[0-9a-f]{32}").matches(it.name) && Files.isDirectory(it.toPath(), NOFOLLOW_LINKS)
        }.map { dir ->
            val stat = Os.lstat(dir.path)
            PrefixBackup(dir, bytes(dir), stat.st_dev, stat.st_ino)
        }.sortedByDescending { it.file.lastModified() }
        val cache = bytes(File(paths.cache, "WebView")) + scratchDirectories().sumOf { bytes(it) }
        return StorageUsage(paths.root.usableSpace, File(context.applicationInfo.sourceDir).length(),
            bytes(paths.home), bytes(paths.prefix), bytes(paths.host), active?.let { bytes(it) } ?: 0L,
            bytes(paths.shares), cache, history, backups)
    }

    suspend fun perform(operation: StorageOperation) {
        paths.checkRoot()
        when (operation) {
            is StorageOperation.Import -> SystemImages(context, paths).importFrom(operation.source)
            is StorageOperation.Export -> SystemImages(context, paths).exportTo(operation.destination)
            is StorageOperation.Rebuild -> SystemImages(context, paths).rebuild()
            is StorageOperation.Recover -> {
                checkBackup(operation.generation, recovering = true)
                SystemImages(context, paths).restore(operation.generation.file.name)
            }
            StorageOperation.ClearShares -> {
                if (Files.isDirectory(paths.shares.toPath(), NOFOLLOW_LINKS)) {
                    Files.walkFileTree(paths.shares.toPath(), DeleteTree())
                }
            }
            StorageOperation.ClearCache -> {
                for (scratch in scratchDirectories()) Files.walkFileTree(scratch.toPath(), DeleteTree())
            }
            is StorageOperation.RemoveBackup -> {
                checkBackup(operation.backup)
                Files.walkFileTree(operation.backup.file.toPath(), DeleteTree())
            }
        }
    }

    private fun checkBackup(backup: PrefixBackup, recovering: Boolean = false) {
        val dir = backup.file
        val boot = dir.parentFile == paths.root && backupPattern.matches(dir.name)
        val system = dir.parentFile == paths.systems && Regex("system-[0-9a-f]{32}").matches(dir.name) &&
            (paths.system?.let { it != dir } ?: recovering)
        check(boot || system)
        val now = Os.lstat(dir.path)
        check(now.st_dev == backup.device && now.st_ino == backup.inode &&
            Files.isDirectory(dir.toPath(), NOFOLLOW_LINKS))
    }
}
