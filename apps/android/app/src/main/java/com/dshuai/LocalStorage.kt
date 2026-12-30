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

internal data class LocalBackup(val file: File, val device: Long, val inode: Long)

internal data class StorageInventory(
    val free: Long, val active: File?, val shares: Boolean, val history: List<LocalBackup>,
    val backups: List<LocalBackup>, val homes: List<LocalBackup>, val pendingUpgrade: String?,
) {
    val allBackups get() = homes + history + backups
}

internal data class StorageSizes(
    val home: Long, val components: Long, val system: Long,
    val shares: Long, val cache: Long, val backups: Map<LocalBackup, Long>,
) {
    val total get() = home + components + system + shares + cache + backups.values.sum()
}

internal sealed interface StorageOperation {
    sealed interface Change : StorageOperation
    sealed interface ConfirmedChange : Change
    sealed class Personal(val document: android.net.Uri, val code: CharArray) : Change
    class SaveHome(destination: android.net.Uri, code: CharArray) : Personal(destination, code)
    class LoadHome(source: android.net.Uri, code: CharArray) : Personal(source, code)
    data class RestoreHome(val backup: LocalBackup) : ConfirmedChange
    data class Export(val destination: android.net.Uri) : Change
    data class Import(val source: android.net.Uri) : ConfirmedChange
    data class Recover(val generation: LocalBackup) : ConfirmedChange
    data class Resume(val id: String) : ConfirmedChange
    data object Rebuild : ConfirmedChange
    data object ClearShares : StorageOperation
    data object ClearCache : StorageOperation
    data class RemoveBackup(val backup: LocalBackup) : StorageOperation
}

/** All paths are app-owned. Neither the WebView nor the calling file row can supply a deletion path. */
internal class LocalStorage(private val context: Context, private val paths: RuntimePaths) {
    private val backupPattern = Regex("""\.(?:usr|host)-backup-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}""")
    private val temporaryRuntime = Regex("""\.(?:usr|host)--?[0-9]{1,20}""")
    private val temporaryImage = Regex("""dshu-image-[A-Za-z0-9_-]+""")
    private val homeBackup = Regex("""\.home-backup-[0-9a-f]{32}""")
    private val pendingHome = Regex("""\.home-incoming-[0-9a-f]{32}""")
    private val systemName = Regex("system-[0-9a-f]{32}")

    private fun installing(directory: File, active: File?): Boolean {
        if (directory == active || active == null && !Files.notExists(paths.selector.toPath(), NOFOLLOW_LINKS) ||
            !systemName.matches(directory.name) ||
            !Files.isDirectory(directory.toPath(), NOFOLLOW_LINKS) ||
            !Files.notExists(File(directory, "revision").toPath(), NOFOLLOW_LINKS)) return false
        val marker = File(directory, ".dshu-installing")
        return Files.isRegularFile(marker.toPath(), NOFOLLOW_LINKS) && marker.length() == directory.name.length + 1L &&
            marker.readText() == directory.name + "\n"
    }

    private fun scratchDirectories(): List<File> {
        val active = paths.system
        return paths.cache.listFiles().orEmpty().filter {
            temporaryImage.matches(it.name) && Files.isDirectory(it.toPath(), NOFOLLOW_LINKS)
        } + paths.root.listFiles().orEmpty().filter {
            (pendingHome.matches(it.name) || temporaryRuntime.matches(it.name)) && Files.isDirectory(it.toPath(), NOFOLLOW_LINKS)
        } + paths.systems.listFiles().orEmpty().filter { installing(it, active) }
    }

    /** Only call before bootstrap or under the service's exclusive storage operation. */
    suspend fun clearStaging() {
        for (scratch in scratchDirectories()) {
            coroutineContext.ensureActive()
            Files.walkFileTree(scratch.toPath(), DeleteTree())
        }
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

    private fun listBackups(parent: File, pattern: Regex, except: File? = null) =
        parent.listFiles().orEmpty().filter {
            it != except && pattern.matches(it.name) && Files.isDirectory(it.toPath(), NOFOLLOW_LINKS)
        }.map { dir ->
            val stat = Os.lstat(dir.path)
            LocalBackup(dir, stat.st_dev, stat.st_ino)
        }.sortedByDescending { it.file.lastModified() }

    fun inventory(): StorageInventory {
        val backups = listBackups(paths.root, backupPattern)
        val homes = listBackups(paths.root, homeBackup)
        val active = paths.system
        val history = listBackups(paths.systems, systemName, active).filterNot { installing(it.file, active) }
        return StorageInventory(paths.root.usableSpace, active, paths.shares.list()?.isNotEmpty() == true,
            history, backups, homes, active?.takeIf { paths.installed && SystemImages(context, paths).updatePending(it) }?.name)
    }

    suspend fun measure(inventory: StorageInventory): StorageSizes {
        val components = File(context.applicationInfo.sourceDir).length() + bytes(paths.prefix) + bytes(paths.host)
        val cache = bytes(File(paths.cache, "WebView")) + bytes(File(paths.cache, "updates")) +
            scratchDirectories().sumOf { bytes(it) }
        return StorageSizes(bytes(paths.home), components, inventory.active?.let { bytes(it) } ?: 0L,
            bytes(paths.shares), cache, inventory.allBackups.associateWith { bytes(it.file) })
    }

    suspend fun perform(operation: StorageOperation, progress: (Int) -> Unit = {}) {
        paths.checkRoot()
        when (operation) {
            is StorageOperation.Personal -> try {
                SystemImages(context, paths).personal(operation, progress)
            } finally {
                operation.code.fill('\u0000')
            }
            is StorageOperation.RestoreHome -> {
                checkBackup(operation.backup)
                check(operation.backup.file.parentFile == paths.root && homeBackup.matches(operation.backup.file.name))
                SystemImages(context, paths).restoreHome(operation.backup.file.name, progress)
            }
            is StorageOperation.Import -> {
                clearStaging()
                SystemImages(context, paths).importFrom(operation.source, progress)
            }
            is StorageOperation.Export -> SystemImages(context, paths).exportTo(operation.destination, progress)
            is StorageOperation.Resume -> SystemImages(context, paths).resume(operation.id, progress)
            is StorageOperation.Rebuild -> {
                clearStaging()
                SystemImages(context, paths).rebuild(progress)
            }
            is StorageOperation.Recover -> {
                checkBackup(operation.generation, recovering = true)
                SystemImages(context, paths).restore(operation.generation.file.name, progress)
            }
            StorageOperation.ClearShares -> {
                if (Files.isDirectory(paths.shares.toPath(), NOFOLLOW_LINKS)) {
                    Files.walkFileTree(paths.shares.toPath(), DeleteTree())
                }
            }
            StorageOperation.ClearCache -> {
                clearStaging()
                AppUpdater(context).clearAllCachedUpdates()
            }
            is StorageOperation.RemoveBackup -> {
                checkBackup(operation.backup)
                if (operation.backup.file.parentFile == paths.systems) {
                    SystemImages(context, paths).checkUnused(operation.backup.file.name)
                    checkBackup(operation.backup)
                }
                Files.walkFileTree(operation.backup.file.toPath(), DeleteTree())
            }
        }
    }

    private fun checkBackup(backup: LocalBackup, recovering: Boolean = false) {
        val dir = backup.file
        val local = dir.parentFile == paths.root && (backupPattern.matches(dir.name) || homeBackup.matches(dir.name))
        val system = dir.parentFile == paths.systems && systemName.matches(dir.name) &&
            (paths.system?.let { it != dir } ?: recovering)
        check(local || system)
        val now = Os.lstat(dir.path)
        check(now.st_dev == backup.device && now.st_ino == backup.inode &&
            Files.isDirectory(dir.toPath(), NOFOLLOW_LINKS))
    }
}
