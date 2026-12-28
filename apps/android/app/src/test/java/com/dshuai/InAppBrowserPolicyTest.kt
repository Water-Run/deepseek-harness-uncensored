package com.dshuai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class InAppBrowserPolicyTest {
    @Test fun allowsStandardHttpAndHttpsWithoutUserInfo() {
        assertTrue(isAllowedBrowserUrl("https://platform.deepseek.com/dsh/authorize?state=abc"))
        assertTrue(isAllowedBrowserUrl("http://example.com/docs"))
        assertTrue(isAllowedBrowserUrl("HTTPS://EXAMPLE.COM:8443/path"))
        assertFalse(isAllowedBrowserUrl("https://user:pass@example.com/"))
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
    }

    @Test fun blocksLoopbackExceptMatchingOAuthCallbackOriginAndPath() {
        val localOrigin = "http://127.0.0.1:41234"
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/"))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/oauth/callback"))
        assertFalse(isAllowedBrowserUrl("http://localhost:41234/oauth/callback"))
        assertFalse(isAllowedBrowserUrl("http://[::1]:41234/oauth/callback"))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.2:41234/oauth/callback", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://2130706433:41234/oauth/callback", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://0x7f000001:41234/oauth/callback", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://sub.localhost:41234/oauth/callback", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:41234/oauth/callback/extra", localOrigin))
        assertFalse(isAllowedBrowserUrl("http://127.0.0.1:9999/oauth/callback", localOrigin))
        assertTrue(isAllowedBrowserUrl("http://127.0.0.1:41234/oauth/callback?code=123&state=xyz", localOrigin))
        assertTrue(isAllowedBrowserUrl("http://localhost:41234/oauth/callback?code=123", "http://localhost:41234"))
    }

    @Test fun formatsSchemeAndHostSubtitle() {
        assertEquals("HTTPS · platform.deepseek.com", formatBrowserSubtitle("https://platform.deepseek.com/dsh/authorize"))
        assertEquals("HTTP · example.com", formatBrowserSubtitle("http://example.com/a/b"))
        assertEquals("", formatBrowserSubtitle("about:blank"))
        assertEquals("", formatBrowserSubtitle(null))
        assertEquals("", formatBrowserSubtitle("not a uri"))
    }
}
