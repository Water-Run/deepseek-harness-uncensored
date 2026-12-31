package com.dshuai

import android.content.Context
import android.system.Os
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.util.TimeZone

/** Normalize an Android TimeZone ID for POSIX/glibc TZ inside Fedora. */
internal fun posixTimeZone(id: String?): String? {
    val trimmed = id?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    val offset = Regex("^GMT([+-])(\\d{2}):(\\d{2})$").matchEntire(trimmed)
    if (offset != null) {
        val flipped = if (offset.groupValues[1] == "+") "-" else "+"
        return "UTC$flipped${offset.groupValues[2]}:${offset.groupValues[3]}"
    }
    if (".." in trimmed) return null
    return trimmed.takeIf { it.matches(Regex("^[A-Za-z0-9._+-]+(?:/[A-Za-z0-9._+-]+)*$")) }
}

/** Older kernels deliver PRoot's accelerated trace events in the pre-4.8 order. */
internal fun needsFullTracing(release: String): Boolean {
    val major = release.substringBefore('.').toIntOrNull() ?: return false
    val minor = release.substringAfter('.', "").takeWhile(Char::isDigit).toIntOrNull() ?: return false
    return major < 4 || major == 4 && minor < 8
}

/** Android runs the PTY and PRoot. The Web Host and every interactive shell run inside one Fedora installation. */
internal class RuntimePaths(context: Context, val root: File = File("/data/data/${context.packageName}/files")) {
    val home = File(root, "home")
    val prefix = File(root, "usr")
    val host = File(root, "host")
    val cli = File(host, "node_modules/@deepseek-ai/dsh/lib/bin.js")
    val launcher = File(host, "launch")
    val python = File(prefix, "bin/python3")
    val systems = File(root, "systems")
    val portableHome = File(root, ".home-local-links-v1")
    val shares = File(context.cacheDir, "shares")
    val cache = context.cacheDir
    private val privateDirectory = context.filesDir
    private val packageName = context.packageName
    private val profileError = context.getString(R.string.wrong_user)
    private val generations = Regex("system-[0-9a-f]{32}")
    private val fullTracing by lazy { needsFullTracing(Os.uname().release) }
    val selector = File(systems, "current")
    val system: File?
        get() {
            if (!Files.isDirectory(systems.toPath(), NOFOLLOW_LINKS) ||
                !Files.isRegularFile(selector.toPath(), NOFOLLOW_LINKS) || selector.length() > 64) return null
            val id = try {
                selector.readText().trim()
            } catch (unreadable: IOException) {
                // The image worker reports unreadable selectors. UI callers must not select another generation.
                return null
            }
            if (!generations.matches(id)) return null
            return File(systems, id).takeIf { it.isDirectory && !Files.isSymbolicLink(it.toPath()) }
        }
    val linux get() = system?.let { File(it, "containers/dshu-fedora-45/rootfs") }
    val installed get() = launcher.canExecute() && python.canExecute() && portableHome.isFile &&
        linux?.let { File(it, "usr/bin/fish").canExecute() } == true

    fun checkRoot() {
        check(Files.isSameFile(root.toPath(), privateDirectory.toPath())) { profileError }
        for (path in listOf(home, File(home, "work"), systems)) {
            if (!path.exists()) Os.mkdir(path.path, 448)
            check(path.isDirectory && !Files.isSymbolicLink(path.toPath()))
        }
    }

    fun guestPath(directory: File): String {
        val path = directory.toPath().normalize()
        if (path.startsWith(home.toPath())) return path.toString()
        val systemRoot = requireNotNull(linux).toPath()
        require(path.startsWith(systemRoot))
        return "/" + systemRoot.relativize(path)
    }

    fun localFile(guest: String): File? {
        if (!guest.startsWith('/') || '\u0000' in guest) return null
        val path = File(guest).toPath().normalize()
        if (path.startsWith(home.toPath())) return path.toFile()
        return linux?.let { File(it, path.toString().removePrefix("/")) }
    }

    fun environment(): Map<String, String> {
        val tmp = File(prefix, "tmp")
        if (!tmp.isDirectory) check(tmp.mkdir())
        return mutableMapOf(
            "HOME" to home.path, "PREFIX" to prefix.path, "TMPDIR" to tmp.path,
            "PATH" to "$prefix/bin:/system/bin", "SHELL" to "$prefix/bin/bash",
            "LANG" to "en_US.UTF-8", "TERM" to "xterm-256color",
            "TERMUX__PREFIX" to prefix.path, "TERMUX__HOME" to home.path,
            "TERMUX__APP_PACKAGE_NAME" to packageName, "TERMUX__ROOTFS" to root.path,
            "_PROOT_DISTRO_API_RUNTIME_DIR" to (system ?: systems).path,
            "_PROOT_DISTRO_API_CACHE_DIR" to File(cache, "proot").path,
            "LD_LIBRARY_PATH" to "$prefix/lib", "LD_PRELOAD" to "$prefix/lib/libtermux-exec.so",
            "SSL_CERT_FILE" to "$prefix/etc/tls/cert.pem", "ANDROID_DATA" to "/data", "ANDROID_ROOT" to "/system",
        ).apply {
            posixTimeZone(TimeZone.getDefault().id)?.let { put("TZ", it) }
            if (fullTracing) put("PROOT_NO_SECCOMP", "1")
        }
    }

    fun process(directory: File, vararg command: String) =
        ProcessBuilder(launcher.path, guestPath(directory), *command).apply {
            directory(home)
            environment().apply { clear(); putAll(this@RuntimePaths.environment()) }
            redirectErrorStream(true)
        }

    fun launch(): Process = process(File(home, "work"), "/opt/dshu/bin/dsh",
        "--profile", "web", "--patch", "/opt/dshu/android.overlay.yml",
        "--host", "127.0.0.1", "--port", "0", "--no-open").apply {
            command().addAll(0, listOf(python.path, "-I", File(host, "supervise.py").path))
        }.start()
}
