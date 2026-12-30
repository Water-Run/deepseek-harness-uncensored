package com.dshuai

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.os.SystemClock
import android.provider.Settings
import android.view.View
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Hardware-accelerated 360-degree ink-whale canvas for long-running setup and storage tasks.
 * Droplets arc in from every direction around the centered tile, flattening on contact and
 * coalescing into an organic liquid mask that transforms the light whale into dark obsidian ink.
 */
internal class InkProgressView(context: Context, private var palette: Palette) : View(context) {
    private val density = resources.displayMetrics.density
    private val seed = (SystemClock.uptimeMillis().toInt() xor System.identityHashCode(this))
    private var startedAt = 0L
    private var targetPercent: Int? = null
    private var animFrom = 0.0
    private var animTarget = 0.0
    private var animStartedAt = 0L
    private var displayValue = 0.0
    private var active = false
    private var lastReportedPercent: Int? = Int.MIN_VALUE

    /** Invoked only when the rounded determinate percentage (or nullability) changes. */
    var onPercentChanged: ((Int?) -> Unit)? = null

    /** Invoked each frame to drive the slim bottom progress bar without triggering relayout. */
    var onTrackUpdate: ((Double?, Double) -> Unit)? = null

    private val tileRect = RectF()
    private val tilePath = Path()
    private val whalePath = Path()
    private val stainMask = Path()
    private val beadPath = Path()
    private val highlightRect = RectF()
    private val dropMatrix = Matrix()
    private var dropGradient: LinearGradient? = null
    private val stainPoints = FloatArray(InkMotion.STAIN_SAMPLES * 2)
    private val pt0 = DoubleArray(2)
    private val pt1 = DoubleArray(2)
    private val pt2 = DoubleArray(2)

    private val haloPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val tileGlowPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val lightTilePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val lightRimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val darkTilePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val darkRimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val lightWhalePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = 0xFF090B10.toInt()
    }
    private val darkWhalePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        color = Color.WHITE
    }
    private val dropFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val dropRimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val dropHighlightPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
    }

    private var cachedTileSize = -1f
    private var cachedDark = !palette.dark
    private var cachedHaloRadius = -1f

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        whalePath.fillType = Path.FillType.EVEN_ODD
        stainMask.fillType = Path.FillType.EVEN_ODD
    }

    fun theme(value: Palette) {
        palette = value
        cachedDark = !value.dark
        invalidate()
    }

    fun setProgress(percent: Int?, running: Boolean) {
        val now = SystemClock.uptimeMillis()
        val wasActive = active
        active = running
        if (!running) {
            startedAt = 0L
            targetPercent = null
            lastReportedPercent = Int.MIN_VALUE
            return
        }
        if (!wasActive || startedAt == 0L) {
            startedAt = now
            displayValue = (percent ?: 0).toDouble().coerceIn(0.0, 100.0)
            animFrom = displayValue
            animTarget = displayValue
            animStartedAt = now
            lastReportedPercent = Int.MIN_VALUE
        }
        val clamped = percent?.coerceIn(0, 100)
        if (clamped != targetPercent) {
            if (clamped != null) {
                stepProgress(now)
                // Reset immediately when starting a fresh 0% task after a previous 100% run.
                if (clamped < displayValue - 5.0) {
                    displayValue = clamped.toDouble()
                    animFrom = displayValue
                } else {
                    animFrom = displayValue
                }
                animTarget = clamped.toDouble()
                animStartedAt = now
            }
            targetPercent = clamped
        }
        notifyVisual(now)
        invalidate()
    }

    private fun animationsEnabled(): Boolean {
        val scale = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        return scale > 0f
    }

    private fun stepProgress(now: Long) {
        if (targetPercent == null) return
        if (!animationsEnabled()) {
            displayValue = animTarget
            return
        }
        val duration = if (animTarget >= 100.0) 420.0 else 280.0
        val fraction = ((now - animStartedAt) / duration).coerceIn(0.0, 1.0)
        displayValue = animFrom + (animTarget - animFrom) * InkMotion.ease(fraction)
    }

    private fun notifyVisual(now: Long) {
        val pct = targetPercent
        val phase = ((now - startedAt).coerceAtLeast(0L) % 2200L) / 2200.0
        if (pct == null) {
            if (lastReportedPercent != null) {
                lastReportedPercent = null
                onPercentChanged?.invoke(null)
            }
            onTrackUpdate?.invoke(null, phase)
        } else {
            val rounded = displayValue.roundToInt().coerceIn(0, 100)
            if (rounded != lastReportedPercent) {
                lastReportedPercent = rounded
                onPercentChanged?.invoke(rounded)
            }
            onTrackUpdate?.invoke(displayValue / 100.0, phase)
        }
    }

    private fun ensureShaders(halfTile: Float, haloRadius: Float) {
        if (cachedTileSize == halfTile && cachedDark == palette.dark && cachedHaloRadius == haloRadius) return
        cachedTileSize = halfTile
        cachedDark = palette.dark
        cachedHaloRadius = haloRadius

        if (palette.dark) {
            lightTilePaint.shader = LinearGradient(
                -halfTile, -halfTile, halfTile, halfTile,
                intArrayOf(0xFFE4E9F2.toInt(), 0xFFD2DAE8.toInt(), 0xFFC0CADB.toInt()),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP,
            )
            lightRimPaint.strokeWidth = 1f * density
            lightRimPaint.color = 0x48FFFFFF
            lightWhalePaint.color = 0xFF0E1118.toInt()

            darkTilePaint.shader = LinearGradient(
                -halfTile, -halfTile, halfTile, halfTile,
                0xFF1A1F2B.toInt(), 0xFF0A0D14.toInt(),
                Shader.TileMode.CLAMP,
            )
            darkRimPaint.strokeWidth = 1.25f * density
            darkRimPaint.color = 0xFF434D64.toInt()

            shadowPaint.color = 0x64000000
            tileGlowPaint.shader = RadialGradient(
                0f, 0f, halfTile * 1.95f,
                intArrayOf(0x287892C4, 0x124C5D80, Color.TRANSPARENT),
                floatArrayOf(0.45f, 0.78f, 1f),
                Shader.TileMode.CLAMP,
            )
            haloPaint.shader = RadialGradient(
                0f, 0f, haloRadius,
                intArrayOf(0xFF202532.toInt(), 0xFF191C23.toInt(), palette.paper),
                floatArrayOf(0f, 0.52f, 1f),
                Shader.TileMode.CLAMP,
            )
            dropGradient = LinearGradient(-1f, -1f, 1f, 1f, 0xFF66789E.toInt(), 0xFF1F2638.toInt(), Shader.TileMode.CLAMP)
            dropFillPaint.shader = dropGradient
            dropRimPaint.color = 0xB8C2D6F6.toInt()
            dropRimPaint.strokeWidth = 0.95f * density
            dropHighlightPaint.color = 0xDCE8F1FF.toInt()
            dropHighlightPaint.strokeWidth = 0.95f * density
        } else {
            lightTilePaint.shader = LinearGradient(
                -halfTile, -halfTile, halfTile, halfTile,
                intArrayOf(0xFFFFFFFF.toInt(), 0xFFF4F6FA.toInt(), 0xFFE9EDF4.toInt()),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP,
            )
            lightRimPaint.strokeWidth = 1f * density
            lightRimPaint.color = 0xFFD4DAE4.toInt()
            lightWhalePaint.color = 0xFF090B10.toInt()

            darkTilePaint.shader = LinearGradient(
                -halfTile, -halfTile, halfTile, halfTile,
                0xFF1C202B.toInt(), 0xFF080A0F.toInt(),
                Shader.TileMode.CLAMP,
            )
            darkRimPaint.strokeWidth = 1.25f * density
            darkRimPaint.color = 0xFF303644.toInt()

            shadowPaint.color = 0x16090D16
            tileGlowPaint.shader = null
            haloPaint.shader = RadialGradient(
                0f, 0f, haloRadius,
                intArrayOf(0xFFF1F4FA.toInt(), 0xFFF9FAFC.toInt(), palette.paper),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP,
            )
            dropGradient = LinearGradient(-1f, -1f, 1f, 1f, 0xFF282D3C.toInt(), 0xFF050609.toInt(), Shader.TileMode.CLAMP)
            dropFillPaint.shader = dropGradient
            dropRimPaint.color = Color.TRANSPARENT
            dropHighlightPaint.color = 0x6698A6B9
            dropHighlightPaint.strokeWidth = 0.75f * density
        }
    }

    private fun rebuildWhalePath(halfTile: Float, pose: InkMotion.WhalePose, strength: Double) {
        whalePath.reset()
        // Maps apps/desktop/resources/icon.svg rect(32,32,960,960) + translate(157,261) scale(32.5) into [-halfTile, halfTile].
        val tileUnit = (halfTile * 2f) / 960f
        fun tx(gx: Double): Float = ((157.0 + 32.5 * gx - 512.0) * tileUnit).toFloat()
        fun ty(gy: Double): Float = ((261.0 + 32.5 * gy - 512.0) * tileUnit).toFloat()
        for (op in InkMotion.WHALE_OPS) {
            when (op) {
                is InkMotion.PathOp.Move -> {
                    InkMotion.deformWhalePoint(op.x, op.y, op.contour, pose, strength, pt0)
                    whalePath.moveTo(tx(pt0[0]), ty(pt0[1]))
                }
                is InkMotion.PathOp.Line -> {
                    InkMotion.deformWhalePoint(op.x, op.y, op.contour, pose, strength, pt0)
                    whalePath.lineTo(tx(pt0[0]), ty(pt0[1]))
                }
                is InkMotion.PathOp.Cubic -> {
                    InkMotion.deformWhalePoint(op.x1, op.y1, op.contour, pose, strength, pt0)
                    InkMotion.deformWhalePoint(op.x2, op.y2, op.contour, pose, strength, pt1)
                    InkMotion.deformWhalePoint(op.x3, op.y3, op.contour, pose, strength, pt2)
                    whalePath.cubicTo(tx(pt0[0]), ty(pt0[1]), tx(pt1[0]), ty(pt1[1]), tx(pt2[0]), ty(pt2[1]))
                }
                InkMotion.PathOp.Close -> whalePath.close()
            }
        }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return

        val now = SystemClock.uptimeMillis()
        if (startedAt == 0L) startedAt = now
        val animate = active && isShown && animationsEnabled()
        stepProgress(now)
        notifyVisual(now)

        val elapsed = if (animate) now - startedAt else InkMotion.REVEAL_MS + 1_400L
        val arena = InkMotion.arenaMetrics((width / density).toDouble(), (height / density).toDouble())
        val tileSize = (arena.tileSizeDp * density).toFloat()
        val halfTile = tileSize * 0.5f
        val cornerRadius = tileSize * (224f / 960f)
        val launchSpanX = (arena.launchSpanXDp * density).toFloat()
        val launchSpanY = (arena.launchSpanYDp * density).toFloat()
        val haloRadius = (halfTile + min(launchSpanX, launchSpanY) * 1.02f).coerceAtLeast(tileSize)

        ensureShaders(halfTile, haloRadius)

        val progressFraction = targetPercent?.let { displayValue / 100.0 }
        val scene = InkMotion.sceneAt(
            progressFraction = progressFraction,
            elapsedMs = elapsed,
            seed = seed,
            halfTile = arena.tileSizeDp * 0.5,
            launchSpanX = arena.launchSpanXDp,
            launchSpanY = arena.launchSpanYDp,
        )

        val cx = width * 0.5f
        val cy = height * 0.5f

        canvas.save()
        canvas.translate(cx, cy)

        // Subtle ambient radial halo grounds the 360-degree arena in both light and dark themes.
        canvas.drawCircle(0f, 0f, haloRadius, haloPaint)

        // Centered whale tile with 2D recoil from incoming 360-degree impacts.
        val rx = (scene.reactionX * density).toFloat()
        val ry = (scene.reactionY * density).toFloat()
        canvas.save()
        canvas.translate(rx, ry)

        tileRect.set(-halfTile, -halfTile, halfTile, halfTile)
        tilePath.reset()
        tilePath.addRoundRect(tileRect, cornerRadius, cornerRadius, Path.Direction.CW)

        // Soft elevation shadow (and subtle rim back-glow in dark mode) separates the obsidian tile from dark paper.
        if (palette.dark && tileGlowPaint.shader != null) {
            canvas.drawCircle(0f, 0f, halfTile * 1.95f, tileGlowPaint)
        }
        canvas.save()
        canvas.translate(0f, 4f * density)
        canvas.drawPath(tilePath, shadowPaint)
        canvas.restore()

        val pose = InkMotion.whalePose(scene.gestureTime)
        rebuildWhalePath(halfTile, pose, scene.gestureStrength)

        // Base layer: light whale tile (uncovered region).
        if (scene.stain < 0.999) {
            canvas.save()
            canvas.clipPath(tilePath)
            canvas.drawRect(tileRect, lightTilePaint)
            canvas.drawPath(whalePath, lightWhalePaint)
            canvas.restore()
            canvas.drawPath(tilePath, lightRimPaint)
        }

        // Ink layer: dark obsidian tile with white whale, revealed inward from all edges via organic wave mask.
        if (scene.stain > 0.001) {
            canvas.save()
            canvas.clipPath(tilePath)
            if (scene.stain < 0.999) {
                InkMotion.stainContour(scene.stain, scene.time, halfTile.toDouble(), stainPoints)
                stainMask.reset()
                stainMask.addRect(-halfTile * 2f, -halfTile * 2f, halfTile * 2f, halfTile * 2f, Path.Direction.CW)
                stainMask.moveTo(stainPoints[0], stainPoints[1])
                for (i in 1 until InkMotion.STAIN_SAMPLES) {
                    stainMask.lineTo(stainPoints[i * 2], stainPoints[i * 2 + 1])
                }
                stainMask.close()
                canvas.clipPath(stainMask)
            }
            canvas.drawRect(tileRect, darkTilePaint)
            canvas.drawPath(whalePath, darkWhalePaint)
            canvas.restore()
            if (palette.dark || scene.stain >= 0.999) canvas.drawPath(tilePath, darkRimPaint)
        }
        canvas.restore()

        // Flying 360-degree liquid ink beads with directional stretch, impact squish and specular highlight.
        val beadShader = dropGradient
        for (drop in scene.drops) {
            val dx = (drop.x * density).toFloat()
            val dy = (drop.y * density).toFloat()
            val along = (drop.along * density).toFloat()
            val across = (drop.across * density).toFloat()
            if (along < 0.5f || across < 0.5f) continue

            val dropAlpha = (drop.alpha * 255.0).roundToInt().coerceIn(0, 255)
            if (dropAlpha <= 1) continue

            canvas.save()
            canvas.translate(dx, dy)
            canvas.rotate(drop.angleDeg.toFloat())
            val skew = 0.14f
            beadPath.reset()
            beadPath.moveTo(-along, 0f)
            beadPath.cubicTo(-along, -across * (1.33f - skew), along, -across * (1.33f + skew), along, 0f)
            beadPath.cubicTo(along, across * (1.33f + skew), -along, across * (1.33f - skew), -along, 0f)
            beadPath.close()

            if (beadShader != null) {
                dropMatrix.setScale(along, across)
                beadShader.setLocalMatrix(dropMatrix)
            }
            dropFillPaint.alpha = dropAlpha
            canvas.drawPath(beadPath, dropFillPaint)
            if (palette.dark) {
                dropRimPaint.alpha = (dropAlpha * 168) / 255
                canvas.drawPath(beadPath, dropRimPaint)
            }

            highlightRect.set(-0.74f * along, -0.78f * across, 0.74f * along, 0.78f * across)
            dropHighlightPaint.alpha = (dropAlpha * if (palette.dark) 185 else 102) / 255
            canvas.drawArc(highlightRect, 208f, 56f, false, dropHighlightPaint)
            canvas.restore()
        }

        canvas.restore()

        if (animate) postInvalidateOnAnimation()
    }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        super.onVisibilityChanged(changedView, visibility)
        if (visibility == VISIBLE && active) invalidate()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        if (active) invalidate()
    }
}

/**
 * Slim rounded progress bar matching the Windows installer's PaintBar and indeterminate activity
 * runner. Supports both smooth determinate fill [0..1] and cosine-eased indeterminate motion.
 */
internal class ProgressTrackView(context: Context, private var palette: Palette) : View(context) {
    private val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val trackRect = RectF()
    private val fillRect = RectF()
    private var determinate = false
    private var fraction = 0f
    private var indeterminatePhase = 0f

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        theme(palette)
    }

    fun theme(value: Palette) {
        palette = value
        trackPaint.color = if (value.dark) 0xFF2B2F38.toInt() else 0xFFE5E9F0.toInt()
        fillPaint.color = if (value.dark) 0xFFE8EDF5.toInt() else value.ink
        invalidate()
    }

    fun update(fraction: Double?, indeterminatePhase: Double) {
        val nextDet = fraction != null
        val nextFrac = (fraction ?: 0.0).coerceIn(0.0, 1.0).toFloat()
        val nextPhase = indeterminatePhase.coerceIn(0.0, 1.0).toFloat()
        if (nextDet == determinate && nextFrac == this.fraction && nextPhase == this.indeterminatePhase) return
        determinate = nextDet
        this.fraction = nextFrac
        this.indeterminatePhase = nextPhase
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return
        val w = width.toFloat()
        val h = height.toFloat()
        val radius = h * 0.5f
        trackRect.set(0f, 0f, w, h)
        canvas.drawRoundRect(trackRect, radius, radius, trackPaint)
        if (determinate) {
            if (fraction <= 0f) return
            val fillWidth = (w * fraction).coerceAtLeast(h)
            fillRect.set(0f, 0f, min(w, fillWidth), h)
            canvas.drawRoundRect(fillRect, radius, radius, fillPaint)
        } else {
            val seg = w * 0.28f
            val offset = (w - seg) * (0.5f - 0.5f * cos(2.0 * PI * indeterminatePhase).toFloat())
            fillRect.set(offset, 0f, offset + seg, h)
            canvas.drawRoundRect(fillRect, radius, radius, fillPaint)
        }
    }
}
