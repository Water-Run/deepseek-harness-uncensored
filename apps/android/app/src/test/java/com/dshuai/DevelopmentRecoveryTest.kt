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

    @Test fun startupThemeMatchesSavedUserThemeAndSystemFallback() {
        // Explicit user dark/light choice overrides system polarity on cold start to avoid flashes.
        assertEquals(StartupThemeChoice(true, "security"), resolveStartupTheme(systemDark = false, savedSource = "dark", savedDark = true, savedMode = "security"))
        assertEquals(StartupThemeChoice(false, "reverse"), resolveStartupTheme(systemDark = true, savedSource = "light", savedDark = false, savedMode = "reverse"))
        // Follow-system tracks live system polarity even if previous launch had opposite polarity.
        assertEquals(StartupThemeChoice(true, "writing"), resolveStartupTheme(systemDark = true, savedSource = "system", savedDark = false, savedMode = "writing"))
        assertEquals(StartupThemeChoice(false, "standard"), resolveStartupTheme(systemDark = false, savedSource = "system", savedDark = true, savedMode = "standard"))
        // First launch falls back to system polarity and standard mode.
        assertEquals(StartupThemeChoice(true, "standard"), resolveStartupTheme(systemDark = true, savedSource = null, savedDark = null, savedMode = "unknown"))
        assertEquals(StartupThemeChoice(false, "standard"), resolveStartupTheme(systemDark = false, savedSource = null, savedDark = null, savedMode = null))
    }

    @Test fun appNightModeMapsThemeSourceForAndroidSplash() {
        assertEquals(AppNightMode.DARK, resolveAppNightMode("dark"))
        assertEquals(AppNightMode.LIGHT, resolveAppNightMode("light"))
        assertEquals(AppNightMode.AUTO, resolveAppNightMode("system"))
        assertEquals(AppNightMode.AUTO, resolveAppNightMode(null))
    }

    @Test fun loadingCurtainCoversLocalWebViewOnlyUntilAppMounts() {
        assertTrue(shouldKeepLoadingCurtain(isLocalTarget = true, hasProblem = false, contentReady = false, isMaintaining = false))
        assertFalse(shouldKeepLoadingCurtain(isLocalTarget = true, hasProblem = false, contentReady = true, isMaintaining = false))
        assertFalse(shouldKeepLoadingCurtain(isLocalTarget = true, hasProblem = true, contentReady = false, isMaintaining = false))
        assertFalse(shouldKeepLoadingCurtain(isLocalTarget = true, hasProblem = false, contentReady = false, isMaintaining = true))
        assertFalse(shouldKeepLoadingCurtain(isLocalTarget = false, hasProblem = false, contentReady = false, isMaintaining = false))
    }

    @Test fun nativeSidebarTogglesAppearOnlyForDrawerOrMobileRightbarWithoutDuplicatingTabletDesktopChrome() {
        // Phone / split-screen drawer shows native top-left toggle; wide tablet desktop sidebar hides it.
        assertTrue(shouldShowNativeSidebarToggle(
            isRemote = false, loadingFullscreen = false, welcomeFullscreen = false,
            fullscreenOverlay = false, pageReady = true, sidebarAvailable = true,
        ))
        assertFalse(shouldShowNativeSidebarToggle(
            isRemote = false, loadingFullscreen = false, welcomeFullscreen = false,
            fullscreenOverlay = false, pageReady = true, sidebarAvailable = false,
        ))
        assertFalse(shouldShowNativeSidebarToggle(
            isRemote = true, loadingFullscreen = false, welcomeFullscreen = false,
            fullscreenOverlay = false, pageReady = true, sidebarAvailable = true,
        ))
        assertFalse(shouldShowNativeSidebarToggle(
            isRemote = false, loadingFullscreen = true, welcomeFullscreen = false,
            fullscreenOverlay = false, pageReady = true, sidebarAvailable = true,
        ))
        assertFalse(shouldShowNativeSidebarToggle(
            isRemote = false, loadingFullscreen = false, welcomeFullscreen = false,
            fullscreenOverlay = true, pageReady = true, sidebarAvailable = true,
        ))

        // Mobile fullscreen right sidebar shows native top-right toggle; wide tablet docked rightbar hides it.
        assertTrue(shouldShowNativeRightSidebarToggle(
            isRemote = false, loadingFullscreen = false, welcomeFullscreen = false,
            fullscreenOverlay = false, pageReady = true, rightSidebarAvailable = true,
        ))
        assertFalse(shouldShowNativeRightSidebarToggle(
            isRemote = false, loadingFullscreen = false, welcomeFullscreen = false,
            fullscreenOverlay = false, pageReady = true, rightSidebarAvailable = false,
        ))
        assertFalse(shouldShowNativeRightSidebarToggle(
            isRemote = false, loadingFullscreen = false, welcomeFullscreen = true,
            fullscreenOverlay = false, pageReady = true, rightSidebarAvailable = true,
        ))
        assertFalse(shouldShowNativeRightSidebarToggle(
            isRemote = false, loadingFullscreen = false, welcomeFullscreen = false,
            fullscreenOverlay = false, pageReady = false, rightSidebarAvailable = true,
        ))
    }

    @Test fun webTouchGestureGuardKeepsHorizontalScrollReservationUntilNativeTouchEnds() {
        val guard = WebTouchGestureGuard()
        assertFalse(guard.pending)
        assertFalse(guard.reserved)

        guard.beginTouch()
        assertTrue(guard.pending)
        assertFalse(guard.reserved)

        // Touch inside horizontally scrollable skill-catalog reserves the whole gesture.
        guard.onWebDown(isReserved = true)
        assertFalse(guard.pending)
        assertTrue(guard.reserved)

        // A secondary event during the same touch cannot downgrade an active reservation.
        guard.onWebDown(isReserved = false)
        assertTrue(guard.reserved)

        // Timeout cannot clear an already-reserved horizontal scroll.
        guard.onTimeout()
        assertTrue(guard.reserved)

        // Only native ACTION_UP / ACTION_CANCEL clears the reservation.
        guard.endTouch()
        assertFalse(guard.pending)
        assertFalse(guard.reserved)

        // Stale IPC arriving after the finger already lifted must not poison the next swipe.
        guard.onWebDown(isReserved = true)
        assertFalse(guard.reserved)
    }
}
