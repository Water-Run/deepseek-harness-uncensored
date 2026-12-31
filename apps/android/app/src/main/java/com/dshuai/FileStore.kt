/*
 * Directory order and the breadcrumb history adapt FileSortOptions and TrailData
 * from Material Files, copyright 2018 Hai Zhang. GPL-3.0-or-later.
 */
package com.dshuai

import android.net.Uri
import android.provider.OpenableColumns
import android.system.Os
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.attribute.BasicFileAttributes
import java.text.Collator
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

internal enum class Sort(val label: Int) {
    NAME(R.string.sort_name), TYPE(R.string.sort_type), SIZE(R.string.sort_size), MODIFIED(R.string.sort_time)
}

internal data class FileItem(val path: Path, val name: String, val directory: Boolean, val link: Boolean,
    val size: Long, val modified: Long) {
    val type get() = name.substringAfterLast('.', "").lowercase()
}

/** Protect the app's session/credential store, the hard-link contents and the backup root from deletion or relocation. */
internal fun isProtectedHomePath(path: Path, home: Path): Boolean {
    val normalized = path.normalize()
    val base = home.normalize()
    return normalized == base.resolve(".dsh-uncensored") || normalized == base.resolve("work") ||
        normalized.startsWith(base.resolve(HardLinks.STORE))
}

/** Keep raw NIO paths for operations, even if a directory contains non-UTF-8 names. */
internal class FileStore(private val context: android.content.Context, val paths: RuntimePaths) {
    val home = paths.home.toPath()
    val appData get() = home.resolve(".dsh-uncensored")
    val prefix get() = (paths.linux ?: File(paths.systems, "unavailable")).toPath()
    val roots get() = listOf(home, prefix)
    private val error get() = IOException(context.getString(R.string.unsafe))

    /** A hard-linked file keeps its public name. Its contents must lie below the same roots. */
    fun checked(path: Path): Path {
        val content = HardLinks.content(path) ?: return located(path)
        located(content)
        return located(path.parent).resolve(path.fileName)
    }

    private fun located(path: Path): Path {
        val actual = path.toRealPath()
        for (root in roots) {
            if (!Files.isDirectory(root, NOFOLLOW_LINKS)) continue
            val real = root.toRealPath()
            if (!Files.isSymbolicLink(root) && actual.startsWith(real)) return root.resolve(real.relativize(actual))
        }
        throw error
    }

    fun child(parent: Path, name: String): Path {
        if (name.isBlank() || name in listOf(".", "..") || '/' in name || '\u0000' in name) throw error
        val path = checked(parent).resolve(name)
        if (Files.exists(path, NOFOLLOW_LINKS)) throw IOException(context.getString(R.string.exists))
        return path
    }

    /** Fedora's symbolic links. A hard-linked file is an ordinary file there. */
    fun isLink(path: Path) = Files.isSymbolicLink(path) && HardLinks.content(path) == null

    fun list(directory: Path, hidden: Boolean, sort: Sort, descending: Boolean): List<FileItem> {
        val collator = Collator.getInstance()
        var ordering = compareBy<FileItem> { it.name.startsWith('.') || it.name.startsWith('#') }
            .thenComparator { a, b -> collator.compare(a.name, b.name) }
        ordering = when (sort) {
            Sort.NAME -> ordering
            Sort.TYPE -> compareBy<FileItem> { it.type }.then(ordering)
            Sort.SIZE -> compareBy<FileItem> { it.size }.then(ordering)
            Sort.MODIFIED -> compareBy<FileItem> { it.modified }.then(ordering)
        }
        if (descending) ordering = ordering.reversed()
        val result = mutableListOf<FileItem>()
        Files.newDirectoryStream(checked(directory)).use { stream ->
            for (path in stream) {
                val name = path.fileName.toString()
                if (!hidden && name.startsWith('.') || HardLinks.internal(path)) continue
                val attributes = try {
                    Files.readAttributes(HardLinks.content(path) ?: path, BasicFileAttributes::class.java, NOFOLLOW_LINKS)
                } catch (gone: java.nio.file.NoSuchFileException) { continue }
                result += FileItem(path, name, attributes.isDirectory, attributes.isSymbolicLink,
                    attributes.size(), attributes.lastModifiedTime().toMillis())
            }
        }
        return result.sortedWith(compareByDescending<FileItem> { it.directory }.then(ordering))
    }

    fun checkSource(path: Path, allowProtected: Boolean = false) {
        if (path in roots || checked(path.parent) != path.parent) throw error
        if (!allowProtected && (isProtectedHomePath(path, home) || path.startsWith(prefix.resolve(HardLinks.STORE)))) throw IOException(context.getString(R.string.protected_item))
    }

    private fun atomicCopyRegularFile(source: Path, target: Path) {
        val temp = Files.createTempFile(target.parent, ".dshu-copy-", null)
        try {
            Files.newInputStream(source).use { input ->
                FileOutputStream(temp.toFile()).use { output ->
                    input.copyTo(output)
                    output.fd.sync()
                }
            }
            Os.chmod(temp.toString(), Os.stat(source.toString()).st_mode and 511)
            Files.setLastModifiedTime(temp, Files.getLastModifiedTime(source))
            Files.move(temp, target, ATOMIC_MOVE)
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    private fun copyEntry(source: Path, target: Path) {
        if (isLink(source)) Files.createSymbolicLink(target, Files.readSymbolicLink(source))
        else {
            require(Files.isRegularFile(source))
            atomicCopyRegularFile(source, target)
        }
    }

    private fun copy(source: Path, target: Path) {
        if (!Files.isDirectory(source, NOFOLLOW_LINKS)) return copyEntry(source, target)
        Files.walkFileTree(source, object : SimpleFileVisitor<Path>() {
            override fun preVisitDirectory(dir: Path, attrs: BasicFileAttributes): FileVisitResult {
                Files.createDirectory(target.resolve(source.relativize(dir)))
                return FileVisitResult.CONTINUE
            }
            override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
                if (!HardLinks.internal(file)) copyEntry(file, target.resolve(source.relativize(file)))
                return FileVisitResult.CONTINUE
            }
            override fun postVisitDirectory(dir: Path, failure: IOException?): FileVisitResult {
                if (failure != null) throw failure
                Os.chmod(target.resolve(source.relativize(dir)).toString(), Os.stat(dir.toString()).st_mode and 511)
                return FileVisitResult.CONTINUE
            }
        })
    }

    /** Home and the Fedora system keep their hard-linked contents apart, like two file systems. */
    private fun volume(path: Path) = roots.first(path::startsWith)

    fun transfer(items: List<Path>, directory: Path, move: Boolean) {
        val plan = items.map { from ->
            checkSource(from, allowProtected = !move)
            val target = child(directory, from.fileName.toString())
            if (target.startsWith(from)) throw error
            from to target
        }
        for ((source, target) in plan) {
            if (move && volume(source) == volume(target)) {
                Files.move(source, target)
                continue
            }
            copy(source, target)
            if (move) Files.walkFileTree(source, DeleteTree(live = true))
        }
    }

    fun delete(items: List<Path>) {
        items.forEach { checkSource(it) }
        items.forEach { Files.walkFileTree(it, DeleteTree(live = true)) }
    }

    fun permissions(path: Path): String {
        checkSource(path)
        return ((if (isLink(path)) Os.lstat(path.toString()) else Os.stat(path.toString())).st_mode and 511).toString(8).padStart(3, '0')
    }

    fun chmod(path: Path, mode: String) {
        checkSource(path)
        if (isLink(path) || !mode.matches(Regex("[0-7]{3}"))) throw error
        Os.chmod(path.toString(), mode.toInt(8))
    }

    fun importDocuments(directory: Path, documents: List<Uri>) {
        val resolver = context.contentResolver
        for (uri in documents) {
            if (uri.scheme != "content") throw error
            val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                if (it.moveToFirst()) it.getString(0) else null
            } ?: throw error
            val target = child(directory, name)
            val temp = Files.createTempFile(directory, ".import-", null)
            try {
                resolver.openInputStream(uri)?.use { input ->
                    FileOutputStream(temp.toFile()).use { output ->
                        input.copyTo(output)
                        output.fd.sync()
                    }
                } ?: throw error
                Files.move(temp, target, ATOMIC_MOVE)
            } finally {
                Files.deleteIfExists(temp)
            }
        }
    }

    fun export(source: Path, uri: Uri) {
        val path = checked(source)
        if (uri.scheme != "content" || !Files.isRegularFile(path)) throw error
        Files.newInputStream(path).use { input ->
            context.contentResolver.openOutputStream(uri, "wt")?.use { input.copyTo(it) } ?: throw error
        }
    }

    fun share(source: Path): Uri {
        val path = checked(source)
        if (!Files.isRegularFile(path)) throw error
        val folder = File(paths.shares, UUID.randomUUID().toString())
        check(folder.mkdirs())
        val copy = File(folder, path.fileName.toString())
        Files.copy(path, copy.toPath())
        return androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.shared", copy)
    }

    suspend fun archive(directory: Path, action: String, name: String, items: List<String>): String = coroutineScope {
        val work = checked(directory)
        val target = if (action == "list") null else child(work, name)
        val temp = ".dshu-${UUID.randomUUID()}." + name.substringAfter('.', "zip")
        val params = when (action) {
            "pack" -> listOf(temp) + items
            "unpack" -> listOf(items.single(), temp)
            "list" -> listOf(name)
            else -> throw error
        }
        val task = ProcessBuilder(listOf("${paths.prefix}/bin/python", "-I", "${paths.host}/documents.py", action) + params)
        task.directory(work.toFile())
        task.environment().apply { clear(); putAll(paths.environment()) }
        task.redirectErrorStream(true)
        val process = task.start()
        val output = async(Dispatchers.IO) { process.inputStream.bufferedReader().use { it.readText() } }
        try {
            if (!process.waitFor(180, TimeUnit.SECONDS) || process.exitValue() != 0)
                throw IOException(context.getString(R.string.archive_failed))
            if (target != null) Files.move(work.resolve(temp), target)
            output.await()
        } finally {
            if (process.isAlive) process.destroyForcibly().waitFor()
            if (target != null && Files.exists(work.resolve(temp), NOFOLLOW_LINKS)) {
                Files.walkFileTree(work.resolve(temp), DeleteTree())
            }
        }
    }
}
