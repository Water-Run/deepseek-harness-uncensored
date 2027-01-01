package com.dshuai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class InAppBrowserPolicyTest {
    @Test fun allowsStandardHttpAndHttpsWithWhatwgQueriesAndNormalizesScheme() {
        assertEquals(
            "https://platform.deepseek.com/dsh/authorize?state=abc",
            normalizeAllowedBrowserUrl("  https://platform.deepseek.com/dsh/authorize?state=abc  "),
        )
        assertEquals(
            "https://EXAMPLE.COM:8443/path?q=a|b&ext={\"k\":1}#sec^1",
            normalizeAllowedBrowserUrl("HTTPS://EXAMPLE.COM:8443/path?q=a|b&ext={\"k\":1}#sec^1"),
        )
        assertTrue(isAllowedBrowserUrl("http://example.com/docs"))
        assertTrue(isAllowedBrowserUrl("https://8.8.8.8/dns"))
        assertTrue(isAllowedBrowserUrl("https://[2606:4700:4700::1111]/"))
        assertNull(normalizeAllowedBrowserUrl("https://user:pass@example.com/"))
        assertNull(normalizeAllowedBrowserUrl("https://example.com\\@127.0.0.1/"))
        assertFalse(isAllowedBrowserUrl("file:///etc/hosts"))
        assertFalse(isAllowedBrowserUrl("content://com.dshuai.shared/file"))
        assertFalse(isAllowedBrowserUrl("javascript:alert(1)"))
        assertFalse(isAllowedBrowserUrl("mailto:test@example.com"))
        assertFalse(isAllowedBrowserUrl("intent://scan/#Intent;end"))
        assertFalse(isAllowedBrowserUrl("about:blank"))
        assertFalse(isAllowedBrowserUrl(""))
        assertFalse(isAllowedBrowserUrl(null))
        assertFalse(isAllowedBrowserUrl("https://example.com:0/"))
        assertFalse(isAllowedBrowserUrl("https://example.com:/"))
        assertFalse(isAllowedBrowserUrl("https://example.com/\nfoo"))
    }

    @Test fun blocksAllLoopbackAndUnspecifiedRepresentationsExceptExactOAuthCallback() {
        val localOrigin = "http://127.0.0.1:41234"
        val blocked = listOf(
            "http://127.0.0.1:41234/",
            "http://127.0.0.1:41234/oauth/callback",
            "http://localhost:41234/oauth/callback",
            "http://localhost..:41234/",
            "http://sub.localhost.:41234/",
            "http://0177.0.0.1:41234/",
            "http://0177.00.00.01:41234/",
            "http://00.0.0.0:41234/",
            "http://0.0.0.0:41234/",
            "http://127.1:41234/",
            "http://2130706433:41234/",
            "http://0x7f000001:41234/",
            "http://[::1]:41234/",
            "http://[0::1]:41234/",
            "http://[::0:1]:41234/",
            "http://[0:0:0:0:0:0:0:0001]:41234/",
            "http://[0:0:0:0:0:ffff:127.0.0.1]:41234/",
            "http://[0::ffff:127.0.0.1]:41234/",
            "http://[0:0:0:0:0:ffff:7f00:1]:41234/",
            "http://[::127.0.0.1]:41234/",
            "http://[::0]:41234/",
            "http://[0:0:0:0:0:0:0:0]:41234/",
            "http://[::ffff:0.0.0.0]:41234/",
            "http://[::ffff:0:0]:41234/",
            "http://[fe80::1%25lo]:41234/",
        )
        for (url in blocked) {
            assertFalse("Expected blocked without callbackOrigin: $url", isAllowedBrowserUrl(url))
        }
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/oauth/callback/extra", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/oauth/callback/../", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/oauth%2fcallback", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/oauth/%63allback", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:9999/oauth/callback", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://0177.0.0.1:41234/oauth/callback", localOrigin))

        assertTrue(isAllowedBrowserUrl("http://127.0.0.1:41234/oauth/callback?code=123&state=xyz", localOrigin))
        assertTrue(isLoopbackOAuthCallback("http://127.0.0.1:41234/oauth/callback?code=123", localOrigin))
        assertFalse(isLoopbackOAuthCallback("https://platform.deepseek.com/dsh/authorize", localOrigin))
        assertTrue(isOAuthAuthorizedCompletion("https://platform.deepseek.com/dsh/authorized?login_source=web"))
        assertFalse(isOAuthAuthorizedCompletion("http://127.0.0.1:41234/dsh/authorized"))
        assertTrue(isAllowedBrowserUrl("http://localhost:41234/oauth/callback?code=123", "http://localhost:41234"))
    }

    @Test fun formatsSchemeAndHostSubtitle() {
        assertEquals("HTTPS · platform.deepseek.com", formatBrowserSubtitle("https://platform.deepseek.com/dsh/authorize?q=a|b"))
        assertEquals("HTTP · example.com", formatBrowserSubtitle("http://example.com/a/b"))
        assertEquals("", formatBrowserSubtitle("about:blank"))
        assertEquals("", formatBrowserSubtitle(null))
        assertEquals("", formatBrowserSubtitle("not a uri"))
    }

    @Test fun classifiesDeepSeekAuthInAppAndGitHubOrGeneralLinksToSystemApps() {
        val localOrigin = "http://127.0.0.1:41234"
        // DeepSeek sign-in OAuth stays inside the isolated in-app browser.
        assertEquals(
            ExternalLinkTarget.IN_APP_AUTH,
            classifyExternalLink("https://platform.deepseek.com/dsh/authorize?authorize_id=abc&theme=dark", localOrigin),
        )
        assertEquals(
            ExternalLinkTarget.IN_APP_AUTH,
            classifyExternalLink("https://platform.deepseek.com/dsh/authorize?authorize_id=abc"),
        )
        assertEquals(
            ExternalLinkTarget.IN_APP_AUTH,
            classifyExternalLink("https://platform.deepseek.com/dsh/authorized?login_source=web", localOrigin),
        )
        assertEquals(
            ExternalLinkTarget.IN_APP_AUTH,
            classifyExternalLink("$localOrigin/oauth/callback?code=123&state=xyz", localOrigin),
        )
        assertEquals(
            ExternalLinkTarget.IN_APP_AUTH,
            classifyExternalLink("https://auth-proxy.internal.example/dsh/authorize?authorize_id=abc", localOrigin),
        )

        // GitHub repos/issues/releases, docs, platform usage/top-up, and chat/Markdown links hand off to Android apps/browser.
        val systemLinks = listOf(
            "https://github.com/Water-Run/deepseek-harness-uncensored",
            "https://github.com/Water-Run/deepseek-harness-uncensored/issues/new/choose",
            "https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.27",
            "https://github.com/Water-Run/deepseek-harness-uncensored/commit/abcdef123456",
            "https://github.com/deepseek-ai/deepseek-harness",
            "https://github.com/dsh/authorize",
            "https://platform.deepseek.com/",
            "https://platform.deepseek.com/usage",
            "https://platform.deepseek.com/top_up",
            "https://api-docs.deepseek.com/guides/search",
            "https://api-docs.deepseek.com/quick_start/pricing/",
            "https://deepseek-harness.github.io/deepseek-harness/guide/providers",
            "https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html",
            "http://example.com/article",
        )
        for (url in systemLinks) {
            assertEquals("Expected SYSTEM_APP for $url", ExternalLinkTarget.SYSTEM_APP, classifyExternalLink(url, localOrigin))
            assertEquals("Expected SYSTEM_APP without callbackOrigin for $url", ExternalLinkTarget.SYSTEM_APP, classifyExternalLink(url))
        }

        // Unsafe schemes, userinfo, and unauthorized loopback URLs stay blocked.
        val blocked = listOf(
            "file:///etc/hosts",
            "javascript:alert(1)",
            "intent://github.com/#Intent;end",
            "https://user:pass@github.com/Water-Run/deepseek-harness-uncensored",
            "$localOrigin/oauth/callback?code=123",
            "http://127.0.0.1:9999/oauth/callback?code=123",
            "http://127.0.0.1:41234/",
        )
        for (url in blocked) {
            assertEquals("Expected BLOCKED for $url", ExternalLinkTarget.BLOCKED, classifyExternalLink(url))
        }
    }

    @Test fun redactsSecretsFromHostLogLines() {
        assertEquals(
            "http://127.0.0.1:41234/?token=<redacted>&view=1",
            redactHostLogLine("  http://127.0.0.1:41234/?token=secret123&view=1  "),
        )
        assertEquals(
            "Authorization: Bearer <redacted> x-dsh-auth-token: <redacted> key=sk-<redacted>",
            redactHostLogLine("Authorization: Bearer abc.def.ghi x-dsh-auth-token: tok_12345 key=sk-1234567890abcdef"),
        )
    }

    @Test fun opensPagesServedOnThisDeviceButNeverTheLocalHost() {
        val host = "http://127.0.0.1:41234"
        assertEquals("http://localhost:5173/app?x=1", normalizeLocalPageUrl("http://localhost:5173/app?x=1", host))
        assertEquals("http://127.0.0.1:8000/", normalizeLocalPageUrl("http://0.0.0.0:8000/", host))
        assertEquals("http://127.0.0.1:8000/a", normalizeLocalPageUrl("HTTP://[::]:8000/a", host))
        assertEquals("http://localhost/", normalizeLocalPageUrl("http://localhost/", null))
        for (address in listOf(
            "http://127.0.0.1:41234/", "http://localhost:41234/?token=x", "http://0.0.0.0:41234/", "http://[::1]:41234/",
            "https://example.com/", "http://user@localhost:5173/", "file:///etc/hosts", "", null,
        )) assertNull(address, normalizeLocalPageUrl(address, host))
    }

    @Test fun reportsTheOriginOfLoopbackPagesOnly() {
        assertEquals("http://localhost:5173", localPageOrigin("http://localhost:5173/a"))
        assertNull(localPageOrigin("https://example.com/"))
        assertNull(localPageOrigin(null))
    }
}
