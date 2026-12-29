package com.dshuai

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Message
import android.view.Gravity
import android.view.View
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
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
    pick: (Boolean) -> Boolean,
    private val openBrowser: (Uri) -> Unit = { openInSystemBrowser(context, it) },
    private val openPopup: (Message, String?) -> Boolean = { _, _ -> false },
    private val retry: () -> Unit,
) : FrameLayout(context) {
    private val status = ScrollView(context).apply { isFillViewport = true }
    private val spinner = ProgressBar(context)
    private val message = context.label("", palette.minor).apply {
        gravity = Gravity.CENTER
        setPadding(context.dp(24), context.dp(16), context.dp(24), context.dp(16))
    }
    private class Destination(val entry: Uri) {
        var page: WebView? = null
        var problem: Int? = null
        var retriedAuth = false
        var httpErrorOnLoad = false
    }

    private val again = context.button(context.getString(R.string.retry), palette, true) {
        if (selected == null) retry() else reload()
    }
    private val manage = context.button(context.getString(R.string.storage), palette, action = storage)
    private var local: Destination? = null
    private var remote: Destination? = null
    private val selected get() = remote ?: local
    private var workspacePort: JavaScriptReplyProxy? = null
    private var settingsPort: JavaScriptReplyProxy? = null
    private val upload = WebUpload(pick)
    var workspace: File? = null
        private set
    var workspaceId: String? = null
        private set
    var workspaces = emptyList<LocalWorkspace>()
        private set
    var workspaceReady = false
        private set
    var onWorkspacesChanged: () -> Unit = {}
    var onWelcomeFullscreen: (Boolean) -> Unit = {}
    val isRemote get() = remote != null
    val canReload get() = selected != null
    private var webDragging = false
    private var editorDialog = false
    private var welcomeScene = false
    private var lastWelcomeFullscreen = false
    val welcomeFullscreen get() = !isRemote && state !is HostState.Maintaining &&
        local?.page != null && local?.problem == null && welcomeScene
    val blocksSwipe get() = isRemote || webDragging || editorDialog || welcomeScene
    private var state: HostState = HostState.Launching

    private fun syncWelcomeFullscreen() {
        val active = welcomeFullscreen
        if (active == lastWelcomeFullscreen) return
        lastWelcomeFullscreen = active
        onWelcomeFullscreen(active)
    }

    /** The Web modal owns Escape, including any open menu or composition inside it. */
    fun dismissEditor(): Boolean {
        val view = local?.page ?: return false
        if (!editorDialog || !view.isShown || isRemote) return false
        view.evaluateJavascript("""
            (function() {
              if (!document.querySelector('[role="dialog"][data-compact-height]')) return;
              (document.activeElement || document.body).dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', cancelable: true, bubbles: true }));
            })()
        """.trimIndent(), null)
        return true
    }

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
        val wasMaintaining = state is HostState.Maintaining
        state = value
        val entry = (value as? HostState.Ready)?.entry
        if (entry != local?.entry) {
            local?.let { release(it) }
            local = entry?.let(::Destination)
        }
        if (!isRemote || wasMaintaining || value is HostState.Maintaining) present()
    }

    private fun present() {
        val target = selected.takeUnless { state is HostState.Maintaining }
        if (target != null && target.page == null && target.problem == null) {
            try {
                open(target)
            } catch (unavailable: RuntimeException) {
                release(target)
                target.problem = R.string.webview_unavailable
            }
        }
        val problem = target?.problem
        val loaded = target != null && problem == null
        local?.page?.visibility = if (loaded && !isRemote) VISIBLE else INVISIBLE
        remote?.page?.visibility = if (loaded) VISIBLE else INVISIBLE
        status.visibility = if (loaded) GONE else VISIBLE
        syncWelcomeFullscreen()
        if (loaded) return
        val loading = target == null && (state is HostState.Preparing || state === HostState.Launching || state is HostState.Maintaining)
        spinner.visibility = if (loading) VISIBLE else GONE
        again.setText(if (target == null && state is HostState.Interrupted) R.string.restart_local else R.string.retry)
        again.visibility = if (loading) GONE else VISIBLE
        manage.visibility = if (target == null && state.needsRecovery) VISIBLE else GONE
        message.text = if (problem != null) context.getString(problem) else state.description(context)
    }

    fun connect(entry: Uri?) {
        local?.page?.let { upload.abandon(it) }
        remote?.let { release(it) }
        remote = entry?.let(::Destination)
        present()
    }

    fun selectedFiles(uris: List<Uri>) = upload.complete(uris)

    private fun clearWorkspaces() {
        workspace = null
        workspaceId = null
        workspaceReady = false
        workspaces = emptyList()
        workspacePort = null
        onWorkspacesChanged()
    }

    fun workspaceAction(action: String, directory: File, expected: LocalWorkspace?): Boolean {
        val port = workspacePort ?: return false
        if (!workspaceReady || !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false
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
        val port = settingsPort ?: return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
        val value = preferences()
        val state = JSONObject().put("terminal", value.terminal).put("files", value.files)
        try {
            port.postMessage(state.toString())
        } catch (closed: IllegalStateException) {
            settingsPort = null
        }
    }

    fun systemThemeChanged() {
        local?.page?.let(::matchSystemTheme)
        remote?.page?.let(::matchSystemTheme)
    }

    fun clearResourceCache() {
        (local?.page ?: remote?.page)?.clearCache(true)
    }

    /** Recreate the active WebView without restarting the local Host or running terminals. */
    fun reload() {
        val target = selected ?: return
        release(target)
        target.problem = null
        target.retriedAuth = false
        target.httpErrorOnLoad = false
        present()
    }

    /** Resume the active page renderer after returning from background without disrupting running sessions. */
    fun resume() {
        selected?.takeIf { it.problem == null }?.page?.onResume()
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
    private fun open(target: Destination) {
        val entry = target.entry
        val onDevice = target === local
        val page = object : WebView(context) {
            override fun onCreateInputConnection(outAttrs: android.view.inputmethod.EditorInfo): android.view.inputmethod.InputConnection? {
                val connection = super.onCreateInputConnection(outAttrs)
                outAttrs.imeOptions = outAttrs.imeOptions or android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI
                return connection
            }
        }
        target.page = page
        matchSystemTheme(page)
        val origin = "${entry.scheme}://${entry.encodedAuthority}"
        page.settings.apply {
            javaScriptEnabled = true
            javaScriptCanOpenWindowsAutomatically = true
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
                if (!mainFrame || page !== local?.page) return@addWebMessageListener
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
                if (!mainFrame || page !== local?.page || value == null || value.length > 1024 * 1024) return@addWebMessageListener
                val data = try { JSONObject(value) } catch (invalid: org.json.JSONException) { return@addWebMessageListener }
                when (data.optString("kind")) {
                    "gesture" -> webDragging = data.optBoolean("reserved")
                    "editor" -> editorDialog = data.optBoolean("open")
                    "welcome" -> {
                        welcomeScene = data.optBoolean("open")
                        syncWelcomeFullscreen()
                    }
                    "boot-failed" -> {
                        val target = local ?: return@addWebMessageListener
                        if (target.page === page && target.problem == null) {
                            target.problem = R.string.offline_error
                            if (!isRemote) present()
                        }
                    }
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
                        workspaceId = workspaces.selectedWorkspaceId(workspace, data.optString("id"))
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
                if (request.isForMainFrame && request.hasGesture()) openBrowser(address)
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, icon: Bitmap?) {
                if (view !== target.page) return
                upload.abandon(view)
                if (onDevice) {
                    clearWorkspaces()
                    settingsPort = null
                    webDragging = false
                    editorDialog = false
                    welcomeScene = false
                    syncWelcomeFullscreen()
                }
                target.problem = null
                target.httpErrorOnLoad = false
                if (selected === target) present()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (!onDevice || page !== local?.page || url == null || !url.startsWith("$origin/")) return
                if (target.httpErrorOnLoad || target.problem != null) return
                if (shouldCommitAuthenticatedPage(url, origin, target.httpErrorOnLoad, target.problem != null)) {
                    target.retriedAuth = false
                    CookieManager.getInstance().flush()
                }
                // Old system images can load the page but fail before the application can render any errors.
                view.evaluateJavascript("typeof globalThis === 'object' && typeof Array.prototype.at === 'function'") { result ->
                    if (result == "false" && page === local?.page && target.problem == null) {
                        target.problem = R.string.webview_unavailable
                        if (selected === target) present()
                    }
                }
                // The observer only reads presentation attributes from the local, authenticated document.
                view.evaluateJavascript("""
                    (() => {
                      if (!window.DshuWorkspace || !document.body || window.__dshuWatching) return;
                      window.__dshuWatching = true;
                      let lastDialog = false;
                      let lastWelcome = false;
                      const updateOverlays = () => {
                        const open = !!document.querySelector('[role="dialog"][data-compact-height]');
                        if (lastDialog !== open) {
                          lastDialog = open;
                          DshuWorkspace.postMessage(JSON.stringify({kind:'editor', open}));
                        }
                        const welcome = !!document.querySelector('[role="dialog"] [data-welcome-scene]');
                        if (lastWelcome !== welcome) {
                          lastWelcome = welcome;
                          DshuWorkspace.postMessage(JSON.stringify({kind:'welcome', open: welcome}));
                        }
                      };
                      new MutationObserver(updateOverlays).observe(document.body, {childList:true});
                      updateOverlays();
                      const bootRoot = document.getElementById('root');
                      if (bootRoot && bootRoot.querySelector('[data-dsh-boot]')) {
                        const bootObserver = new MutationObserver(() => {
                          const boot = bootRoot.querySelector('[data-dsh-boot]');
                          if (!boot) { bootObserver.disconnect(); return; }
                          if (!boot.querySelector('[data-dsh-boot-spinner]')) {
                            bootObserver.disconnect();
                            DshuWorkspace.postMessage(JSON.stringify({kind:'boot-failed'}));
                          }
                        });
                        bootObserver.observe(bootRoot, {childList:true, subtree:true});
                        const bootNow = bootRoot.querySelector('[data-dsh-boot]');
                        if (bootNow && !bootNow.querySelector('[data-dsh-boot-spinner]')) {
                          bootObserver.disconnect();
                          DshuWorkspace.postMessage(JSON.stringify({kind:'boot-failed'}));
                        }
                      }
                      const publish = () => DshuWorkspace.postMessage(JSON.stringify({
                        kind: 'theme', dark: document.body.hasAttribute('data-ds-dark-theme'),
                        mode: document.body.dataset.dshMode || 'standard'
                      }));
                      const gesture = reserved => DshuWorkspace.postMessage(JSON.stringify({kind: 'gesture', reserved}));
                      const reserveFromEvent = event => {
                        const reserved = event.composedPath().some(node => node instanceof Element && (
                          node.matches('input,textarea,pre,table,[contenteditable=true],[role=slider],[draggable=true]') ||
                          node.scrollWidth > node.clientWidth && /auto|scroll/.test(getComputedStyle(node).overflowX)
                        ));
                        gesture(reserved || !getSelection().isCollapsed);
                      };
                      document.addEventListener('touchstart', reserveFromEvent, {passive:true,capture:true});
                      document.addEventListener('pointerdown', event => {
                        if (event.pointerType !== 'mouse') reserveFromEvent(event);
                      }, {passive:true,capture:true});
                      for (const name of ['touchend','touchcancel','pointerup','pointercancel'])
                        document.addEventListener(name, () => gesture(false), {passive:true,capture:true});
                      new MutationObserver(publish).observe(document.body, {
                        attributes: true, attributeFilter: ['data-ds-dark-theme','data-dsh-mode']
                      });
                      publish();
                    })()
                """.trimIndent(), null)
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, failure: WebResourceError) {
                if (!request.isForMainFrame || view !== target.page) return
                target.problem = R.string.offline_error
                if (selected === target) present()
            }

            override fun onReceivedHttpError(
                view: WebView,
                request: WebResourceRequest,
                errorResponse: WebResourceResponse,
            ) {
                if (!request.isForMainFrame || view !== target.page) return
                when (localHttpErrorAction(onDevice, errorResponse.statusCode, target.retriedAuth)) {
                    LocalHttpErrorAction.IGNORE -> return
                    LocalHttpErrorAction.REAUTH -> {
                        target.httpErrorOnLoad = true
                        target.retriedAuth = true
                        view.loadUrl(entry.toString())
                    }
                    LocalHttpErrorAction.SHOW_ERROR -> {
                        target.httpErrorOnLoad = true
                        target.problem = R.string.offline_error
                        if (selected === target) present()
                    }
                }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (target.page === view) {
                    target.problem = R.string.webview_stopped
                    release(target, rendererGone = true)
                    if (selected === target) present()
                }
                return true
            }
        }
        page.webChromeClient = object : WebChromeClient() {
            // The account flow preopens about:blank during the tap and assigns the authorization URL later.
            override fun onCreateWindow(view: WebView, dialog: Boolean, gesture: Boolean, result: Message): Boolean {
                if (!gesture || view !== selected?.page) return false
                return openPopup(result, if (onDevice) origin else null)
            }

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                if (view !== selected?.page) return false
                if (params.mode != FileChooserParams.MODE_OPEN && params.mode != FileChooserParams.MODE_OPEN_MULTIPLE)
                    return false
                return upload.request(view, callback, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            }
        }
        addView(page, 0)
        page.loadUrl(entry.toString())
    }

    private fun release(target: Destination, rendererGone: Boolean = false) {
        val page = target.page ?: return
        target.page = null
        upload.abandon(page, rendererGone)
        if (local === target) {
            clearWorkspaces()
            settingsPort = null
            webDragging = false
            editorDialog = false
            welcomeScene = false
            syncWelcomeFullscreen()
        }
        removeView(page)
        if (!rendererGone) page.stopLoading()
        page.destroy()
    }

    fun close() {
        remote?.let { release(it) }
        local?.let { release(it) }
        remote = null
        local = null
    }
}

/** Recovery action for a main-frame HTTP error response on the Development WebView. */
internal enum class LocalHttpErrorAction { IGNORE, REAUTH, SHOW_ERROR }

/**
 * Decide how to recover from a main-frame HTTP error. Remote pages keep their own server-rendered
 * status pages; the local loopback Host re-authenticates once on 401/503 and otherwise shows Retry.
 */
internal fun localHttpErrorAction(onDevice: Boolean, statusCode: Int, retriedAuth: Boolean): LocalHttpErrorAction = when {
    !onDevice || statusCode < 400 -> LocalHttpErrorAction.IGNORE
    (statusCode == 401 || statusCode == 503) && !retriedAuth -> LocalHttpErrorAction.REAUTH
    else -> LocalHttpErrorAction.SHOW_ERROR
}

/**
 * Return true only after a clean, post-redirect local page load so an error page's delayed
 * onPageFinished callback cannot clear the one-shot reauth flag or flush an invalid cookie.
 */
internal fun shouldCommitAuthenticatedPage(
    url: String?,
    origin: String,
    httpErrorOnLoad: Boolean,
    hasProblem: Boolean,
): Boolean = url != null && url.startsWith("$origin/") && !url.contains("?token=") && !httpErrorOnLoad && !hasProblem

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
