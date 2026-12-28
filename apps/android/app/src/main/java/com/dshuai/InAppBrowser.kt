package com.dshuai

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.net.Uri
import android.os.Message
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import java.net.URI
import java.util.Locale

private const val OAUTH_CALLBACK_PATH = "/oauth/callback"

internal fun isLoopbackHost(rawHost: String): Boolean {
    val host = rawHost.trim().trimStart('[').trimEnd(']').lowercase(Locale.ROOT)
    if (host.isEmpty()) return true
    if (host == "localhost" || host == "localhost." || host.endsWith(".localhost") || host.endsWith(".localhost.")) return true
    if (host == "::1" || host == "0:0:0:0:0:0:0:1" || host == "0.0.0.0" || host == "::") return true
    if (host.startsWith("127.") || host.startsWith("::ffff:127.") || host.startsWith("::ffff:7f")) return true
    // Reject bare integer/hex/octal host notations (for example 2130706433 or 0x7f000001).
    if ('.' !in host && ':' !in host && (host.all(Char::isDigit) || host.startsWith("0x"))) return true
    return false
}

internal fun normalizedOrigin(uri: URI): String? {
    val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return null
    val host = uri.host?.lowercase(Locale.ROOT) ?: return null
    if (host.isEmpty()) return null
    val defaultPort = when (scheme) {
        "http" -> 80
        "https" -> 443
        else -> return null
    }
    val port = if (uri.port > 0) uri.port else defaultPort
    val formattedHost = if (':' in host && !host.startsWith('[')) "[$host]" else host
    return if (port == defaultPort) "$scheme://$formattedHost" else "$scheme://$formattedHost:$port"
}

/**
 * Validate whether a URL may navigate inside the isolated in-app browser.
 * Allows only `https://` and `http://` without userinfo. Loopback destinations are
 * blocked unless they match the local Host OAuth callback origin and `/oauth/callback` path.
 */
internal fun isAllowedBrowserUrl(raw: String?, callbackOrigin: String? = null): Boolean {
    val text = raw?.trim() ?: return false
    if (text.isEmpty()) return false
    val uri = try { URI(text) } catch (invalid: java.net.URISyntaxException) { return false }
    val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return false
    if (scheme != "https" && scheme != "http") return false
    val host = uri.host ?: return false
    if (host.isBlank() || uri.rawUserInfo != null) return false
    if (uri.port == 0 || uri.port > 65535 || uri.rawAuthority?.endsWith(':') == true) return false
    if (!isLoopbackHost(host)) return true
    val expectedOrigin = callbackOrigin?.trim()?.takeIf { it.isNotEmpty() } ?: return false
    val expectedUri = try { URI(expectedOrigin) } catch (invalid: java.net.URISyntaxException) { return false }
    val targetOrigin = normalizedOrigin(uri) ?: return false
    val allowedOrigin = normalizedOrigin(expectedUri) ?: return false
    return targetOrigin == allowedOrigin && uri.path == OAUTH_CALLBACK_PATH
}

/** Format a compact scheme and host subtitle for the in-app browser toolbar. */
internal fun formatBrowserSubtitle(raw: String?): String {
    val text = raw?.trim() ?: return ""
    if (text.isEmpty() || text == "about:blank") return ""
    val uri = try { URI(text) } catch (invalid: java.net.URISyntaxException) { return "" }
    val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return ""
    val host = uri.host?.takeIf { it.isNotBlank() } ?: return ""
    val prefix = if (scheme == "https") "HTTPS" else scheme.uppercase(Locale.ROOT)
    return "$prefix · $host"
}

/** Open a verified external HTTP(S) URL in the device's system browser. */
internal fun openInSystemBrowser(context: Context, address: Uri): Boolean {
    if (!isAllowedBrowserUrl(address.toString())) return false
    val intent = Intent(Intent.ACTION_VIEW, address).addCategory(Intent.CATEGORY_BROWSABLE)
    return try {
        context.startActivity(intent)
        true
    } catch (noBrowser: android.content.ActivityNotFoundException) {
        context.notice(context.getString(R.string.browser_external_error))
        false
    } catch (denied: SecurityException) {
        context.notice(context.getString(R.string.browser_external_error))
        false
    }
}

/**
 * Isolated in-app WebView overlay for external links and BrowserLogin authorization flows.
 * Never injects `DshuPanels`, `DshuWorkspace`, or any other native bridge.
 */
internal class InAppBrowser(
    context: Context,
    private var palette: Palette,
    private val onVisibilityChanged: (Boolean) -> Unit = {},
) : LinearLayout(context) {
    private val bar = context.row()
    private val divider = View(context)
    private val progress = ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply {
        max = 100
        visibility = GONE
    }
    private val body = FrameLayout(context)
    private val titleView = context.label("", palette.ink, 14f).apply {
        setSingleLine()
        ellipsize = TextUtils.TruncateAt.END
    }
    private val subtitleView = context.label("", palette.minor, 11f).apply {
        setSingleLine()
        ellipsize = TextUtils.TruncateAt.END
    }
    private val errorScroll = ScrollView(context).apply {
        isFillViewport = true
        visibility = GONE
    }
    private val errorText = context.label("", palette.minor).apply {
        gravity = Gravity.CENTER
        setPadding(context.dp(24), context.dp(16), context.dp(24), context.dp(16))
    }
    private val retryButton = context.button(context.getString(R.string.retry), palette, true) { reload() }
    private val externalButton = context.button(context.getString(R.string.browser_open_external), palette) {
        openCurrentExternally()
    }
    private var backButton: TextView? = null
    private var forwardButton: TextView? = null
    private var webView: WebView? = null
    private val childPopups = mutableListOf<WebView>()
    private var callbackOrigin: String? = null
    private var requestedUrl: String? = null
    private var currentUrl: String? = null
    private var pageTitle: String? = null
    private var problem: Int? = null
    private var receivedValidNavigation = false

    val isOpen get() = visibility == VISIBLE
    val activeWebView get() = webView
    val activeUrl get() = currentUrl ?: requestedUrl

    init {
        orientation = VERTICAL
        visibility = GONE
        isClickable = true
        isFocusable = true
        item(bar, FILL, context.dp(48))
        item(progress, FILL, context.dp(2))
        item(divider, FILL, context.dp(1))
        errorScroll.addView(context.column().apply {
            gravity = Gravity.CENTER
            item(errorText)
            item(context.row().apply {
                gravity = Gravity.CENTER
                item(retryButton, WRAP)
                item(externalButton, WRAP)
            }, WRAP)
        })
        body.addView(errorScroll, FrameLayout.LayoutParams(FILL, FILL))
        item(body, FILL, 0, 1f)
        theme(palette)
    }

    fun theme(value: Palette) {
        palette = value
        setBackgroundColor(value.paper)
        bar.setBackgroundColor(value.surface)
        divider.setBackgroundColor(value.hairline)
        progress.progressTintList = ColorStateList.valueOf(value.accent)
        progress.progressBackgroundTintList = ColorStateList.valueOf(value.hairline)
        titleView.setTextColor(value.ink)
        subtitleView.setTextColor(value.minor)
        errorScroll.setBackgroundColor(value.paper)
        errorText.setTextColor(value.minor)
        retryButton.setTextColor(value.accent)
        retryButton.round(value.selected, ripple = true)
        externalButton.setTextColor(value.ink)
        externalButton.round(android.graphics.Color.TRANSPARENT, ripple = true)
        webView?.setBackgroundColor(value.paper)
        buildToolbar()
    }

    fun systemThemeChanged() {
        webView?.let(::matchSystemTheme)
    }

    /** Open an external HTTP(S) link inside the isolated browser overlay. */
    fun open(address: Uri, callbackOrigin: String? = null): Boolean {
        val raw = address.toString()
        if (!isAllowedBrowserUrl(raw, callbackOrigin)) return false
        val page = prepareSession(callbackOrigin, raw) ?: run {
            openInSystemBrowser(context, address)
            return false
        }
        receivedValidNavigation = true
        showOverlay()
        page.loadUrl(raw)
        return true
    }

    /**
     * Attach a `WebChromeClient.onCreateWindow` popup transport (for example `BrowserLogin`
     * opening `about:blank` before `location.replace(authorizeUrl)` or `target="_blank"`).
     */
    fun attachPopup(result: Message, callbackOrigin: String?): Boolean {
        val transport = result.obj as? WebView.WebViewTransport ?: return false
        val page = prepareSession(callbackOrigin, null) ?: return false
        receivedValidNavigation = false
        showOverlay()
        transport.webView = page
        result.sendToTarget()
        return true
    }

    /** Step back inside browser history, or close the overlay at the first entry. */
    fun back(): Boolean {
        if (!isOpen) return false
        val page = webView
        if (problem == null && page != null && canNavigateBack(page)) {
            page.goBack()
            updateNavigationState()
            return true
        }
        close()
        return true
    }

    private fun canNavigateBack(page: WebView): Boolean {
        if (!page.canGoBack()) return false
        val history = page.copyBackForwardList()
        val prev = history.currentIndex - 1
        return prev > 0 || (prev == 0 && history.getItemAtIndex(0)?.url != "about:blank")
    }

    fun close() {
        val wasOpen = isOpen
        clearWebView()
        callbackOrigin = null
        requestedUrl = null
        currentUrl = null
        pageTitle = null
        problem = null
        receivedValidNavigation = false
        progress.visibility = GONE
        errorScroll.visibility = GONE
        visibility = GONE
        if (wasOpen) onVisibilityChanged(false)
    }

    fun dispose() = close()

    private fun showOverlay() {
        val wasOpen = isOpen
        visibility = VISIBLE
        updateHeader()
        updateErrorState()
        requestFocus()
        if (!wasOpen) onVisibilityChanged(true)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun prepareSession(allowedCallbackOrigin: String?, initialUrl: String?): WebView? {
        clearWebView()
        callbackOrigin = allowedCallbackOrigin
        requestedUrl = initialUrl
        currentUrl = initialUrl
        pageTitle = null
        problem = null
        progress.progress = 0
        progress.visibility = VISIBLE
        val page = try {
            createIsolatedWebView()
        } catch (unavailable: RuntimeException) {
            context.notice(context.getString(R.string.webview_unavailable))
            return null
        }
        webView = page
        body.addView(page, 0, FrameLayout.LayoutParams(FILL, FILL))
        return page
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createIsolatedWebView(): WebView {
        val page = object : WebView(context) {
            override fun onCreateInputConnection(
                outAttrs: android.view.inputmethod.EditorInfo,
            ): android.view.inputmethod.InputConnection? {
                val connection = super.onCreateInputConnection(outAttrs)
                outAttrs.imeOptions = outAttrs.imeOptions or android.view.inputmethod.EditorInfo.IME_FLAG_NO_EXTRACT_UI
                return connection
            }
        }
        matchSystemTheme(page)
        page.setBackgroundColor(palette.paper)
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
        // Enable third-party cookies only on this isolated browser WebView for sign-in and captcha compatibility.
        CookieManager.getInstance().setAcceptThirdPartyCookies(page, true)
        page.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (view !== webView || !request.isForMainFrame) return false
                val target = request.url.toString()
                if (target == "about:blank") return false
                if (isAllowedBrowserUrl(target, callbackOrigin)) {
                    receivedValidNavigation = true
                    requestedUrl = target
                    currentUrl = target
                    problem = null
                    updateErrorState()
                    updateHeader()
                    return false
                }
                context.notice(context.getString(R.string.browser_blocked))
                if (!receivedValidNavigation) post { close() }
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                if (view !== webView) return
                if (url != null && url != "about:blank") {
                    receivedValidNavigation = true
                    currentUrl = url
                    if (requestedUrl == null) requestedUrl = url
                }
                problem = null
                updateErrorState()
                updateHeader()
                updateNavigationState()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (view !== webView) return
                if (url != null && url != "about:blank") currentUrl = url
                progress.visibility = GONE
                updateHeader()
                updateNavigationState()
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                if (view !== webView) return
                if (url != null && url != "about:blank") currentUrl = url
                updateHeader()
                updateNavigationState()
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (view !== webView || !request.isForMainFrame) return
                val failing = request.url.toString()
                if (failing == "about:blank") return
                currentUrl = failing
                if (requestedUrl == null) requestedUrl = failing
                problem = R.string.browser_load_error
                progress.visibility = GONE
                updateHeader()
                updateErrorState()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (view !== webView) return true
                problem = R.string.webview_stopped
                clearWebView(rendererGone = true)
                progress.visibility = GONE
                updateErrorState()
                updateNavigationState()
                return true
            }
        }
        page.webChromeClient = object : WebChromeClient() {
            override fun onReceivedTitle(view: WebView, title: String?) {
                if (view !== webView) return
                pageTitle = title?.takeIf { it.isNotBlank() && it != "about:blank" }
                updateHeader()
            }

            override fun onProgressChanged(view: WebView, newProgress: Int) {
                if (view !== webView) return
                progress.progress = newProgress
                progress.visibility = if (problem == null && newProgress in 1..99) VISIBLE else GONE
            }

            override fun onCloseWindow(window: WebView) {
                if (window === webView) close()
            }

            override fun onCreateWindow(view: WebView, dialog: Boolean, gesture: Boolean, result: Message): Boolean {
                if (!gesture || view !== webView) return false
                val transport = result.obj as? WebView.WebViewTransport ?: return false
                val interceptor = WebView(context)
                childPopups += interceptor
                interceptor.settings.allowFileAccess = false
                interceptor.settings.allowContentAccess = false
                interceptor.webViewClient = object : WebViewClient() {
                    override fun onRenderProcessGone(child: WebView, detail: RenderProcessGoneDetail): Boolean {
                        if (childPopups.remove(child)) child.destroy()
                        return true
                    }

                    override fun shouldOverrideUrlLoading(child: WebView, request: WebResourceRequest): Boolean {
                        val target = request.url.toString()
                        if (target == "about:blank") return false
                        if (request.isForMainFrame && view === webView) {
                            if (isAllowedBrowserUrl(target, callbackOrigin)) {
                                view.loadUrl(target)
                            } else {
                                context.notice(context.getString(R.string.browser_blocked))
                            }
                            child.post { if (childPopups.remove(child)) child.destroy() }
                        }
                        return true
                    }
                }
                transport.webView = interceptor
                result.sendToTarget()
                return true
            }
        }
        return page
    }

    @Suppress("DEPRECATION")
    private fun matchSystemTheme(page: WebView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK)) return
        if (WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK_STRATEGY)) {
            WebSettingsCompat.setForceDarkStrategy(page.settings, WebSettingsCompat.DARK_STRATEGY_WEB_THEME_DARKENING_ONLY)
            WebSettingsCompat.setForceDark(
                page.settings,
                if (context.systemDark()) WebSettingsCompat.FORCE_DARK_ON else WebSettingsCompat.FORCE_DARK_OFF,
            )
        }
    }

    private fun buildToolbar() {
        bar.removeAllViews()
        bar.setPadding(context.dp(2), 0, context.dp(2), 0)
        bar.item(context.icon(R.drawable.ic_close, R.string.close, palette) { close() }, WRAP)
        val meta = context.column().apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(context.dp(4), 0, context.dp(4), 0)
            item(titleView)
            item(subtitleView)
        }
        bar.item(meta, 0, FILL, 1f)
        fun navButton(symbol: String, description: Int, action: () -> Unit): TextView =
            context.button(symbol, palette, action = action).apply {
                contentDescription = context.getString(description)
                tooltipText = contentDescription
                textSize = 18f
                minWidth = context.dp(38)
                setPadding(context.dp(6), 0, context.dp(6), 0)
            }
        val back = navButton("‹", R.string.browser_back) {
            webView?.takeIf(::canNavigateBack)?.goBack()
            updateNavigationState()
        }
        val forward = navButton("›", R.string.browser_forward) {
            webView?.takeIf { it.canGoForward() }?.goForward()
            updateNavigationState()
        }
        val refresh = navButton("↻", R.string.refresh) { reload() }
        backButton = back
        forwardButton = forward
        bar.item(back, WRAP)
        bar.item(forward, WRAP)
        bar.item(refresh, WRAP)
        bar.item(context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) { showMenu(it) }, WRAP)
        updateHeader()
        updateNavigationState()
    }

    private fun reload() {
        val target = activeUrl
        val page = webView
        if (page == null) {
            if (target != null && isAllowedBrowserUrl(target, callbackOrigin)) {
                val created = prepareSession(callbackOrigin, target) ?: return
                receivedValidNavigation = true
                updateErrorState()
                created.loadUrl(target)
            }
            return
        }
        problem = null
        updateErrorState()
        if (page.url.isNullOrBlank() || page.url == "about:blank") {
            if (target != null && isAllowedBrowserUrl(target, callbackOrigin)) page.loadUrl(target)
        } else {
            page.reload()
        }
    }

    private fun showMenu(anchor: View) = context.popup(anchor, palette) {
        val url = activeUrl
        if (!url.isNullOrBlank() && url != "about:blank") {
            option(context.getString(R.string.browser_copy_link)) {
                context.getSystemService(ClipboardManager::class.java)
                    .setPrimaryClip(ClipData.newPlainText(null, url))
                context.notice(context.getString(R.string.browser_link_copied))
            }
            if (isAllowedBrowserUrl(url)) {
                option(context.getString(R.string.browser_open_external)) { openCurrentExternally() }
            }
        }
    }

    private fun openCurrentExternally() {
        val url = activeUrl ?: return
        openInSystemBrowser(context, Uri.parse(url))
    }

    private fun updateHeader() {
        val url = activeUrl
        val subtitle = formatBrowserSubtitle(url)
        val fallbackTitle = subtitle.substringAfter(" · ", "").ifBlank { context.getString(R.string.browser_title) }
        titleView.text = pageTitle ?: fallbackTitle
        subtitleView.text = subtitle
        subtitleView.visibility = if (subtitle.isEmpty()) GONE else VISIBLE
    }

    private fun updateNavigationState() {
        val page = webView
        val canBack = problem == null && page != null && canNavigateBack(page)
        val canForward = problem == null && page?.canGoForward() == true
        backButton?.apply {
            isEnabled = canBack
            alpha = if (canBack) 1f else .35f
        }
        forwardButton?.apply {
            isEnabled = canForward
            alpha = if (canForward) 1f else .35f
        }
    }

    private fun updateErrorState() {
        val message = problem
        if (message == null) {
            errorScroll.visibility = GONE
            webView?.visibility = VISIBLE
            return
        }
        errorText.setText(message)
        externalButton.visibility = if (isAllowedBrowserUrl(activeUrl)) VISIBLE else GONE
        webView?.visibility = INVISIBLE
        errorScroll.visibility = VISIBLE
    }

    private fun clearWebView(rendererGone: Boolean = false) {
        for (child in childPopups) child.destroy()
        childPopups.clear()
        val page = webView ?: return
        webView = null
        body.removeView(page)
        if (!rendererGone) page.stopLoading()
        page.destroy()
    }
}
