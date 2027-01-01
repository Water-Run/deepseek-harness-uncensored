package com.dshuai

import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.SystemClock
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.InputDevice
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import com.termux.view.TerminalView
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Run on a dedicated emulator. The regular launcher and foreground service own this test's PTYs. */
@RunWith(AndroidJUnit4::class)
class PanelsTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val prefs = instrumentation.targetContext.getSharedPreferences("panels", android.content.Context.MODE_PRIVATE)

    private fun views(view: View): Sequence<View> = sequence {
        yield(view)
        if (view is ViewGroup) for (index in 0 until view.childCount) yieldAll(views(view.getChildAt(index)))
    }

    private fun checkNavigation(activity: MainActivity) {
        val tabs = views(activity.window.decorView).filterIsInstance<PanelTabs>().single()
        val names = listOf(R.string.files, R.string.develop, R.string.terminal)
        assertEquals(names.size, tabs.childCount)
        for ((index, resource) in names.withIndex()) {
            val tab = tabs.getChildAt(index) as android.widget.TextView
            assertEquals(activity.getString(resource), tab.contentDescription ?: tab.text)
            assertEquals(tabs.getChildAt(0).top, tab.top)
            if (index != 0) assertTrue(tabs.getChildAt(index - 1).right <= tab.left)
        }
    }

    private fun checkEventually(timeout: Long = 15_000, test: () -> Boolean) {
        val start = SystemClock.elapsedRealtime()
        while (!test()) {
            if (SystemClock.elapsedRealtime() - start > timeout) fail("Timed out waiting for the requested Android state")
            SystemClock.sleep(100)
        }
    }

    private fun shortcut(activity: MainActivity, key: Int, shift: Boolean = false) {
        val meta = KeyEvent.META_CTRL_ON or (if (shift) KeyEvent.META_SHIFT_ON else KeyEvent.META_ALT_ON)
        assertTrue(activity.window.callback.dispatchKeyEvent(KeyEvent(0, 0, KeyEvent.ACTION_DOWN, key, 0, meta)))
    }

    private fun beforeIme(activity: MainActivity, key: Int, shift: Boolean = false) {
        val meta = KeyEvent.META_CTRL_ON or if (shift) KeyEvent.META_SHIFT_ON else 0
        val root = activity.window.decorView
        val event = KeyEvent(0, 0, KeyEvent.ACTION_DOWN, key, 0, meta)
        assertTrue(root.dispatchKeyEventPreIme(event))
        assertTrue(root.dispatchKeyEventPreIme(KeyEvent.changeAction(event, KeyEvent.ACTION_UP)))
    }

    private fun swipe(deck: PanelDeck, forward: Boolean) {
        val down = SystemClock.uptimeMillis()
        for (step in 0..12) {
            val offset = (if (forward) 12 - step else step) / 12f
            val x = deck.width * (.16f + .68f * offset)
            // The composer owns horizontal selection gestures once its WebView is ready.
            val y = deck.height * .23f
            val action = when (step) {
                0 -> MotionEvent.ACTION_DOWN
                12 -> MotionEvent.ACTION_UP
                else -> MotionEvent.ACTION_MOVE
            }
            val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0)
            event.source = InputDevice.SOURCE_TOUCHSCREEN
            try {
                instrumentation.runOnMainSync { deck.dispatchTouchEvent(event) }
            } finally { event.recycle() }
            SystemClock.sleep(18)
        }
    }

    @Test fun keyboardAndAccessibilityActionsReachTheSamePreview() {
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            val turns = mutableListOf<Int>()
            val preview = PreviewSurface(context, "sample.png", turns::add)
            fun key(code: Int, meta: Int = KeyEvent.META_CTRL_ON) =
                preview.shortcut(KeyEvent(0, 0, KeyEvent.ACTION_DOWN, code, 0, meta))
            assertEquals(context.getString(R.string.preview_zoom, "sample.png"), preview.contentDescription)
            assertTrue(preview.performClick())
            assertEquals(2f, preview.image.scaleX)
            assertEquals(context.getString(R.string.preview_fit, "sample.png"), preview.contentDescription)
            assertTrue(key(KeyEvent.KEYCODE_0))
            assertTrue(key(KeyEvent.KEYCODE_EQUALS))
            assertEquals(1.25f, preview.image.scaleY)
            assertTrue(key(KeyEvent.KEYCODE_MINUS))
            assertEquals(1f, preview.image.scaleY)
            assertFalse(key(KeyEvent.KEYCODE_PLUS, 0))
            assertFalse(key(KeyEvent.KEYCODE_PAGE_DOWN))
            assertTrue(key(KeyEvent.KEYCODE_PAGE_DOWN, 0))
            assertTrue(key(KeyEvent.KEYCODE_PAGE_UP, 0))
            assertEquals(listOf(1, -1), turns)
        }
    }

    @Test fun startupFailureOffersStorageWithoutRestartingTheService() {
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            var opened = 0
            assertFalse(HostState.Preparing(100).toolsReady)
            assertTrue(HostState.Launching.toolsReady)
            assertFalse(HostState.Maintaining(R.string.home_restoring).toolsReady)
            val development = Development(
                context,
                Palette(false),
                { _, _ -> },
                { AndroidShellSettings(fullSwipe = true, wakeLock = false, wakeLockAvailable = true) },
                { action -> if (action == "storage") opened++ },
                { false },
            ) { fail("Unexpected retry") }
            val manage = views(development).filterIsInstance<android.widget.TextView>()
                .single { it.text == context.getString(R.string.storage) }
            assertEquals(View.GONE, manage.visibility)
            development.render(HostState.Failed(context.getString(R.string.storage_image_space)))
            assertEquals(View.VISIBLE, manage.visibility)
            assertTrue(manage.performClick())
            assertEquals(1, opened)
            development.render(HostState.Interrupted(storage = true))
            assertEquals(View.VISIBLE, manage.visibility)
            assertTrue(views(development).filterIsInstance<android.widget.TextView>()
                .any { it.text == context.getString(R.string.storage_interrupted) })
            development.render(HostState.Maintaining(R.string.home_restoring))
            assertEquals(View.GONE, manage.visibility)
            assertTrue(views(development).filterIsInstance<android.widget.TextView>()
                .any { it.text == context.getString(R.string.home_restoring) })
            development.render(HostState.Stopped)
            assertEquals(View.GONE, manage.visibility)
        }
    }

    @Test fun selectsTheTouchedOrFocusedSideWithoutReopeningIt() {
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            val deck = PanelDeck(context).apply {
                repeat(3) { addView(View(context).apply { isFocusableInTouchMode = true; isClickable = true }) }
                configure(PanelPreferences(terminal = true, files = true))
            }
            val width = context.dp(1024)
            val height = context.dp(600)
            fun layout() {
                deck.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY))
                deck.layout(0, 0, width, height)
            }
            layout()
            deck.show(1)
            layout()
            assertEquals(0, deck.getChildAt(1).left)
            assertEquals(width, deck.getChildAt(1).width)
            assertEquals(View.INVISIBLE, deck.getChildAt(0).visibility)
            deck.configure(PanelPreferences(terminal = false, files = true))
            layout()
            deck.show(2)
            layout()
            assertEquals(width, deck.getChildAt(2).width)
            deck.configure(PanelPreferences(terminal = false, files = false))
            assertEquals(0, deck.active)
        }
    }

    private fun withPanels(test: (ActivityScenario<MainActivity>, WebView, PtyView) -> Unit) {
        val context = instrumentation.targetContext
        val saved = prefs.all
        prefs.edit().remove("terminal").remove("files").putBoolean("fullSwipe", true).apply()
        val scenario = ActivityScenario.launch(MainActivity::class.java)
        try {
            var restarted = false
            var web: WebView? = null
            var terminal: TerminalView? = null
            checkEventually(120_000) {
                scenario.onActivity { activity ->
                    val children = views(activity.window.decorView)
                    web = children.filterIsInstance<WebView>().firstOrNull()
                    terminal = children.filterIsInstance<TerminalView>().firstOrNull()
                    if (web == null && !restarted) {
                        val start = children.filterIsInstance<android.widget.TextView>()
                            .firstOrNull { it.isShown && it.text == context.getString(R.string.restart_local) }
                        if (start != null) restarted = start.performClick()
                    }
                }
                web != null && terminal != null
            }
            test(scenario, requireNotNull(web), requireNotNull(terminal) as PtyView)
        } finally {
            context.startService(Intent(context, RuntimeService::class.java).setAction("com.dshuai.STOP"))
            try {
                val runtime = context.getSharedPreferences("runtime", android.content.Context.MODE_PRIVATE)
                checkEventually(45_000) { !runtime.getBoolean("running", false) }
            } finally {
                scenario.close()
            }
            prefs.edit().apply {
                for (name in listOf("terminal", "files", "fullSwipe")) {
                    val previous = saved[name]
                    if (previous is Boolean) putBoolean(name, previous) else remove(name)
                }
            }.apply()
        }
    }

    private fun ActivityScenario<MainActivity>.waitFor(condition: (MainActivity) -> Boolean) = checkEventually(45_000) {
        var ready = false
        onActivity { ready = condition(it) }
        ready
    }

    private fun page(activity: MainActivity) =
        views(activity.window.decorView).filterIsInstance<Development>().single()

    private fun rail(activity: MainActivity) =
        views(activity.window.decorView).filterIsInstance<PanelTabs>().single().parent.parent as View

    private fun dismissWelcome(scenario: ActivityScenario<MainActivity>, browser: WebView) {
        scenario.waitFor { page(it).workspaceReady }
        scenario.waitFor { activity ->
            if (page(activity).welcomeFullscreen) {
                browser.evaluateJavascript(
                    "document.querySelector('[role=\"dialog\"] [data-welcome-scene] button:not(:disabled)')?.click()",
                    null,
                )
            }
            !page(activity).welcomeFullscreen && rail(activity).visibility == View.VISIBLE
        }
    }

    private fun retryButton(activity: MainActivity) =
        views(page(activity)).filterIsInstance<android.widget.TextView>()
            .singleOrNull { it.isShown && it.text == activity.getString(R.string.retry) }

    @Test fun welcomeSceneHidesTopNavigationAndBlocksPanelSwitching() {
        withPanels { scenario, browser, _ ->
            dismissWelcome(scenario, browser)
            lateinit var pager: PanelDeck
            scenario.onActivity { activity ->
                pager = views(activity.window.decorView).filterIsInstance<PanelDeck>().single()
                browser.evaluateJavascript("""
                    (() => {
                      const host = document.createElement('div');
                      host.id = '__test_welcome_scene';
                      host.setAttribute('role', 'dialog');
                      const stage = document.createElement('div');
                      stage.setAttribute('data-welcome-scene', '');
                      host.appendChild(stage);
                      document.body.appendChild(host);
                    })()
                """.trimIndent(), null)
            }
            scenario.waitFor { page(it).welcomeFullscreen && rail(it).visibility == View.GONE }
            scenario.onActivity { activity ->
                assertTrue(page(activity).blocksSwipe)
                activity.window.callback.dispatchKeyEvent(
                    KeyEvent(0, 0, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_3, 0,
                        KeyEvent.META_CTRL_ON or KeyEvent.META_ALT_ON))
                assertEquals(0, pager.active)
                assertEquals(View.GONE, rail(activity).visibility)
            }
            swipe(pager, false)
            scenario.onActivity { assertEquals(0, pager.active) }
            scenario.onActivity {
                browser.evaluateJavascript("document.getElementById('__test_welcome_scene')?.remove()", null)
            }
            scenario.waitFor { !page(it).welcomeFullscreen && rail(it).visibility == View.VISIBLE }
            scenario.onActivity { activity ->
                assertFalse(page(activity).blocksSwipe)
                checkNavigation(activity)
            }
        }
    }

    @Test @SdkSuppress(minSdkVersion = 29)
    fun reclaimingTheRemoteRendererKeepsTheRemotePageSelected() {
        withPanels { scenario, browser, _ ->
            scenario.waitFor { page(it).workspaceReady }
            scenario.onActivity { activity ->
                // Reuse the loopback fixture to exercise the remote surface without a second host or credentials.
                page(activity).connect(android.net.Uri.parse(browser.url))
            }
            fun remote(activity: MainActivity) = views(page(activity)).filterIsInstance<WebView>()
                .singleOrNull { it !== browser && it.isShown }
            scenario.waitFor { remote(it)?.webViewRenderProcess != null && remote(it)?.progress == 100 }
            val bridge = java.util.concurrent.CompletableFuture<String>()
            scenario.onActivity { activity ->
                requireNotNull(remote(activity)).evaluateJavascript(
                    "typeof DshuPanels === 'undefined' && typeof DshuWorkspace === 'undefined'", bridge::complete)
            }
            assertEquals("true", bridge.get(10, java.util.concurrent.TimeUnit.SECONDS))
            scenario.onActivity { assertTrue(requireNotNull(remote(it)?.webViewRenderProcess).terminate()) }
            scenario.waitFor { page(it).isRemote && retryButton(it) != null }
            scenario.onActivity {
                assertTrue(views(page(it)).none { view -> view === browser && view.isShown })
                assertTrue(requireNotNull(retryButton(it)).performClick())
            }
            scenario.waitFor { page(it).isRemote && remote(it)?.progress == 100 }
            scenario.onActivity { page(it).connect(null) }
            scenario.waitFor { retryButton(it) != null || page(it).workspaceReady }
            scenario.onActivity { retryButton(it)?.performClick() }
            scenario.waitFor { !page(it).isRemote && page(it).workspaceReady }
        }
    }

    @Test @SdkSuppress(minSdkVersion = 29)
    fun rendererReclaimsLeaveTheTerminalAndWorkspaceRunning() {
        withPanels { scenario, browser, canvas ->
            dismissWelcome(scenario, browser)
            scenario.waitFor { page(it).workspaceReady && browser.webViewRenderProcess != null }
            scenario.onActivity { shortcut(it, KeyEvent.KEYCODE_3) }
            scenario.waitFor { canvas.mTermSession?.isRunning == true && canvas.mEmulator?.screen?.transcriptText?.contains('❯') == true }
            val shell = requireNotNull(canvas.mTermSession)
            var port = 0
            scenario.onActivity {
                port = android.net.Uri.parse(browser.url).port
                assertTrue(port > 0)
                assertTrue(requireNotNull(browser.webViewRenderProcess).terminate())
            }
            scenario.waitFor { views(page(it)).none { view -> view is WebView } }
            scenario.onActivity { activity ->
                assertSame(shell, canvas.mTermSession)
                assertTrue(shell.isRunning)
                assertFalse(page(activity).workspaceReady)
                shortcut(activity, KeyEvent.KEYCODE_2)
            }
            scenario.waitFor { !canvas.isShown && page(it).translationX == 0f && retryButton(it)?.isLaidOut == true }
            val bounds = android.graphics.Rect()
            scenario.onActivity { activity ->
                val retry = requireNotNull(retryButton(activity))
                assertTrue(retry.getGlobalVisibleRect(bounds))
                assertEquals(retry.height, bounds.height())
                assertEquals(retry.width, bounds.width())
                assertTrue(views(page(activity)).filterIsInstance<android.widget.TextView>().any {
                    it.isShown && it.text == activity.getString(R.string.webview_stopped)
                })
            }
            val down = SystemClock.uptimeMillis()
            for (action in intArrayOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
                val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, bounds.exactCenterX(),
                    bounds.exactCenterY(), 0)
                event.source = InputDevice.SOURCE_TOUCHSCREEN
                try {
                    instrumentation.sendPointerSync(event)
                } finally { event.recycle() }
            }
            scenario.waitFor { page(it).workspaceReady }
            scenario.onActivity { activity ->
                val fresh = views(page(activity)).filterIsInstance<WebView>().single()
                assertNotSame(browser, fresh)
                assertEquals(port, android.net.Uri.parse(fresh.url).port)
                assertSame(shell, canvas.mTermSession)
                assertTrue(shell.isRunning)
            }
        }
    }

    @Test fun keepsTheSameWebViewAndPtyAcrossRotationAndKeyboardNavigation() {
        withPanels { scenario, browser, canvas ->
            dismissWelcome(scenario, browser)
            lateinit var pager: PanelDeck
            scenario.onActivity { activity ->
                pager = views(activity.window.decorView).filterIsInstance<PanelDeck>().single()
                assertEquals(listOf(2, 0, 1), pager.pages)
                assertEquals(1, pager.pageIndex)
                assertEquals(0, pager.active)
                checkNavigation(activity)
                assertNull(canvas.mTermSession)
            }
            assertEquals(PanelPreferences(true, true), PanelPreferences.read(prefs))
            assertNull(canvas.mTermSession)
            var initial = 0
            scenario.onActivity { activity ->
                initial = activity.resources.configuration.orientation
                shortcut(activity, KeyEvent.KEYCODE_3)
                assertTrue(canvas.isShown)
            }
            checkEventually {
                var running = false
                scenario.onActivity {
                    running = !browser.isShown && canvas.mTermSession?.isRunning == true &&
                        canvas.mEmulator?.screen?.transcriptText?.contains('❯') == true
                }
                running
            }
            val shell = canvas.mTermSession
            assertTrue(android.system.Os.readlink("/proc/${shell.pid}/exe").endsWith("/bin/proot"))
            val token = "DSHU_PTY_${SystemClock.elapsedRealtime()}"
            scenario.onActivity { assertTrue("The active PTY must retain focus after the transition", canvas.hasFocus()) }
            instrumentation.sendStringSync("echo $token")
            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
            checkEventually {
                var printed = false
                scenario.onActivity { printed = canvas.mEmulator.screen.transcriptText.lines().any { it.trim() == token } }
                printed
            }
            val command = "./demo-file_v2.0"
            instrumentation.sendStringSync("echo $command")
            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
            checkEventually {
                var printed = false
                scenario.onActivity { printed = canvas.mEmulator.screen.transcriptText.lines().any { it.trim() == command } }
                printed
            }
            scenario.onActivity { activity ->
                assertTrue(canvas.textInput)
                beforeIme(activity, KeyEvent.KEYCODE_I, shift = true)
                assertFalse(canvas.textInput)
                beforeIme(activity, KeyEvent.KEYCODE_I, shift = true)
                assertTrue(canvas.textInput)
                val info = android.view.inputmethod.EditorInfo()
                val ime = requireNotNull(canvas.onCreateInputConnection(info))
                assertEquals(android.text.InputType.TYPE_CLASS_TEXT, info.inputType and android.text.InputType.TYPE_MASK_CLASS)
                assertEquals(android.text.InputType.TYPE_TEXT_VARIATION_NORMAL, info.inputType and android.text.InputType.TYPE_MASK_VARIATION)
                assertTrue(ime.commitText("echo ", 1))
                assertTrue(ime.setComposingText("nihaox", 1))
                beforeIme(activity, KeyEvent.KEYCODE_I, shift = true)
                assertTrue(canvas.textInput)
                val key = KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MINUS).apply {
                    source = InputDevice.SOURCE_KEYBOARD
                }
                assertFalse(canvas.dispatchKeyEventPreIme(key))
                assertTrue(ime.deleteSurroundingText(1, 0))
                assertTrue(ime.setComposingText("你好", 1))
                assertTrue(ime.commitText("你好世界。", 1))
                assertTrue(ime.finishComposingText())
                assertTrue(ime.performEditorAction(android.view.inputmethod.EditorInfo.IME_ACTION_DONE))
            }
            checkEventually {
                var committed = false
                scenario.onActivity {
                    val text = canvas.mEmulator.screen.transcriptText
                    committed = text.lines().any { it.trim() == "你好世界。" } && "nihaox" !in text
                }
                committed
            }
            swipe(pager, false)
            checkEventually { pager.active == 0 && !canvas.isShown }
            swipe(pager, false)
            checkEventually { pager.active == 2 && !browser.isShown }
            swipe(pager, true)
            checkEventually { pager.active == 0 && !pager.getChildAt(2).isShown }
            swipe(pager, true)
            checkEventually { pager.active == 1 && !browser.isShown }
            assertSame(shell, canvas.mTermSession)
            scenario.onActivity { activity ->
                shortcut(activity, KeyEvent.KEYCODE_1)
                val deck = views(activity.window.decorView).filterIsInstance<PanelDeck>().single()
                assertTrue(deck.getChildAt(2).isShown)
            }
            instrumentation.waitForIdleSync()
            scenario.onActivity { activity ->
                activity.requestedOrientation = if (initial == Configuration.ORIENTATION_LANDSCAPE)
                    ActivityInfo.SCREEN_ORIENTATION_PORTRAIT else ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            }
            checkEventually {
                var rotated = false
                scenario.onActivity { rotated = it.resources.configuration.orientation != initial }
                rotated
            }
            scenario.onActivity { activity ->
                val children = views(activity.window.decorView)
                assertSame(browser, children.filterIsInstance<WebView>().single())
                checkNavigation(activity)
                shortcut(activity, KeyEvent.KEYCODE_3)
                assertSame(shell, canvas.mTermSession)
                assertTrue(shell.isRunning)
                assertTrue(canvas.mEmulator.screen.transcriptText.contains(token))
                val previousInput = requireNotNull(canvas.onCreateInputConnection(android.view.inputmethod.EditorInfo()))
                assertTrue(previousInput.setComposingText("未提交", 1))
                beforeIme(activity, KeyEvent.KEYCODE_T, shift = true)
                assertFalse(previousInput.commitText("不要串到下一窗口", 1))
                assertNotSame(shell, canvas.mTermSession)
                assertTrue(canvas.textInput)
                beforeIme(activity, KeyEvent.KEYCODE_I, shift = true)
                assertFalse(canvas.textInput)
                val second = canvas.mTermSession
                assertTrue(shell.isRunning)
                beforeIme(activity, KeyEvent.KEYCODE_TAB)
                assertSame(shell, canvas.mTermSession)
                assertTrue(canvas.textInput)
                beforeIme(activity, KeyEvent.KEYCODE_PAGE_DOWN)
                assertSame(second, canvas.mTermSession)
                assertFalse(canvas.textInput)
                assertTrue(second.isRunning)
                shortcut(activity, KeyEvent.KEYCODE_2)
                assertTrue(browser.isShown)
                activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
        }
    }

    /** Tap the first character of the last terminal row whose trimmed text equals [line]. */
    private fun tapLine(canvas: PtyView, line: String) {
        var x = 0f
        var y = 0f
        checkEventually {
            var found = false
            instrumentation.runOnMainSync {
                val screen = canvas.mEmulator.screen
                val row = (canvas.mEmulator.mRows - 1 downTo 0).firstOrNull {
                    screen.getSelectedText(0, it, canvas.mEmulator.mColumns, it).trim() == line
                }
                if (row != null) {
                    x = canvas.mRenderer.fontWidth * 1.5f
                    y = canvas.mRenderer.fontLineSpacing * (row - canvas.topRow + 1f)
                    found = true
                }
            }
            found
        }
        val down = SystemClock.uptimeMillis()
        for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
            val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, x, y, 0)
            event.source = InputDevice.SOURCE_TOUCHSCREEN
            try {
                instrumentation.runOnMainSync { canvas.dispatchTouchEvent(event) }
            } finally { event.recycle() }
            SystemClock.sleep(40)
        }
    }

    @Test fun tappedTerminalLinksAndPathsOpenInsideTheApp() {
        withPanels { scenario, browser, canvas ->
            dismissWelcome(scenario, browser)
            val name = "tap${SystemClock.elapsedRealtime()}"
            fun text(activity: MainActivity, resource: Int) = views(activity.window.decorView)
                .filterIsInstance<android.widget.TextView>()
                .singleOrNull { it.isShown && it.text.toString() == activity.getString(resource) }
            fun deck(activity: MainActivity) = views(activity.window.decorView).filterIsInstance<PanelDeck>().single()
            scenario.onActivity { shortcut(it, KeyEvent.KEYCODE_3) }
            checkEventually {
                var running = false
                scenario.onActivity { running = canvas.mEmulator?.screen?.transcriptText?.contains('❯') == true && canvas.hasFocus() }
                running
            }
            try {
                instrumentation.sendStringSync(
                    "cd ~; mkdir -p $name; touch $name/note.txt; clear; echo http://localhost:48123/$name; echo '~/$name'; echo $name/note.txt")
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)

                tapLine(canvas, "http://localhost:48123/$name")
                val overlay = { activity: MainActivity -> views(activity.window.decorView).filterIsInstance<InAppBrowser>().single() }
                scenario.waitFor { overlay(it).isOpen && overlay(it).activeUrl == "http://localhost:48123/$name" }
                scenario.onActivity { overlay(it).close(immediate = true) }

                tapLine(canvas, "~/$name")
                scenario.waitFor { text(it, R.string.terminal_open_directory)?.performClick() == true }
                scenario.waitFor { deck(it).active == 2 }
                scenario.waitFor { activity ->
                    views(deck(activity).getChildAt(2)).filterIsInstance<android.widget.TextView>().any { it.isShown && it.text.toString() == "note.txt" }
                }

                scenario.onActivity { shortcut(it, KeyEvent.KEYCODE_3) }
                scenario.waitFor { deck(it).active == 1 && canvas.isShown }
                SystemClock.sleep(600)
                tapLine(canvas, "$name/note.txt")
                scenario.waitFor { text(it, R.string.terminal_reveal_file) != null && text(it, R.string.terminal_open_file)?.performClick() == true }
                scenario.waitFor { deck(it).active == 2 }
            } finally {
                java.io.File(RuntimePaths(instrumentation.targetContext).home, name).deleteRecursively()
            }
        }
    }

    @Test fun inAppBrowserIsolatesBridgesHandlesCallbackPopupAndMarkdownLinks() {
        val server = java.net.ServerSocket(0, 4, java.net.InetAddress.getByName("127.0.0.1"))
        val origin = "http://127.0.0.1:${server.localPort}"
        val worker = Thread {
            try {
                while (!server.isClosed) {
                    val socket = try { server.accept() } catch (_: java.io.IOException) { break }
                    socket.use { client ->
                        client.soTimeout = 5_000
                        val reader = client.getInputStream().bufferedReader()
                        val requestLine = reader.readLine().orEmpty()
                        while (!reader.readLine().isNullOrEmpty()) {
                            // Drain headers so closing the socket never triggers TCP RST in WebView.
                        }
                        val body = if ("/oauth/callback?step=2" in requestLine) {
                            "<!doctype html><html><head><title>Step 2</title></head><body>step-two</body></html>"
                        } else {
                            "<!doctype html><html><head><title>Callback Page</title></head><body><a id=\"next\" href=\"$origin/oauth/callback?step=2\">next</a></body></html>"
                        }
                        val bytes = body.toByteArray()
                        val header = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n"
                        client.getOutputStream().write(header.toByteArray())
                        client.getOutputStream().write(bytes)
                        client.getOutputStream().flush()
                    }
                }
            } catch (_: java.io.IOException) {
            }
        }.apply { isDaemon = true; start() }

        var browserOverlay: InAppBrowser? = null
        var codeView: CodeView? = null
        try {
            // 1. Direct InAppBrowser theme switching (regression for parent re-attach crash), isolation, history back, close, and blocked schemes.
            instrumentation.runOnMainSync {
                val context = instrumentation.targetContext
                val overlay = InAppBrowser(context, Palette(false))
                browserOverlay = overlay
                overlay.theme(Palette(true))
                overlay.theme(Palette(false))
                assertFalse(overlay.open(android.net.Uri.parse("file:///etc/hosts")))
                assertFalse(overlay.open(android.net.Uri.parse("javascript:alert(1)")))
                assertFalse(overlay.open(android.net.Uri.parse("http://0177.0.0.1:${server.localPort}/")))
                assertFalse(overlay.open(android.net.Uri.parse("$origin/oauth/callback")))
                assertTrue(overlay.open(android.net.Uri.parse("$origin/oauth/callback?step=1"), origin))
                assertTrue(overlay.isOpen)
            }
            checkEventually {
                var loaded = false
                instrumentation.runOnMainSync {
                    val page = browserOverlay?.activeWebView
                    loaded = page != null && page.progress == 100 && page.url?.contains("step=1") == true
                }
                loaded
            }
            val isolated = java.util.concurrent.CompletableFuture<String>()
            instrumentation.runOnMainSync {
                requireNotNull(browserOverlay?.activeWebView).evaluateJavascript(
                    "typeof DshuPanels === 'undefined' && typeof DshuWorkspace === 'undefined'",
                    isolated::complete,
                )
            }
            assertEquals("true", isolated.get(10, java.util.concurrent.TimeUnit.SECONDS))
            instrumentation.runOnMainSync {
                // Use loadUrl rather than a gestureless JS link click so Chromium's history
                // manipulation intervention does not mark the first entry skippable on back().
                requireNotNull(browserOverlay?.activeWebView).loadUrl("$origin/oauth/callback?step=2")
            }
            checkEventually {
                var navigated = false
                instrumentation.runOnMainSync {
                    val page = browserOverlay?.activeWebView
                    navigated = page != null && page.url?.contains("step=2") == true && page.canGoBack()
                }
                navigated
            }
            instrumentation.runOnMainSync {
                assertTrue(requireNotNull(browserOverlay).back())
                assertTrue(requireNotNull(browserOverlay).isOpen)
            }
            checkEventually {
                var backToFirst = false
                instrumentation.runOnMainSync {
                    val page = browserOverlay?.activeWebView
                    backToFirst = page != null && page.url?.contains("step=1") == true && !page.canGoBack()
                }
                backToFirst
            }
            instrumentation.runOnMainSync {
                assertTrue(requireNotNull(browserOverlay).back())
                assertFalse(requireNotNull(browserOverlay).isOpen)
                assertNull(requireNotNull(browserOverlay).activeWebView)
            }

            // 2. Markdown CodeView link routes HTTP(S) links to the injected in-app browser callback and blocks loopback.
            val openedLinks = mutableListOf<android.net.Uri>()
            instrumentation.runOnMainSync {
                val context = instrumentation.targetContext
                val temp = java.nio.file.Files.createTempFile(context.cacheDir.toPath(), "doc", ".md")
                try {
                    val md = "[Docs](HTTPS://example.com/guide?a=1|2) [Loop](http://127.0.0.1:8080/)"
                    val view = CodeView(
                        context,
                        temp,
                        Document.Text(md.toByteArray(), md),
                        Palette(false),
                        openedLinks::add,
                    )
                    codeView = view
                    val previewText = views(view).filterIsInstance<android.widget.TextView>()
                        .first { it.text.toString().contains("Docs") }
                    val spanned = previewText.text as android.text.Spanned
                    val spans = spanned.getSpans(0, spanned.length, android.text.style.ClickableSpan::class.java)
                    assertEquals(2, spans.size)
                    spans[0].onClick(previewText)
                    spans[1].onClick(previewText)
                    assertEquals(listOf(android.net.Uri.parse("https://example.com/guide?a=1|2")), openedLinks)
                } finally {
                    java.nio.file.Files.deleteIfExists(temp)
                }
            }
        } finally {
            instrumentation.runOnMainSync {
                browserOverlay?.dispose()
                codeView?.editor?.release()
            }
            server.close()
            worker.join(2_000)
        }
    }

    @Test fun mainActivityPopupFlowAttachesAndAutoClosesInAppBrowser() {
        withPanels { scenario, browser, _ ->
            dismissWelcome(scenario, browser)
            lateinit var origin: String
            val btnMounted = java.util.concurrent.CompletableFuture<String>()
            scenario.onActivity { activity ->
                val uri = android.net.Uri.parse(requireNotNull(browser.url))
                origin = "${uri.scheme}://${uri.encodedAuthority}"
                // Simulate BrowserLogin preopening about:blank on user tap, navigating to OAuth callback, then closing popup.
                browser.evaluateJavascript("""
                    (() => {
                      const btn = document.createElement('button');
                      btn.id = '__test_oauth_btn';
                      btn.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2147483647;pointer-events:auto';
                      btn.addEventListener('click', () => {
                        window.__testPopup = window.open('about:blank', '_blank');
                        if (window.__testPopup) {
                          window.__testPopup.location.replace('$origin/oauth/callback?state=test');
                        }
                      });
                      document.body.appendChild(btn);
                      return 'mounted';
                    })()
                """.trimIndent(), btnMounted::complete)
            }
            assertEquals("\"mounted\"", btnMounted.get(10, java.util.concurrent.TimeUnit.SECONDS))
            scenario.waitFor { it.hasWindowFocus() && browser.isShown && browser.width > 0 && browser.height > 0 }
            fun overlay(activity: MainActivity) = views(activity.window.decorView).filterIsInstance<InAppBrowser>().single()
            // Wait two animation frames so the compositor commits the new button's hit-test region before tapping.
            scenario.onActivity {
                browser.evaluateJavascript(
                    "new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r('ready')))).then(v => { window.__testReady = v; })",
                    null,
                )
            }
            checkEventually(5_000) {
                val done = java.util.concurrent.CompletableFuture<String>()
                scenario.onActivity { browser.evaluateJavascript("window.__testReady || ''", done::complete) }
                done.get(2, java.util.concurrent.TimeUnit.SECONDS) == "\"ready\""
            }
            val props = arrayOf(MotionEvent.PointerProperties().apply {
                id = 0
                toolType = MotionEvent.TOOL_TYPE_FINGER
            })
            var attempt = 0
            checkEventually(20_000) {
                var opened = false
                var tapX = 0f
                var tapY = 0f
                scenario.onActivity { activity ->
                    opened = overlay(activity).isOpen && overlay(activity).activeWebView != null
                    if (!opened && activity.hasWindowFocus() && browser.width > 0 && browser.height > 0) {
                        val location = IntArray(2)
                        browser.getLocationOnScreen(location)
                        tapX = location[0] + browser.width / 2f
                        tapY = location[1] + browser.height / 2f
                    }
                }
                if (opened) return@checkEventually true
                if (tapX > 0f && tapY > 0f && attempt++ % 5 == 0) {
                    val coords = arrayOf(MotionEvent.PointerCoords().apply {
                        x = tapX
                        y = tapY
                        pressure = 1f
                        size = 1f
                    })
                    val down = SystemClock.uptimeMillis()
                    val tapDown = MotionEvent.obtain(down, down, MotionEvent.ACTION_DOWN, 1, props, coords, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0)
                    try {
                        instrumentation.sendPointerSync(tapDown)
                    } finally {
                        tapDown.recycle()
                    }
                    SystemClock.sleep(35)
                    val tapUp = MotionEvent.obtain(down, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, 1, props, coords, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0)
                    try {
                        instrumentation.sendPointerSync(tapUp)
                    } finally {
                        tapUp.recycle()
                    }
                }
                false
            }
            val bridgeCheck = java.util.concurrent.CompletableFuture<String>()
            scenario.onActivity { activity ->
                requireNotNull(overlay(activity).activeWebView).evaluateJavascript(
                    "typeof DshuPanels === 'undefined' && typeof DshuWorkspace === 'undefined'",
                    bridgeCheck::complete,
                )
            }
            assertEquals("true", bridgeCheck.get(10, java.util.concurrent.TimeUnit.SECONDS))
            scenario.onActivity {
                browser.evaluateJavascript("window.__testPopup?.close(); document.getElementById('__test_oauth_btn')?.remove()", null)
            }
            scenario.waitFor { !overlay(it).isOpen && overlay(it).activeWebView == null }
        }
    }
}
