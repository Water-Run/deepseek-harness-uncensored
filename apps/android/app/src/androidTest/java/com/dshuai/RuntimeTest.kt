package com.dshuai

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.nio.file.Files
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith

/** Runs inside a non-root Android UID against the signed payload, without a model key. */
@RunWith(AndroidJUnit4::class)
class RuntimeTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val paths = RuntimePaths(context)

    @Test fun onlyLegacyKernelsUseFullTracingForTheHostAndInteractiveShells() = runBlocking {
        for (release in listOf("3.18.140", "4.4.124+", "4.7.12")) assertTrue(needsFullTracing(release))
        for (release in listOf("4.8.0", "4.9.112", "6.12.81-android16-6", "unknown")) {
            assertTrue(!needsFullTracing(release))
        }
        val release = android.system.Os.uname().release
        Bootstrap(context, paths).prepare(false) {}
        assertEquals(if (needsFullTracing(release)) "1" else null, paths.environment()["PROOT_NO_SECCOMP"])
    }

    private fun execute(vararg command: String) {
        val process = paths.process(paths.home, *command).start()
        try {
            assertTrue(command.first(), process.waitFor(45, TimeUnit.SECONDS))
            val output = process.inputStream.bufferedReader().readText()
            assertEquals(output.takeLast(1500), 0, process.exitValue())
        } finally {
            process.destroyForcibly()
        }
    }

    @Test fun offlineToolchain() = runBlocking {
        Bootstrap(context, paths).prepare(false) {}
        execute("/usr/bin/bash", "-ec", """
            for tool in node npm pnpm fish python3 pip git ssh curl wget rg fd jq sqlite3 file tree less nano \
                vi tmux htop xz gzip zip unzip tar sed grep gawk openssl dnf rpm dsh; do
                command -v "${'$'}tool"
            done
            grep -q "Fedora release 45" /etc/fedora-release
            test -z "${'$'}{OPENSSL_armcap+x}"
            rpm --version
            openssl version
            fish --no-config -c 'test (math 6 \* 7) = 42'
            dsh --version
            dsh-uncensored --version
            test "$(sqlite3 :memory: 'select 6 * 7')" = 42
            python3 -c 'import ssl, sqlite3, json; assert json.loads("42") == 42'
            printf '{"value":7}' | jq -e '.value == 7'
            printf "DSHU\n" | rg -q DSHU
            tmux -V
            node -v
            npm --version
            pnpm --version
            pip --version
            git --version
            ssh -V
        """.trimIndent())
    }

    private fun path(name: String): String {
        val packages = JSONArray(File(paths.host, "packages.json").readText())
        val entry = (0 until packages.length()).map { packages.getJSONObject(it) }.first { it.getString("name") == name }
        return "/opt/dshu/" + entry.getString("path")
    }

    @Test fun attachmentUnderTheSharedHomeSurvivesConcurrentPublication() = runBlocking {
        Bootstrap(context, paths).prepare(false) {}
        val root = Files.createTempDirectory(paths.home.toPath(), "test-attachment-")
        try {
            execute("/usr/bin/node", "--input-type=module", "-e", """
                import { createRequire } from 'node:module'
                import { saveImageFile, readImageFile } from '${path("@deepseek-ai/dsh-attachment-local")}/lib/index.js'
                const sharp = createRequire(import.meta.url)('${path("sharp")}')
                const root = process.argv[1]
                const data = await sharp({create:{width:4,height:3,channels:3,background:'white'}}).png().toBuffer()
                const limits = {maxImageBytes:1024, maxImagesPerMessage:2, maxMessageImageBytes:2048,
                    maxImagePixels:16, maxImageDimension:100, mediaTypes:['image/png']}
                const policy = {maxPixels:2048, maxDimension:256, maxBytes:1024}
                const save = () => saveImageFile(root, {data, mediaType:'image/png'}, limits, policy)
                const refs = await Promise.all([save(), save()])
                for (const ref of refs) {
                    const stored = await readImageFile(root, ref)
                    if (ref.width !== 4 || ref.height !== 3 || !stored.data.length) throw Error('image persistence')
                }
            """.trimIndent(), root.resolve("attachments/v1").toString())
        } finally {
            Files.walkFileTree(root, DeleteTree())
        }
    }

    @Test fun hardLinkedFilesOutliveTheDirectoryOfTheirFirstName() = runBlocking {
        Bootstrap(context, paths).prepare(false) {}
        val root = Files.createTempDirectory(paths.home.toPath(), "test-links-")
        try {
            execute("/usr/bin/bash", "-ec", """
                for base in "${'$'}1" "${'$'}(mktemp -d)"; do
                    cd "${'$'}base"
                    mkdir first second
                    echo kept > first/a
                    ln first/a second/b
                    test "${'$'}(stat -c %h second/b)" = 2
                    rm -r first
                    test "${'$'}(cat second/b)" = kept
                    test "${'$'}(stat -c %h second/b)" = 1
                    git init -q -b main project
                    cd project
                    git config user.name test
                    git config user.email test@example.com
                    echo one > file
                    git add file
                    git commit -qm "第一次提交"
                    echo two >> file
                    git stash -q
                    git stash pop -q
                    git commit -qam "第二次提交"
                    git gc -q
                    git clone -q . ../clone
                    git fsck --strict
                    test -z "${'$'}(find .git -xtype l)"
                    cd ..
                    mv project moved
                    git -C moved fsck --strict
                done
                # Home and the system are separate volumes: links between them fail and moved links become files.
                echo data > "${'$'}1/x"
                ln "${'$'}1/x" "${'$'}1/y"
                if ln "${'$'}1/x" "${'$'}base/x"; then exit 1; fi
                mv "${'$'}1/x" "${'$'}base/x"
                test "${'$'}(stat -c %h "${'$'}1/y")" = 1
                test "${'$'}(cat "${'$'}base/x")" = data
                rm -r "${'$'}base"
            """.trimIndent(), "bash", root.toString())
            val name = root.resolve("y")
            assertTrue(requireNotNull(HardLinks.content(name)).startsWith(paths.home.toPath().resolve(HardLinks.STORE)))
        } finally {
            Files.walkFileTree(root, DeleteTree(live = true))
        }
    }

    @Test fun aSessionKeepsItsHomeWhenTheOneStartedBeforeItEnds() = runBlocking {
        Bootstrap(context, paths).prepare(false) {}
        // A home that Fedora has no directory for yet, as in the first start after an installation.
        val root = Files.createTempDirectory(paths.cache.toPath(), "test-home-").toFile()
        val live = File(root, "home").apply { check(mkdir()) }
        val mount = File(requireNotNull(paths.linux), root.path)
        File(live, "note").writeText("kept")
        fun session() = paths.process(paths.home, "/usr/bin/bash", "-c",
            "echo ready; read -r go; cat \"\$HOME/note\"").apply { environment()["HOME"] = live.path }
            .also { it.command()[1] = live.path }.start()
        val sessions = mutableListOf<Process>()
        try {
            val output = List(2) {
                val process = session().also(sessions::add)
                process.inputStream.bufferedReader().also { reader -> assertEquals("ready", reader.readLine()) }
            }
            sessions.zip(output).forEach { (process, reader) ->
                process.outputStream.use { it.write('\n'.code) }
                assertEquals("kept", reader.readText())
                assertTrue(process.waitFor(30, TimeUnit.SECONDS))
            }
        } finally {
            sessions.filter(Process::isAlive).forEach { it.destroyForcibly().waitFor() }
            Files.walkFileTree(root.toPath(), DeleteTree(live = true))
            File(mount, "home").delete()
            mount.delete()
        }
    }

    @Test fun nodeBindings() = runBlocking {
        Bootstrap(context, paths).prepare(false) {}
        execute("/usr/bin/node", "--input-type=module", "-e", """
            import { createRequire } from 'node:module'
            import { openSync, closeSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
            import { join } from 'node:path'
            import { tmpdir } from 'node:os'
            import { DatabaseSync } from 'node:sqlite'
            import { tryLockExclusive } from '${path("@deepseek-ai/node-addon-system")}/lib/flock.js'
            import { publishExclusive } from '${path("@deepseek-ai/node-addon-system")}/lib/publish.js'
            const require = createRequire(import.meta.url)
            const testDir = mkdtempSync(join(tmpdir(), 'publish-'))
            const target = join(testDir, 'winner')
            const sources = ['first', 'second'].map(value => {
              const source = join(testDir, value)
              writeFileSync(source, value, {flag: 'wx'})
              return source
            })
            const results = await Promise.allSettled(sources.map(path => publishExclusive(path, target)))
            const winner = results.findIndex(r => r.status === 'fulfilled')
            if (winner < 0 || results[1-winner].reason?.code !== 'EEXIST') throw Error(JSON.stringify(results))
            if (readFileSync(target, 'utf8') !== ['first', 'second'][winner]) throw Error('Overwritten')
            const fd = openSync(target, 'r')
            try { await tryLockExclusive(fd) } finally { closeSync(fd) }
            unlinkSync(sources[0]); unlinkSync(sources[1])
            unlinkSync(target)
            rmdirSync(testDir)
            const db = new DatabaseSync(':memory:')
            db.exec('CREATE TABLE sample(value INTEGER)')
            db.close()
            const sharp = require('${path("sharp")}')
            const png = await sharp({create:{width:2,height:2,channels:3,background:'white'}}).png().toBuffer()
            if (png[1] !== 80) throw Error('PNG')
            const pty = require('${path("node-pty")}')
            const child = pty.spawn(process.env.SHELL, ['-c', 'test -t 0; and echo DSHU_PTY_OK'])
            let output = ''
            child.onData(value => { output += value })
            const status = await new Promise(resolve => child.onExit(resolve))
            if (status.exitCode || status.signal || !output.includes('DSHU_PTY_OK')) {
                throw Error('PTY failed: ' + JSON.stringify(status) + ' ' + output.slice(-200))
            }
        """.trimIndent())
    }

    @Test fun webProfile() = runBlocking {
        Bootstrap(context, paths).prepare(false) {}
        val process = paths.launch()
        val tail = ArrayDeque<String>()
        val ready = java.util.concurrent.CompletableFuture<String>()
        val reader = kotlin.concurrent.thread {
            try {
                process.inputStream.bufferedReader().forEachLine {
                    if (it.startsWith("dsh: warning:") && it.contains("did not activate")) {
                        ready.completeExceptionally(AssertionError(it))
                    } else if (it.startsWith("dsh web: http://127.0.0.1:") && "?token=" in it) {
                        ready.complete(it.removePrefix("dsh web: "))
                    } else {
                        if (tail.size >= 80) tail.removeFirst()
                        tail.add(it.take(320).substringBefore("?token="))
                    }
                }
                ready.completeExceptionally(AssertionError(tail.joinToString("\n")))
            } catch (failure: java.io.IOException) {
                // Android closes the process pipe on destroy, including an outstanding read.
                ready.completeExceptionally(failure)
            }
        }
        try {
            val authUrl = URL(ready.get(100, TimeUnit.SECONDS))
            val cookie: String
            val connection = authUrl.openConnection() as HttpURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 5000
                connection.readTimeout = 5000
                assertTrue(connection.responseCode in 300..399)
                cookie = connection.getHeaderField("Set-Cookie").orEmpty()
                assertTrue(cookie.isNotBlank())
            } finally {
                connection.disconnect()
            }
            val page = URL(authUrl.protocol, authUrl.host, authUrl.port, "/").openConnection() as HttpURLConnection
            try {
                page.connectTimeout = 5000
                page.readTimeout = 5000
                page.setRequestProperty("Cookie", cookie.substringBefore(';'))
                assertEquals(200, page.responseCode)
                val html = page.inputStream.bufferedReader().use { it.readText() }
                assertTrue("Expected Android loopback recovery overlay in boot payload",
                    html.contains("\"followBrowserNetwork\":false"))
            } finally {
                page.disconnect()
            }
        } finally {
            process.outputStream.close()
            if (!process.waitFor(20, TimeUnit.SECONDS)) {
                process.destroyForcibly()
                fail("The Fedora host outlived its control pipe")
            }
            reader.join(2000)
            check(!reader.isAlive)
        }
        Unit
    }
}
