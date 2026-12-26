package com.dshuai

import android.content.ActivityNotFoundException
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Process
import android.webkit.ValueCallback
import android.webkit.WebView
import androidx.activity.result.ActivityResultLauncher

internal const val READ_DOCUMENT = Intent.FLAG_GRANT_READ_URI_PERMISSION
internal const val WRITE_DOCUMENT = Intent.FLAG_GRANT_WRITE_URI_PERMISSION

/** A picker result can come from a third-party activity. Require a grant for the requested operation. */
internal fun Context.documentGranted(uri: Uri, mode: Int): Boolean {
    if (uri.scheme != ContentResolver.SCHEME_CONTENT) return false
    val provider = uri.authority?.substringAfterLast('@') ?: return false
    if (provider.isBlank() || provider == "$packageName.shared") return false
    return try {
        checkUriPermission(uri, Process.myPid(), Process.myUid(), mode) == PackageManager.PERMISSION_GRANTED
    } catch (denied: SecurityException) {
        false
    } catch (invalid: IllegalArgumentException) {
        false
    }
}

internal fun Context.document(uri: Uri?, mode: Int): Uri? {
    if (uri == null || documentGranted(uri, mode)) return uri
    notice(getString(R.string.picker_denied))
    return null
}

internal fun Context.documents(uris: List<Uri>): List<Uri> {
    if (uris.all { documentGranted(it, READ_DOCUMENT) }) return uris
    notice(getString(R.string.picker_denied))
    return emptyList()
}

internal fun <I> Context.launchPicker(launcher: ActivityResultLauncher<I>, value: I): Boolean {
    try {
        launcher.launch(value)
        return true
    } catch (unavailable: ActivityNotFoundException) {
        notice(getString(R.string.picker_unavailable))
    } catch (denied: SecurityException) {
        notice(getString(R.string.picker_denied))
    }
    return false
}

/** The system picker can outlive the page. Drain its result before accepting another request. */
internal class WebUpload(private val launch: (Boolean) -> Boolean) {
    private var pending = false
    private var owner: WebView? = null
    private var reply: ValueCallback<Array<Uri>>? = null

    fun request(page: WebView, callback: ValueCallback<Array<Uri>>, multiple: Boolean): Boolean {
        if (pending) return false
        pending = true
        owner = page
        reply = callback
        if (!launch(multiple)) complete(emptyList())
        return true
    }

    fun abandon(page: WebView, rendererGone: Boolean = false) {
        if (owner !== page) return
        val callback = reply
        owner = null
        reply = null
        if (!rendererGone) callback?.onReceiveValue(null)
    }

    fun complete(uris: List<Uri>) {
        val callback = reply
        pending = false
        owner = null
        reply = null
        callback?.onReceiveValue(uris.takeIf { it.isNotEmpty() }?.toTypedArray())
    }
}
