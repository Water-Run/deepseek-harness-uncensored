package com.dshuai

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Message
import android.view.Gravity
import android.view.View
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import androidx.webkit.WebSettingsCompat
import org.json.JSONObject
import java.io.File
import java.net.URI

/** A remote page has its own WebView and never receives a reference to a native object. */
internal class Development(
    context: Context,
    private var palette: Palette,
    private val onPalette: (Palette) -> Unit,
    private val preferences: () -> PanelPreferences,
    private val changePanel: (Int, Boolean) -> Unit,
    private val storage: () -> Unit,
    private val pick: (ValueCallback<Array<Uri>>, Boolean) -> Unit,
    private val retry: () -> Unit,
) : FrameLayout(context) {
    private val status = ScrollView(context).apply { isFillViewport = true }
    private val spinner = ProgressBar(context)
    private val message = context.label("", palette.minor).apply {
        gravity = Gravity.CENTER
        setPadding(context.dp(24), context.dp(16), context.dp(24), context.dp(16))
    }
    private val again = context.button(context.getString(R.string.retry), palette, true) {
        val page = remote ?: local
        if (page != null && error) {
            status.visibility = GONE
            page.reload()
        } else retry()
    }
    private val manage = context.button(context.getString(R.string.storage), palette, action = storage)
    private var error = false
    private var local: WebView? = null
    private var remote: WebView? = null
    private var workspacePort: JavaScriptReplyProxy? = null
    private var settingsPort: JavaScriptReplyProxy? = null
    private val popups = mutableMapOf<WebView, WebView>()
    var workspace: File? = null
        private set
    var workspaces = emptyList<LocalWorkspace>()
        private set
    var workspaceReady = false
        private set
    var onWorkspacesChanged: () -> Unit = {}
    val isRemote get() = remote != null
    private var webDragging = false
    val blocksSwipe get() = isRemote || webDragging
    private var state: HostState = HostState.Launching

    init {
        status.addView(context.column().apply {
            gravity = Gravity.CENTER
            item(spinner, context.dp(36), context.dp(36))
            item(message)
            item(context.row().apply {
                item(again, WRAP)
                item(manage, WRAP)
            }, WRAP)
        })
        addView(status)
        theme(palette)
        render(HostState.Launching)
    }

    fun theme(value: Palette) {
        palette = value
        status.setBackgroundColor(palette.paper)
        setBackgroundColor(palette.paper)
        message.setTextColor(palette.minor)
        again.setTextColor(palette.accent)
        manage.setTextColor(palette.accent)
        again.round(palette.selected, ripple = true)
        spinner.indeterminateTintList = android.content.res.ColorStateList.valueOf(palette.accent)
    }

    fun render(value: HostState) {
        state = value
        if (value !is HostState.Ready && local != null) {
            local?.let { destroy(it) }
            local = null
            clearWorkspaces()
            settingsPort = null
        }
        if (isRemote) return
        status.visibility = if (value is HostState.Ready) GONE else VISIBLE
        val loading = value is HostState.Preparing || value === HostState.Launching || value is HostState.Maintaining
        spinner.visibility = if (loading) VISIBLE else GONE
        again.visibility = if (loading) GONE else VISIBLE
        manage.visibility = if (value is HostState.Failed) VISIBLE else GONE
        message.text = when (value) {
            is HostState.Preparing -> context.getString(R.string.preparing, value.percent)
            HostState.Launching -> context.getString(R.string.launching)
            is HostState.Maintaining -> context.getString(value.message)
            is HostState.Failed -> context.getString(R.string.failed, value.reason)
            HostState.Stopped -> context.getString(R.string.stopped)
            is HostState.Ready -> {
                if (local == null) local = page(value.entry, true)
                ""
            }
        }
    }

    fun connect(entry: Uri?) {
        remote?.let { destroy(it) }
        remote = null
        error = false
        if (entry == null) {
            local?.visibility = VISIBLE
            render(state)
            return
        }
        local?.visibility = INVISIBLE
        status.visibility = GONE
        remote = page(entry, false)
    }

    private fun clearWorkspaces() {
        workspace = null
        workspaceReady = false
        workspaces = emptyList()
        workspacePort = null
        onWorkspacesChanged()
    }

    fun workspaceAction(action: String, directory: File, expected: LocalWorkspace?): Boolean {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
        val port = workspacePort ?: return false
        if (!workspaceReady) return false
        val command = JSONObject().put("action", action).put("path", expected?.path?.path ?: directory.path)
        if (expected != null) command.put("id", expected.id)
        return try {
            port.postMessage(command.toString())
            if (action == "open" && isRemote) connect(null)
            true
        } catch (closed: IllegalStateException) {
            clearWorkspaces()
            false
        }
    }

    fun publishPanels() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        val value = preferences()
        val state = JSONObject().put("terminal", value.terminal).put("files", value.files)
        try {
            settingsPort?.postMessage(state.toString())
        } catch (closed: IllegalStateException) {
            settingsPort = null
        }
    }

    private fun openExternal(address: Uri) {
        if (address.scheme !in setOf("https", "http") || address.host.isNullOrBlank() ||
            address.userInfo != null || address.host == "127.0.0.1") return
        val open = Intent(Intent.ACTION_VIEW, address).addCategory(Intent.CATEGORY_BROWSABLE)
        try {
            context.startActivity(open)
        } catch (noBrowser: android.content.ActivityNotFoundException) {
            context.notice(context.getString(R.string.offline_error))
        }
    }

    fun systemThemeChanged() {
        local?.let(::matchSystemTheme)
        remote?.let(::matchSystemTheme)
    }

    fun clearResourceCache() {
        (local ?: remote)?.clearCache(true)
    }

    // API 28 WebViews need the legacy strategy to expose prefers-color-scheme to the page.
    @Suppress("DEPRECATION")
    private fun matchSystemTheme(page: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK)) return
        if (WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK_STRATEGY)) {
            WebSettingsCompat.setForceDarkStrategy(page.settings, WebSettingsCompat.DARK_STRATEGY_WEB_THEME_DARKENING_ONLY)
            WebSettingsCompat.setForceDark(page.settings, if (context.systemDark()) WebSettingsCompat.FORCE_DARK_ON
                else WebSettingsCompat.FORCE_DARK_OFF)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun page(entry: Uri, onDevice: Boolean): WebView {
        val page = object : WebView(context) {
            override fun onCreateInputConnection(outAttrs: android.view.inputmethod.EditorInfo): android.view.inputmethod.InputConnection? {
                val connection = super.onCreateInputConnection(outAttrs)
                outAttrs.imeOptions = outAttrs.imeOptions or android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI
                return connection
            }
        }
        matchSystemTheme(page)
        val origin = "${entry.scheme}://${entry.encodedAuthority}"
        page.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setGeolocationEnabled(false)
            mediaPlaybackRequiresUserGesture = true
            setSupportMultipleWindows(true)
        }
        page.setBackgroundColor(palette.paper)
        CookieManager.getInstance().setAcceptThirdPartyCookies(page, false)
        if (onDevice && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(page, "DshuPanels", setOf(origin)) {
                _, message, _, mainFrame, reply ->
                if (!mainFrame || page !== local) return@addWebMessageListener
                settingsPort = reply
                when (message.data) {
                    "read" -> publishPanels()
                    "storage" -> storage()
                    "terminal:on" -> changePanel(1, true)
                    "terminal:off" -> changePanel(1, false)
                    "files:on" -> changePanel(2, true)
                    "files:off" -> changePanel(2, false)
                }
            }
            WebViewCompat.addWebMessageListener(page, "DshuWorkspace", setOf(origin)) {
                _, incoming, _, mainFrame, reply ->
                val value = incoming.data
                if (!mainFrame || page !== local || value == null || value.length > 1024 * 1024) return@addWebMessageListener
                val data = try { JSONObject(value) } catch (invalid: org.json.JSONException) { return@addWebMessageListener }
                when (data.optString("kind")) {
                    "gesture" -> webDragging = data.optBoolean("reserved")
                    "theme" -> onPalette(Palette(data.optBoolean("dark"), data.optString("mode")))
                    "workspace" -> {
                        workspacePort = reply
                        workspace = data.optString("path").takeIf { it.startsWith('/') }?.let(::File)
                        val items = data.optJSONArray("items")
                        workspaceReady = items != null && data.optBoolean("ready")
                        workspaces = buildList {
                            for (index in 0 until (items?.length() ?: 0)) {
                                val item = items?.optJSONObject(index) ?: continue
                                val id = item.optString("id")
                                val path = item.optString("path")
                                if (id.isNotBlank() && path.startsWith('/') && '\u0000' !in path) {
                                    add(LocalWorkspace(id, File(path), item.optString("title").ifBlank { File(path).name }))
                                }
                            }
                        }
                        onWorkspacesChanged()
                    }
                    "completed" -> when (data.optString("action")) {
                        "add" -> context.notice(context.getString(R.string.workspace_added))
                        "remove" -> context.notice(context.getString(R.string.workspace_removed))
                        else -> Unit
                    }
                    "error" -> context.notice(context.getString(R.string.workspace_failed))
                }
            }
        }
        page.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val address = request.url
                if ("${address.scheme}://${address.encodedAuthority}" == origin) return false
                if (request.isForMainFrame && request.hasGesture()) openExternal(address)
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, icon: Bitmap?) {
                if (onDevice) {
                    clearWorkspaces()
                    settingsPort = null
                    webDragging = false
                }
                if (page === (remote ?: local)) {
                    error = false
                    status.visibility = GONE
                }
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (!onDevice || page !== local || url == null || !url.startsWith("$origin/")) return
                // The observer only reads presentation attributes from the local, authenticated document.
                view.evaluateJavascript("""
                    (() => {
                      if (!window.DshuWorkspace || !document.body) return;
                      const publish = () => DshuWorkspace.postMessage(JSON.stringify({
                        kind: 'theme', dark: document.body.hasAttribute('data-ds-dark-theme'),
                        mode: document.body.dataset.dshMode || 'standard'
                      }));
                      const gesture = reserved => DshuWorkspace.postMessage(JSON.stringify({kind: 'gesture', reserved}));
                      document.addEventListener('touchstart', event => {
                        const reserved = event.composedPath().some(node => node instanceof Element && (
                          node.matches('input,textarea,pre,table,[contenteditable=true],[role=slider],[draggable=true]') ||
                          node.scrollWidth > node.clientWidth && /auto|scroll/.test(getComputedStyle(node).overflowX)
                        ));
                        gesture(reserved || !getSelection().isCollapsed);
                      }, {passive:true,capture:true});
                      for (const name of ['touchend','touchcancel']) document.addEventListener(name, () => gesture(false),
                          {passive:true,capture:true});
                      new MutationObserver(publish).observe(document.body, {
                        attributes: true, attributeFilter: ['data-ds-dark-theme','data-dsh-mode']
                      });
                      publish();
                    })()
                """.trimIndent(), null)
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, failure: WebResourceError) {
                if (!request.isForMainFrame || view !== (remote ?: local)) return
                error = true
                status.visibility = VISIBLE
                message.setText(R.string.offline_error)
                spinner.visibility = GONE
                again.visibility = VISIBLE
                manage.visibility = GONE
            }
        }
        page.webChromeClient = object : WebChromeClient() {
            // The account flow preopens about:blank during the tap and assigns the authorization URL later.
            override fun onCreateWindow(view: WebView, dialog: Boolean, gesture: Boolean, result: Message): Boolean {
                if (!gesture || view !== (remote ?: local)) return false
                val transport = result.obj as? WebView.WebViewTransport ?: return false
                popups.remove(page)?.destroy()
                val popup = WebView(context)
                popups[page] = popup
                popup.settings.allowFileAccess = false
                popup.settings.allowContentAccess = false
                popup.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(child: WebView, request: WebResourceRequest): Boolean {
                        if (request.url.toString() == "about:blank") return false
                        if (request.isForMainFrame && popups[page] === child) {
                            openExternal(request.url)
                            child.post { if (popups.remove(page, child)) child.destroy() }
                        }
                        return true
                    }
                }
                transport.webView = popup
                result.sendToTarget()
                return true
            }

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                if (view !== (remote ?: local)) return false
                pick(callback, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
                return true
            }
        }
        addView(page, 0)
        page.loadUrl(entry.toString())
        return page
    }

    private fun destroy(page: WebView) {
        popups.remove(page)?.destroy()
        removeView(page)
        page.stopLoading()
        page.destroy()
    }

    fun close() {
        remote?.let { destroy(it) }
        local?.let { destroy(it) }
        remote = null
        local = null
        clearWorkspaces()
        settingsPort = null
    }
}

/** Accept an explicit HTTPS origin or a private IPv4 HTTP desktop address. */
internal fun desktopAddress(text: String): Uri? {
    val uri = try { URI(text.trim()) } catch (invalid: java.net.URISyntaxException) { return null }
    val host = uri.host ?: return null
    if (uri.rawUserInfo != null || uri.port == 0 || uri.port > 65535 || uri.rawAuthority.endsWith(':')) return null
    if (uri.scheme == "https") return Uri.parse(uri.toASCIIString())
    if (uri.scheme != "http") return null
    val octets = host.split('.').map { it.toIntOrNull()?.takeIf { n -> n in 0..255 && n.toString() == it } ?: return null }
    if (octets.size != 4) return null
    val (first, second) = octets
    if (first == 10 || first == 192 && second == 168 || first == 172 && second in 16..31 ||
        first == 100 && second in 64..127) return Uri.parse(uri.toASCIIString())
    return null
}
