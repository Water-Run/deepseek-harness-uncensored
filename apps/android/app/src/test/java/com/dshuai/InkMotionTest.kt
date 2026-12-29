package com.dshuai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sqrt

class InkMotionTest {
    @Test fun roundedSquareEdgeMatchesSidesAndCorners() {
        val half = 60.0
        val radius = 28.0
        // Cardinal axes touch the flat side exactly at halfSize.
        for (angle in listOf(0.0, PI / 2.0, PI, 3.0 * PI / 2.0)) {
            assertEquals(half, InkMotion.roundedSquareEdgeRadius(angle, half, radius), 1e-6)
        }
        // 45-degree diagonals touch the quarter-circle corner inside sqrt(2)*half.
        val expectedDiag = (half - radius) * sqrt(2.0) + radius
        for (angle in listOf(PI / 4.0, 3.0 * PI / 4.0, 5.0 * PI / 4.0, 7.0 * PI / 4.0)) {
            assertEquals(expectedDiag, InkMotion.roundedSquareEdgeRadius(angle, half, radius), 1e-6)
        }
    }

    @Test fun omnidirectionalDropsArriveFromAllFourQuadrantsAndApply2DRecoil() {
        var sawQ1 = false
        var sawQ2 = false
        var sawQ3 = false
        var sawQ4 = false
        var maxAbsY = 0.0
        var maxReactionY = 0.0
        for (step in 0..40) {
            val scene = InkMotion.sceneAt(
                progressFraction = 0.65,
                elapsedMs = InkMotion.REVEAL_MS + 900L + step * 120L,
                seed = 42,
            )
            maxReactionY = maxOf(maxReactionY, abs(scene.reactionY))
            for (drop in scene.drops) {
                if (drop.x > 10.0 && drop.y > 10.0) sawQ1 = true
                if (drop.x < -10.0 && drop.y > 10.0) sawQ2 = true
                if (drop.x < -10.0 && drop.y < -10.0) sawQ3 = true
                if (drop.x > 10.0 && drop.y < -10.0) sawQ4 = true
                maxAbsY = maxOf(maxAbsY, abs(drop.y))
            }
        }
        assertTrue("Expected drops in all four quadrants (top/bottom/left/right), got Q1=$sawQ1 Q2=$sawQ2 Q3=$sawQ3 Q4=$sawQ4",
            sawQ1 && sawQ2 && sawQ3 && sawQ4)
        assertTrue("Expected vertical drop excursion beyond horizontal-only band, got $maxAbsY", maxAbsY > 95.0)
        assertTrue("Expected vertical whale recoil from omnidirectional impacts, got $maxReactionY", maxReactionY > 0.5)
    }

    @Test fun stainAdvancesMonotonicallyFromRevealToCompletion() {
        val early = InkMotion.sceneAt(0.05, InkMotion.REVEAL_MS + 1_200L, seed = 7)
        val mid = InkMotion.sceneAt(0.55, InkMotion.REVEAL_MS + 1_200L, seed = 7)
        val done = InkMotion.sceneAt(1.0, InkMotion.REVEAL_MS + 1_200L, seed = 7)
        assertTrue("Expected stain to increase from early (${early.stain}) to mid (${mid.stain})", mid.stain > early.stain)
        assertEquals(1.0, done.stain, 1e-6)
        assertTrue("Completed scene clears active drops", done.drops.isEmpty())
    }

    @Test fun whaleOutlineParsesAllFourContoursAndDeformsSmoothly() {
        val moves = InkMotion.WHALE_OPS.filterIsInstance<InkMotion.PathOp.Move>()
        assertEquals(4, moves.size)
        val pose = InkMotion.whalePose(2.99)
        val rest = DoubleArray(2)
        val moved = DoubleArray(2)
        InkMotion.deformWhalePoint(18.0, 4.0, contour = 1, pose = pose, strength = 0.0, out = rest)
        assertEquals(18.0, rest[0], 1e-6)
        assertEquals(4.0, rest[1], 1e-6)
        InkMotion.deformWhalePoint(18.0, 4.0, contour = 1, pose = pose, strength = 1.0, out = moved)
        assertTrue("Expected tail point to move under gesture pose", abs(moved[0] - 18.0) + abs(moved[1] - 4.0) > 0.5)
    }

    @Test fun dnfPrepareLogAdvancesSmoothlyAcrossPackages() {
        assertEquals(74, InkMotion.parsePrepareLogProgress("DSHU backup", 72))
        assertEquals(77, InkMotion.parsePrepareLogProgress("DSHU restore", 74))
        assertEquals(80, InkMotion.parsePrepareLogProgress("DSHU packages", 77))
        assertEquals(82, InkMotion.parsePrepareLogProgress("[ 10/78] Installing git-0:2.98.0.aarch64", 80))
        assertEquals(87, InkMotion.parsePrepareLogProgress("[ 39/78] Installing python3-0:3.15.3.aarch64", 82))
        assertEquals(94, InkMotion.parsePrepareLogProgress("[ 78/78] Installing fish-0:4.9.3.aarch64", 87))
        assertEquals(95, InkMotion.parsePrepareLogProgress("DSHU nim", 94))
        assertEquals(97, InkMotion.parsePrepareLogProgress("DSHU verify", 95))
        // Never regresses backward.
        assertEquals(95, InkMotion.parsePrepareLogProgress("[  5/78] Installing foo", 95))
    }

    @Test fun arenaMetricsKeepEveryDropletInsideViewportAcrossAllAspectRatios() {
        val arenas = listOf(
            "16:9 portrait" to (360.0 to 516.0),
            "16:9 landscape" to (640.0 to 276.0),
            "20:9 portrait" to (393.0 to 749.0),
            "21:9 portrait" to (360.0 to 716.0),
            "21:9 landscape" to (840.0 to 276.0),
            "23:9 cover portrait" to (301.0 to 648.0),
            "23:9 cover landscape" to (772.0 to 217.0),
            "ultra-short sliver" to (640.0 to 132.0),
            "widebar 16:10" to (480.0 to 647.0),
            "widebar 3:2" to (524.0 to 661.0),
            "foldable square" to (700.0 to 576.0),
            "tablet 16:10" to (1152.0 to 596.0),
        )
        for ((name, size) in arenas) {
            val (w, h) = size
            val m = InkMotion.arenaMetrics(w, h)
            val halfTile = m.tileSizeDp * 0.5
            assertTrue("$name: tile fits horizontally", m.tileSizeDp < w * 0.6)
            assertTrue("$name: tile fits vertically", m.tileSizeDp < h * 0.6)
            for (progress in listOf(null, 0.15, 0.55, 0.90)) {
                for (step in 0 until 60) {
                    val scene = InkMotion.sceneAt(
                        progressFraction = progress,
                        elapsedMs = InkMotion.REVEAL_MS + 500L + step * 90L,
                        seed = 101,
                        halfTile = halfTile,
                        launchSpanX = m.launchSpanXDp,
                        launchSpanY = m.launchSpanYDp,
                    )
                    for (drop in scene.drops) {
                        if (drop.alpha < 0.05) continue
                        val edgeX = abs(drop.x) + maxOf(drop.along, drop.across)
                        val edgeY = abs(drop.y) + maxOf(drop.along, drop.across)
                        assertTrue(
                            "$name (p=$progress): drop X=$edgeX exceeded half-width ${w / 2.0}",
                            edgeX <= w / 2.0 + 6.0,
                        )
                        assertTrue(
                            "$name (p=$progress): drop Y=$edgeY exceeded half-height ${h / 2.0}",
                            edgeY <= h / 2.0 + 6.0,
                        )
                    }
                }
            }
        }
    }
}
