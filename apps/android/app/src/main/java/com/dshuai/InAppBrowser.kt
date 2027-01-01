package com.dshuai

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Message
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.animation.PathInterpolator
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import java.net.URI
import java.util.Locale
import kotlin.math.roundToInt

private const val OAUTH_CALLBACK_PATH = "/oauth/callback"
private const val OAUTH_AUTHORIZE_PATH = "/dsh/authorize"
private const val OAUTH_AUTHORIZED_PATH = "/dsh/authorized"

/** Destination policy for external HTTP(S) links opened from Develop or Files. */
internal enum class ExternalLinkTarget {
    /** DeepSeek sign-in authorization and loopback OAuth callback handled in the isolated in-app browser. */
    IN_APP_AUTH,
    /** General external HTTP(S) URLs (GitHub, docs, console, chat/Markdown links) handed to installed apps or system browser. */
    SYSTEM_APP,
    /** Disallowed scheme, userinfo, malformed authority, or unauthorized loopback target. */
    BLOCKED,
}

private fun parseIpv6Bytes(raw: String): ByteArray? {
    val host = raw.lowercase(Locale.ROOT)
    if (host.isEmpty() || '%' in host) return null
    val parts = host.split("::")
    if (parts.size > 2) return null

    fun parseGroups(segment: String, allowIpv4Tail: Boolean): List<Int>? {
        if (segment.isEmpty()) return emptyList()
        val tokens = segment.split(':')
        val groups = ArrayList<Int>(tokens.size + 1)
        for ((index, token) in tokens.withIndex()) {
            if (token.isEmpty()) return null
            if ('.' in token) {
                if (!allowIpv4Tail || index != tokens.lastIndex) return null
                val octets = parseCanonicalIpv4(token) ?: return null
                groups += (octets[0] shl 8) or octets[1]
                groups += (octets[2] shl 8) or octets[3]
            } else {
                if (token.length > 4 || !token.all { it in '0'..'9' || it in 'a'..'f' }) return null
                groups += token.toInt(16)
            }
        }
        return groups
    }

    val head = parseGroups(parts[0], allowIpv4Tail = parts.size == 1) ?: return null
    val tail = if (parts.size == 2) parseGroups(parts[1], allowIpv4Tail = true) ?: return null else emptyList()
    val full = if (parts.size == 1) {
        if (head.size != 8) return null
        head
    } else {
        val missing = 8 - head.size - tail.size
        if (missing < 1) return null
        head + List(missing) { 0 } + tail
    }
    val bytes = ByteArray(16)
    for (index in 0 until 8) {
        val value = full[index]
        bytes[index * 2] = ((value ushr 8) and 0xFF).toByte()
        bytes[index * 2 + 1] = (value and 0xFF).toByte()
    }
    return bytes
}

private fun parseCanonicalIpv4(host: String): IntArray? {
    val labels = host.split('.')
    if (labels.size != 4) return null
    val out = IntArray(4)
    for (index in 0 until 4) {
        val label = labels[index]
        if (label.isEmpty() || label.length > 3 || !label.all(Char::isDigit)) return null
        if (label.length > 1 && label[0] == '0') return null
        val number = label.toIntOrNull() ?: return null
        if (number !in 0..255) return null
        out[index] = number
    }
    return out
}

private fun isNumericOrHexLabel(label: String): Boolean {
    if (label.isEmpty()) return false
    if (label.all(Char::isDigit)) return true
    if ((label.startsWith("0x") || label.startsWith("0X")) && label.length > 2) {
        return label.substring(2).all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }
    }
    return false
}

internal fun isLoopbackHost(rawHost: String): Boolean {
    val host = rawHost.trim().trimStart('[').trimEnd(']').lowercase(Locale.ROOT).trimEnd('.')
    if (host.isEmpty() || '%' in host) return true
    if (host == "localhost" || host.endsWith(".localhost")) return true
    if (':' in host) {
        val bytes = parseIpv6Bytes(host) ?: return true
        val prefixZero12 = (0 until 12).all { bytes[it].toInt() == 0 }
        val prefixZero10 = (0 until 10).all { bytes[it].toInt() == 0 }
        val isV4Mapped = prefixZero10 && (bytes[10].toInt() and 0xFF) == 0xFF && (bytes[11].toInt() and 0xFF) == 0xFF
        val allZero = prefixZero12 && (12 until 16).all { bytes[it].toInt() == 0 }
        val isLoopbackV6 = prefixZero12 && bytes[12].toInt() == 0 && bytes[13].toInt() == 0 &&
            bytes[14].toInt() == 0 && bytes[15].toInt() == 1
        if (allZero || isLoopbackV6) return true
        if (isV4Mapped || prefixZero12) {
            val firstOctet = bytes[12].toInt() and 0xFF
            if (firstOctet == 127 || firstOctet == 0) return true
        }
        return false
    }
    val labels = host.split('.')
    if (labels.all(::isNumericOrHexLabel)) {
        val ipv4 = parseCanonicalIpv4(host) ?: return true
        return ipv4[0] == 127 || ipv4[0] == 0
    }
    return false
}

private fun splitHeadUri(trimmed: String): URI? {
    if (trimmed.isEmpty()) return null
    if (trimmed.any { it.code <= 0x20 || it.code == 0x7F }) return null
    val queryIndex = trimmed.indexOf('?')
    val fragmentIndex = trimmed.indexOf('#')
    val cut = listOf(queryIndex, fragmentIndex).filter { it >= 0 }.minOrNull() ?: trimmed.length
    val head = trimmed.substring(0, cut)
    if ('\\' in head) return null
    return try { URI(head) } catch (_: java.net.URISyntaxException) { null }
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
 * Validate and normalize a URL for the isolated in-app browser.
 * Allows only `https://` and `http://` without userinfo, normalizes scheme case,
 * preserves WHATWG query/fragment characters, and blocks loopback hosts unless they
 * match the exact local Host OAuth callback origin and raw `/oauth/callback` path.
 */
internal fun normalizeAllowedBrowserUrl(raw: String?, callbackOrigin: String? = null): String? {
    val normalized = normalizeHttpUrl(raw) ?: return null
    val uri = splitHeadUri(normalized) ?: return null
    if (!isLoopbackHost(uri.host)) return normalized
    val expectedOrigin = callbackOrigin?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    val expectedUri = splitHeadUri(expectedOrigin) ?: return null
    val targetOrigin = normalizedOrigin(uri) ?: return null
    val allowedOrigin = normalizedOrigin(expectedUri) ?: return null
    return if (targetOrigin == allowedOrigin && uri.rawPath == OAUTH_CALLBACK_PATH) normalized else null
}

/** Accept an HTTP(S) URL without userinfo and lowercase its scheme. Loopback hosts are the caller's decision. */
private fun normalizeHttpUrl(raw: String?): String? {
    val trimmed = raw?.trim() ?: return null
    val uri = splitHeadUri(trimmed) ?: return null
    val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return null
    if (scheme != "https" && scheme != "http") return null
    val host = uri.host ?: return null
    if (host.isBlank() || uri.rawUserInfo != null) return null
    if (uri.port == 0 || uri.port > 65535 || uri.rawAuthority?.endsWith(':') == true) return null
    val colon = trimmed.indexOf(':')
    if (colon < 0) return null
    return "$scheme${trimmed.substring(colon)}"
}

private fun effectivePort(uri: URI): Int = if (uri.port > 0) uri.port else if (uri.scheme == "https") 443 else 80

/**
 * Normalize a page served on this device, such as a development server started in the terminal.
 * The port of the local Host stays blocked because this browser shares its cookies with the Develop page.
 * Servers print the wildcard addresses they listen on. A client connects to 127.0.0.1 instead.
 */
internal fun normalizeLocalPageUrl(raw: String?, hostOrigin: String?): String? {
    val normalized = normalizeHttpUrl(raw) ?: return null
    val uri = splitHeadUri(normalized) ?: return null
    if (!isLoopbackHost(uri.host)) return null
    val host = hostOrigin?.let(::splitHeadUri)
    if (host != null && effectivePort(host) == effectivePort(uri)) return null
    if (uri.host != "0.0.0.0" && uri.host != "[::]") return normalized
    return "${uri.scheme}://127.0.0.1${normalized.substring("${uri.scheme}://${uri.host}".length)}"
}

internal fun localPageOrigin(raw: String?): String? = raw?.let(::splitHeadUri)
    ?.takeIf { uri -> uri.host?.let(::isLoopbackHost) == true }?.let(::normalizedOrigin)

internal fun isAllowedBrowserUrl(raw: String?, callbackOrigin: String? = null): Boolean =
    normalizeAllowedBrowserUrl(raw, callbackOrigin) != null

internal fun isLoopbackOAuthCallback(raw: String?, callbackOrigin: String?): Boolean {
    if (callbackOrigin.isNullOrBlank()) return false
    val trimmed = raw?.trim() ?: return false
    val uri = splitHeadUri(trimmed) ?: return false
    val host = uri.host ?: return false
    return isLoopbackHost(host) && normalizeAllowedBrowserUrl(trimmed, callbackOrigin) != null
}

internal fun isOAuthAuthorizedCompletion(raw: String?): Boolean {
    val trimmed = raw?.trim() ?: return false
    val uri = splitHeadUri(trimmed) ?: return false
    val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return false
    val host = uri.host ?: return false
    return (scheme == "https" || scheme == "http") && !isLoopbackHost(host) && uri.rawPath == OAUTH_AUTHORIZED_PATH
}

private fun isDeepSeekAuthHost(rawHost: String): Boolean {
    val host = rawHost.lowercase(Locale.ROOT).trimEnd('.')
    return host == "platform.deepseek.com" || host.endsWith(".deepseek.com")
}

private fun hasAuthQueryHint(raw: String): Boolean {
    val query = raw.substringAfter('?', "").substringBefore('#')
    if (query.isEmpty()) return false
    return query.split('&').any { pair ->
        val key = pair.substringBefore('=').lowercase(Locale.ROOT)
        key == "authorize_id" || key == "state" || key == "code_challenge" || key == "redirect_uri" || key == "login_source"
    }
}

/**
 * Identify URLs that belong to the in-app DeepSeek OAuth sign-in flow rather than general external navigation.
 * GitHub repositories, documentation, platform usage/top-up pages, and chat or Markdown links stay false so
 * Android routes them to the installed target app (such as GitHub) or system browser.
 */
internal fun isInAppAuthUrl(raw: String?, callbackOrigin: String? = null): Boolean {
    val normalized = normalizeAllowedBrowserUrl(raw, callbackOrigin) ?: return false
    if (isLoopbackOAuthCallback(normalized, callbackOrigin)) return true
    val uri = splitHeadUri(normalized) ?: return false
    val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return false
    val host = uri.host ?: return false
    val path = uri.rawPath
    if (path != OAUTH_AUTHORIZE_PATH && path != OAUTH_AUTHORIZED_PATH) return false
    if (scheme == "https" && isDeepSeekAuthHost(host)) return true
    // Support custom HTTPS platformOrigin development proxies only when launched from an active local auth flow.
    return !callbackOrigin.isNullOrBlank() && scheme == "https" && hasAuthQueryHint(normalized)
}

/** Classify an external link into in-app OAuth, system app/browser handoff, or blocked. */
internal fun classifyExternalLink(raw: String?, callbackOrigin: String? = null): ExternalLinkTarget {
    val normalized = normalizeAllowedBrowserUrl(raw, callbackOrigin) ?: return ExternalLinkTarget.BLOCKED
    return if (isInAppAuthUrl(normalized, callbackOrigin)) ExternalLinkTarget.IN_APP_AUTH
    else ExternalLinkTarget.SYSTEM_APP
}

/** Format a compact scheme and host subtitle for the in-app browser toolbar. */
internal fun formatBrowserSubtitle(raw: String?): String {
    val trimmed = raw?.trim() ?: return ""
    if (trimmed.isEmpty() || trimmed == "about:blank") return ""
    val uri = splitHeadUri(trimmed) ?: return ""
    val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return ""
    val host = uri.host?.takeIf { it.isNotBlank() } ?: return ""
    val prefix = if (scheme == "https") "HTTPS" else scheme.uppercase(Locale.ROOT)
    return "$prefix · $host"
}

/** Open a verified external HTTP(S) URL via the Android system app chooser (browsers or matching apps such as GitHub). */
internal fun openInSystemBrowser(context: Context, address: Uri): Boolean {
    val normalized = normalizeAllowedBrowserUrl(address.toString()) ?: return false
    return launchSystemBrowser(context, normalized)
}

/** Hand a URL that already passed a browser policy to the system app chooser. */
private fun launchSystemBrowser(context: Context, normalized: String): Boolean {
    val target = Intent(Intent.ACTION_VIEW, Uri.parse(normalized))
        .addCategory(Intent.CATEGORY_BROWSABLE)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val chooser = Intent.createChooser(target, context.getString(R.string.open_with)).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    return try {
        context.startActivity(chooser)
        true
    } catch (_: android.content.ActivityNotFoundException) {
        context.notice(context.getString(R.string.browser_external_error))
        false
    } catch (_: SecurityException) {
        context.notice(context.getString(R.string.browser_external_error))
        false
    }
}

private fun blockedResponse(): WebResourceResponse =
    WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(ByteArray(0)))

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
    private val meta = context.column().apply {
        gravity = Gravity.CENTER_VERTICAL
        item(titleView)
        item(subtitleView)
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
    private var moreButton: ImageButton? = null
    private var webView: WebView? = null
    private var pendingChildPopup: WebView? = null
    @Volatile
    private var callbackOrigin: String? = null
    /** Origin of the running local Host, which no page in this browser may reach outside the sign-in callback. */
    @Volatile
    var hostOrigin: String? = null
    /** Loopback origin opened from the terminal, or null in a session that may not reach this device. */
    @Volatile
    private var localOrigin: String? = null
    /** Whether the current main document came from this device. Only such a page may load other loopback resources. */
    @Volatile
    private var localDocument = false
    private var requestedUrl: String? = null
    private var currentUrl: String? = null
    private var failedUrl: String? = null
    private var pageTitle: String? = null
    private var problem: Int? = null
    private var receivedValidNavigation = false
    private var deferredPopup = false
    private var oauthCallbackSeen = false
    private var oauthCompleted = false
    private var cutoutLeft = 0
    private var cutoutRight = 0
    private var barHeightDp = 48
    private var closing = false
    private val emphasizedDecelerate = PathInterpolator(0.05f, 0.7f, 0.1f, 1f)
    private val emphasizedAccelerate = PathInterpolator(0.3f, 0f, 0.8f, 0.15f)

    val isOpen get() = visibility == VISIBLE && !closing
    val activeWebView get() = webView
    val activeUrl get() = currentUrl ?: failedUrl ?: requestedUrl

    init {
        orientation = VERTICAL
        visibility = GONE
        isClickable = true
        isFocusable = true
        isFocusableInTouchMode = true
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

    fun applyCutoutInsets(left: Int, right: Int) {
        if (left == cutoutLeft && right == cutoutRight) return
        cutoutLeft = left
        cutoutRight = right
        bar.setPadding(context.dp(2) + cutoutLeft, 0, context.dp(2) + cutoutRight, 0)
        body.setPadding(cutoutLeft, 0, cutoutRight, 0)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val heightDp = (MeasureSpec.getSize(heightMeasureSpec) / resources.displayMetrics.density).roundToInt()
        val nextHeight = toolbarHeightDp(heightDp)
        if (nextHeight != barHeightDp) {
            barHeightDp = nextHeight
            bar.layoutParams.height = context.dp(barHeightDp)
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    fun theme(value: Palette) {
        palette = value
        setBackgroundColor(value.paper)
        bar.layoutParams.height = context.dp(barHeightDp)
        progress.layoutParams.height = context.dp(2)
        divider.layoutParams.height = context.dp(1)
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
        webView?.let { page ->
            page.setBackgroundColor(value.paper)
            matchSystemTheme(page)
        }
        buildToolbar()
    }

    fun systemThemeChanged() {
        webView?.let(::matchSystemTheme)
    }

    fun pause() {
        webView?.onPause()
    }

    fun resume() {
        webView?.onResume()
    }

    /**
     * Open an HTTP(S) link inside the isolated browser overlay.
     * @param allowLocal Accept a page served on this device. Only a link the user tapped in the terminal may set it.
     */
    fun open(
        address: Uri,
        callbackOrigin: String? = null,
        notifyOnBlocked: Boolean = false,
        allowLocal: Boolean = false,
    ): Boolean {
        val local = if (allowLocal) normalizeLocalPageUrl(address.toString(), hostOrigin) else null
        val normalized = local ?: normalizeAllowedBrowserUrl(address.toString(), callbackOrigin)
        if (normalized == null) {
            if (notifyOnBlocked) context.notice(context.getString(R.string.browser_blocked))
            return false
        }
        val page = prepareSession(callbackOrigin, normalized, localPageOrigin(local)) ?: run {
            if (local != null) launchSystemBrowser(context, local) else openInSystemBrowser(context, Uri.parse(normalized))
            return false
        }
        receivedValidNavigation = true
        deferredPopup = false
        showOverlay()
        page.loadUrl(normalized)
        return true
    }

    /**
     * Attach a `WebChromeClient.onCreateWindow` popup transport (for example `BrowserLogin`
     * opening `about:blank` before `location.replace(authorizeUrl)` or `target="_blank"`).
     * Keeps the overlay hidden until the first real target URL arrives so non-auth links
     * (such as GitHub repos or documentation) hand off directly to Android apps or the system
     * browser without flashing the in-app browser.
     */
    fun attachPopup(result: Message, callbackOrigin: String?): Boolean {
        val transport = result.obj as? WebView.WebViewTransport ?: return false
        val page = prepareSession(callbackOrigin, null) ?: return false
        receivedValidNavigation = false
        deferredPopup = true
        transport.webView = page
        result.sendToTarget()
        return true
    }

    /** Step back inside browser history, or close the overlay at the first entry. */
    fun back(): Boolean {
        if (!isOpen) return false
        val page = webView
        if (!oauthCompleted && page != null && canNavigateBack(page)) {
            if (problem != null) {
                problem = null
                failedUrl = null
                updateErrorState()
            }
            page.goBack()
            updateNavigationState()
            return true
        }
        close()
        return true
    }

    private fun canNavigateBack(page: WebView): Boolean {
        if (oauthCompleted || !page.canGoBack()) return false
        val history = page.copyBackForwardList()
        val prev = history.currentIndex - 1
        return prev > 0 || (prev == 0 && history.getItemAtIndex(0)?.url != "about:blank")
    }

    fun close(immediate: Boolean = false) {
        val wasOpen = isOpen
        animate().cancel()
        windowToken?.let { token ->
            context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(token, 0)
        }
        if (!immediate && wasOpen && isAttachedToWindow && ValueAnimator.areAnimatorsEnabled()) {
            closing = true
            onVisibilityChanged(false)
            animate()
                .alpha(0f)
                .translationY(context.dp(24).toFloat())
                .setDuration(180L)
                .setInterpolator(emphasizedAccelerate)
                .withEndAction {
                    if (closing) finishClose()
                }
                .start()
            return
        }
        finishClose()
        if (wasOpen) onVisibilityChanged(false)
    }

    private fun finishClose() {
        closing = false
        clearWebView()
        callbackOrigin = null
        localOrigin = null
        localDocument = false
        requestedUrl = null
        currentUrl = null
        failedUrl = null
        pageTitle = null
        problem = null
        receivedValidNavigation = false
        deferredPopup = false
        oauthCallbackSeen = false
        oauthCompleted = false
        progress.visibility = GONE
        errorScroll.visibility = GONE
        alpha = 1f
        translationY = 0f
        visibility = GONE
    }

    fun dispose() = close(immediate = true)

    /** Apply this session's loopback rules to a main-frame address. */
    private fun sessionUrl(raw: String?): String? = normalizeAllowedBrowserUrl(raw, callbackOrigin)
        ?: localOrigin?.let { origin ->
            normalizeLocalPageUrl(raw, hostOrigin)?.takeIf { localDocument || localPageOrigin(it) == origin }
        }

    private fun sessionResource(raw: String): Boolean = isAllowedBrowserUrl(raw) ||
        localOrigin != null && localDocument && normalizeLocalPageUrl(raw, hostOrigin) != null

    private fun showOverlay() {
        val wasOpen = isOpen
        animate().cancel()
        closing = false
        visibility = VISIBLE
        updateHeader()
        updateErrorState()
        updateNavigationState()
        if (!wasOpen && isAttachedToWindow && ValueAnimator.areAnimatorsEnabled()) {
            alpha = 0f
            translationY = context.dp(28).toFloat()
            animate()
                .alpha(1f)
                .translationY(0f)
                .setDuration(250L)
                .setInterpolator(emphasizedDecelerate)
                .start()
        } else {
            alpha = 1f
            translationY = 0f
        }
        if (webView?.requestFocus() != true) requestFocus()
        if (!wasOpen) onVisibilityChanged(true)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun prepareSession(
        allowedCallbackOrigin: String?,
        initialUrl: String?,
        allowedLocalOrigin: String? = null,
    ): WebView? {
        clearWebView()
        callbackOrigin = allowedCallbackOrigin
        localOrigin = allowedLocalOrigin
        localDocument = allowedLocalOrigin != null
        requestedUrl = initialUrl
        currentUrl = null
        failedUrl = null
        pageTitle = null
        problem = null
        oauthCallbackSeen = false
        oauthCompleted = false
        progress.progress = 0
        progress.visibility = VISIBLE
        val page = try {
            createIsolatedWebView()
        } catch (_: RuntimeException) {
            progress.visibility = GONE
            context.notice(context.getString(R.string.browser_webview_unavailable))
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
            javaScriptCanOpenWindowsAutomatically = true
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
            private fun routeDeferredPopup(view: WebView, target: String): ExternalLinkTarget {
                val destination = classifyExternalLink(target, callbackOrigin)
                deferredPopup = false
                when (destination) {
                    ExternalLinkTarget.IN_APP_AUTH -> {
                        val normalized = normalizeAllowedBrowserUrl(target, callbackOrigin)
                        if (normalized != null) {
                            if (isLoopbackOAuthCallback(normalized, callbackOrigin)) oauthCallbackSeen = true
                            if (requestedUrl == null) requestedUrl = normalized
                        }
                        showOverlay()
                    }
                    ExternalLinkTarget.SYSTEM_APP -> {
                        val normalized = normalizeAllowedBrowserUrl(target)
                        if (normalized != null) openInSystemBrowser(context, Uri.parse(normalized))
                        post { if (view === webView) close() }
                    }
                    ExternalLinkTarget.BLOCKED -> {
                        context.notice(context.getString(R.string.browser_blocked))
                        post { if (view === webView) close() }
                    }
                }
                return destination
            }

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val target = request.url.toString()
                val scheme = request.url.scheme?.lowercase(Locale.ROOT)
                if (scheme == "file" || scheme == "content") return blockedResponse()
                if (scheme == "http" || scheme == "https") {
                    if (request.isForMainFrame) {
                        if (sessionUrl(target) == null) return blockedResponse()
                        localDocument = localPageOrigin(target) != null
                    } else if (!sessionResource(target)) return blockedResponse()
                }
                return null
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (view !== webView) return true
                val target = request.url.toString()
                if (target == "about:blank") return false
                if (!request.isForMainFrame) {
                    return !sessionResource(target)
                }
                if (deferredPopup) {
                    return routeDeferredPopup(view, target) != ExternalLinkTarget.IN_APP_AUTH
                }
                val normalized = sessionUrl(target)
                if (normalized != null) {
                    if (isLoopbackOAuthCallback(normalized, callbackOrigin)) oauthCallbackSeen = true
                    if (requestedUrl == null) requestedUrl = normalized
                    return false
                }
                context.notice(context.getString(R.string.browser_blocked))
                if (!receivedValidNavigation) post { if (view === webView && !receivedValidNavigation) close() }
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                if (view !== webView) return
                if (deferredPopup && url != null && url != "about:blank") {
                    val routed = routeDeferredPopup(view, url)
                    if (routed != ExternalLinkTarget.IN_APP_AUTH) {
                        view.stopLoading()
                        return
                    }
                }
                if (url != null && url != "about:blank" && sessionUrl(url) != null) {
                    receivedValidNavigation = true
                    currentUrl = url
                    failedUrl = null
                    if (requestedUrl == null) requestedUrl = url
                    if (isLoopbackOAuthCallback(url, callbackOrigin)) {
                        oauthCallbackSeen = true
                    } else if (oauthCallbackSeen && isOAuthAuthorizedCompletion(url)) {
                        oauthCompleted = true
                        post { if (view === webView && oauthCompleted) close() }
                        return
                    }
                }
                problem = null
                updateErrorState()
                updateHeader()
                updateNavigationState()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (view !== webView) return
                if (url != null && url != "about:blank" && sessionUrl(url) != null) {
                    currentUrl = url
                    if (oauthCallbackSeen && isOAuthAuthorizedCompletion(url)) {
                        oauthCompleted = true
                        post { if (view === webView && oauthCompleted) close() }
                        return
                    }
                }
                progress.visibility = GONE
                updateHeader()
                updateNavigationState()
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                if (view !== webView) return
                if (url != null && url != "about:blank" && sessionUrl(url) != null) {
                    currentUrl = url
                }
                updateHeader()
                updateNavigationState()
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (view !== webView || !request.isForMainFrame) return
                val failing = request.url.toString()
                if (failing == "about:blank") return
                failedUrl = failing
                if (requestedUrl == null) requestedUrl = failing
                problem = R.string.browser_load_error
                progress.visibility = GONE
                updateHeader()
                updateErrorState()
                updateNavigationState()
            }

            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                handler.cancel()
                if (view !== webView) return
                val failing = error.url?.takeIf { it.isNotBlank() }
                if (failing != null && (currentUrl == null || failing == currentUrl || failing == requestedUrl)) {
                    failedUrl = failing
                    problem = R.string.browser_load_error
                    progress.visibility = GONE
                    updateHeader()
                    updateErrorState()
                    updateNavigationState()
                }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (view !== webView) return true
                problem = R.string.browser_stopped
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
                releasePendingChildPopup()
                val interceptor = try {
                    WebView(context)
                } catch (_: RuntimeException) {
                    return false
                }
                pendingChildPopup = interceptor
                interceptor.settings.apply {
                    javaScriptEnabled = false
                    allowFileAccess = false
                    allowContentAccess = false
                    mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    setGeolocationEnabled(false)
                }
                CookieManager.getInstance().setAcceptThirdPartyCookies(interceptor, false)
                interceptor.webChromeClient = object : WebChromeClient() {
                    override fun onCloseWindow(window: WebView) {
                        if (pendingChildPopup === window) releasePendingChildPopup()
                    }
                }
                interceptor.webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(child: WebView, request: WebResourceRequest): WebResourceResponse =
                        blockedResponse()

                    override fun onRenderProcessGone(child: WebView, detail: RenderProcessGoneDetail): Boolean {
                        if (pendingChildPopup === child) releasePendingChildPopup(rendererGone = true)
                        return true
                    }

                    override fun shouldOverrideUrlLoading(child: WebView, request: WebResourceRequest): Boolean {
                        val target = request.url.toString()
                        if (target == "about:blank") return false
                        if (request.isForMainFrame && view === webView) {
                            val normalized = sessionUrl(target)
                            if (normalized != null) {
                                view.loadUrl(normalized)
                            } else {
                                context.notice(context.getString(R.string.browser_blocked))
                            }
                        }
                        child.post { if (pendingChildPopup === child) releasePendingChildPopup() }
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
                if (palette.dark) WebSettingsCompat.FORCE_DARK_ON else WebSettingsCompat.FORCE_DARK_OFF,
            )
        }
    }

    private fun buildToolbar() {
        bar.removeAllViews()
        bar.setPadding(context.dp(2) + cutoutLeft, 0, context.dp(2) + cutoutRight, 0)
        bar.item(context.icon(R.drawable.ic_close, R.string.close, palette) { close() }, WRAP)
        meta.setPadding(context.dp(4), 0, context.dp(4), 0)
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
            webView?.takeIf(::canNavigateBack)?.let { page ->
                if (problem != null) {
                    problem = null
                    failedUrl = null
                    updateErrorState()
                }
                page.goBack()
                updateNavigationState()
            }
        }
        val forward = navButton("›", R.string.browser_forward) {
            webView?.takeIf { it.canGoForward() }?.let { page ->
                if (problem != null) {
                    problem = null
                    failedUrl = null
                    updateErrorState()
                }
                page.goForward()
                updateNavigationState()
            }
        }
        val refresh = navButton("↻", R.string.refresh) { reload() }
        val more = context.icon(R.drawable.ic_more_vertical, R.string.actions, palette) { showMenu(it) }
        backButton = back
        forwardButton = forward
        moreButton = more
        bar.item(back, WRAP)
        bar.item(forward, WRAP)
        bar.item(refresh, WRAP)
        bar.item(more, WRAP)
        updateHeader()
        updateNavigationState()
    }

    private fun reload() {
        val target = failedUrl ?: activeUrl
        val page = webView
        if (page == null) {
            val normalized = sessionUrl(target) ?: return
            val created = prepareSession(callbackOrigin, normalized, localOrigin)
            if (created == null) {
                problem = R.string.browser_webview_unavailable
                updateErrorState()
                return
            }
            receivedValidNavigation = true
            updateErrorState()
            created.loadUrl(normalized)
            return
        }
        val retryTarget = failedUrl
        problem = null
        failedUrl = null
        updateErrorState()
        val normalizedRetry = sessionUrl(retryTarget)
        if (normalizedRetry != null) {
            page.loadUrl(normalizedRetry)
        } else if (page.url.isNullOrBlank() || page.url == "about:blank") {
            sessionUrl(target)?.let(page::loadUrl)
        } else {
            page.reload()
        }
    }

    private fun showMenu(anchor: View) {
        val url = activeUrl?.takeIf { it.isNotBlank() && it != "about:blank" } ?: return
        context.popup(anchor, palette) {
            option(context.getString(R.string.browser_copy_link)) {
                context.getSystemService(ClipboardManager::class.java)
                    .setPrimaryClip(ClipData.newPlainText(null, url))
                context.notice(context.getString(R.string.browser_link_copied))
            }
            if (externalUrl() != null) {
                option(context.getString(R.string.browser_open_external)) { openCurrentExternally() }
            }
        }
    }

    private fun openCurrentExternally() {
        launchSystemBrowser(context, externalUrl() ?: return)
    }

    /** The current page's address when another browser may open it. A sign-in callback belongs to this session only. */
    private fun externalUrl(): String? = normalizeAllowedBrowserUrl(activeUrl)
        ?: if (localOrigin != null) normalizeLocalPageUrl(activeUrl, hostOrigin) else null

    private fun updateHeader() {
        val url = activeUrl
        val subtitle = formatBrowserSubtitle(url)
        val fallbackTitle = subtitle.substringAfter(" · ", "").ifBlank { context.getString(R.string.browser_title) }
        titleView.text = pageTitle ?: fallbackTitle
        subtitleView.text = subtitle
        subtitleView.visibility = if (subtitle.isEmpty()) GONE else VISIBLE
        val hasUrl = !url.isNullOrBlank() && url != "about:blank"
        moreButton?.apply {
            isEnabled = hasUrl
            alpha = if (hasUrl) 1f else .35f
        }
    }

    private fun updateNavigationState() {
        val page = webView
        val canBack = page != null && canNavigateBack(page)
        val canForward = !oauthCompleted && page?.canGoForward() == true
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
        val canRetry = webView != null || sessionUrl(failedUrl ?: activeUrl) != null
        retryButton.visibility = if (canRetry) VISIBLE else GONE
        externalButton.visibility = if (externalUrl() != null) VISIBLE else GONE
        webView?.visibility = INVISIBLE
        errorScroll.visibility = VISIBLE
    }

    private fun releasePendingChildPopup(rendererGone: Boolean = false) {
        val child = pendingChildPopup ?: return
        pendingChildPopup = null
        if (!rendererGone) child.stopLoading()
        child.destroy()
    }

    private fun clearWebView(rendererGone: Boolean = false) {
        releasePendingChildPopup(rendererGone)
        val page = webView ?: return
        webView = null
        body.removeView(page)
        if (!rendererGone) page.stopLoading()
        page.destroy()
    }
}
