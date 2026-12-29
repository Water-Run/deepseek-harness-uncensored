package com.dshuai

import android.util.Log
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import com.termux.terminal.TerminalSession
import com.termux.terminal.TerminalSessionClient
import java.io.File
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.withTimeout

/** PTYs outlive the activity. Clipboard requests are only delivered to the current foreground view. */
internal class Sessions(private val paths: RuntimePaths) : TerminalSessionClient {
    val items = mutableListOf<TerminalSession>()
    var current: TerminalSession? = null
        private set
    var changed: ((Boolean) -> Unit)? = null
    var onCountChanged: (() -> Unit)? = null
    var copy: ((String) -> Unit)? = null
    var paste: (() -> Unit)? = null
    private var serial = 0
    private val directories = mutableMapOf<TerminalSession, File>()
    private val names = mutableMapOf<TerminalSession, String>()
    private val commandModes = mutableSetOf<TerminalSession>()
    private val closing = mutableMapOf<TerminalSession, CompletableDeferred<Unit>>()

    fun open(dir: File = paths.home) {
        val env = paths.environment().map { (key, value) -> "$key=$value" }.toTypedArray()
        val argv = arrayOf("dshu-terminal", paths.guestPath(dir), "/usr/bin/fish", "--interactive",
            "--init-command", "source /opt/dshu/interactive.fish")
        val session = TerminalSession(paths.launcher.path, paths.home.path, argv, env, 4000, this)
        session.mSessionName = (++serial).toString()
        directories[session] = dir
        items += session
        select(session)
        onCountChanged?.invoke()
    }

    fun label(session: TerminalSession, context: android.content.Context): String =
        names[session] ?: context.getString(R.string.terminal_new_title, session.mSessionName.toInt())

    fun rename(session: TerminalSession, value: String) {
        if (session !in items) return
        if (value.isBlank()) names.remove(session) else names[session] = value.trim()
        changed?.invoke(true)
    }

    fun directory(session: TerminalSession): File = directories[session] ?: paths.home

    /** Default to Chinese/IME-friendly text mode; users can switch any window to strict ASCII command mode. */
    fun textInput(session: TerminalSession) = session !in commandModes

    fun toggleTextInput(session: TerminalSession) {
        if (session !== current) return
        if (!commandModes.remove(session)) commandModes.add(session)
    }

    fun location(session: TerminalSession): String {
        val path = paths.guestPath(directory(session))
        val home = paths.home.path
        return when {
            path == home -> "~"
            path.startsWith("$home/") -> "~" + path.removePrefix(home)
            else -> path
        }
    }

    fun cycle(backward: Boolean) {
        if (items.size < 2) return
        val index = items.indexOf(current)
        select(items[(index + (if (backward) -1 else 1) + items.size) % items.size])
    }

    fun select(session: TerminalSession?) {
        current = session
        changed?.invoke(true)
    }

    fun close(session: TerminalSession) {
        val index = items.indexOf(session)
        if (index >= 0) {
            stop(session)
            items.removeAt(index)
            directories.remove(session)
            names.remove(session)
            commandModes.remove(session)
            select(if (current == session) items.getOrNull(index) ?: items.lastOrNull() else current)
            onCountChanged?.invoke()
        }
    }

    fun closeAll() {
        items.forEach(::stop)
        items.clear()
        directories.clear()
        names.clear()
        commandModes.clear()
        select(null)
        onCountChanged?.invoke()
    }

    private fun stop(session: TerminalSession) {
        if (!session.isRunning || session.pid <= 0 || session in closing) return
        closing[session] = CompletableDeferred()
        try {
            // PRoot handles QUIT by stopping its tracees. Killing the tracer alone leaves fish running.
            Os.kill(session.pid, OsConstants.SIGQUIT)
        } catch (failure: ErrnoException) {
            closing.remove(session)?.complete(Unit)
            if (failure.errno != OsConstants.ESRCH) throw failure
        }
    }

    suspend fun awaitClosed() = withTimeout(15_000) {
        closing.values.toList().awaitAll()
    }

    override fun onTextChanged(changedSession: TerminalSession) {
        if (changedSession === current) changed?.invoke(false)
    }
    override fun onSessionFinished(finishedSession: TerminalSession) {
        closing.remove(finishedSession)?.complete(Unit)
        if (finishedSession in items) {
            changed?.invoke(true)
            onCountChanged?.invoke()
        }
    }
    override fun onColorsChanged(session: TerminalSession) = onTextChanged(session)
    override fun onCopyTextToClipboard(session: TerminalSession, text: String) {
        if (session === current) copy?.invoke(text)
    }
    override fun onPasteTextFromClipboard(session: TerminalSession?) {
        if (session === current) paste?.invoke()
    }
    override fun onTitleChanged(session: TerminalSession) {
        val title = session.title ?: return
        if (session !in items || !title.startsWith("dshu-directory:")) return
        val guest = android.net.Uri.decode(title.removePrefix("dshu-directory:"))
        val file = paths.localFile(guest) ?: return
        if (directories[session] != file) {
            directories[session] = file
            changed?.invoke(true)
        }
    }
    override fun onBell(session: TerminalSession) = Unit
    override fun onTerminalCursorStateChange(state: Boolean) = Unit
    override fun setTerminalShellPid(session: TerminalSession, pid: Int) = Unit
    override fun getTerminalCursorStyle(): Int? = null
    override fun hasLogLevelDebug() = false
    override fun hasLogLevelVerbose() = false
    override fun logError(tag: String?, message: String?) { Log.e(tag, message.orEmpty()) }
    override fun logWarn(tag: String?, message: String?) { Log.w(tag, message.orEmpty()) }
    override fun logInfo(tag: String?, message: String?) = Unit
    override fun logDebug(tag: String?, message: String?) = Unit
    override fun logVerbose(tag: String?, message: String?) = Unit
    override fun logStackTraceWithMessage(tag: String?, message: String?, e: Exception?) { Log.e(tag, message, e) }
    override fun logStackTrace(tag: String?, e: Exception?) { Log.e(tag, e?.javaClass?.name.orEmpty()) }
}
