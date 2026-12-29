package com.dshuai

import android.view.View
import android.widget.LinearLayout
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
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
}
