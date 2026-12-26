package com.dshuai

import android.content.ContextWrapper
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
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
        try {
            note.writeText("personal")
            systemNote.writeText("original")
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
            Files.deleteIfExists(systemNote.toPath())
            Files.deleteIfExists(image.toPath())
            Files.walkFileTree(workspace.toPath(), DeleteTree())
        }
    }
}
