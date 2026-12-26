package com.dshuai

import android.content.Context
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.widget.ScrollView
import java.io.File

/** Examples contain no line terminator. Insertion leaves execution to the user. */
internal fun Context.showToolbox(palette: Palette, paths: RuntimePaths, insert: (String) -> Unit) {
    val sections = listOf(
        R.string.tools_develop to listOf("node --version", "npm --version", "pnpm --version",
            "python3 --version", "pip --version", "sqlite3 --version"),
        R.string.tools_network to listOf("git --version", "ssh -V", "curl --version", "wget --version", "openssl version"),
        R.string.tools_search to listOf("rg --help", "fd --help", "jq --help", "grep --help", "find --help",
            "sed --help", "gawk --version"),
        R.string.tools_terminal to listOf("bash --version", "tree -L 2", "file --version", "less --version",
            "nano --version", "vim --version", "tmux -V", "htop --version", "tar --version", "zip -v", "unzip -v",
            "gzip --version", "xz --version"),
        R.string.tools_linux to listOf("proot --version", "proot-distro list"),
    )
    val form = column().apply { setPadding(dp(18), dp(4), dp(18), dp(16)) }
    val dialog = palette.dialog(this).setTitle(R.string.toolbox)
        .setView(ScrollView(this).apply { addView(form) })
        .setNegativeButton(android.R.string.cancel, null).create()
    form.item(label(getString(R.string.tools_guide), palette.minor, 13f))
    for ((section, examples) in sections) {
        form.item(label(getString(section), palette.accent, 14f).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setPadding(0, dp(18), 0, dp(8))
        })
        if (section == R.string.tools_linux) form.item(label(getString(R.string.proot_info), palette.minor, 12f))
        for (command in examples) {
            val installed = File(paths.prefix, "bin/" + command.substringBefore(' ')).canExecute()
            val item = button(command, palette) { dialog.dismiss(); insert(command) }
            item.typeface = Typeface.MONOSPACE
            item.gravity = Gravity.CENTER_VERTICAL
            item.round(palette.surface, ripple = true)
            item.isEnabled = installed
            if (!installed) {
                item.setTextColor(palette.minor)
                item.text = getString(R.string.terminal_status, command, getString(R.string.missing_tool))
            }
            form.item(item)
            form.item(View(this), FILL, dp(3))
        }
    }
    dialog.show()
}
