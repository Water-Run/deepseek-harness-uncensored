package com.dshuai

import java.nio.file.FileAlreadyExistsException
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.util.UUID

/**
 * Android refuses hard links, so PRoot stores `name -> .l2s.<id>0001 -> .l2s.<id>0001.0002`, where the last
 * number counts the names. Fedora sees regular files. The app reads the same tree without PRoot and must
 * neither show these links nor add or remove a name behind the back of that count.
 */
internal object HardLinks {
    /** Where the home and the Fedora system each keep these contents. */
    const val STORE = ".l2s"
    private const val PREFIX = "$STORE."
    private val record = Regex("""\.l2s\..+\d{4}""", RegexOption.DOT_MATCHES_ALL)
    private val counted = Regex("""(.+)\.(\d{4,9})""", RegexOption.DOT_MATCHES_ALL)

    private class Chain(val record: Path, val content: Path, val names: Int)

    /** The regular file behind an emulated hard link, or null for every other path. */
    fun content(path: Path): Path? = chain(path)?.content

    /** PRoot keeps its own entries out of directory listings. */
    fun internal(path: Path): Boolean {
        val name = path.fileName?.toString() ?: return false
        if (!name.startsWith(PREFIX)) return false
        if (Files.isSymbolicLink(path)) return record.matches(name) && resolve(path) != null
        val owner = counted.matchEntire(name)?.groupValues?.get(1) ?: return false
        return record.matches(owner) && resolve(path.resolveSibling(owner))?.content == path
    }

    /** Remove one public name and release its contents with the last one. */
    fun delete(path: Path) {
        val chain = chain(path)
        Files.delete(path)
        if (chain != null) release(chain)
    }

    /** Give this name new contents in one step. */
    fun replace(source: Path, path: Path) {
        val chain = chain(path)
        Files.move(source, path, ATOMIC_MOVE, REPLACE_EXISTING)
        if (chain != null) release(chain)
    }

    private fun chain(path: Path): Chain? {
        if (path.fileName.toString().startsWith(PREFIX) || !Files.isSymbolicLink(path)) return null
        val target = Files.readSymbolicLink(path)
        if (!target.isAbsolute || !record.matches(target.fileName?.toString() ?: return null)) return null
        return resolve(target)
    }

    private fun resolve(record: Path): Chain? {
        if (!Files.isSymbolicLink(record)) return null
        val content = Files.readSymbolicLink(record)
        val match = counted.matchEntire(content.fileName?.toString() ?: return null) ?: return null
        if (content.parent != record.parent || match.groupValues[1] != record.fileName.toString() ||
            !Files.isRegularFile(content, NOFOLLOW_LINKS)) return null
        return Chain(record, content, match.groupValues[2].toInt())
    }

    private fun release(chain: Chain) {
        if (chain.names <= 1) {
            Files.deleteIfExists(chain.record)
            Files.deleteIfExists(chain.content)
            return
        }
        // A count that is too high only keeps the contents longer. Never replace a file already in the way.
        val content = chain.record.resolveSibling("%s.%04d".format(chain.record.fileName, chain.names - 1))
        if (Files.exists(content, NOFOLLOW_LINKS)) return
        val pending = chain.record.resolveSibling(".dshu-link-" + UUID.randomUUID())
        Files.createSymbolicLink(pending, content)
        try {
            Files.move(chain.content, content)
            Files.move(pending, chain.record, ATOMIC_MOVE, REPLACE_EXISTING)
        } catch (exists: FileAlreadyExistsException) {
            return
        } finally {
            Files.deleteIfExists(pending)
        }
    }
}
