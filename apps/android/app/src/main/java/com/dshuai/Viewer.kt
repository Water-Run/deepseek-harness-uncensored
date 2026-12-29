package com.dshuai

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.text.TextUtils
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import coil.ImageLoader
import coil.decode.ImageDecoderDecoder
import coil.decode.SvgDecoder
import coil.load
import io.github.rosemoe.sora.event.ContentChangeEvent
import java.nio.file.Path
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.roundToInt

/** Owns one open document and releases background work and codecs on close. */
internal class Viewer(
    private val activity: MainActivity,
    private val store: FileStore,
    private var path: Path,
    private var palette: Palette,
    siblings: List<Path>,
    private val menu: (View, List<Path>) -> Unit,
    private val close: () -> Unit,
) : LinearLayout(activity) {
    private val bar = context.row()
    private val barDivider = context.divider(palette)
    private val body = FrameLayout(context)
    private val pictures = siblings.filter(::isImage)
    private val images by lazy {
        ImageLoader.Builder(context).components {
            add(ImageDecoderDecoder.Factory())
            add(SvgDecoder.Factory())
        }.build()
    }
    private var original = ByteArray(0)
    private var code: CodeView? = null
    private var dirty = false
    private var saving = false
    private var player: ExoPlayer? = null
    private var job: Job? = null
    private var page = 0
    private var pageCount = 0
    private var barHeightDp = 48
    private var saveButton: ImageButton? = null
    val editing get() = code?.previewing == false
    private val title = context.label("", palette.ink).apply {
        setSingleLine()
        ellipsize = TextUtils.TruncateAt.MIDDLE
    }

    init {
        orientation = VERTICAL
        item(bar, FILL, context.dp(48))
        item(barDivider, FILL, context.dp(1))
        item(body, FILL, 0, 1f)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val heightDp = (MeasureSpec.getSize(heightMeasureSpec) / resources.displayMetrics.density).roundToInt()
        val nextHeight = toolbarHeightDp(heightDp)
        if (nextHeight != barHeightDp) {
            barHeightDp = nextHeight
            bar.layoutParams.height = context.dp(barHeightDp)
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    fun theme(value: Palette) {
        palette = value
        bar.layoutParams.height = context.dp(barHeightDp)
        title.textSize = 14f
        setBackgroundColor(value.paper)
        bar.setBackgroundColor(value.paper)
        barDivider.setBackgroundColor(value.hairline)
        title.setTextColor(value.ink)
        code?.theme(value)
        toolbar()
    }

    private fun updateTitle() {
        title.text = if (dirty) context.getString(R.string.file_changed_title, path.fileName) else path.fileName.toString()
        saveButton?.imageTintList = android.content.res.ColorStateList.valueOf(if (dirty) palette.accent else palette.minor)
    }

    private fun toolbar() {
        bar.removeAllViews()
        saveButton = null
        bar.item(context.icon(R.drawable.ic_close, R.string.close, palette) {
            context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(windowToken, 0)
            back()
        }.apply { imageTintList = android.content.res.ColorStateList.valueOf(palette.minor) }, WRAP)
        updateTitle()
        bar.item(title, 0, FILL, 1f)
        code?.let { entry ->
            if (entry.markdown) {
                bar.item(context.button(context.getString(if (entry.previewing) R.string.edit else R.string.preview), palette) {
                    if (!entry.previewing) {
                        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(windowToken, 0)
                    }
                    entry.present(!entry.previewing)
                    toolbar()
                }, WRAP)
            }
            if (editing) {
                val saveBtn = context.icon(R.drawable.ic_save, R.string.save, palette) { save() }.apply {
                    imageTintList = android.content.res.ColorStateList.valueOf(if (dirty) palette.accent else palette.minor)
                }
                saveButton = saveBtn
                bar.item(saveBtn, WRAP)
                bar.item(context.icon(R.drawable.ic_search, R.string.search, palette) { entry.find() }.apply {
                    imageTintList = android.content.res.ColorStateList.valueOf(palette.minor)
                }, WRAP)
            }
        }
        if (pageCount > 0) {
            fun pageButton(symbol: String, label: Int, delta: Int) {
                bar.item(context.button(symbol, palette) { movePreview(delta) }.apply {
                    contentDescription = context.getString(label)
                    isEnabled = page + delta in 0 until pageCount
                    if (!isEnabled) alpha = .4f
                }, WRAP)
            }
            pageButton("‹", R.string.page_back, -1)
            bar.item(context.label(context.getString(R.string.page, page + 1, pageCount), palette.minor), WRAP)
            pageButton("›", R.string.page_forward, 1)
        }
        if (player != null) bar.item(context.button(context.getString(R.string.speed), palette) { speed(bar) }, WRAP)
        bar.item(context.icon(R.drawable.ic_more_horizontal, R.string.actions, palette) { anchor ->
            val entry = code
            if (entry == null || !editing) menu(anchor, listOf(path)) else context.popup(anchor, palette) {
                option(context.getString(R.string.undo)) { if (entry.editor.canUndo()) entry.editor.undo() }
                option(context.getString(R.string.redo)) { if (entry.editor.canRedo()) entry.editor.redo() }
                option(context.getString(R.string.wrap), entry.editor.isWordwrap) { entry.editor.isWordwrap = !entry.editor.isWordwrap }
                option(context.getString(R.string.actions)) { menu(anchor, listOf(path)) }
            }
        }, WRAP)
    }

    fun load() {
        job?.cancel()
        code?.editor?.release()
        code = null
        dirty = false
        body.removeAllViews()
        theme(palette)
        body.addView(context.label(context.getString(R.string.loading), palette.minor).apply { gravity = Gravity.CENTER })
        job = activity.lifecycleScope.launch {
            try {
                val data = withContext(Dispatchers.IO) { readDocument(store.checked(path)) }
                body.removeAllViews()
                when (data) {
                    Document.Picture -> picture()
                    Document.Media -> media()
                    Document.Pdf -> renderPdf(0)
                    Document.Archive -> {
                        val entries = withContext(Dispatchers.IO) { store.archive(path.parent, "list", path.fileName.toString(), emptyList()) }
                        text(context.getString(R.string.list_archive) + "\n\n" + entries)
                    }
                    is Document.Binary -> text(context.resources.getQuantityString(R.plurals.oversize, data.head.size, data.head.size) + "\n\n" + hexSummary(data.head))
                    is Document.Text -> {
                        original = data.bytes
                        val view = CodeView(context, path, data, palette, activity::openBrowser)
                        code = view
                        body.addView(view)
                        view.editor.subscribeEvent(ContentChangeEvent::class.java) { _, _ ->
                            dirty = true
                            updateTitle()
                        }
                    }
                }
                toolbar()
            } catch (cancel: CancellationException) { throw cancel }
            catch (failure: Exception) { showError(failure) }
        }
    }

    private fun text(value: String) {
        val content = context.label(value, palette.ink, 13f).apply {
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
            val inset = context.dp(18)
            setPadding(inset, inset, inset, inset)
        }
        body.addView(ScrollView(context).apply {
            addView(HorizontalScrollView(context).apply { addView(content) })
        })
    }

    private fun showError(failure: Exception) {
        body.removeAllViews()
        text(context.getString(R.string.file_problem, path.fileName) + "\n" + (failure.message ?: failure.javaClass.simpleName))
    }

    private fun picture() {
        val view = PreviewSurface(context, path.fileName.toString(), ::movePreview)
        body.addView(view)
        view.image.load(path.toFile(), images) {
            size(2048)
            listener(onError = { _, result -> if (view.parent != null) showError(result.throwable as? Exception ?: java.io.IOException()) })
        }
    }

    private fun movePreview(delta: Int) {
        if (pageCount > 0) {
            val target = page + delta
            if (target in 0 until pageCount) renderPdf(target)
        } else {
            val index = pictures.indexOf(path)
            val next = pictures.getOrNull(index + delta)
            if (index >= 0 && next != null) {
                path = next
                load()
            }
        }
    }

    private fun renderPdf(index: Int) {
        job?.cancel()
        job = activity.lifecycleScope.launch {
            try {
                val (count, bitmap) = withContext(Dispatchers.IO) {
                    val descriptor = ParcelFileDescriptor.open(path.toFile(), ParcelFileDescriptor.MODE_READ_ONLY)
                    descriptor.use {
                        PdfRenderer(descriptor).use { pdf ->
                            pdf.openPage(index).use { page ->
                                val scale = 2048.0 / maxOf(page.width, page.height)
                                val image = Bitmap.createBitmap((page.width * scale).toInt().coerceAtLeast(1),
                                    (page.height * scale).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
                                image.eraseColor(Color.WHITE)
                                page.render(image, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                                pdf.pageCount to image
                            }
                        }
                    }
                }
                pageCount = count
                body.removeAllViews()
                page = index
                val label = context.getString(R.string.page, page + 1, pageCount)
                body.addView(PreviewSurface(context, label, ::movePreview).apply { image.setImageBitmap(bitmap) })
                toolbar()
            } catch (cancel: CancellationException) { throw cancel }
            catch (failure: Exception) { showError(failure) }
        }
    }

    private fun media() {
        val engine = ExoPlayer.Builder(context).build()
        player = engine
        val view = PlayerView(context)
        view.player = engine
        view.setFullscreenButtonClickListener { full ->
            bar.visibility = if (full) GONE else VISIBLE
            barDivider.visibility = bar.visibility
            activity.fullscreen(full)
        }
        body.addView(view)
        engine.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) { showError(error) }
        })
        engine.setMediaItem(MediaItem.fromUri(Uri.fromFile(path.toFile())))
        engine.prepare()
    }

    private fun speed(anchor: View) = context.popup(anchor, palette) {
        for (rate in listOf(.5f, 1f, 1.25f, 1.5f, 2f)) option("$rate×") { player?.setPlaybackSpeed(rate) }
    }

    private fun save(whenSaved: (() -> Unit)? = null) {
        val entry = code ?: return
        if (saving) return
        val value = entry.editor.text.toString()
        val bytes = value.toByteArray()
        saving = true
        job = activity.lifecycleScope.launch {
            try {
                val saved = withContext(Dispatchers.IO) {
                    store.checkSource(path)
                    saveDocument(path, original, bytes)
                }
                if (saved) {
                    original = bytes
                    dirty = entry.editor.text.toString() != value
                    updateTitle()
                    context.notice(context.getString(R.string.saved))
                    if (!dirty) whenSaved?.invoke()
                } else {
                    palette.dialog(context).setMessage(R.string.conflict)
                        .setNegativeButton(android.R.string.cancel, null).setPositiveButton(R.string.reload) { _, _ -> load() }.show()
                }
            } catch (cancel: CancellationException) { throw cancel }
            catch (failure: Exception) { context.notice(context.getString(R.string.error_io, failure.message)) }
            finally { saving = false }
        }
    }

    fun shortcut(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_ESCAPE) { back(); return true }
        val preview = body.getChildAt(0) as? PreviewSurface
        if (preview != null) return preview.shortcut(event)
        if (!event.isCtrlPressed || !editing) return false
        when (event.keyCode) {
            KeyEvent.KEYCODE_S -> save()
            KeyEvent.KEYCODE_F -> code?.find()
            else -> return false
        }
        return true
    }

    fun back() {
        if (bar.visibility == GONE) {
            activity.fullscreen(false)
            bar.visibility = VISIBLE
            barDivider.visibility = VISIBLE
            return
        }
        context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(windowToken, 0)
        confirmStop(close)
    }

    fun confirmStop(proceed: () -> Unit) {
        if (saving) return
        if (!dirty) return proceed()
        palette.dialog(context).setMessage(context.getString(R.string.unsaved, path.fileName))
            .setPositiveButton(R.string.save) { _, _ -> save(proceed) }
            .setNegativeButton(R.string.discard) { _, _ -> proceed() }
            .setNeutralButton(android.R.string.cancel, null).show()
    }

    fun pause() = player?.pause()

    fun dispose() {
        job?.cancel()
        player?.release()
        player = null
        if (bar.visibility == GONE) activity.fullscreen(false)
        code?.editor?.release()
        if (isImage(path)) images.shutdown()
    }
}
