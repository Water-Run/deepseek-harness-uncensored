package com.dshuai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DevelopmentRecoveryTest {
    @Test fun remotePagesNeverInterceptHttpStatusPages() {
        for (code in listOf(200, 302, 401, 403, 404, 500, 503)) {
            assertEquals(LocalHttpErrorAction.IGNORE, localHttpErrorAction(onDevice = false, statusCode = code, retriedAuth = false))
            assertEquals(LocalHttpErrorAction.IGNORE, localHttpErrorAction(onDevice = false, statusCode = code, retriedAuth = true))
        }
    }

    @Test fun localHostReauthenticatesOnceOnAuthOrTransientUnavailableErrors() {
        assertEquals(LocalHttpErrorAction.IGNORE, localHttpErrorAction(onDevice = true, statusCode = 200, retriedAuth = false))
        assertEquals(LocalHttpErrorAction.IGNORE, localHttpErrorAction(onDevice = true, statusCode = 303, retriedAuth = false))
        assertEquals(LocalHttpErrorAction.REAUTH, localHttpErrorAction(onDevice = true, statusCode = 401, retriedAuth = false))
        assertEquals(LocalHttpErrorAction.REAUTH, localHttpErrorAction(onDevice = true, statusCode = 503, retriedAuth = false))
        assertEquals(LocalHttpErrorAction.SHOW_ERROR, localHttpErrorAction(onDevice = true, statusCode = 401, retriedAuth = true))
        assertEquals(LocalHttpErrorAction.SHOW_ERROR, localHttpErrorAction(onDevice = true, statusCode = 503, retriedAuth = true))
        assertEquals(LocalHttpErrorAction.SHOW_ERROR, localHttpErrorAction(onDevice = true, statusCode = 404, retriedAuth = false))
        assertEquals(LocalHttpErrorAction.SHOW_ERROR, localHttpErrorAction(onDevice = true, statusCode = 500, retriedAuth = false))
    }

    @Test fun delayedErrorPageFinishNeverResetsAuthRetry() {
        val origin = "http://127.0.0.1:42424"
        assertTrue(shouldCommitAuthenticatedPage("$origin/", origin, httpErrorOnLoad = false, hasProblem = false))
        assertFalse(shouldCommitAuthenticatedPage("$origin/?token=abc", origin, httpErrorOnLoad = false, hasProblem = false))
        assertFalse(shouldCommitAuthenticatedPage("$origin/", origin, httpErrorOnLoad = true, hasProblem = false))
        assertFalse(shouldCommitAuthenticatedPage("$origin/", origin, httpErrorOnLoad = false, hasProblem = true))
        assertFalse(shouldCommitAuthenticatedPage("https://example.com/", origin, httpErrorOnLoad = false, hasProblem = false))
        assertFalse(shouldCommitAuthenticatedPage(null, origin, httpErrorOnLoad = false, hasProblem = false))
    }

    @Test fun topBarHidesOnLoadingAndLocalServiceRecoveryButStaysForWebViewErrorsOrRemote() {
        assertTrue(shouldHideTopBarForDevelopStatus(loadingVisible = true, statusVisible = false, isRemote = false, hasWebViewProblem = false))
        assertTrue(shouldHideTopBarForDevelopStatus(loadingVisible = false, statusVisible = true, isRemote = false, hasWebViewProblem = false))
        assertFalse(shouldHideTopBarForDevelopStatus(loadingVisible = false, statusVisible = true, isRemote = false, hasWebViewProblem = true))
        assertFalse(shouldHideTopBarForDevelopStatus(loadingVisible = false, statusVisible = true, isRemote = true, hasWebViewProblem = false))
        assertFalse(shouldHideTopBarForDevelopStatus(loadingVisible = false, statusVisible = false, isRemote = false, hasWebViewProblem = false))
    }

    @Test fun apkUpgradeWhileRunningDoesNotTriggerInterruptedRecovery() {
        assertFalse(shouldReportInterruptedAfterRestart(
            pendingStorage = false,
            resuming = false,
            wasRunning = true,
            previousPackageUpdateTime = 1_700_000_000_000L,
            currentPackageUpdateTime = 1_700_000_123_456L,
        ))
        // Legacy install without recorded update timestamp also upgrades cleanly once.
        assertFalse(shouldReportInterruptedAfterRestart(
            pendingStorage = false,
            resuming = false,
            wasRunning = true,
            previousPackageUpdateTime = 0L,
            currentPackageUpdateTime = 1_700_000_123_456L,
        ))
        // Same APK version killed unexpectedly while running still surfaces Interrupted.
        assertTrue(shouldReportInterruptedAfterRestart(
            pendingStorage = false,
            resuming = false,
            wasRunning = true,
            previousPackageUpdateTime = 1_700_000_123_456L,
            currentPackageUpdateTime = 1_700_000_123_456L,
        ))
        // Interrupted storage transaction ALWAYS requires recovery even across APK upgrade.
        assertTrue(shouldReportInterruptedAfterRestart(
            pendingStorage = true,
            resuming = false,
            wasRunning = true,
            previousPackageUpdateTime = 1_700_000_000_000L,
            currentPackageUpdateTime = 1_700_000_123_456L,
        ))
    }
}
