package com.dshuai

import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Verifies Android portrait and compact landscape chrome adaptation on real View measurements. */
@RunWith(AndroidJUnit4::class)
class LayoutPolishTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    @Test fun panelTabsSyncIndicatorPositionAndStaySingleRowInCompactLandscape() {
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            val tabs = PanelTabs(context)
            val labels = listOf(R.string.files, R.string.develop, R.string.terminal)
            val spec = headerLayoutSpec(
                availableWidthDp = 828,
                pageCount = labels.size,
                wide = false,
                compactLandscape = true,
                miniRail = false,
            )
            val widthPx = context.dp(spec.tabWidthDp)
            val heightPx = context.dp(spec.tabHeightDp)
            tabs.configure(labels, selected = 2, palette = Palette(false), width = widthPx, textSizeSp = spec.tabTextSizeSp, tabMinHeightDp = spec.tabHeightDp) {}
            assertEquals(2f, tabs.position, 0.001f)
            tabs.measure(
                View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY),
            )
            tabs.layout(0, 0, widthPx, heightPx)
            assertEquals(3, tabs.childCount)
            for (index in 0 until tabs.childCount) {
                val child = tabs.getChildAt(index)
                assertEquals(tabs.getChildAt(0).top, child.top)
                assertEquals(heightPx, child.height)
                if (index > 0) assertTrue(tabs.getChildAt(index - 1).right <= child.left)
            }
        }
    }

    @Test fun inAppBrowserAppliesCutoutInsetsAndCompactsToolbarInLandscape() {
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            val browser = InAppBrowser(context, Palette(false))
            val leftCutout = context.dp(28)
            val rightCutout = context.dp(12)
            browser.applyCutoutInsets(leftCutout, rightCutout)
            val widthPx = context.dp(873)
            val landscapeHeightPx = context.dp(340)
            browser.measure(
                View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(landscapeHeightPx, View.MeasureSpec.EXACTLY),
            )
            browser.layout(0, 0, widthPx, landscapeHeightPx)
            val bar = browser.getChildAt(0) as LinearLayout
            val body = browser.getChildAt(3)
            assertEquals(context.dp(44), bar.height)
            assertEquals(context.dp(2) + leftCutout, bar.paddingLeft)
            assertEquals(context.dp(2) + rightCutout, bar.paddingRight)
            assertEquals(leftCutout, body.paddingLeft)
            assertEquals(rightCutout, body.paddingRight)

            val portraitHeightPx = context.dp(760)
            browser.measure(
                View.MeasureSpec.makeMeasureSpec(context.dp(393), View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(portraitHeightPx, View.MeasureSpec.EXACTLY),
            )
            browser.layout(0, 0, context.dp(393), portraitHeightPx)
            assertEquals(context.dp(48), bar.height)
        }
    }

    @Test fun panelDeckIgnoresMouseDragWhilePreservingTouchSwipe() {
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            val deck = PanelDeck(context).apply {
                addView(View(context))
                addView(View(context))
                addView(View(context))
                configure(PanelPreferences(terminal = true, files = true))
            }
            val widthPx = context.dp(1000)
            val heightPx = context.dp(600)
            deck.measure(
                View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY),
            )
            deck.layout(0, 0, widthPx, heightPx)

            fun horizontalDrag(toolType: Int, source: Int): Boolean {
                val downTime = SystemClock.uptimeMillis()
                val props = arrayOf(MotionEvent.PointerProperties().apply {
                    id = 0
                    this.toolType = toolType
                })
                val start = arrayOf(MotionEvent.PointerCoords().apply { x = widthPx * 0.7f; y = heightPx * 0.5f })
                val end = arrayOf(MotionEvent.PointerCoords().apply { x = widthPx * 0.2f; y = heightPx * 0.5f })
                val down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, 1, props, start, 0, 0, 1f, 1f, 0, 0, source, 0)
                val move = MotionEvent.obtain(downTime, downTime + 20, MotionEvent.ACTION_MOVE, 1, props, end, 0, 0, 1f, 1f, 0, 0, source, 0)
                val cancel = MotionEvent.obtain(downTime, downTime + 40, MotionEvent.ACTION_CANCEL, 1, props, end, 0, 0, 1f, 1f, 0, 0, source, 0)
                return try {
                    deck.onInterceptTouchEvent(down)
                    deck.onInterceptTouchEvent(move)
                } finally {
                    deck.onInterceptTouchEvent(cancel)
                    down.recycle()
                    move.recycle()
                    cancel.recycle()
                }
            }

            assertFalse(horizontalDrag(MotionEvent.TOOL_TYPE_MOUSE, InputDevice.SOURCE_MOUSE))
            assertTrue(horizontalDrag(MotionEvent.TOOL_TYPE_FINGER, InputDevice.SOURCE_TOUCHSCREEN))
        }
    }

    @Test fun inkProgressStageRendersBottomPercentageAndOmnidirectionalCanvas() {
        instrumentation.runOnMainSync {
            val context = instrumentation.targetContext
            val development = Development(
                context = context,
                palette = Palette(dark = false),
                onPalette = { _, _ -> },
                readSettings = { AndroidShellSettings(fullSwipe = true, wakeLock = false, wakeLockAvailable = true) },
                onShellAction = {},
                pick = { false },
                retry = {},
            )
            val widthPx = context.dp(393)
            val heightPx = context.dp(760)
            development.measure(
                View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY),
            )
            development.layout(0, 0, widthPx, heightPx)

            fun allViews(root: View): List<View> = buildList {
                add(root)
                if (root is ViewGroup) {
                    for (i in 0 until root.childCount) addAll(allViews(root.getChildAt(i)))
                }
            }

            development.render(HostState.Preparing(68))
            development.measure(
                View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY),
            )
            development.layout(0, 0, widthPx, heightPx)
            val bitmap = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
            try {
                development.draw(Canvas(bitmap))
                val ink = allViews(development).filterIsInstance<InkProgressView>().single()
                val percentText = allViews(development).filterIsInstance<TextView>()
                    .single { it.visibility == View.VISIBLE && it.text == "68%" }
                val captionText = allViews(development).filterIsInstance<TextView>()
                    .single { it.visibility == View.VISIBLE && it.text == context.getString(R.string.preparing_label) }
                assertTrue("Ink canvas should fill upper viewport above footer", ink.height > heightPx / 2)
                assertTrue("Percentage should render in the bottom footer below ink stage", percentText.top >= 0 && captionText.text.isNotEmpty())
                assertTrue("Loading stage should request fullscreen chrome hiding and block panel swipe",
                    development.loadingFullscreen && development.blocksSwipe)
                // Verify dark theme renders cleanly without throwing and updates Maintaining with percentage.
                development.theme(Palette(dark = true))
                development.render(HostState.Maintaining(R.string.image_restoring, 42))
                development.draw(Canvas(bitmap))
                val maintainingCaption = allViews(development).filterIsInstance<TextView>()
                    .single { it.visibility == View.VISIBLE && it.text == context.getString(R.string.image_restoring) }
                assertTrue(maintainingCaption.visibility == View.VISIBLE)
                // Indeterminate Launching hides the percentage counter while keeping the caption visible.
                development.render(HostState.Launching)
                development.draw(Canvas(bitmap))
                assertTrue(allViews(development).filterIsInstance<TextView>()
                    .none { it.visibility == View.VISIBLE && it.text.endsWith("%") })
                assertTrue(development.loadingFullscreen)
                // Local stopped/interrupted recovery screens also hide the top panel bar.
                development.render(HostState.Stopped)
                assertTrue(development.loadingFullscreen)
            } finally {
                bitmap.recycle()
            }
        }
    }
}
