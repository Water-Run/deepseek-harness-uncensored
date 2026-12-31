package com.dshuai

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.StringReader
import java.net.InetAddress
import java.net.ServerSocket
import java.security.MessageDigest
import kotlin.concurrent.thread

class AppUpdaterTest {
    private val validSha256 = "a".repeat(64)
    private val otherSha256 = "b".repeat(64)

    @Test fun readsMetadataUpToItsLimitAndNeverBeyond() {
        assertEquals("", StringReader("").readAtMost(4))
        assertEquals("abcd", StringReader("abcd").readAtMost(4))
        assertNull(StringReader("abcde").readAtMost(4))
        val long = "x".repeat(20_000)
        assertEquals(long, StringReader(long).readAtMost(20_000))
        var chunks = 0
        assertNull(StringReader("x".repeat(1_000_000)).readAtMost(20_000) { chunks++ })
        assertTrue(chunks < 5)
    }

    @Test fun parsesAndOrdersFourPartCalendarVersionsStrictly() {
        val v1 = parseCalendarVersion("2026.12.25.0")
        val v2 = parseCalendarVersion("v2026.12.30.0")
        val v3 = parseCalendarVersion("2026.12.30.1")
        val v4 = parseCalendarVersion("2027.01.01.0")
        assertNotNull(v1)
        assertNotNull(v2)
        assertNotNull(v3)
        assertNotNull(v4)
        assertTrue(v1!! < v2!!)
        assertTrue(v2 < v3!!)
        assertTrue(v3 < v4!!)
        assertEquals("2026.12.30.0", v2.display)

        assertNull(parseCalendarVersion(null))
        assertNull(parseCalendarVersion(""))
        assertNull(parseCalendarVersion("0.4.0-rc.2"))
        assertNull(parseCalendarVersion("2026.12.30"))
        assertNull(parseCalendarVersion("2026.13.01.0"))
        assertNull(parseCalendarVersion("2026.12.30.100"))
        assertNull(parseCalendarVersion("2026.1.01.0"))
    }

    @Test fun updateUrlAllowlistPermitsOnlyTrustedGithubHttpsHosts() {
        assertTrue(isTrustedUpdateUrl(DSHU_LATEST_RELEASE_API))
        assertTrue(isTrustedUpdateUrl(DSHU_ARCHIVE_RELEASES_URL))
        assertTrue(isTrustedUpdateUrl("https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.31.0/DSHU-2026.12.31.0-android-arm64.apk"))
        assertTrue(isTrustedUpdateUrl("https://objects.githubusercontent.com/github-production-release-asset-123/test.apk"))
        assertTrue(isTrustedUpdateUrl("https://release-assets.githubusercontent.com/github-production-release-asset-123/test.apk"))

        assertFalse(isTrustedUpdateUrl("http://api.github.com/repos/Water-Run/deepseek-harness-uncensored/releases/latest"))
        assertFalse(isTrustedUpdateUrl("https://download.deepseek.com/app.apk"))
        assertFalse(isTrustedUpdateUrl("https://bucket.cos.ap-shanghai.myqcloud.com/app.apk"))
        assertFalse(isTrustedUpdateUrl("https://evil.example.com/app.apk"))
        assertFalse(isTrustedUpdateUrl("https://user:pass@github.com/test.apk"))
        assertFalse(isTrustedUpdateUrl("https://github.com:8443/test.apk"))
        assertFalse(isTrustedUpdateUrl("http://127.0.0.1:8080/test.apk"))
        assertFalse(isTrustedUpdateUrl(null))
    }

    @Test fun mapsAbiToCanonicalAndroidApkNames() {
        assertEquals(
            listOf("DSHU-2026.12.31.0-android-arm64.apk", "DSHU-2026.12.31.0-android-arm64-v8a.apk"),
            expectedAndroidAssetNames("2026.12.31.0", "arm64-v8a"),
        )
        assertEquals(
            listOf("DSHU-2026.12.31.0-android-x86_64.apk", "DSHU-2026.12.31.0-android-x64.apk"),
            expectedAndroidAssetNames("2026.12.31.0", "x86_64"),
        )
        assertEquals(emptyList<String>(), expectedAndroidAssetNames("2026.12.31.0", "armeabi-v7a"))
    }

    @Test fun parsesRateLimitHeadersWithMinimumBackoffAndCap() {
        val now = 1_700_000_000_000L
        assertNull(parseRateLimitDeadlineMs(200, null, "59", null, now))
        assertNull(parseRateLimitDeadlineMs(403, null, "10", null, now))
        assertEquals(now + 120_000L, parseRateLimitDeadlineMs(429, "120", null, null, now))
        assertEquals(now + 300_000L, parseRateLimitDeadlineMs(403, null, "0", ((now + 300_000L) / 1000L).toString(), now))
        assertEquals(now + 60_000L, parseRateLimitDeadlineMs(429, null, null, null, now))
    }

    @Test fun parsesArchiveFallbackMarkdownForNewerCalendarVersionsOnly() {
        val md = """
            | 版本 | 说明 |
            | --- | --- |
            | [2026.12.31.0](Release-2026.12.31.0.md) | 2026-12-31 |
            | [2026.12.30.0](Release-2026.12.30.0.md) | 2026-12-30 |
        """.trimIndent()
        val newer = parseArchiveFallback(md, "2026.12.30.0")
        assertNotNull(newer)
        assertEquals("2026.12.31.0", newer!!.version)
        assertEquals("$DSHU_RELEASES_PAGE_URL/tag/v2026.12.31.0", newer.releaseUrl)
        assertNull(parseArchiveFallback(md, "2026.12.31.0"))
        assertNull(parseArchiveFallback(md, "2027.01.01.0"))
    }

    @Test fun verifiesApkPackageIdentityVersionCodeAndSigningCertificates() {
        assertEquals(
            ApkCompatibility.Compatible,
            verifyDownloadedApkMetadata(
                installedPackage = "com.dshuai",
                incomingPackage = "com.dshuai",
                installedVersionCode = 26123000L,
                incomingVersionCode = 26123100L,
                installedCertDigests = setOf(validSha256),
                incomingCertDigests = setOf(validSha256),
            ),
        )
        assertEquals(
            ApkCompatibility.PackageMismatch("com.other.app"),
            verifyDownloadedApkMetadata(
                installedPackage = "com.dshuai",
                incomingPackage = "com.other.app",
                installedVersionCode = 26123000L,
                incomingVersionCode = 26123100L,
                installedCertDigests = setOf(validSha256),
                incomingCertDigests = setOf(validSha256),
            ),
        )
        assertEquals(
            ApkCompatibility.Downgrade(26122500L, 26123000L),
            verifyDownloadedApkMetadata(
                installedPackage = "com.dshuai",
                incomingPackage = "com.dshuai",
                installedVersionCode = 26123000L,
                incomingVersionCode = 26122500L,
                installedCertDigests = setOf(validSha256),
                incomingCertDigests = setOf(validSha256),
            ),
        )
        val mismatch = verifyDownloadedApkMetadata(
            installedPackage = "com.dshuai",
            incomingPackage = "com.dshuai",
            installedVersionCode = 26123000L,
            incomingVersionCode = 26123100L,
            installedCertDigests = setOf(validSha256),
            incomingCertDigests = setOf(otherSha256),
        )
        assertTrue(mismatch is ApkCompatibility.SignatureMismatch)
        mismatch as ApkCompatibility.SignatureMismatch
        assertEquals("AAAA:AAAA:AAAA:AAAA", mismatch.installedFingerprint)
        assertEquals("BBBB:BBBB:BBBB:BBBB", mismatch.incomingFingerprint)
        assertEquals(
            ApkCompatibility.InvalidArchive,
            verifyDownloadedApkMetadata("com.dshuai", "com.dshuai", 1L, 2L, setOf(validSha256), emptySet()),
        )
    }

    @Test fun parsesCachedApkFileNamesForStaleCleanup() {
        assertEquals(parseCalendarVersion("2026.12.30.0"), parseCachedApkVersion("DSHU-2026.12.30.0-abcdef012345.apk"))
        assertEquals(parseCalendarVersion("2026.12.31.1"), parseCachedApkVersion("DSHU-2026.12.31.1-abcdef012345.apk.part"))
        assertNull(parseCachedApkVersion("random.apk"))
        assertNull(parseCachedApkVersion("DSHU-2026.12.31.0-short.apk"))
    }

    @Test fun parsesReleaseReceiptsAndReconcilesDigestsFailClosed() {
        val asset = "DSHU-2026.12.31.0-android-arm64.apk"
        val url = "$DSHU_RELEASES_PAGE_URL/download/v2026.12.31.0/$asset"
        val releaseJson = """
            {
              "tag_name": "v2026.12.31.0",
              "html_url": "$DSHU_RELEASES_PAGE_URL/tag/v2026.12.31.0",
              "draft": false,
              "prerelease": false,
              "body": "DSHU 2026.12.31.0\n\n- 修复问题\n\n## 安装包\n\n<!-- dshu-installers-v1 [{\"name\":\"$asset\",\"size\":12345,\"sha256\":\"$validSha256\"}] -->",
              "assets": [
                {
                  "name": "$asset",
                  "size": 12345,
                  "state": "uploaded",
                  "browser_download_url": "$url",
                  "digest": "sha256:$validSha256"
                }
              ]
            }
        """.trimIndent()
        val parsed = parseLatestReleaseResponse(releaseJson, "2026.12.30.0", "arm64-v8a")
        assertTrue(parsed is UpdateCheckOutcome.ApkAvailable)
        parsed as UpdateCheckOutcome.ApkAvailable
        assertEquals("2026.12.31.0", parsed.version)
        assertEquals(asset, parsed.assetName)
        assertEquals(12345L, parsed.sizeBytes)
        assertEquals(validSha256, parsed.sha256)
        assertEquals("DSHU 2026.12.31.0\n\n- 修复问题", parsed.releaseNotes)

        // Same or older version reports UpToDate.
        val current = parseLatestReleaseResponse(releaseJson, "2026.12.31.0", "arm64-v8a")
        assertEquals(UpdateCheckOutcome.UpToDate("2026.12.31.0", "2026.12.31.0"), current)

        // Different ABI without asset gracefully degrades to ReleasePageOnly.
        val pageOnly = parseLatestReleaseResponse(releaseJson, "2026.12.30.0", "x86_64")
        assertTrue(pageOnly is UpdateCheckOutcome.ReleasePageOnly)

        // Disagreement between release body receipt and GitHub asset digest fails closed.
        val conflictJson = releaseJson.replace("sha256:$validSha256", "sha256:$otherSha256")
        assertEquals(
            UpdateCheckOutcome.Failed("checksum-conflict"),
            parseLatestReleaseResponse(conflictJson, "2026.12.30.0", "arm64-v8a"),
        )

        // Draft and prerelease payloads are rejected.
        val draftJson = releaseJson.replace("\"draft\": false", "\"draft\": true")
        assertEquals(
            UpdateCheckOutcome.Failed("invalid-release-state"),
            parseLatestReleaseResponse(draftJson, "2026.12.30.0", "arm64-v8a"),
        )
    }

    @Test fun localHttpRangeResumeAndIntegrityVerificationWorkEndToEnd() = runBlocking {
        val payload = ByteArray(256 * 1024) { idx -> (idx * 31 + 7).toByte() }
        val sha256 = MessageDigest.getInstance("SHA-256").digest(payload).joinToString("") { "%02x".format(it) }
        val server = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
        val worker = thread(isDaemon = true) {
            try {
                while (!server.isClosed) {
                    val socket = server.accept()
                    socket.use { client ->
                        val reader = BufferedReader(InputStreamReader(client.getInputStream()))
                        var range: String? = null
                        while (true) {
                            val line = reader.readLine() ?: break
                            if (line.isEmpty()) break
                            if (line.startsWith("Range:", ignoreCase = true)) {
                                range = line.substringAfter(':').trim()
                            }
                        }
                        val out = client.getOutputStream()
                        if (range != null && range.startsWith("bytes=") && range.endsWith("-")) {
                            val start = range.removePrefix("bytes=").removeSuffix("-").toInt()
                            val slice = payload.copyOfRange(start, payload.size)
                            val header = "HTTP/1.1 206 Partial Content\r\n" +
                                "Content-Range: bytes $start-${payload.size - 1}/${payload.size}\r\n" +
                                "Content-Length: ${slice.size}\r\n" +
                                "Connection: close\r\n\r\n"
                            out.write(header.toByteArray(Charsets.US_ASCII))
                            out.write(slice)
                        } else {
                            val header = "HTTP/1.1 200 OK\r\n" +
                                "Content-Length: ${payload.size}\r\n" +
                                "Connection: close\r\n\r\n"
                            out.write(header.toByteArray(Charsets.US_ASCII))
                            out.write(payload)
                        }
                        out.flush()
                    }
                }
            } catch (_: Exception) {
                // Server socket closed on test teardown.
            }
        }
        try {
            val port = server.localPort
            val tempDir = java.nio.file.Files.createTempDirectory("dshu-updater-test-").toFile()
            try {
                val part = java.io.File(tempDir, "test.apk.part")
                part.writeBytes(payload.copyOfRange(0, 64 * 1024))
                val conn = java.net.URL("http://127.0.0.1:$port/apk").openConnection() as java.net.HttpURLConnection
                conn.setRequestProperty("Range", "bytes=${part.length()}-")
                assertEquals(206, conn.responseCode)
                assertEquals("bytes ${64 * 1024}-${payload.size - 1}/${payload.size}", conn.getHeaderField("Content-Range"))
                conn.inputStream.use { input ->
                    java.io.FileOutputStream(part, true).use { output -> input.copyTo(output) }
                }
                conn.disconnect()
                assertEquals(payload.size.toLong(), part.length())
                val actual = MessageDigest.getInstance("SHA-256").digest(part.readBytes()).joinToString("") { "%02x".format(it) }
                assertEquals(sha256, actual)
            } finally {
                tempDir.deleteRecursively()
            }
        } finally {
            server.close()
            worker.join(1000)
        }
    }
}
