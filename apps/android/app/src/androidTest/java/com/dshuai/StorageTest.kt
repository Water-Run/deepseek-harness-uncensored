package com.dshuai

import android.content.ContextWrapper
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Synthetic files belong to this test. Never replace an existing distribution or a user's share cache. */
@RunWith(AndroidJUnit4::class)
class StorageTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    @Test fun interruptedSetupOnlyReclaimsPrivateWorkingCopies() = runBlocking {
        val root = Files.createTempDirectory(context.cacheDir.toPath(), "test-private-").toFile()
        val cache = File(root, "isolated-cache").apply { mkdir() }
        val local = object : ContextWrapper(context) {
            override fun getFilesDir() = root
            override fun getCacheDir() = cache
        }
        val paths = RuntimePaths(local, root)
        val storage = LocalStorage(local, paths)
        try {
            paths.checkRoot()
            val note = File(paths.home, "work/only-copy").apply { writeText("private") }
            fun system(tag: String) = File(paths.systems, "system-" + tag.repeat(32)).apply {
                assertTrue(mkdir())
                File(this, ".dshu-installing").writeText(name + "\n")
            }
            val active = system("a")
            val published = system("b").apply { File(this, "revision").writeText("working") }
            val interrupted = system("c")
            val mount = File(interrupted, "unused-mount").apply { mkdir() }
            android.system.Os.chmod(mount.path, 0)
            val unknown = system("d").apply { File(this, ".dshu-installing").writeText("other") }
            val previous = File(root, ".usr-backup-${UUID.randomUUID()}").apply { mkdir() }
            val home = File(root, ".home-backup-" + "f".repeat(32)).apply { mkdir() }
            val unrelated = File(root, ".host-project").apply { mkdir() }
            val staging = listOf(
                File(cache, "dshu-image-72816305"),
                File(root, ".home-incoming-" + "d".repeat(32)),
                File(root, ".usr-20899"), File(root, ".host-8805")
            )
            for (folder in staging) {
                assertTrue(folder.mkdir())
                Files.createSymbolicLink(File(folder, "link").toPath(), note.toPath())
                File(folder, "scratch").writeText("partial")
            }
            paths.selector.writeText("ambiguous")
            storage.clearStaging()
            assertTrue(staging.none { it.exists() })
            assertTrue(interrupted.isDirectory)
            paths.selector.writeText(active.name)
            val inventory = storage.inventory()
            assertTrue(inventory.history.none { it.file == interrupted })
            assertTrue(storage.measure(inventory).cache > 0)
            storage.clearStaging()
            storage.clearStaging()
            assertFalse(interrupted.exists())
            assertTrue(listOf(active, published, unknown, previous, home, unrelated).all { it.isDirectory })
            assertEquals(active, paths.system)
            assertEquals("private", note.readText())
        } finally {
            Files.walkFileTree(root.toPath(), DeleteTree())
        }
    }

    @Test fun exportChecksTheClosedDocumentBeforeReportingSuccess() = runBlocking {
        val images = SystemImages(context, RuntimePaths(context))
        val sample = File.createTempFile("verify-backup-", ".zip", context.cacheDir)
        val bytes = ByteArray(300_091) { (it % 233).toByte() }
        try {
            sample.writeBytes(bytes)
            var closed = false
            val stored = object : ByteArrayOutputStream() {
                override fun close() {
                    super.close()
                    closed = true
                }
            }
            images.writeVerified(sample, stored) {
                assertTrue(closed)
                stored.toByteArray().inputStream()
            }
            assertArrayEquals(bytes, stored.toByteArray())
            for (invalid in listOf(null, bytes.copyOf(7), bytes + 0, bytes.copyOf().apply { this[200_000] = -1 })) {
                val failure = runCatching {
                    images.writeVerified(sample, ByteArrayOutputStream()) { invalid?.inputStream() }
                }.exceptionOrNull()
                assertTrue(failure is IOException)
                assertEquals(context.getString(R.string.backup_unverified), failure?.message)
            }
            val rejected = runCatching {
                images.writeVerified(sample, ByteArrayOutputStream()) { throw SecurityException("write only") }
            }.exceptionOrNull()
            assertEquals(context.getString(R.string.backup_unverified), rejected?.message)
            assertArrayEquals(bytes, sample.readBytes())
        } finally {
            Files.deleteIfExists(sample.toPath())
        }
    }

    @Test fun cacheAndBackupCleanupNeverFollowLinksOrAcceptAnotherDirectory() = runBlocking {
        val cache = Files.createTempDirectory(context.cacheDir.toPath(), "storage-test-").toFile()
        val testContext = object : ContextWrapper(context) {
            override fun getCacheDir() = cache
        }
        val paths = RuntimePaths(testContext)
        paths.checkRoot()
        val storage = LocalStorage(testContext, paths)
        val preserved = File(cache, "kept")
        val backup = File(paths.root, ".usr-backup-${UUID.randomUUID()}")
        try {
            preserved.writeText("preserve")
            assertTrue(paths.shares.mkdir())
            Files.createSymbolicLink(File(paths.shares, "link").toPath(), preserved.toPath())
            File(paths.shares, "copy").writeText("temporary")
            storage.perform(StorageOperation.ClearShares)
            assertFalse(paths.shares.exists())
            assertEquals("preserve", preserved.readText())
            val pending = Files.createTempDirectory(cache.toPath(), "dshu-image-")
            Files.createSymbolicLink(pending.resolve("link"), preserved.toPath())
            storage.perform(StorageOperation.ClearCache)
            assertFalse(Files.exists(pending))
            assertEquals("preserve", preserved.readText())
            assertTrue(backup.mkdir())
            Files.createSymbolicLink(File(backup, "link").toPath(), preserved.toPath())
            val inventory = storage.inventory()
            val record = inventory.backups.single { it.file == backup }
            assertTrue(storage.measure(inventory).backups.getValue(record) > 0)
            for (wrong in listOf(record.copy(file = paths.home), record.copy(inode = record.inode + 1))) {
                try {
                    storage.perform(StorageOperation.RemoveBackup(wrong))
                    fail("Expected a stale or out-of-scope backup to be rejected")
                } catch (refused: IllegalStateException) {
                    assertTrue(backup.isDirectory)
                }
            }
            storage.perform(StorageOperation.RemoveBackup(record))
            assertFalse(backup.exists())
            assertEquals("preserve", preserved.readText())
        } finally {
            if (backup.exists()) Files.walkFileTree(backup.toPath(), DeleteTree())
            Files.walkFileTree(cache.toPath(), DeleteTree())
        }
    }

    @Test fun workspaceSurvivesAnOfflineImageExportRestoreAndRollback() = runBlocking {
        val paths = RuntimePaths(context)
        Bootstrap(context, paths).prepare(false) {}
        val original = requireNotNull(paths.system)
        val id = UUID.randomUUID().toString()
        val workspace = Files.createTempDirectory(paths.home.toPath(), "项目 with spaces-").toFile()
        val note = File(workspace, "note.txt")
        val image = File(context.cacheDir, "$id.dshu")
        val uri = android.net.Uri.fromFile(image)
        val images = SystemImages(context, paths)
        val systemNote = File(requireNotNull(paths.linux), "etc/$id")
        val backing = File(requireNotNull(paths.linux), ".l2s/.l2s.${id}0001.0002")
        try {
            note.writeText("personal")
            systemNote.writeText("original")
            Files.createDirectories(backing.parentFile!!.toPath())
            Files.write(backing.toPath(), "private copy from a previous home".toByteArray())
            val proc = paths.process(workspace, "/bin/bash", "-ec",
                """test "$(cat note.txt)" = personal && printf shared > note.txt""").start()
            assertTrue(proc.waitFor(60, TimeUnit.SECONDS))
            assertEquals(0, proc.exitValue())
            assertEquals("shared", note.readText())
            images.exportTo(uri)
            assertTrue(image.length() > 0)
            systemNote.writeText("later")
            images.importFrom(uri)
            val restored = requireNotNull(paths.system)
            assertNotEquals(original, restored)
            assertEquals("original", File(requireNotNull(paths.linux), "etc/$id").readText())
            assertFalse(File(requireNotNull(paths.linux), ".l2s/${backing.name}").exists())
            assertEquals("private copy from a previous home", backing.readText())
            assertEquals("shared", note.readText())
            val storage = LocalStorage(context, paths)
            val revision = File(restored, "revision")
            revision.writeText("older-package-set")
            assertEquals(restored.name, storage.inventory().pendingUpgrade)
            storage.perform(StorageOperation.Resume(restored.name))
            assertNull(storage.inventory().pendingUpgrade)
            images.prepare {}
            assertEquals(restored, paths.system)
            revision.writeText("older-package-set")
            images.restore(original.name)
            images.restore(restored.name)
            assertFalse(images.updatePending(restored))
            images.prepare {}
            assertEquals(restored, paths.system)
            assertEquals("original", File(requireNotNull(paths.linux), "etc/$id").readText())
            images.restore(original.name)
            assertEquals("later", systemNote.readText())
            assertEquals("shared", note.readText())
            image.writeText("unfinished image")
            try {
                images.importFrom(uri)
                fail("Invalid images cannot become current")
            } catch (refused: java.io.IOException) {
                assertEquals(original, paths.system)
                assertEquals("later", systemNote.readText())
            }
            val copy = storage.inventory().history.single { it.file == restored }
            storage.perform(StorageOperation.RemoveBackup(copy))
        } finally {
            Files.deleteIfExists(backing.toPath())
            Files.deleteIfExists(systemNote.toPath())
            Files.deleteIfExists(image.toPath())
            Files.walkFileTree(workspace.toPath(), DeleteTree())
        }
    }
}
