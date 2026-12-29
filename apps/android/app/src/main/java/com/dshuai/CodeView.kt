package com.dshuai

import android.content.Context
import android.graphics.Typeface
import android.net.Uri
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.LinearLayout
import android.widget.TextView
import coil.imageLoader
import coil.request.ImageRequest
import io.github.rosemoe.sora.langs.textmate.TextMateColorScheme
import io.github.rosemoe.sora.langs.textmate.TextMateLanguage
import io.github.rosemoe.sora.widget.CodeEditor
import io.github.rosemoe.sora.widget.EditorSearcher
import io.github.rosemoe.sora.widget.schemes.EditorColorScheme
import io.noties.markwon.AbstractMarkwonPlugin
import io.noties.markwon.Markwon
import io.noties.markwon.MarkwonConfiguration
import io.noties.markwon.ext.tables.TablePlugin
import io.noties.markwon.ext.tasklist.TaskListPlugin
import io.noties.markwon.image.ImageItem
import io.noties.markwon.image.ImagesPlugin
import io.noties.markwon.image.SchemeHandler
import io.noties.markwon.image.destination.ImageDestinationProcessor
import java.nio.file.Files
import java.nio.file.Path
import kotlinx.coroutines.runBlocking
import org.eclipse.tm4e.core.registry.IGrammarSource
import org.eclipse.tm4e.core.registry.IThemeSource

/** Keep editor and preview attached while toggling source, preserving cursor and undo history. */
internal class CodeView(
    context: Context,
    val path: Path,
    document: Document.Text,
    private var palette: Palette,
    private val openLink: (Uri) -> Unit = { openInSystemBrowser(context, it) },
) : LinearLayout(context) {
    val editor: CodeEditor = object : CodeEditor(context) {
        override fun onCreateInputConnection(outAttrs: EditorInfo): android.view.inputmethod.InputConnection? {
            val connection = super.onCreateInputConnection(outAttrs)
            outAttrs.imeOptions = outAttrs.imeOptions or EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_FULLSCREEN
            return connection
        }
    }
    val markdown = grammars[path.toFile().extension.lowercase()] == "markdown"
    var previewing = markdown
        private set
    private val preview = context.label("", palette.ink, 16f)
    private val scroll = android.widget.ScrollView(context).apply { addView(preview) }
    private val grammar = grammars[path.toFile().extension.lowercase()]?.let { language ->
        context.assets.open("syntax/$language.json").bufferedReader().use { it.readText() }
    }

    init {
        orientation = HORIZONTAL
        editor.setLineNumberEnabled(true)
        editor.setTypefaceText(Typeface.MONOSPACE)
        editor.setTextSize(14f)
        editor.isWordwrap = markdown || grammar == null
        editor.setText(document.value)
        item(editor, 0, FILL, 1f)
        val padding = context.dp(16)
        preview.setPadding(padding, padding, padding, padding)
        preview.setTextIsSelectable(true)
        preview.setLineSpacing(0f, 1.26f)
        item(scroll, 0, FILL, 1f)
        theme(palette)
    }

    fun theme(value: Palette) {
        palette = value
        setBackgroundColor(value.paper)
        if (grammar != null) {
            val colors = if (value.dark) listOf("#ffffff", "#151517", "#a8b2c3", "#c4b5fd", "#86efac", "#93c5fd", "#fcd34d")
                else listOf("#0f1115", "#ffffff", "#61666b", "#7e22ce", "#166534", "#1d4ed8", "#9a3412")
            val theme = """
                {"name":"DSHU","settings":[
                 {"settings":{"foreground":"${colors[0]}","background":"${colors[1]}"}},
                 {"scope":"comment","settings":{"foreground":"${colors[2]}"}},
                 {"scope":"keyword,storage","settings":{"foreground":"${colors[3]}"}},
                 {"scope":"string","settings":{"foreground":"${colors[4]}"}},
                 {"scope":"entity.name,entity.other,variable.function","settings":{"foreground":"${colors[5]}"}},
                 {"scope":"constant,support","settings":{"foreground":"${colors[6]}"}}]}
            """.trimIndent()
            fun source() = IThemeSource.fromString(IThemeSource.ContentType.JSON, theme)
            editor.colorScheme = TextMateColorScheme.create(source())
            editor.setEditorLanguage(TextMateLanguage.create(
                IGrammarSource.fromString(IGrammarSource.ContentType.JSON, grammar), source()))
        }
        editor.colorScheme.apply {
            setColor(EditorColorScheme.WHOLE_BACKGROUND, value.paper)
            setColor(EditorColorScheme.LINE_NUMBER_BACKGROUND, value.surface)
            setColor(EditorColorScheme.LINE_NUMBER, value.minor)
            setColor(EditorColorScheme.TEXT_NORMAL, value.ink)
            setColor(EditorColorScheme.SELECTION_INSERT, value.accent)
            setColor(EditorColorScheme.SELECTED_TEXT_BACKGROUND, value.selected)
        }
        preview.setTextColor(value.ink)
        preview.setLinkTextColor(value.accent)
        present(previewing)
    }

    fun present(show: Boolean) {
        previewing = show
        editor.visibility = if (show) GONE else VISIBLE
        scroll.visibility = if (show) VISIBLE else GONE
        if (show) {
            context.getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(editor.windowToken, 0)
        }
        if (!show) return
        val renderer = Markwon.builder(context)
            .usePlugin(TablePlugin.create(context))
            .usePlugin(TaskListPlugin.create(context))
            .usePlugin(MarkdownRenderer.highlighter(palette.dark))
            .usePlugin(ImagesPlugin.create { it.addSchemeHandler(LocalImage(context, path.parent)) })
            .usePlugin(object : AbstractMarkwonPlugin() {
                override fun configureConfiguration(builder: MarkwonConfiguration.Builder) {
                    builder.imageDestinationProcessor(object : ImageDestinationProcessor() {
                        override fun process(destination: String) = "local:" + Uri.encode(destination)
                    })
                    builder.linkResolver { _, link ->
                        val normalized = normalizeAllowedBrowserUrl(link)
                        if (normalized != null) {
                            openLink(Uri.parse(normalized))
                        } else if (link.trim().startsWith("http://", ignoreCase = true) ||
                            link.trim().startsWith("https://", ignoreCase = true)) {
                            context.notice(context.getString(R.string.browser_blocked))
                        }
                    }
                }
            }).build()
        renderer.setMarkdown(preview, editor.text.toString())
    }

    fun find() {
        val query = android.widget.EditText(palette.themed(context)).apply {
            setHint(R.string.search)
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_SEARCH or EditorInfo.IME_FLAG_NO_EXTRACT_UI
        }
        val replacement = android.widget.EditText(palette.themed(context)).apply {
            setHint(R.string.replace)
            isSingleLine = true
            imeOptions = EditorInfo.IME_ACTION_DONE or EditorInfo.IME_FLAG_NO_EXTRACT_UI
        }
        val form = context.column().apply {
            setPadding(context.dp(16), 0, context.dp(16), 0)
            item(query)
            item(replacement)
        }
        val dialog = palette.dialog(context).setTitle(R.string.search).setView(form)
            .setNegativeButton(android.R.string.cancel, null)
            .setNeutralButton(R.string.replace_all, null)
            .setPositiveButton(R.string.next, null).create()
        dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        dialog.show()
        query.requestFocus()
        query.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEARCH && editor.searcher.hasQuery()) {
                editor.searcher.gotoNext()
                true
            } else false
        }
        query.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) = Unit
            override fun afterTextChanged(s: android.text.Editable?) {
                if (s.isNullOrEmpty()) editor.searcher.stopSearch()
                else editor.searcher.search(s.toString(), EditorSearcher.SearchOptions(false, false))
            }
        })
        dialog.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
            if (editor.searcher.hasQuery()) editor.searcher.gotoNext()
        }
        dialog.getButton(android.app.AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
            if (editor.searcher.hasQuery()) {
                editor.searcher.replaceAll(replacement.text.toString())
                dialog.dismiss()
            }
        }
    }
}

/** Markwon calls scheme handlers on its image executor. Only siblings and descendants may be rendered. */
private class LocalImage(private val context: Context, private val directory: Path) : SchemeHandler() {
    override fun supportedSchemes() = setOf("local")
    override fun handle(raw: String, uri: Uri): ImageItem {
        val name = Uri.decode(uri.encodedSchemeSpecificPart)
        val file = directory.resolve(name).toRealPath()
        require(!name.startsWith('/') && file.startsWith(directory.toRealPath()) &&
            Files.isRegularFile(file) && isImage(file) && Files.size(file) <= 16L * 1024 * 1024)
        val request = ImageRequest.Builder(context).data(file.toFile()).size(1280).build()
        val drawable = runBlocking { context.imageLoader.execute(request).drawable }
        return ImageItem.withResult(requireNotNull(drawable))
    }
}
