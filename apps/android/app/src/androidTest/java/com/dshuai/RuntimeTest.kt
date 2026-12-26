package com.dshuai

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Runs inside a non-root Android UID against the signed payload, without a model key. */
@RunWith(AndroidJUnit4::class)
class RuntimeTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val paths = RuntimePaths(context)

    private fun execute(vararg command: String) {
        val process = ProcessBuilder(*command).apply {
            directory(paths.home)
            environment().apply { clear(); putAll(paths.environment()) }
            redirectErrorStream(true)
        }.start()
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
        execute(paths.bash.path, "-ec", """
            for tool in node npm pnpm bash python3 pip git ssh curl wget rg fd jq sqlite3 file tree less nano \
                vim tmux htop xz gzip zip unzip tar sed grep gawk openssl proot proot-distro; do
                test -x "${paths.prefix}/bin/${ '$' }tool"
            done
            export LC_ALL=C.UTF-8
            dsh --version
            dsh-uncensored --version
            printf '{"value":7}' | jq -e '.value == 7'
            test "$(sqlite3 :memory: 'select 6 * 7')" = 42
            python3 -c 'import ssl, sqlite3, json; assert json.loads("42") == 42'
            printf "DSHU\n" | rg -q 'DSHU'
            vim --version | head -1
            tmux -V
            node -v
            npm --version
            pnpm --version
            python3 --version
            pip --version
            git --version
            ssh -V
            rg --version
            fd --version
            jq --version
            sqlite3 --version
            proot --version
            proot-distro list
            test ! -d "${paths.prefix}/var/lib/proot-distro/installed-rootfs"
            if test -d "${paths.prefix}/var/lib/proot-distro/containers"; then
                test -z "$(find "${paths.prefix}/var/lib/proot-distro/containers" -mindepth 1 -maxdepth 1 -print -quit)"
            fi
        """.trimIndent())
    }

    @Test fun nodeBindings() = runBlocking {
        Bootstrap(context, paths).prepare(false) {}
        val packages = JSONArray(File(paths.host, "packages.json").readText())
        fun path(name: String): String {
            val entry = (0 until packages.length()).map { packages.getJSONObject(it) }.first { it.getString("name") == name }
            return File(paths.host, entry.getString("path")).path
        }
        execute("${paths.prefix}/bin/node", "--input-type=module", "-e", """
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
            unlinkSync(sources[1-winner])
            unlinkSync(target)
            rmdirSync(testDir)
            const db = new DatabaseSync(':memory:')
            db.exec('CREATE TABLE sample(value INTEGER)')
            db.close()
            const sharp = require('${path("sharp")}')
            const png = await sharp({create:{width:2,height:2,channels:3,background:'white'}}).png().toBuffer()
            if (png[1] !== 80) throw Error('PNG')
            const pty = require('${path("node-pty")}')
            const child = pty.spawn(process.env.SHELL, ['-c', 'test -t 0'])
            child.onExit(({exitCode}) => { process.exitCode = exitCode })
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
            val connection = URL(ready.get(100, TimeUnit.SECONDS)).openConnection() as HttpURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 5000
                connection.readTimeout = 5000
                assertTrue(connection.responseCode in 300..399)
                assertTrue(!connection.getHeaderField("Set-Cookie").isNullOrBlank())
            } finally {
                connection.disconnect()
            }
        } finally {
            process.destroy()
            if (!process.waitFor(8, TimeUnit.SECONDS)) {
                process.destroyForcibly()
                check(process.waitFor(5, TimeUnit.SECONDS))
            }
            reader.join(2000)
            check(!reader.isAlive)
        }
        Unit
    }
}
