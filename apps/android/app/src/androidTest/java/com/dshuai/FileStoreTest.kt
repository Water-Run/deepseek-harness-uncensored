package com.dshuai

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Exercises actual Android NIO, the packaged archive worker, and the viewer's write checks. */
@RunWith(AndroidJUnit4::class)
class FileStoreTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val paths = RuntimePaths(context)
    private val store = FileStore(context, paths)
    private lateinit var root: Path

    @Before fun prepare() = runBlocking {
        Bootstrap(context, paths).prepare(false) {}
        root = Files.createTempDirectory(store.home, ".android-test-")
    }

    @After fun dispose() {
        if (::root.isInitialized) {
            check(root.parent == store.home && root.fileName.toString().startsWith(".android-test-"))
            Files.walkFileTree(root, DeleteTree(live = true))
        }
    }

    @Test fun editsPreservePermissionsAndRejectChangedBytes() {
        val path = Files.createFile(store.child(root, "例子 .py"))
        store.chmod(path, "700")
        val bytes = "print('一')\n".toByteArray()
        assertTrue(saveDocument(path, byteArrayOf(), bytes))
        assertEquals("700", store.permissions(path))
        assertEquals("print('一')\n", (readDocument(path) as Document.Text).value)
        Files.write(path, "print('二')\n".toByteArray())
        assertFalse(saveDocument(path, bytes, "lost".toByteArray()))
        assertEquals("print('二')\n", (readDocument(path) as Document.Text).value)
        assertThrows(IOException::class.java) { store.child(root, "../outside") }
        assertThrows(IOException::class.java) { store.child(root, "例子 .py") }
    }

    @Test fun linksAndNestedCopiesStayWithinTheirRoots() {
        val source = Files.createDirectory(root.resolve("source"))
        val original = Files.write(source.resolve("a"), byteArrayOf(4))
        val target = Files.createDirectory(root.resolve("copy"))
        val link = Files.createSymbolicLink(source.resolve("outside"), paths.host.toPath())
        assertThrows(IOException::class.java) { store.checked(link) }
        assertThrows(IOException::class.java) { store.transfer(listOf(source), source, false) }
        store.transfer(listOf(source), target, false)
        assertTrue(Files.isSymbolicLink(target.resolve("source/outside")))
        store.delete(listOf(target))
        assertTrue(paths.cli.isFile)
        assertTrue(Files.exists(original))
        store.transfer(listOf(original), root, true)
        assertTrue(Files.isRegularFile(root.resolve("a")))
        assertFalse(Files.exists(original))
    }

    /** The layout PRoot creates for `ln source/run.sh source/again.sh`. */
    private fun hardLinked(vararg names: Path): Path {
        val shared = Files.createDirectories(store.home.resolve(HardLinks.STORE))
        val record = shared.resolve(".l2s.android-test-${System.nanoTime().toString(16)}0001")
        val content = Files.write(shared.resolve("${record.fileName}.%04d".format(names.size)), "echo 1\n".toByteArray())
        android.system.Os.chmod(content.toString(), 493)
        Files.createSymbolicLink(record, content)
        names.forEach { Files.createSymbolicLink(it, record) }
        return record
    }

    @Test fun hardLinkedFilesCopyEditAndDeleteLikeFiles() {
        val source = Files.createDirectory(root.resolve("source"))
        val name = source.resolve("run.sh")
        val again = source.resolve("again.sh")
        val record = hardLinked(name, again)
        val listed = store.list(source, true, Sort.NAME, false).associateBy { it.name }
        assertEquals(setOf("run.sh", "again.sh"), listed.keys)
        assertTrue(listed.values.all { !it.link && it.size == 7L })
        assertFalse(store.list(store.home, true, Sort.NAME, false).any { it.name.startsWith(".l2s.") })
        assertEquals(name, store.checked(name))
        assertTrue(store.isLink(Files.createSymbolicLink(root.resolve("alias"), name)))

        val copies = Files.createDirectory(root.resolve("copies"))
        store.transfer(listOf(name, source), copies, false)
        for (copy in listOf(copies.resolve("run.sh"), copies.resolve("source/run.sh"))) {
            assertTrue(Files.isRegularFile(copy, java.nio.file.LinkOption.NOFOLLOW_LINKS))
            assertEquals("755", store.permissions(copy))
        }
        Files.write(copies.resolve("run.sh"), "changed".toByteArray())
        assertEquals("echo 1\n", name.toFile().readText())

        assertTrue(saveDocument(name, "echo 1\n".toByteArray(), "echo 2\n".toByteArray()))
        assertEquals("755", store.permissions(name))
        assertEquals("echo 1\n", again.toFile().readText())
        assertNull(HardLinks.content(name))
        store.delete(listOf(again))
        assertFalse(Files.exists(record, java.nio.file.LinkOption.NOFOLLOW_LINKS))
        assertEquals("echo 2\n", name.toFile().readText())
    }

    @Test fun packedProjectsKeepExecutablesAndLinks() = runBlocking {
        val project = Files.createDirectory(root.resolve("project"))
        hardLinked(project.resolve("tool"), root.resolve("other"))
        Files.createSymbolicLink(project.resolve("current"), java.nio.file.Paths.get("tool"))
        for (suffix in listOf("zip", "tar.gz")) {
            store.archive(root, "pack", "project.$suffix", listOf("project"))
            store.archive(root, "unpack", suffix.replace('.', '-'), listOf("project.$suffix"))
            val copy = root.resolve(suffix.replace('.', '-')).resolve("project")
            assertTrue(Files.isRegularFile(copy.resolve("tool"), java.nio.file.LinkOption.NOFOLLOW_LINKS))
            assertEquals("755", store.permissions(copy.resolve("tool")))
            assertEquals("tool", Files.readSymbolicLink(copy.resolve("current")).toString())
        }
        store.delete(listOf(root.resolve("other")))
    }

    @Test fun previewsAreBoundedAndRespectFileSignatures() {
        val path = root.resolve("blob")
        for (data in listOf(ByteArray(MAX_TEXT + 1) { 65 }, byteArrayOf(0), byteArrayOf(-1))) {
            Files.write(path, data)
            val document = readDocument(path) as Document.Binary
            assertTrue(document.head.size <= MAX_HEAD)
            assertTrue(hexSummary(document.head).isNotEmpty())
        }
        assertEquals(Document.Pdf, readDocument(Files.write(path, "%PDF-1".toByteArray())))
        assertEquals(Document.Picture, readDocument(Files.write(path, "GIF89a".toByteArray())))
    }

    @Test fun archivesKeepSpacesAndRejectTraversal() = runBlocking {
        val sample = Files.write(root.resolve("plain text.txt"), "hello".toByteArray())
        for (suffix in listOf("zip", "tar", "tar.gz", "tar.xz")) {
            val archive = "sample.$suffix"
            store.archive(root, "pack", archive, listOf(sample.fileName.toString()))
            assertTrue(store.archive(root, "list", archive, emptyList()).contains("plain text.txt"))
            store.archive(root, "unpack", suffix, listOf(archive))
            assertEquals("hello", root.resolve(suffix).resolve("plain text.txt").toFile().readText())
        }
        ZipOutputStream(Files.newOutputStream(root.resolve("bad.zip"))).use {
            it.putNextEntry(ZipEntry("../escape"))
            it.write(65)
        }
        val result = runCatching { store.archive(root, "unpack", "out", listOf("bad.zip")) }
        assertTrue(result.exceptionOrNull() is IOException)
        assertFalse(Files.exists(root.resolve("escape")))
        assertFalse(Files.exists(root.resolve("out")))
    }

    @Test fun desktopAddressRestrictsCleartextAndCredentials() {
        assertNull(desktopAddress("file:///data/data/com.dshuai/files/home"))
        assertNull(desktopAddress("http://user@192.168.1.8:8080"))
        assertNull(desktopAddress("http://example.com"))
        assertNull(desktopAddress("http://127.0.0.1:1234"))
        assertNotNull(desktopAddress("https://example.com/"))
        assertNotNull(desktopAddress("http://192.168.1.8:23333/pair"))
        assertNotNull(desktopAddress("http://100.85.0.1:23333/pair"))
    }
}
