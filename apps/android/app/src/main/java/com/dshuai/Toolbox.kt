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
        R.string.tools_develop to listOf("fish --version", "dsh --version", "node --version", "npm --version", "pnpm --version",
            "python3 --version", "pip --version", "uv --version", "ruff --version", "lua -v", "luajit -v",
            "zig version", "nim --version", "nimble --version", "rustc --version", "cargo --version", "go version",
            "ruby --version", "bundle --version", "gcc --version", "g++ --version", "make --version", "cmake --version",
            "ninja --version", "ccache --version", "gdb --version", "just --version", "sqlite3 --version",
            "psql --version", "mariadb --version", "valkey-server --version", "valkey-cli --version"),
        R.string.tools_network to listOf("git --version", "lazygit --version", "delta --version", "ssh -V",
            "curl --version", "wget --version", "rsync --version", "dig -v", "socat -V", "ncat --version",
            "mtr --version", "iperf3 --version", "openssl version", "age --version"),
        R.string.tools_search to listOf("rg --help", "fd --help", "fzf --version", "bat --version", "eza --version",
            "zoxide --version", "jq --help", "yq --version", "tokei --version", "hyperfine --version",
            "shfmt --version", "grep --help", "find --help", "sed --help", "gawk --version"),
        R.string.tools_terminal to listOf("fastfetch", "neofetch", "btop --version", "htop --version", "nvim --version",
            "micro --version", "tmux -V", "ncdu --version", "duf --version", "lsof -v", "strace --version", "tree -L 2", "tig --version",
            "nano --version", "vi --version", "patch --version", "7z i", "zstd --version", "tar --version",
            "zip -v", "unzip -v", "xz --version", "bc --version"),
        R.string.tools_linux to listOf("cat /etc/fedora-release", "dnf --version", "rpm -qa", "uname -m"),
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
            val name = command.substringBefore(' ')
            val hasBinary = paths.linux?.let {
                File(it, "usr/bin/$name").canExecute() || File(it, "usr/local/bin/$name").canExecute()
            } == true || File(paths.host, "bin/$name").canExecute()
            val gdbMinimalFallback = !hasBinary && name == "gdb" &&
                paths.linux?.let { File(it, "usr/bin/gdb.minimal").canExecute() } == true
            val resolvedCommand = if (gdbMinimalFallback) command.replaceFirst("gdb", "gdb.minimal") else command
            val installed = hasBinary || gdbMinimalFallback
            val item = button(resolvedCommand, palette) { dialog.dismiss(); insert(resolvedCommand) }
            item.typeface = Typeface.MONOSPACE
            item.gravity = Gravity.CENTER_VERTICAL
            item.round(palette.surface, ripple = true)
            item.isEnabled = installed
            if (!installed) {
                item.setTextColor(palette.minor)
                item.text = getString(R.string.terminal_status, resolvedCommand, getString(R.string.missing_tool))
            }
            form.item(item)
            form.item(View(this), FILL, dp(3))
        }
    }
    dialog.show()
}
