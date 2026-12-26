package com.dshuai

import android.content.Context
import android.system.Os
import java.io.File
import java.nio.file.Files

/** The prefix is part of the ABI. HOME and session data survive a prefix replacement. */
internal class RuntimePaths(private val context: Context) {
    val root = File("/data/data/${context.packageName}/files")
    val home = File(root, "home")
    val prefix = File(root, "usr")
    val host = File(root, "host")
    val cli = File(host, "node_modules/@deepseek-ai/dsh/lib/bin.js")
    val bash = File(prefix, "bin/bash")

    fun checkRoot() {
        check(Files.isSameFile(root.toPath(), context.filesDir.toPath())) { context.getString(R.string.wrong_user) }
        for (path in listOf(home, File(home, "work"))) {
            if (!path.exists()) Os.mkdir(path.path, 448)
            check(path.isDirectory && !Files.isSymbolicLink(path.toPath()))
        }
    }

    fun environment(): Map<String, String> {
        val tmp = File(prefix, "tmp")
        if (!tmp.isDirectory) check(tmp.mkdir())
        return mapOf(
            "HOME" to home.path,
            "PREFIX" to prefix.path,
            "TMPDIR" to tmp.path,
            "PATH" to "$host/bin:$prefix/bin:/system/bin",
            "SHELL" to bash.path,
            "LANG" to "en_US.UTF-8",
            "TERM" to "xterm-256color",
            "COLORTERM" to "truecolor",
            "TERMUX__PREFIX" to prefix.path,
            "TERMUX__HOME" to home.path,
            "TERMUX__APP_PACKAGE_NAME" to context.packageName,
            "TERMUX__ROOTFS" to root.path,
            "LD_LIBRARY_PATH" to "$prefix/lib",
            "LD_PRELOAD" to "$prefix/lib/libtermux-exec.so",
            "SSL_CERT_FILE" to "$prefix/etc/tls/cert.pem",
            "NODE_EXTRA_CA_CERTS" to "$prefix/etc/tls/cert.pem",
            "ANDROID_DATA" to "/data",
            "ANDROID_ROOT" to "/system",
        )
    }

    fun launch(): Process {
        val process = ProcessBuilder("$prefix/bin/node", "--expose-internals", cli.path, "--profile", "web",
            "--host", "127.0.0.1", "--port", "0", "--no-open")
        process.directory(File(home, "work"))
        process.environment().apply { clear(); putAll(this@RuntimePaths.environment()) }
        process.redirectErrorStream(true)
        return process.start()
    }
}
