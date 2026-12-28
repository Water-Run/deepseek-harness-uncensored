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
}
