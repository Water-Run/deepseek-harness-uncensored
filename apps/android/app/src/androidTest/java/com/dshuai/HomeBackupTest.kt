package com.dshuai

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Use a synthetic home isolated from the actual app home and its account files. */
@RunWith(AndroidJUnit4::class)
class HomeBackupTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    @Test fun personalBackupRejectsWrongCodesAndDamageAndCanSwapBack() = runBlocking {
        val paths = RuntimePaths(context)
        Bootstrap(context, paths).prepare(false) {}
        val root = Files.createTempDirectory(paths.home.toPath(), "test-private-").toFile()
        val live = File(root, "home")
        val saved = File(root, "DSHU-home.zip")
        val code = HomeArchive.newCode()
        fun stage() = Files.createTempDirectory(root.toPath(), "stage-").toFile()
        fun worker(action: String, scratch: File, vararg args: String) {
            val process = ProcessBuilder(paths.python.path, "-I", File(paths.host, "home_backup.py").path,
                root.path, scratch.path, action, *args).apply {
                directory(scratch)
                redirectErrorStream(true)
                environment().apply { clear(); putAll(paths.environment()) }
            }.start()
            try {
                assertTrue(process.waitFor(45, TimeUnit.SECONDS))
                assertEquals(process.inputStream.bufferedReader().readText().takeLast(500), 0, process.exitValue())
            } finally {
                if (process.isAlive) process.destroyForcibly().waitFor()
            }
        }
        try {
            val note = File(live, "work/demo 中文/notes.md")
            val history = File(live, ".dsh-uncensored/test/session.jsonl")
            assertTrue(note.parentFile!!.mkdirs())
            assertTrue(history.parentFile!!.mkdirs())
            note.writeText("before")
            history.writeText("history")
            val alias = File(live, "work/session-copy")
            val ln = paths.process(live, "/usr/bin/ln", history.relativeTo(live).path, alias.relativeTo(live).path)
                .apply { environment()["HOME"] = live.path }.start()
            try {
                assertTrue(ln.waitFor(30, TimeUnit.SECONDS))
                assertEquals(ln.inputStream.bufferedReader().readText(), 0, ln.exitValue())
            } finally {
                if (ln.isAlive) ln.destroyForcibly().waitFor()
            }
            assertTrue(history.toPath().toRealPath().startsWith(live.toPath().toRealPath().resolve(HardLinks.STORE)))
            assertEquals("history", alias.readText())
            val link = File(live, "alias").toPath()
            Files.createSymbolicLink(link, live.toPath().relativize(note.toPath()))
            val outgoing = stage()
            worker("home-export", outgoing)
            HomeArchive.encrypt(outgoing, saved, code.copyOf())
            val bytes = saved.readBytes()
            assertFalse(bytes.toString(Charsets.ISO_8859_1).contains("notes.md"))
            assertFalse(bytes.toString(Charsets.ISO_8859_1).contains(".dsh-uncensored"))
            note.writeText("later")
            history.writeText("more")
            val damaged = File(root, "damaged.zip")
            damaged.writeBytes(bytes.copyOf().apply { this[size / 2] = (this[size / 2].toInt() xor 1).toByte() })
            for ((input, key) in listOf(saved to HomeArchive.newCode(), damaged to code.copyOf())) {
                try {
                    HomeArchive.decrypt(stage(), input, key)
                    fail("Invalid backup was accepted")
                } catch (refused: IOException) {
                    assertEquals("later", note.readText())
                    assertEquals("more", history.readText())
                }
            }
            val restored = stage()
            assertNull(HomeArchive.parse("partial"))
            val pasted = code.concatToString().lowercase().replace("-", " ")
            HomeArchive.decrypt(restored, saved, requireNotNull(HomeArchive.parse(pasted)))
            worker("home-import", restored)
            val backup = root.listFiles()!!.single { it.name.startsWith(".home-backup-") }
            assertEquals("before", note.readText())
            assertEquals("history", history.readText())
            assertEquals("history", alias.readText())
            assertFalse(Files.isSymbolicLink(history.toPath()))
            assertFalse(Files.isSymbolicLink(alias.toPath()))
            assertTrue(Files.isSymbolicLink(link))
            assertEquals("before", link.toFile().readText())
            assertEquals("later", File(backup, note.relativeTo(live).path).readText())
            worker("home-recover", restored, backup.name)
            assertEquals("later", note.readText())
            assertEquals("more", history.readText())
            assertEquals("before", File(backup, note.relativeTo(live).path).readText())
        } finally {
            code.fill('\u0000')
            Files.walkFileTree(root.toPath(), DeleteTree())
        }
    }
}
