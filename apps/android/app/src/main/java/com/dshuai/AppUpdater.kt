package com.dshuai

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.Reader
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import kotlin.coroutines.coroutineContext

internal const val DSHU_RELEASE_REPOSITORY = "Water-Run/deepseek-harness-uncensored"
internal const val DSHU_LATEST_RELEASE_API = "https://api.github.com/repos/$DSHU_RELEASE_REPOSITORY/releases/latest"
internal const val DSHU_ARCHIVE_RELEASES_URL =
    "https://raw.githubusercontent.com/$DSHU_RELEASE_REPOSITORY/main/%E5%8F%91%E5%B8%83%E7%A8%BF/README.md"
internal const val DSHU_RELEASES_PAGE_URL = "https://github.com/$DSHU_RELEASE_REPOSITORY/releases"

private val TRUSTED_UPDATE_HOSTS = setOf(
    "api.github.com",
    "github.com",
    "raw.githubusercontent.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "github-releases.githubusercontent.com",
)
private val SHA256_HEX = Regex("^[a-f0-9]{64}$")
private val RECEIPT_MARKER = Regex("""^<!-- dshu-installers-v1 (.+) -->$""", RegexOption.MULTILINE)
private val ARCHIVE_ROW = Regex("""^\|\s*\[(\d{4}\.\d{2}\.\d{2}\.\d+)]\(Release-\1\.md\)\s*\|""", RegexOption.MULTILINE)
private val CACHED_APK_NAME = Regex("""^DSHU-(\d{4}\.\d{2}\.\d{2}\.\d+)-[a-f0-9]{12}\.apk(?:\.part)?$""")

/** Read to the end, or return null once more than [limit] characters arrive. [beforeRead] runs before every chunk. */
internal inline fun Reader.readAtMost(limit: Int, beforeRead: () -> Unit = {}): String? {
    val buffer = CharArray(8192)
    val text = StringBuilder()
    while (true) {
        beforeRead()
        val count = read(buffer)
        if (count < 0) return text.toString()
        if (text.length + count > limit) return null
        text.append(buffer, 0, count)
    }
}

/** Four-part calendar version `YYYY.MM.DD.N` matching `product.json` and GitHub tags `vYYYY.MM.DD.N`. */
internal data class CalendarVersion(
    val year: Int,
    val month: Int,
    val day: Int,
    val patch: Int,
) : Comparable<CalendarVersion> {
    val display: String get() = String.format(Locale.ROOT, "%04d.%02d.%02d.%d", year, month, day, patch)

    override fun compareTo(other: CalendarVersion): Int = compareValuesBy(
        this,
        other,
        CalendarVersion::year,
        CalendarVersion::month,
        CalendarVersion::day,
        CalendarVersion::patch,
    )
}

internal fun parseCalendarVersion(raw: String?): CalendarVersion? {
    val cleaned = raw?.trim()?.removePrefix("v") ?: return null
    val parts = cleaned.split('.')
    if (parts.size != 4) return null
    if (parts[0].length != 4 || parts[1].length != 2 || parts[2].length != 2 || parts[3].isEmpty()) return null
    if (parts.any { token -> token.any { !it.isDigit() } }) return null
    val year = parts[0].toIntOrNull() ?: return null
    val month = parts[1].toIntOrNull() ?: return null
    val day = parts[2].toIntOrNull() ?: return null
    val patch = parts[3].toIntOrNull() ?: return null
    if (year !in 2000..4000 || month !in 1..12 || day !in 1..31 || patch !in 0..99) return null
    return CalendarVersion(year, month, day, patch)
}

/** Reject official DeepSeek, COS, HTTP, userinfo, and any non-GitHub release host. */
internal fun isTrustedUpdateUrl(raw: String?): Boolean {
    val trimmed = raw?.trim() ?: return false
    if (trimmed.isEmpty() || trimmed.any { it.code <= 0x20 || it.code == 0x7F }) return false
    val uri = try { URI(trimmed) } catch (_: java.net.URISyntaxException) { return false }
    if (uri.scheme?.lowercase(Locale.ROOT) != "https") return false
    if (uri.rawUserInfo != null || uri.port != -1 && uri.port != 443) return false
    val host = uri.host?.lowercase(Locale.ROOT)?.trimEnd('.') ?: return false
    if (host == "download.deepseek.com" || host == "myqcloud.com" || host.endsWith(".myqcloud.com")) return false
    return host in TRUSTED_UPDATE_HOSTS
}

/** Canonical Android APK release asset names in preference order for the active ABI. */
internal fun expectedAndroidAssetNames(version: String, abi: String): List<String> = when (abi) {
    "arm64-v8a" -> listOf(
        "DSHU-$version-android-arm64.apk",
        "DSHU-$version-android-arm64-v8a.apk",
    )
    "x86_64" -> listOf(
        "DSHU-$version-android-x86_64.apk",
        "DSHU-$version-android-x64.apk",
    )
    else -> emptyList()
}

internal data class InstallerReceipt(val name: String, val size: Long, val sha256: String)

internal sealed interface ReceiptParseResult {
    data object Absent : ReceiptParseResult
    data class Valid(val entries: Map<String, InstallerReceipt>) : ReceiptParseResult
    data object Invalid : ReceiptParseResult
}

internal fun parseInstallerReceipts(body: String?): ReceiptParseResult {
    if (body.isNullOrBlank()) return ReceiptParseResult.Absent
    val matches = RECEIPT_MARKER.findAll(body).toList()
    if (matches.isEmpty()) return ReceiptParseResult.Absent
    if (matches.size != 1) return ReceiptParseResult.Invalid
    val json = matches[0].groupValues[1]
    val array = try { JSONArray(json) } catch (_: JSONException) { return ReceiptParseResult.Invalid }
    val map = LinkedHashMap<String, InstallerReceipt>(array.length())
    for (index in 0 until array.length()) {
        val obj = array.optJSONObject(index) ?: return ReceiptParseResult.Invalid
        val name = obj.optString("name")
        val size = obj.optLong("size", -1L)
        val sha256 = obj.optString("sha256").lowercase(Locale.ROOT)
        if (name.isBlank() || size <= 0L || !SHA256_HEX.matches(sha256) || name in map) {
            return ReceiptParseResult.Invalid
        }
        map[name] = InstallerReceipt(name, size, sha256)
    }
    return ReceiptParseResult.Valid(map)
}

internal sealed interface UpdateCheckOutcome {
    data class UpToDate(val installedVersion: String, val latestVersion: String) : UpdateCheckOutcome
    data class ApkAvailable(
        val version: String,
        val tag: String,
        val releaseUrl: String,
        val releaseNotes: String,
        val assetName: String,
        val downloadUrl: String,
        val sizeBytes: Long,
        val sha256: String,
    ) : UpdateCheckOutcome
    data class ReleasePageOnly(
        val version: String,
        val tag: String,
        val releaseUrl: String,
        val releaseNotes: String,
    ) : UpdateCheckOutcome
    data class RateLimited(val retryAtMs: Long, val releaseUrl: String = "$DSHU_RELEASES_PAGE_URL/latest") : UpdateCheckOutcome
    data class Failed(val code: String) : UpdateCheckOutcome
}

internal fun parseRateLimitDeadlineMs(
    statusCode: Int,
    retryAfterHeader: String?,
    remainingHeader: String?,
    resetHeader: String?,
    nowMs: Long,
): Long? {
    if (statusCode != 403 && statusCode != 429) return null
    val retryAfterSec = retryAfterHeader?.trim()?.takeIf { it.isNotEmpty() && it.all(Char::isDigit) }?.toLongOrNull()
    val exhausted = remainingHeader?.trim() == "0"
    if (statusCode != 429 && !exhausted && retryAfterSec == null) return null
    val resetSec = if (exhausted) resetHeader?.trim()?.takeIf { it.isNotEmpty() && it.all(Char::isDigit) }?.toLongOrNull() else null
    val candidates = buildList {
        if (retryAfterSec != null) {
            val deadline = nowMs + retryAfterSec * 1_000L
            if (deadline >= nowMs) add(deadline)
        }
        if (resetSec != null) {
            val deadline = resetSec * 1_000L
            if (deadline >= nowMs) add(deadline)
        }
    }
    val resolved = candidates.maxOrNull() ?: (nowMs + 60_000L)
    return resolved.coerceAtMost(nowMs + 24L * 60L * 60L * 1_000L)
}

internal fun parseLatestReleaseResponse(
    jsonText: String,
    installedVersion: String,
    abi: String,
): UpdateCheckOutcome {
    val installed = parseCalendarVersion(installedVersion) ?: return UpdateCheckOutcome.Failed("unrecorded-version")
    val obj = try { JSONObject(jsonText) } catch (_: JSONException) { return UpdateCheckOutcome.Failed("invalid-body") }
    if (obj.optBoolean("draft", false) || obj.optBoolean("prerelease", false)) {
        return UpdateCheckOutcome.Failed("invalid-release-state")
    }
    val tag = obj.optString("tag_name")
    val htmlUrl = obj.optString("html_url")
    val parsed = parseCalendarVersion(tag)
    if (parsed == null || tag != "v${parsed.display}" ||
        htmlUrl != "$DSHU_RELEASES_PAGE_URL/tag/$tag"
    ) {
        return UpdateCheckOutcome.Failed("invalid-release-link")
    }
    if (parsed <= installed) {
        return UpdateCheckOutcome.UpToDate(installed.display, parsed.display)
    }
    val body = obj.optString("body", "")
    val notes = body.substringBefore("## 安装包").substringBefore("<!--").trim()
    val receiptResult = parseInstallerReceipts(body)
    if (receiptResult is ReceiptParseResult.Invalid) {
        return UpdateCheckOutcome.Failed("invalid-receipt")
    }
    val receipts = (receiptResult as? ReceiptParseResult.Valid)?.entries.orEmpty()
    val assets = obj.optJSONArray("assets") ?: JSONArray()
    val candidates = expectedAndroidAssetNames(parsed.display, abi)
    for (candidateName in candidates) {
        val matching = buildList {
            for (i in 0 until assets.length()) {
                val asset = assets.optJSONObject(i) ?: continue
                if (asset.optString("name") == candidateName) add(asset)
            }
        }
        if (matching.isEmpty()) continue
        if (matching.size != 1) return UpdateCheckOutcome.Failed("duplicate-asset")
        val asset = matching[0]
        val state = asset.optString("state", "uploaded")
        val size = asset.optLong("size", -1L)
        val downloadUrl = asset.optString("browser_download_url")
        val expectedUrl = "$DSHU_RELEASES_PAGE_URL/download/$tag/$candidateName"
        if (state != "uploaded" || size <= 0L || downloadUrl != expectedUrl) {
            return UpdateCheckOutcome.Failed("invalid-asset")
        }
        val rawDigest = asset.optString("digest", "").takeIf { it.isNotBlank() && it != "null" }
        val apiSha256 = rawDigest?.removePrefix("sha256:")?.lowercase(Locale.ROOT)
            ?.takeIf { rawDigest.startsWith("sha256:") && SHA256_HEX.matches(it) }
        if (rawDigest != null && apiSha256 == null) {
            return UpdateCheckOutcome.Failed("invalid-digest")
        }
        val receipt = receipts[candidateName]
        if (receipt != null) {
            if (receipt.size != size) return UpdateCheckOutcome.Failed("checksum-conflict")
            if (apiSha256 != null && receipt.sha256 != apiSha256) {
                return UpdateCheckOutcome.Failed("checksum-conflict")
            }
        }
        val verifiedSha256 = receipt?.sha256 ?: apiSha256
        if (verifiedSha256 != null) {
            return UpdateCheckOutcome.ApkAvailable(
                version = parsed.display,
                tag = tag,
                releaseUrl = htmlUrl,
                releaseNotes = notes,
                assetName = candidateName,
                downloadUrl = downloadUrl,
                sizeBytes = size,
                sha256 = verifiedSha256,
            )
        }
    }
    return UpdateCheckOutcome.ReleasePageOnly(
        version = parsed.display,
        tag = tag,
        releaseUrl = htmlUrl,
        releaseNotes = notes,
    )
}

internal fun parseArchiveFallback(markdown: String, installedVersion: String): UpdateCheckOutcome.ReleasePageOnly? {
    val installed = parseCalendarVersion(installedVersion) ?: return null
    var best: CalendarVersion? = null
    for (match in ARCHIVE_ROW.findAll(markdown)) {
        val candidate = parseCalendarVersion(match.groupValues[1]) ?: continue
        if (best == null || candidate > best) best = candidate
    }
    if (best == null || best <= installed) return null
    val tag = "v${best.display}"
    return UpdateCheckOutcome.ReleasePageOnly(
        version = best.display,
        tag = tag,
        releaseUrl = "$DSHU_RELEASES_PAGE_URL/tag/$tag",
        releaseNotes = "",
    )
}

/** Compatibility verdict for a downloaded APK before invoking the system package installer. */
internal sealed interface ApkCompatibility {
    data object Compatible : ApkCompatibility
    data object InvalidArchive : ApkCompatibility
    data class PackageMismatch(val incomingPackage: String?) : ApkCompatibility
    data class Downgrade(val incomingVersionCode: Long, val installedVersionCode: Long) : ApkCompatibility
    data class SignatureMismatch(val installedFingerprint: String, val incomingFingerprint: String) : ApkCompatibility
}

internal fun verifyDownloadedApkMetadata(
    installedPackage: String,
    incomingPackage: String?,
    installedVersionCode: Long,
    incomingVersionCode: Long,
    installedCertDigests: Set<String>,
    incomingCertDigests: Set<String>,
): ApkCompatibility {
    if (incomingPackage.isNullOrBlank()) return ApkCompatibility.InvalidArchive
    if (incomingPackage != installedPackage) return ApkCompatibility.PackageMismatch(incomingPackage)
    if (incomingVersionCode < installedVersionCode) {
        return ApkCompatibility.Downgrade(incomingVersionCode, installedVersionCode)
    }
    if (installedCertDigests.isEmpty() || incomingCertDigests.isEmpty()) {
        return ApkCompatibility.InvalidArchive
    }
    if (installedCertDigests.intersect(incomingCertDigests).isEmpty()) {
        return ApkCompatibility.SignatureMismatch(
            installedFingerprint = shortFingerprint(installedCertDigests.first()),
            incomingFingerprint = shortFingerprint(incomingCertDigests.first()),
        )
    }
    return ApkCompatibility.Compatible
}

internal fun shortFingerprint(sha256Hex: String): String =
    sha256Hex.uppercase(Locale.ROOT).take(16).chunked(4).joinToString(":")

internal fun extractSigningCertSha256(info: PackageInfo?): Set<String> {
    if (info == null) return emptySet()
    val signingInfo = info.signingInfo ?: return emptySet()
    val signers = if (signingInfo.hasMultipleSigners()) {
        signingInfo.apkContentsSigners
    } else {
        signingInfo.signingCertificateHistory ?: signingInfo.apkContentsSigners
    }
    if (signers.isNullOrEmpty()) return emptySet()
    return signers.mapTo(LinkedHashSet()) { sig ->
        MessageDigest.getInstance("SHA-256").digest(sig.toByteArray()).joinToString("") { "%02x".format(it) }
    }
}

internal fun parseCachedApkVersion(fileName: String): CalendarVersion? {
    val match = CACHED_APK_NAME.matchEntire(fileName) ?: return null
    return parseCalendarVersion(match.groupValues[1])
}

internal data class DownloadProgress(
    val downloadedBytes: Long,
    val totalBytes: Long,
    val bytesPerSecond: Long,
    val verifying: Boolean = false,
) {
    val percent: Int get() = if (totalBytes <= 0L) 0 else ((downloadedBytes * 100L) / totalBytes).toInt().coerceIn(0, 100)
}

internal sealed interface DownloadOutcome {
    data class Verified(val apkFile: File) : DownloadOutcome
    data class LowSpace(val requiredMb: Long) : DownloadOutcome
    data class Failed(val reason: String) : DownloadOutcome
}

/**
 * Production Android self-updater.
 *
 * Strictly trusts GitHub Releases for `Water-Run/deepseek-harness-uncensored`, checks SHA-256 and
 * exact byte length, supports HTTP Range resume, verifies package identity, version code, and
 * signing certificate compatibility before handing off to Android's package installer via FileProvider.
 */
internal class AppUpdater(
    private val context: Context,
    private val latestReleaseUrl: String = DSHU_LATEST_RELEASE_API,
    private val archiveFallbackUrl: String = DSHU_ARCHIVE_RELEASES_URL,
    private val urlTrustPolicy: (String?) -> Boolean = ::isTrustedUpdateUrl,
) {
    private val prefs get() = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val updatesDir: File get() = File(context.cacheDir, UPDATES_SUBDIR)

    fun installedVersionName(): String = installedPackageInfo()?.versionName?.trim().orEmpty()

    fun installedLongVersionCode(): Long = installedPackageInfo()?.longVersionCode ?: 0L

    fun activeAbi(): String = Build.SUPPORTED_ABIS.firstOrNull { it in setOf("arm64-v8a", "x86_64") }
        ?: Build.SUPPORTED_ABIS.firstOrNull()
        ?: "arm64-v8a"

    fun isDismissed(version: String): Boolean = prefs.getString(KEY_DISMISSED_VERSION, null) == version

    fun dismissVersion(version: String) {
        prefs.edit().putString(KEY_DISMISSED_VERSION, version).apply()
    }

    fun shouldRunSilentStartupCheck(nowMs: Long = System.currentTimeMillis()): Boolean {
        val last = prefs.getLong(KEY_LAST_SILENT_CHECK, 0L)
        val retryAt = prefs.getLong(KEY_RETRY_AT, 0L)
        if (retryAt > nowMs) return false
        return nowMs < last || nowMs - last >= SILENT_CHECK_INTERVAL_MS
    }

    fun markSilentStartupCheck(nowMs: Long = System.currentTimeMillis()) {
        prefs.edit().putLong(KEY_LAST_SILENT_CHECK, nowMs).apply()
    }

    /** Remove downloaded APKs for versions already installed or older, and stale abandoned `.part` files. */
    fun cleanupStaleUpdates(nowMs: Long = System.currentTimeMillis()) {
        val dir = updatesDir
        if (!dir.isDirectory) return
        val installed = parseCalendarVersion(installedVersionName())
        for (file in dir.listFiles().orEmpty()) {
            if (!file.isFile) continue
            val parsed = parseCachedApkVersion(file.name)
            val isStalePart = file.name.endsWith(".part") && nowMs - file.lastModified() > STALE_PART_MS
            val isObsolete = parsed == null || (installed != null && parsed <= installed)
            if (isObsolete || isStalePart) {
                file.delete()
            }
        }
    }

    /** Delete all cached update files except an actively writing download part. */
    fun clearAllCachedUpdates() {
        val dir = updatesDir
        if (!dir.isDirectory) return
        val activePath = activeDownloadPath
        for (file in dir.listFiles().orEmpty()) {
            if (file.isFile && file.path != activePath) file.delete()
        }
    }

    fun cachedApkFile(version: String, sha256: String): File =
        File(updatesDir, "DSHU-$version-${sha256.take(12)}.apk")

    suspend fun checkForUpdate(manual: Boolean): UpdateCheckOutcome = withContext(Dispatchers.IO) {
        val nowMs = System.currentTimeMillis()
        val retryAt = prefs.getLong(KEY_RETRY_AT, 0L)
        if (retryAt > nowMs) {
            val fallback = fetchArchiveFallback(installedVersionName())
            if (fallback != null) return@withContext fallback
            return@withContext UpdateCheckOutcome.RateLimited(retryAt)
        }
        val installed = installedVersionName()
        if (!urlTrustPolicy(latestReleaseUrl)) return@withContext UpdateCheckOutcome.Failed("untrusted-url")
        val connection = try {
            openTrustedConnection(
                startUrl = latestReleaseUrl,
                accept = "application/vnd.github+json",
                rangeStart = null,
            )
        } catch (_: IOException) {
            return@withContext UpdateCheckOutcome.Failed("network")
        }
        try {
            coroutineContext.ensureActive()
            val status = connection.responseCode
            val rateLimit = parseRateLimitDeadlineMs(
                statusCode = status,
                retryAfterHeader = connection.getHeaderField("Retry-After"),
                remainingHeader = connection.getHeaderField("X-RateLimit-Remaining"),
                resetHeader = connection.getHeaderField("X-RateLimit-Reset"),
                nowMs = nowMs,
            )
            if (rateLimit != null) {
                prefs.edit().putLong(KEY_RETRY_AT, rateLimit).apply()
                val fallback = fetchArchiveFallback(installed)
                if (fallback != null) return@withContext fallback
                return@withContext UpdateCheckOutcome.RateLimited(rateLimit)
            }
            if (status != HttpURLConnection.HTTP_OK) {
                return@withContext UpdateCheckOutcome.Failed("http-$status")
            }
            val body = connection.inputStream.bufferedReader(Charsets.UTF_8).use { reader ->
                reader.readAtMost(MAX_API_RESPONSE_CHARS) { coroutineContext.ensureActive() }
            } ?: return@withContext UpdateCheckOutcome.Failed("response-too-large")
            if (!manual) markSilentStartupCheck(nowMs)
            parseLatestReleaseResponse(body, installed, activeAbi())
        } catch (_: IOException) {
            UpdateCheckOutcome.Failed("network")
        } finally {
            connection.disconnect()
        }
    }

    private suspend fun fetchArchiveFallback(installedVersion: String): UpdateCheckOutcome.ReleasePageOnly? {
        if (!urlTrustPolicy(archiveFallbackUrl)) return null
        val connection = try {
            openTrustedConnection(archiveFallbackUrl, accept = "text/plain", rangeStart = null)
        } catch (_: IOException) {
            return null
        }
        return try {
            if (connection.responseCode != HttpURLConnection.HTTP_OK) return null
            val markdown = connection.inputStream.bufferedReader(Charsets.UTF_8).use { reader ->
                reader.readAtMost(MAX_API_RESPONSE_CHARS) { coroutineContext.ensureActive() }
            } ?: return null
            parseArchiveFallback(markdown, installedVersion)
        } catch (_: IOException) {
            null
        } finally {
            connection.disconnect()
        }
    }

    /** Download or reuse an already-verified APK with Range resume and strict SHA-256 verification. */
    suspend fun downloadAndVerify(
        release: UpdateCheckOutcome.ApkAvailable,
        onProgress: (DownloadProgress) -> Unit,
    ): DownloadOutcome = withContext(Dispatchers.IO) {
        if (!urlTrustPolicy(release.downloadUrl)) return@withContext DownloadOutcome.Failed("untrusted-url")
        val dir = updatesDir
        if (!dir.isDirectory && !dir.mkdirs()) return@withContext DownloadOutcome.Failed("storage-io")
        val finalFile = cachedApkFile(release.version, release.sha256)
        if (finalFile.isFile && finalFile.length() == release.sizeBytes) {
            onProgress(DownloadProgress(release.sizeBytes, release.sizeBytes, 0L, verifying = true))
            if (sha256OfFile(finalFile) == release.sha256) {
                return@withContext DownloadOutcome.Verified(finalFile)
            }
            finalFile.delete()
        }
        val partFile = File(dir, finalFile.name + ".part")
        activeDownloadPath = partFile.path
        var resumeFrom = if (partFile.isFile && partFile.length() in 1L until release.sizeBytes) partFile.length() else 0L
        val neededBytes = (release.sizeBytes - resumeFrom).coerceAtLeast(0L) + DOWNLOAD_SPACE_RESERVE_BYTES
        if (dir.usableSpace < neededBytes) {
            activeDownloadPath = null
            return@withContext DownloadOutcome.LowSpace((neededBytes / 1_000_000L).coerceAtLeast(1L))
        }
        val connection = try {
            openTrustedConnection(
                startUrl = release.downloadUrl,
                accept = "application/vnd.android.package-archive, application/octet-stream",
                rangeStart = resumeFrom.takeIf { it > 0L },
            )
        } catch (_: IOException) {
            activeDownloadPath = null
            return@withContext DownloadOutcome.Failed("network")
        }
        try {
            val status = connection.responseCode
            val append = when {
                resumeFrom > 0L && status == HttpURLConnection.HTTP_PARTIAL -> {
                    val range = connection.getHeaderField("Content-Range").orEmpty()
                    val expectedPrefix = "bytes $resumeFrom-"
                    val expectedSuffix = "/${release.sizeBytes}"
                    if (range.startsWith(expectedPrefix) && range.endsWith(expectedSuffix)) {
                        true
                    } else {
                        resumeFrom = 0L
                        false
                    }
                }
                status == HttpURLConnection.HTTP_OK -> {
                    resumeFrom = 0L
                    false
                }
                resumeFrom > 0L && status == 416 -> {
                    partFile.delete()
                    return@withContext DownloadOutcome.Failed("range-mismatch")
                }
                else -> return@withContext DownloadOutcome.Failed("http-$status")
            }
            var downloaded = resumeFrom
            val startedNs = System.nanoTime()
            var lastReportNs = startedNs
            var bytesSinceStart = 0L
            onProgress(DownloadProgress(downloaded, release.sizeBytes, 0L))
            connection.inputStream.use { input ->
                FileOutputStream(partFile, append).use { output ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        coroutineContext.ensureActive()
                        val count = input.read(buffer)
                        if (count < 0) break
                        downloaded += count
                        bytesSinceStart += count
                        if (downloaded > release.sizeBytes) {
                            partFile.delete()
                            return@withContext DownloadOutcome.Failed("size-mismatch")
                        }
                        output.write(buffer, 0, count)
                        val nowNs = System.nanoTime()
                        if (nowNs - lastReportNs >= 180_000_000L || downloaded == release.sizeBytes) {
                            val elapsedSec = ((nowNs - startedNs) / 1_000_000_000.0).coerceAtLeast(0.1)
                            onProgress(
                                DownloadProgress(
                                    downloadedBytes = downloaded,
                                    totalBytes = release.sizeBytes,
                                    bytesPerSecond = (bytesSinceStart / elapsedSec).toLong(),
                                ),
                            )
                            lastReportNs = nowNs
                        }
                    }
                    output.flush()
                    output.fd.sync()
                }
            }
            if (downloaded != release.sizeBytes) {
                return@withContext DownloadOutcome.Failed("incomplete")
            }
            onProgress(DownloadProgress(downloaded, release.sizeBytes, 0L, verifying = true))
            val actualHash = sha256OfFile(partFile)
            if (actualHash != release.sha256) {
                partFile.delete()
                return@withContext DownloadOutcome.Failed("checksum-mismatch")
            }
            if (finalFile.exists()) finalFile.delete()
            if (!partFile.renameTo(finalFile)) {
                partFile.delete()
                return@withContext DownloadOutcome.Failed("storage-io")
            }
            DownloadOutcome.Verified(finalFile)
        } catch (_: IOException) {
            DownloadOutcome.Failed("network")
        } finally {
            activeDownloadPath = null
            connection.disconnect()
        }
    }

    /** Verify package identity, version code monotonicity, and signing-certificate match against installed app. */
    fun verifyApkCompatibility(apkFile: File): ApkCompatibility {
        if (!apkFile.isFile) return ApkCompatibility.InvalidArchive
        val installedInfo = installedPackageInfo() ?: return ApkCompatibility.InvalidArchive
        val incomingInfo = archivePackageInfo(apkFile) ?: return ApkCompatibility.InvalidArchive
        return verifyDownloadedApkMetadata(
            installedPackage = context.packageName,
            incomingPackage = incomingInfo.packageName,
            installedVersionCode = installedInfo.longVersionCode,
            incomingVersionCode = incomingInfo.longVersionCode,
            installedCertDigests = extractSigningCertSha256(installedInfo),
            incomingCertDigests = extractSigningCertSha256(incomingInfo),
        )
    }

    private fun installedPackageInfo(): PackageInfo? = try {
        if (Build.VERSION.SDK_INT >= 33) {
            context.packageManager.getPackageInfo(
                context.packageName,
                PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong()),
            )
        } else {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        }
    } catch (_: PackageManager.NameNotFoundException) {
        null
    }

    private fun archivePackageInfo(apkFile: File): PackageInfo? = try {
        if (Build.VERSION.SDK_INT >= 33) {
            context.packageManager.getPackageArchiveInfo(
                apkFile.path,
                PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong()),
            )
        } else {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageArchiveInfo(apkFile.path, PackageManager.GET_SIGNING_CERTIFICATES)
        }
    } catch (_: RuntimeException) {
        null
    }

    private suspend fun sha256OfFile(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(128 * 1024)
        file.inputStream().use { input ->
            while (true) {
                coroutineContext.ensureActive()
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun openTrustedConnection(
        startUrl: String,
        accept: String,
        rangeStart: Long?,
    ): HttpURLConnection {
        var current = startUrl
        for (hop in 0..MAX_REDIRECTS) {
            if (!urlTrustPolicy(current)) throw IOException("Untrusted update host")
            val conn = (URL(current).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                requestMethod = "GET"
                setRequestProperty("Accept", accept)
                setRequestProperty("User-Agent", "DSHU-Android-Updater/${installedVersionName().ifEmpty { "0" }}")
                setRequestProperty("Cache-Control", "no-cache")
                if (rangeStart != null && rangeStart > 0L) {
                    setRequestProperty("Range", "bytes=$rangeStart-")
                }
            }
            val code = conn.responseCode
            if (code in setOf(301, 302, 303, 307, 308)) {
                val location = conn.getHeaderField("Location")
                conn.disconnect()
                if (location.isNullOrBlank() || hop == MAX_REDIRECTS) {
                    throw IOException("Too many redirects")
                }
                current = URI(current).resolve(location).toASCIIString()
                continue
            }
            return conn
        }
        throw IOException("Too many redirects")
    }

    companion object {
        @Volatile
        private var activeDownloadPath: String? = null
        private const val PREFS_NAME = "updater"
        private const val UPDATES_SUBDIR = "updates"
        private const val KEY_RETRY_AT = "retryAt"
        private const val KEY_LAST_SILENT_CHECK = "lastSilentCheck"
        private const val KEY_DISMISSED_VERSION = "dismissedVersion"
        private const val SILENT_CHECK_INTERVAL_MS = 6L * 60L * 60L * 1_000L
        private const val STALE_PART_MS = 24L * 60L * 60L * 1_000L
        private const val DOWNLOAD_SPACE_RESERVE_BYTES = 256L * 1024L * 1024L
        private const val MAX_API_RESPONSE_CHARS = 2 * 1024 * 1024
        private const val MAX_REDIRECTS = 5
        private const val CONNECT_TIMEOUT_MS = 20_000
        private const val READ_TIMEOUT_MS = 30_000
    }
}
