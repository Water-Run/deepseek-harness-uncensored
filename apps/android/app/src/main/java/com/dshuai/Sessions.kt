package com.dshuai

import android.util.Log
import com.termux.terminal.TerminalSession
import com.termux.terminal.TerminalSessionClient
import java.io.File

/** PTYs outlive the activity. Clipboard requests are only delivered to the current foreground view. */
internal class Sessions(private val paths: RuntimePaths) : TerminalSessionClient {
    val items = mutableListOf<TerminalSession>()
    var current: TerminalSession? = null
        private set
    var changed: ((Boolean) -> Unit)? = null
    var copy: ((String) -> Unit)? = null
    var paste: (() -> Unit)? = null
    private var serial = 0
    private val directories = mutableMapOf<TerminalSession, File>()
    private val names = mutableMapOf<TerminalSession, String>()

    fun open(dir: File = paths.home) {
        val env = paths.environment().map { (key, value) -> "$key=$value" }.toTypedArray()
        val session = TerminalSession(paths.bash.path, dir.path, arrayOf("-bash"), env, 4000, this)
        session.mSessionName = (++serial).toString()
        directories[session] = dir
        items += session
        select(session)
    }

    fun label(session: TerminalSession, context: android.content.Context): String =
        names[session] ?: context.getString(R.string.terminal_new_title, session.mSessionName.toInt())

    fun rename(session: TerminalSession, value: String) {
        if (session !in items) return
        if (value.isBlank()) names.remove(session) else names[session] = value.trim()
        changed?.invoke(true)
    }

    fun directory(session: TerminalSession): File {
        val cwd = session.cwd
        if (cwd != null && session in items) directories[session] = File(cwd)
        return directories[session] ?: paths.home
    }

    fun location(session: TerminalSession): String {
        val path = directory(session).path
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
            items.removeAt(index)
            session.finishIfRunning()
            directories.remove(session)
            names.remove(session)
            select(if (current == session) items.getOrNull(index) ?: items.lastOrNull() else current)
        }
    }

    fun closeAll() {
        items.forEach { it.finishIfRunning() }
        items.clear()
        directories.clear()
        names.clear()
        select(null)
    }

    override fun onTextChanged(changedSession: TerminalSession) {
        if (changedSession === current) changed?.invoke(false)
    }
    override fun onSessionFinished(finishedSession: TerminalSession) {
        if (finishedSession in items) changed?.invoke(true)
    }
    override fun onColorsChanged(session: TerminalSession) = onTextChanged(session)
    override fun onCopyTextToClipboard(session: TerminalSession, text: String) {
        if (session === current) copy?.invoke(text)
    }
    override fun onPasteTextFromClipboard(session: TerminalSession?) {
        if (session === current) paste?.invoke()
    }
    override fun onTitleChanged(session: TerminalSession) = Unit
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
