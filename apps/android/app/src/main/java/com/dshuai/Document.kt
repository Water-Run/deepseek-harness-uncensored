package com.dshuai

import android.system.Os
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

internal const val MAX_TEXT = 2 * 1024 * 1024
internal const val MAX_HEAD = 512
private val images = setOf("png", "jpg", "jpeg", "gif", "bmp", "avif", "heic", "webp", "svg")
private val media = setOf("mp4", "mkv", "webm", "mp3", "flac", "ogg", "wav", "m4a", "opus", "aac")
private val archives = setOf("zip", "tar", "gz", "xz", "tgz", "txz")
internal val grammars = mapOf(
    "kt" to "kotlin", "kts" to "kotlin", "py" to "python", "java" to "java", "ts" to "typescript",
    "tsx" to "tsx", "js" to "javascript", "mjs" to "javascript", "cjs" to "javascript",
    "jsx" to "javascript", "json" to "json", "toml" to "toml", "yml" to "yaml", "yaml" to "yaml",
    "css" to "css", "html" to "html", "htm" to "html", "sh" to "shellscript", "bash" to "shellscript",
    "fish" to "fish", "c" to "c", "h" to "c", "cpp" to "cpp", "hpp" to "cpp", "go" to "go",
    "rs" to "rust", "lua" to "lua", "zig" to "zig", "nim" to "nim", "nims" to "nim", "nimble" to "nim",
    "md" to "markdown", "markdown" to "markdown", "sql" to "sql", "rb" to "ruby", "php" to "php", "xml" to "xml"
)

internal fun isArchive(path: Path) = path.toFile().extension.lowercase() in archives
internal fun isImage(path: Path) = path.toFile().extension.lowercase() in images

internal fun iconFor(item: FileItem): Int = when {
    item.directory -> R.drawable.ic_file_directory
    item.link -> R.drawable.ic_file_generic
    item.type in archives -> R.drawable.ic_file_archive
    item.type in images -> R.drawable.ic_file_image
    item.type in setOf("mp4", "mkv", "webm") -> R.drawable.ic_file_video
    item.type in media -> R.drawable.ic_file_audio
    item.type == "pdf" -> R.drawable.ic_file_pdf
    item.type in grammars -> R.drawable.ic_file_code
    item.type in setOf("txt", "log", "csv") -> R.drawable.ic_file_text
    else -> R.drawable.ic_file_generic
}

internal sealed interface Document {
    data object Picture : Document
    data object Media : Document
    data object Pdf : Document
    data object Archive : Document
    class Text(val bytes: ByteArray, val value: String) : Document
    class Binary(val head: ByteArray) : Document
}

private fun readBounded(path: Path, limit: Int): ByteArray = Files.newInputStream(path).buffered().use { stream ->
    val buffer = ByteArray(limit)
    var length = 0
    while (length < limit) {
        val count = stream.read(buffer, length, limit - length)
        if (count < 0) break
        length += count
    }
    buffer.copyOf(length)
}

internal fun readDocument(path: Path): Document {
    val head = readBounded(path, MAX_HEAD)
    val marker = head.toString(Charsets.ISO_8859_1)
    val type = path.toFile().extension.lowercase()
    when {
        marker.startsWith("%PDF-") || type == "pdf" -> return Document.Pdf
        marker.startsWith("GIF8") || marker.startsWith("\u0089PNG") || marker.startsWith("\u00ff\u00d8\u00ff") ||
            marker.startsWith("RIFF") && marker.startsWith("WEBP", 8) || type in images -> return Document.Picture
        marker.startsWith("ID3") || marker.startsWith("fLaC") || marker.startsWith("OggS") ||
            marker.startsWith("ftyp", 4) || type in media -> return Document.Media
        marker.startsWith("PK\u0003\u0004") || type in archives -> return Document.Archive
        head.contains(0) || Files.size(path) > MAX_TEXT -> return Document.Binary(head)
    }
    val bytes = readBounded(path, MAX_TEXT + 1)
    if (bytes.size > MAX_TEXT || bytes.contains(0)) return Document.Binary(head)
    return try {
        Document.Text(bytes, Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString())
    } catch (binary: CharacterCodingException) { Document.Binary(head) }
}

/** Compare the complete original before atomically replacing a regular file, preserving its mode. */
internal fun saveDocument(path: Path, original: ByteArray, bytes: ByteArray): Boolean {
    if (Files.isSymbolicLink(path) || !Files.isRegularFile(path)) return false
    val permissions = Os.stat(path.toString()).st_mode and 511
    val temp = Files.createTempFile(path.parent, ".dshu-", ".tmp")
    try {
        FileOutputStream(temp.toFile()).use { it.write(bytes); it.fd.sync() }
        Os.chmod(temp.toString(), permissions)
        if (!readBounded(path, original.size + 1).contentEquals(original)) return false
        Files.move(temp, path, ATOMIC_MOVE, REPLACE_EXISTING)
        return true
    } finally {
        Files.deleteIfExists(temp)
    }
}

internal fun hexSummary(head: ByteArray) = head.asList().chunked(16).mapIndexed { row, bytes ->
    val hex = bytes.joinToString(" ") { "%02x".format(it) }.padEnd(47)
    val ascii = bytes.joinToString("") { if (it in 32..126) it.toInt().toChar().toString() else "." }
    "%04x  %s  %s".format(row * 16, hex, ascii)
}.joinToString("\n")
