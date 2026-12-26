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
import androidx.test.platform.app.InstrumentationRegistry
import com.termux.view.TerminalView
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Run on a dedicated emulator. The regular launcher and foreground service own this test's PTYs. */
@RunWith(AndroidJUnit4::class)
class PanelsTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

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
            val development = Development(context, Palette(false), {}, { PanelPreferences(true, true) },
                { _, _ -> }, { opened++ }, { _, _ -> }) { fail("Unexpected retry") }
            val manage = views(development).filterIsInstance<android.widget.TextView>()
                .single { it.text == context.getString(R.string.storage) }
            assertEquals(View.GONE, manage.visibility)
            development.render(HostState.Failed(context.getString(R.string.storage_image_space)))
            assertEquals(View.VISIBLE, manage.visibility)
            assertTrue(manage.performClick())
            assertEquals(1, opened)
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
                setSplit(true)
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
            assertTrue(deck.paired)
            assertTrue(deck.getChildAt(0).right < deck.getChildAt(1).left)
            deck.setSplit(false)
            layout()
            assertFalse(deck.paired)
            assertEquals(0, deck.getChildAt(1).left)
            assertEquals(width, deck.getChildAt(1).width)
            assertEquals(View.INVISIBLE, deck.getChildAt(0).visibility)
            deck.setSplit(true)
            layout()
            assertTrue(deck.getChildAt(0).right < deck.getChildAt(1).left)
            val selected = mutableListOf<Int>()
            deck.onSideSelected = { selected += deck.active }
            var reloaded = false
            deck.onLayoutChanged = { reloaded = true }
            fun tap(x: Float) {
                val time = SystemClock.uptimeMillis()
                for (action in intArrayOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
                    val event = MotionEvent.obtain(time, time, action, x, height * .5f, 0)
                    try { deck.dispatchTouchEvent(event) } finally { event.recycle() }
                }
            }
            tap(width * .25f)
            assertEquals(0, deck.active)
            assertEquals(1, deck.secondary)
            tap(width * .75f)
            assertEquals(1, deck.active)
            assertTrue(deck.getChildAt(0).requestFocus())
            assertEquals(listOf(0, 1, 0), selected)
            assertFalse(reloaded)
            deck.configure(PanelPreferences(terminal = false, files = true))
            layout()
            assertEquals(2, deck.secondary)
            assertTrue(deck.getChildAt(2).right < deck.getChildAt(0).left)
            tap(width * .25f)
            assertEquals(2, deck.active)
            deck.setSplit(false, 2)
            layout()
            assertEquals(width, deck.getChildAt(2).width)
            deck.setSplit(true, 2)
            layout()
            assertTrue(deck.getChildAt(2).right < deck.getChildAt(0).left)
            deck.configure(PanelPreferences(terminal = false, files = false))
            assertFalse(deck.paired)
            assertEquals(0, deck.active)
        }
    }

    @Test fun keepsTheSameWebViewAndPtyAcrossRotationAndKeyboardNavigation() {
        val context = instrumentation.targetContext
        val prefs = context.getSharedPreferences("panels", android.content.Context.MODE_PRIVATE)
        val saved = prefs.all
        prefs.edit().remove("terminal").remove("files").putBoolean("paired", false).putBoolean("fullSwipe", true).apply()
        val recovering = context.getSharedPreferences("runtime", android.content.Context.MODE_PRIVATE).getBoolean("running", false)
        val scenario = ActivityScenario.launch(MainActivity::class.java)
        try {
            if (recovering) {
                var restarted = false
                checkEventually {
                    scenario.onActivity { activity ->
                        val retry = views(activity.window.decorView).filterIsInstance<android.widget.TextView>()
                            .firstOrNull { it.isShown && it.text == context.getString(R.string.retry) }
                        if (retry != null) restarted = retry.performClick()
                    }
                    restarted
                }
            }
            var web: WebView? = null
            var terminal: TerminalView? = null
            checkEventually(120_000) {
                scenario.onActivity { activity ->
                    val children = views(activity.window.decorView)
                    web = children.filterIsInstance<WebView>().firstOrNull()
                    terminal = children.filterIsInstance<TerminalView>().firstOrNull()
                }
                web != null && terminal != null
            }
            val browser = requireNotNull(web)
            val canvas = requireNotNull(terminal) as PtyView
            lateinit var pager: PanelDeck
            scenario.onActivity { activity ->
                pager = views(activity.window.decorView).filterIsInstance<PanelDeck>().single()
                assertEquals(listOf(2, 0, 1), pager.pages)
                assertEquals(1, pager.pageIndex)
                assertEquals(0, pager.active)
                checkNavigation(activity)
                assertNull(canvas.mTermSession)
            }
            checkEventually(30_000) {
                scenario.onActivity {
                    if (browser.url?.endsWith("/") == true) {
                        browser.evaluateJavascript("window.DshuPanels?.postMessage('terminal:off')", null)
                    }
                }
                pager.pages == listOf(2, 0)
            }
            swipe(pager, false)
            checkEventually { pager.active == 2 && !browser.isShown }
            assertNull(canvas.mTermSession)
            scenario.onActivity { activity -> shortcut(activity, KeyEvent.KEYCODE_2) }
            checkEventually(30_000) {
                scenario.onActivity {
                    if (browser.url?.endsWith("/") == true) {
                        browser.evaluateJavascript("window.DshuPanels?.postMessage('files:off')", null)
                    }
                }
                pager.pages == listOf(0)
            }
            swipe(pager, true)
            assertEquals(0, pager.active)
            scenario.onActivity {
                browser.evaluateJavascript("DshuPanels.postMessage('terminal:on');DshuPanels.postMessage('files:on')", null)
            }
            checkEventually { pager.pages == listOf(2, 0, 1) }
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
            if (!pager.paired) {
                swipe(pager, false)
                checkEventually { pager.active == 0 && !canvas.isShown }
                swipe(pager, false)
                checkEventually { pager.active == 2 && !browser.isShown }
                swipe(pager, true)
                checkEventually { pager.active == 0 && !pager.getChildAt(2).isShown }
                swipe(pager, true)
                checkEventually { pager.active == 1 && !browser.isShown }
                assertSame(shell, canvas.mTermSession)
            }
            scenario.onActivity { activity ->
                shortcut(activity, KeyEvent.KEYCODE_1)
                val deck = views(activity.window.decorView).filterIsInstance<PanelDeck>().single()
                assertTrue(deck.getChildAt(2).isShown)
                if (deck.wide && !deck.paired) shortcut(activity, KeyEvent.KEYCODE_B)
            }
            instrumentation.waitForIdleSync()
            scenario.onActivity { activity ->
                val deck = views(activity.window.decorView).filterIsInstance<PanelDeck>().single()
                if (deck.wide) {
                    assertTrue(browser.isShown)
                    assertTrue(kotlin.math.abs(deck.width / 2 - browser.width) < activity.dp(3))
                }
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
        } finally {
            context.startService(Intent(context, RuntimeService::class.java).setAction("com.dshuai.STOP"))
            scenario.close()
            prefs.edit().apply {
                for (name in listOf("terminal", "files", "paired", "fullSwipe")) {
                    val previous = saved[name]
                    if (previous is Boolean) putBoolean(name, previous) else remove(name)
                }
            }.apply()
        }
    }
}
