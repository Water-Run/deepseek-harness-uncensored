package com.dshuai

import java.io.File
import java.io.IOException
import java.security.SecureRandom
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.ensureActive
import net.lingala.zip4j.ZipFile
import net.lingala.zip4j.model.ZipParameters
import net.lingala.zip4j.model.enums.AesKeyStrength
import net.lingala.zip4j.model.enums.CompressionMethod
import net.lingala.zip4j.model.enums.EncryptionMethod

/** Encrypt one compressed tar member so project names never appear in the ZIP directory. */
internal object HomeArchive {
    private const val ENTRY = "DSHU-home-v1.tar.gz"
    private const val ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    private const val GROUPS = 6
    private const val WIDTH = 5
    private const val MARGIN = 96L * 1024 * 1024

    fun newCode(): CharArray {
        val random = SecureRandom()
        return grouped(CharArray(GROUPS * WIDTH) { ALPHABET[random.nextInt(ALPHABET.length)] })
    }

    fun parse(value: CharSequence): CharArray? {
        val chars = CharArray(GROUPS * WIDTH)
        var count = 0
        for (ch in value) {
            if (ch == '-' || ch.isWhitespace()) continue
            if (count == chars.size || ch.uppercaseChar() !in ALPHABET) return null
            chars[count++] = ch.uppercaseChar()
        }
        return if (count == chars.size) grouped(chars) else null
    }

    private fun grouped(raw: CharArray): CharArray {
        var next = 0
        val result = CharArray(raw.size + GROUPS - 1) { index ->
            if ((index + 1) % (WIDTH + 1) == 0) '-' else raw[next++]
        }
        raw.fill('\u0000')
        return result
    }

    fun encrypt(stage: File, destination: File, code: CharArray) {
        val source = File(stage, ENTRY)
        if (source.length() + MARGIN > stage.usableSpace) throw NoSpace()
        check(!destination.exists())
        ZipFile(destination, code).use { zip ->
            zip.addFile(source, ZipParameters().apply {
                fileNameInZip = ENTRY
                compressionMethod = CompressionMethod.STORE
                isEncryptFiles = true
                encryptionMethod = EncryptionMethod.AES
                aesKeyStrength = AesKeyStrength.KEY_STRENGTH_256
            })
        }
    }

    suspend fun decrypt(stage: File, source: File, code: CharArray) {
        ZipFile(source, code).use { zip ->
            val entry = zip.fileHeaders.single()
            require(!zip.isSplitArchive && entry.fileName == ENTRY && !entry.isDirectory &&
                entry.isEncrypted && entry.encryptionMethod == EncryptionMethod.AES &&
                entry.aesExtraDataRecord?.aesKeyStrength == AesKeyStrength.KEY_STRENGTH_256 &&
                entry.aesExtraDataRecord?.compressionMethod == CompressionMethod.STORE &&
                entry.uncompressedSize in 1..source.length())
            if (entry.uncompressedSize + MARGIN > stage.usableSpace) throw NoSpace()
            val target = File(stage, ENTRY)
            check(target.createNewFile())
            zip.getInputStream(entry).use { input ->
                target.outputStream().use { output ->
                    var remaining = entry.uncompressedSize
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        coroutineContext.ensureActive()
                        val count = input.read(buffer)
                        if (count < 0) break
                        remaining -= count
                        require(remaining >= 0)
                        output.write(buffer, 0, count)
                    }
                    require(remaining == 0L)
                }
            }
        }
    }

    class NoSpace : IOException()
}
