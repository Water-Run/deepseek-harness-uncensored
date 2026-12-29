package com.dshuai

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Pure deterministic geometry and 360-degree ink physics for long-running Android setup and
 * storage operations, modeled after the Windows installer's ink-whale choreography and generalized
 * so droplets attack from every direction around the centered tile.
 */
internal object InkMotion {
    const val ATTACK_LANES = 16
    const val REVEAL_MS = 680L
    const val STAIN_SAMPLES = 72
    private const val TILE_RADIUS_RATIO = 224.0 / 480.0
    private val GESTURE_TIMES = doubleArrayOf(2.99, 2.28, 5.46, 7.48)

    // Balanced 16-lane order around the full circle so early active lanes already cover all quadrants.
    private val LANE_SLOTS = intArrayOf(
        0, 8, 4, 12,
        2, 10, 6, 14,
        1, 9, 5, 13,
        3, 11, 7, 15,
    )

    internal data class Drop(
        val x: Double = 0.0,
        val y: Double = 0.0,
        val along: Double = 0.0,
        val across: Double = 0.0,
        val angleDeg: Double = 0.0,
        val sticks: Boolean = false,
        val contact: Double = 0.0,
        val alpha: Double = 1.0,
    )

    internal data class Scene(
        val stain: Double,
        val time: Double,
        val reactionX: Double,
        val reactionY: Double,
        val gestureTime: Double,
        val gestureStrength: Double,
        val indeterminatePhase: Double,
        val drops: List<Drop>,
    )

    internal data class WhalePose(
        val x: Double,
        val y: Double,
        val pitch: Double,
        val spine: Double,
        val flukes: Double,
        val fin: Double,
    )

    internal data class ArenaMetrics(
        val tileSizeDp: Double,
        val launchSpanXDp: Double,
        val launchSpanYDp: Double,
    )

    /**
     * Fit the centered whale tile and 360-degree elliptical droplet arena inside any viewport
     * aspect ratio (from 23:9 cover screens and 16:9 short landscape to 16:10 tablets) without
     * clipping droplets at the viewport edges.
     */
    internal fun arenaMetrics(widthDp: Double, heightDp: Double): ArenaMetrics {
        val safeW = max(1.0, widthDp)
        val safeH = max(1.0, heightDp)
        val minDim = min(safeW, safeH)
        val minTile = min(76.0, minDim * 0.42)
        val tileSize = (minDim * 0.34).coerceIn(minTile, 122.0)
        val halfTile = tileSize * 0.5
        val pad = min(20.0, minDim * 0.10)
        val spanX = max(12.0, safeW * 0.5 - halfTile - pad).coerceAtMost(halfTile * 2.45)
        val spanY = max(12.0, safeH * 0.5 - halfTile - pad).coerceAtMost(halfTile * 2.45)
        return ArenaMetrics(tileSize, spanX, spanY)
    }

    internal fun ease(x: Double): Double {
        val c = x.coerceIn(0.0, 1.0)
        return c * c * (3.0 - 2.0 * c)
    }

    internal fun ease(t: Double, start: Double, end: Double): Double = ease((t - start) / (end - start))

    private fun pulse(t: Double, start: Double, peak: Double, end: Double): Double =
        ease(t, start, peak) - ease(t, peak, end)

    /** Deterministic 32-bit hash in [0, 1) matching apps/desktop/installer/ink.h. */
    internal fun sample(key: Int): Double {
        var k = key.toUInt()
        k = k xor (k shr 16)
        k *= 0x7feb352du
        k = k xor (k shr 15)
        k *= 0x846ca68bu
        k = k xor (k shr 16)
        return k.toDouble() / 4294967296.0
    }

    /**
     * Exact ray distance from the center of a rounded square of half-size [halfSize] to its
     * boundary at polar angle [theta] radians.
     */
    internal fun roundedSquareEdgeRadius(
        theta: Double,
        halfSize: Double,
        cornerRadius: Double = halfSize * TILE_RADIUS_RATIO,
    ): Double {
        val c = abs(cos(theta))
        val s = abs(sin(theta))
        val r = cornerRadius.coerceIn(0.0, halfSize)
        val inner = halfSize - r
        val flatDist = halfSize / max(c, s).coerceAtLeast(1e-6)
        val hitX = flatDist * c
        val hitY = flatDist * s
        if (hitX <= inner || hitY <= inner) return flatDist
        // Ray intersects the quarter-circle centered at (inner, inner) with radius r.
        val proj = inner * (c + s)
        val disc = proj * proj - (2.0 * inner * inner - r * r)
        return proj + sqrt(max(0.0, disc))
    }

    /**
     * Compute one droplet's 2D flight along approach angle [theta] with a subtle tangential bow,
     * contact flattening against the rounded-square tile edge, and optional absorption or rebound.
     */
    internal fun flight(
        phase: Double,
        theta: Double,
        bow: Double,
        radius: Double,
        sticks: Boolean,
        halfTile: Double,
        launchSpan: Double,
    ): Drop {
        val inbound = min(1.0, phase / 0.49)
        val rebound = ((phase - 0.54) / 0.38).coerceIn(0.0, 1.0)
        val retreat = 1.0 - (1.0 - rebound) * (1.0 - rebound)
        val contact = ease((phase - 0.43) / 0.06) * (1.0 - ease((phase - 0.50) / 0.10))
        val travel = 1.0 - inbound * inbound + if (sticks) 0.0 else retreat
        val reach = if (sticks) halfTile * 0.44 * ease((phase - 0.48) / 0.22) else 0.0
        val edgeR = roundedSquareEdgeRadius(theta, halfTile)
        val radial = edgeR + 0.34 * radius + launchSpan * travel - reach
        val lateral = bow * (sin(inbound * PI) - 1.55 * rebound)

        val cosT = cos(theta)
        val sinT = sin(theta)
        val x = radial * cosT - lateral * sinT
        val y = radial * sinT + lateral * cosT

        // Align the teardrop's major axis with the trajectory; on impact stretch < 1 flattens parallel to the edge.
        val dRadial = if (phase < 0.49) -2.0 * inbound * launchSpan / 0.49
            else if (sticks) -halfTile * 0.44
            else 2.0 * (1.0 - rebound) * launchSpan / 0.38
        val dLateral = if (phase < 0.49) bow * PI * cos(inbound * PI) / 0.49 else -bow * 1.55 / 0.38
        val tangentTilt = atan2(dLateral, max(abs(dRadial), 12.0)) * (1.0 - contact)
        val wobble = Math.toRadians(6.0 * sin(phase * 2.0 * PI)) * (1.0 - contact)
        val angleDeg = Math.toDegrees(theta + tangentTilt + wobble)

        val speed = if (phase < 0.49) inbound else 1.0 - rebound
        val stretch = 1.0 + 0.72 * speed * (1.0 - contact) - 0.46 * contact +
            0.06 * sin(phase * 37.0) * (1.0 - contact)
        val scale = if (sticks) 1.0 - ease((phase - 0.54) / 0.14) else 1.0
        val entryFade = ease(phase / 0.14)
        val exitFade = if (sticks) 1.0 else 1.0 - ease((phase - 0.84) / 0.16)
        return Drop(
            x = x,
            y = y,
            along = radius * stretch * scale,
            across = radius * scale / stretch,
            angleDeg = angleDeg,
            sticks = sticks,
            contact = contact,
            alpha = (entryFade * exitFade).coerceIn(0.0, 1.0),
        )
    }

    /**
     * Evaluate the complete 360-degree animation state at [elapsedMs].
     * When [progressFraction] is null, runs a calm balanced indeterminate orbit without claiming a percentage.
     */
    internal fun sceneAt(
        progressFraction: Double?,
        elapsedMs: Long,
        seed: Int,
        halfTile: Double = 60.0,
        launchSpanX: Double = 148.0,
        launchSpanY: Double = launchSpanX,
    ): Scene {
        val elapsed = max(0L, elapsedMs)
        val reveal = ease(elapsed.toDouble() / REVEAL_MS)
        val determinate = progressFraction != null
        val level = (progressFraction ?: 0.52).coerceIn(0.0, 1.0)
        val arrived = ease((elapsed - REVEAL_MS).toDouble() / 420.0)
        val completed = determinate && level >= 0.999
        val pressure = if (determinate) ease((level - 0.10) / 0.90) * arrived else 0.48 * arrived
        val live = if (completed) 0.0 else 1.0

        val seconds = max(0.0, (elapsed - REVEAL_MS).toDouble()) / 1000.0
        val time = seconds + 15.0 * sample(seed)
        val indeterminatePhase = (elapsed % 2200L) / 2200.0

        val baseStain = if (determinate) {
            if (completed) 1.0 else (1.0 - reveal * (1.0 - 0.88 * ease(level))) * live
        } else {
            val breathing = 0.46 + 0.05 * sin(time * 1.45)
            1.0 - reveal * (1.0 - breathing)
        }

        if (live == 0.0 || elapsed <= REVEAL_MS) {
            return Scene(
                stain = baseStain.coerceIn(0.0, 1.0),
                time = time,
                reactionX = 0.0,
                reactionY = 0.0,
                gestureTime = GESTURE_TIMES[0],
                gestureStrength = 0.0,
                indeterminatePhase = indeterminatePhase,
                drops = emptyList(),
            )
        }

        val cycle = seconds / (2.56 + 0.52 * sample(seed + 11))
        val phase = cycle - floor(cycle)
        val beat = (2.0 * cycle) % 4.0
        val gestureIndex = beat.toInt().coerceIn(0, GESTURE_TIMES.lastIndex)
        val swing = sin(PI * (beat - floor(beat)))
        val gestureStrength = (0.68 + 0.32 * pressure) * live * swing * swing

        var reactionX = 1.6 * sin(phase * 2.0 * PI) * live
        var reactionY = 1.2 * cos(phase * 2.0 * PI * 0.83) * live

        val laneCount = if (determinate) {
            3.0 + ease(level / 0.16) * 3.0 + (ATTACK_LANES - 6) * pressure
        } else {
            10.0 * arrived
        }

        val drops = ArrayList<Drop>(ATTACK_LANES)
        val slotWidth = 2.0 * PI / ATTACK_LANES
        for (i in 0 until ATTACK_LANES) {
            val weight = ease(laneCount - i)
            if (weight <= 0.0) break
            val lane = seed + 7919 * i
            val period = if (i == 0) 2.56 + 0.52 * sample(seed + 11) else 1.32 + 0.88 * sample(lane)
            val turn = if (i == 0) cycle else seconds / period + sample(lane + 1)
            val key = lane + 137 * turn.toInt()
            val step = turn - floor(turn)
            val slot = LANE_SLOTS[i]
            val jitter = (sample(key + 2) - 0.5) * slotWidth * 0.72
            val theta = slot * slotWidth + jitter
            val radius = (if (i < 2) 8.5 else 4.2 + 5.8 * sample(key + 3)) * weight
            val sticks = i > 1 && sample(key + 4) < (if (determinate) 0.72 else 0.58)
            val bow = (32.0 * sample(key + 6) - 16.0) * (halfTile / 60.0)
            val cosT = cos(theta)
            val sinT = sin(theta)
            val sx = max(1.0, launchSpanX)
            val sy = max(1.0, launchSpanY)
            val directionalSpan = 1.0 / sqrt((cosT / sx) * (cosT / sx) + (sinT / sy) * (sinT / sy))
            val drop = flight(step, theta, bow, radius, sticks, halfTile, directionalSpan)
            val kick = ease((step - 0.445) / 0.055) * (1.0 - ease((step - 0.50) / 0.105))
            reactionX -= cosT * kick * radius * 0.25 * live
            reactionY -= sinT * kick * radius * 0.25 * live
            if (drop.along >= 0.35 && drop.across >= 0.35 && drop.alpha > 0.01) drops.add(drop)
        }

        return Scene(
            stain = baseStain.coerceIn(0.0, 1.0),
            time = time,
            reactionX = reactionX.coerceIn(-halfTile * 0.12, halfTile * 0.12),
            reactionY = reactionY.coerceIn(-halfTile * 0.12, halfTile * 0.12),
            gestureTime = GESTURE_TIMES[gestureIndex],
            gestureStrength = gestureStrength,
            indeterminatePhase = indeterminatePhase,
            drops = drops,
        )
    }

    /** Exact pose curve from packages/client/ui-settings-models/src/client/ink-motion.ts. */
    internal fun whalePose(t: Double): WhalePose {
        val wake = pulse(t, 0.24, 1.62, 2.11)
        val recoil = pulse(t, 1.87, 2.28, 2.92) + 0.85 * pulse(t, 3.91, 4.46, 5.22)
        val strike = pulse(t, 2.39, 2.99, 3.82) + 0.78 * pulse(t, 4.66, 5.46, 6.26)
        val sink = pulse(t, 6.34, 6.97, 7.68) + 0.6 * pulse(t, 7.51, 8.18, 8.94)
        val last = pulse(t, 6.97, 7.48, 8.02)
        val swim = pulse(t, 0.12, 1.7, 8.73)
        fun effort(at: Double): Double {
            val u = max(0.0, at - 3.8)
            val strength = ease(at, 3.8, 7.55) * (1.0 - ease(at, 7.61, 8.59))
            return strength * sin(5.8 * u + 1.55 * u * u)
        }
        val struggle = effort(t)
        val surface = pulse(t, 4.45, 5.29, 6.2) + 1.6 * pulse(t, 6.29, 7.47, 8.18)
        val drift = pulse(t, 7.7, 8.38, 8.87)
        val breakFree = pulse(t, 7.97, 8.25, 8.48)
        val seized = pulse(t, 8.23, 8.57, 8.84)
        fun beat(at: Double): Double =
            pulse(at, 1.68, 2.2, 2.54) - pulse(at, 2.26, 2.68, 3.04) +
            pulse(at, 2.75, 3.21, 3.79) - 0.54 * pulse(at, 3.3, 3.81, 4.35) +
            0.87 * pulse(at, 4.01, 4.51, 4.86) - pulse(at, 4.53, 5.13, 5.49) +
            0.82 * pulse(at, 5.14, 5.67, 6.26) - 0.73 * pulse(at, 5.87, 6.34, 6.92) +
            0.73 * pulse(at, 6.46, 7.03, 7.53) - 0.65 * pulse(at, 7.09, 7.6, 8.08) +
            0.36 * pulse(at, 7.81, 8.28, 8.73)
        return WhalePose(
            x = -0.64 * wake + 1.45 * recoil - 2.2 * strike + 1.15 * sink - 0.75 * last + 0.47 * struggle - 1.02 * breakFree + 0.72 * seized,
            y = -0.65 * wake + 1.2 * recoil - 1.36 * strike + 1.27 * sink - 0.65 * last + 0.3 * swim * sin(5.0 * t) -
                1.18 * surface - 0.75 * struggle + 1.15 * drift - 1.65 * breakFree + 0.78 * seized,
            pitch = 8.0 * wake - 14.0 * recoil + 15.0 * strike - 9.0 * sink + 9.0 * last + 7.3 * struggle - 9.0 * drift + 19.0 * breakFree - 11.0 * seized,
            spine = 17.0 * beat(t - 0.06) + 4.2 * sin(t * 5.3) * swim + 14.0 * effort(t - 0.056) + 14.0 * breakFree - 8.0 * seized,
            flukes = 28.0 * beat(t - 0.21) + 7.5 * sin(t * 5.3 - 0.8) * swim + 28.0 * effort(t - 0.119),
            fin = 25.0 * (recoil - strike) + 8.0 * swim * sin(t * 6.0) + 22.0 * effort(t - 0.09),
        )
    }

    /** Transform one control point in the 23.16 × 17.04 DSHU whale coordinate space. */
    internal fun deformWhalePoint(
        px: Double,
        py: Double,
        contour: Int,
        pose: WhalePose,
        strength: Double,
        out: DoubleArray,
    ) {
        if (strength <= 0.0) {
            out[0] = px
            out[1] = py
            return
        }
        val rad = PI / 180.0
        val zoom = 1.0 - 0.095 * min(1.0, abs(pose.pitch) / 14.0 + abs(pose.spine) / 55.0)
        val c = zoom * cos(pose.pitch * rad)
        val s = zoom * sin(pose.pitch * rad)
        var x = px
        var y = py
        fun rotate(cx: Double, cy: Double, degrees: Double) {
            val u = x - cx
            val v = y - cy
            val a = degrees * rad
            val ca = cos(a)
            val sa = sin(a)
            x = cx + u * ca - v * sa
            y = cy + u * sa + v * ca
        }
        if (contour == 1) {
            val tail = ease(px, 12.6, 17.7) * (1.0 - ease(py, 6.0, 11.0))
            rotate(18.3, 5.75, pose.flukes * tail * (1.0 - ease(py, 3.4, 6.2)))
            rotate(15.4, 9.15, pose.spine * tail)
            rotate(14.75, 14.4, pose.fin * ease(px, 14.7, 17.9) * ease(py, 12.9, 14.2))
        }
        val u = x - 11.58
        val v = y - 8.52
        val delay = if (contour == 1) ease(px, 13.0, 18.0) * (1.0 - ease(py, 5.0, 11.0)) else 0.0
        val gain = strength + 0.62 * delay * strength * (1.0 - strength)
        out[0] = px + gain * (11.58 + pose.x + u * c - v * s - px)
        out[1] = py + gain * (8.52 + pose.y + u * s + v * c - py)
    }

    /** Compute the 72-point organic contracting light-patch boundary inside the tile. */
    internal fun stainContour(stain: Double, time: Double, halfTile: Double, outXY: FloatArray) {
        val radius = halfTile * 1.48 * (1.0 - stain.coerceIn(0.0, 1.0))
        val driftX = halfTile * 0.08 * sin(time * 0.93)
        val driftY = halfTile * 0.06 * cos(time * 0.79)
        val rippleScale = min(1.0, 6.0 * stain.coerceIn(0.0, 1.0))
        for (i in 0 until STAIN_SAMPLES) {
            val u = 2.0 * PI * i / STAIN_SAMPLES
            val crest = 0.115 * sin(3.0 * u + 0.92 * time) +
                0.088 * cos(5.0 * u - 1.27 * time) +
                0.056 * sin(7.0 * u + 2.11 * time) +
                0.029 * sin(11.0 * u - 1.6 * time)
            val r = radius * (1.0 + crest * rippleScale)
            outXY[i * 2] = (driftX + r * cos(u)).toFloat()
            outXY[i * 2 + 1] = (driftY + r * sin(u)).toFloat()
        }
    }

    private val DNF_INSTALL_REGEX = Regex("""\[\s*(\d+)\s*/\s*(\d+)\s*]\s+Installing\b""")

    /** Map Fedora setup and upgrade log lines to smooth monotonic progress percentages in [current, 97]. */
    internal fun parsePrepareLogProgress(line: String, current: Int): Int {
        if (line == "DSHU backup") return max(current, 74)
        if (line == "DSHU restore") return max(current, 77)
        if (line == "DSHU packages") return max(current, 80)
        if (line == "DSHU nim") return max(current, 95)
        if (line == "DSHU verify") return max(current, 97)
        val match = DNF_INSTALL_REGEX.find(line)
        if (match != null) {
            val done = match.groupValues[1].toIntOrNull() ?: 0
            val total = match.groupValues[2].toIntOrNull() ?: 0
            if (total > 0) {
                val mapped = 80 + ((done.coerceIn(0, total).toDouble() / total) * 14.0).roundToInt()
                return max(current, mapped.coerceIn(80, 94))
            }
        }
        if (line.startsWith("[") && "Installing " in line) return max(current, 87)
        return current
    }

    internal sealed class PathOp {
        class Move(val contour: Int, val x: Double, val y: Double) : PathOp()
        class Line(val contour: Int, val x: Double, val y: Double) : PathOp()
        class Cubic(
            val contour: Int,
            val x1: Double, val y1: Double,
            val x2: Double, val y2: Double,
            val x3: Double, val y3: Double,
        ) : PathOp()
        object Close : PathOp()
    }

    /** Exact whale silhouette path from apps/desktop/resources/icon.svg (viewBox 1024, transform translate(157,261) scale(32.5)). */
    private const val WHALE_SVG_D =
        "M22.9168 1.43018C22.6713 1.31018 22.5658 1.53918 22.4223 1.65519C22.3733 1.69269 22.3318 1.74169 22.2903 1.78669" +
        "C21.9317 2.1697 21.5127 2.42121 20.9657 2.39121C20.1657 2.34621 19.4827 2.59771 18.8787 3.20973" +
        "C18.7502 2.45521 18.3236 2.0047 17.6746 1.71569C17.3351 1.56568 16.9916 1.41518 16.7536 1.08867" +
        "C16.5876 0.856163 16.5421 0.597155 16.4591 0.341647C16.4061 0.187643 16.3536 0.0301382 16.1761 0.00363739" +
        "C15.9836 -0.0263635 15.9081 0.135141 15.8326 0.270145C15.5306 0.822162 15.4136 1.43018 15.4251 2.0462" +
        "C15.4516 3.43174 16.0366 4.53527 17.1991 5.3203C17.3311 5.4103 17.3651 5.5003 17.3236 5.63181" +
        "C17.2441 5.90231 17.1501 6.16482 17.0671 6.43533C17.0141 6.60784 16.9351 6.64584 16.7501 6.57033" +
        "C16.1121 6.30383 15.5611 5.90931 15.074 5.4328C14.2475 4.63328 13.5 3.75075 12.568 3.05973" +
        "C12.349 2.89822 12.13 2.74822 11.9034 2.60522C10.9524 1.68169 12.028 0.923165 12.277 0.833162" +
        "C12.5375 0.739159 12.3675 0.41615 11.5259 0.42015C10.6844 0.42365 9.91439 0.705658 8.93286 1.08117" +
        "C8.78935 1.13767 8.63835 1.17867 8.48384 1.21267C7.59332 1.04367 6.66829 1.00617 5.70226 1.11517" +
        "C3.88321 1.31768 2.43016 2.1777 1.36213 3.64575C0.0790928 5.4103 -0.222916 7.41536 0.146595 9.50642" +
        "C0.535106 11.7105 1.66014 13.535 3.38869 14.9616C5.18125 16.4406 7.24581 17.1657 9.60138 17.0266" +
        "C11.0319 16.9441 12.6245 16.7526 14.421 15.2321C14.874 15.4576 15.3496 15.5476 16.1381 15.6151" +
        "C16.7456 15.6716 17.3306 15.5851 17.7836 15.4911C18.4931 15.3411 18.4441 14.6841 18.1876 14.5636" +
        "C16.1081 13.595 16.5646 13.9891 16.1496 13.67C17.2061 12.42 18.8202 10.1979 19.3182 7.17235" +
        "C19.3672 6.83834 19.4297 6.36783 19.4222 6.09732C19.4182 5.93231 19.4562 5.86831 19.6447 5.84931" +
        "C20.1657 5.78931 20.6712 5.64681 21.1357 5.3913C22.4833 4.65528 23.0268 3.44624 23.1548 1.9972" +
        "C23.1738 1.77569 23.1508 1.54668 22.9168 1.43018Z" +
        "M11.1749 14.4736C9.15936 12.889 8.18184 12.3675 7.77832 12.39C7.40081 12.4125 7.46881 12.8445 7.55182 13.126" +
        "C7.63882 13.404 7.75182 13.5955 7.91033 13.8396C8.01983 14.0011 8.09533 14.2411 7.80083 14.4216" +
        "C7.15181 14.8231 6.02327 14.2866 5.97027 14.2601C4.65673 13.4865 3.5587 12.4655 2.78467 11.069" +
        "C2.03715 9.72493 1.60314 8.28289 1.53164 6.74384C1.51264 6.37233 1.62214 6.24082 1.99215 6.17332" +
        "C2.47916 6.08332 2.98118 6.06432 3.46769 6.13582C5.52476 6.43633 7.27581 7.35586 8.74385 8.8129" +
        "C9.58188 9.64243 10.2159 10.634 10.8689 11.6025C11.5634 12.631 12.3105 13.611 13.262 14.4146" +
        "C13.598 14.6961 13.866 14.9101 14.1225 15.0681C13.349 15.1546 12.058 15.1731 11.1749 14.4746L11.1749 14.4736Z" +
        "M12.141 8.25988C12.141 8.09488 12.273 7.96338 12.439 7.96338C12.4765 7.96338 12.5105 7.97088 12.541 7.98188" +
        "C12.5825 7.99688 12.6205 8.01938 12.6505 8.05338C12.7035 8.10588 12.7335 8.18088 12.7335 8.25988" +
        "C12.7335 8.42489 12.6015 8.55639 12.4355 8.55639C12.2695 8.55639 12.141 8.42489 12.141 8.25988Z" +
        "M15.1415 9.79893C14.949 9.87793 14.7565 9.94544 14.5715 9.95294C14.2845 9.96794 13.9715 9.85143 13.8015 9.70893" +
        "C13.5375 9.48742 13.3485 9.36342 13.2695 8.97691C13.2355 8.8119 13.2545 8.55639 13.2845 8.40989" +
        "C13.3525 8.09438 13.277 7.89187 13.0545 7.70787C12.8735 7.55786 12.643 7.51636 12.39 7.51636" +
        "C12.2955 7.51636 12.209 7.47486 12.1445 7.44136C12.039 7.38886 11.9519 7.25735 12.035 7.09585" +
        "C12.0615 7.04335 12.19 6.91584 12.22 6.89334C12.5635 6.69784 12.9595 6.76184 13.326 6.90834" +
        "C13.6655 7.04735 13.9225 7.30236 14.292 7.66287C14.6695 8.09838 14.7375 8.21838 14.9525 8.54539" +
        "C15.1225 8.8009 15.277 9.06341 15.3831 9.36392C15.4471 9.55142 15.3641 9.70493 15.1415 9.79893Z"

    internal val WHALE_OPS: List<PathOp> by lazy { parseWhalePath(WHALE_SVG_D) }

    private fun parseWhalePath(d: String): List<PathOp> {
        val tokens = Regex("""[MCLZ]|-?\d+(?:\.\d+)?""").findAll(d).map { it.value }.toList()
        val ops = ArrayList<PathOp>(96)
        var i = 0
        var contour = 0
        while (i < tokens.size) {
            when (val cmd = tokens[i++]) {
                "M" -> {
                    contour++
                    ops.add(PathOp.Move(contour, tokens[i++].toDouble(), tokens[i++].toDouble()))
                }
                "L" -> ops.add(PathOp.Line(contour, tokens[i++].toDouble(), tokens[i++].toDouble()))
                "C" -> ops.add(PathOp.Cubic(
                    contour,
                    tokens[i++].toDouble(), tokens[i++].toDouble(),
                    tokens[i++].toDouble(), tokens[i++].toDouble(),
                    tokens[i++].toDouble(), tokens[i++].toDouble(),
                ))
                "Z" -> ops.add(PathOp.Close)
                else -> error("Unexpected SVG path token: $cmd")
            }
        }
        return ops
    }
}
