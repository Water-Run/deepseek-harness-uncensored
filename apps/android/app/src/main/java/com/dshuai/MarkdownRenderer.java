package com.dshuai;

import io.noties.prism4j.Prism4j;
import io.noties.prism4j.annotations.PrismBundle;
import io.noties.markwon.syntax.Prism4jThemeDarkula;
import io.noties.markwon.syntax.Prism4jThemeDefault;
import io.noties.markwon.syntax.SyntaxHighlightPlugin;

/** Markdown code fences use bundled grammars and require no network access. */
@PrismBundle(include = {"java", "kotlin", "python", "javascript", "json", "css", "markup", "sql", "c", "cpp", "go", "yaml"},
    grammarLocatorClassName = ".FenceGrammars")
final class MarkdownRenderer {
    private MarkdownRenderer() {}

    static SyntaxHighlightPlugin highlighter(boolean dark) {
        return SyntaxHighlightPlugin.create(new Prism4j(new FenceGrammars()),
            dark ? Prism4jThemeDarkula.create() : Prism4jThemeDefault.create());
    }
}
