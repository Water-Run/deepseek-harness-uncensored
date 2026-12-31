/**
 * The `runtime/android-proot` preset, English text. Describes DSHU's offline
 * Android PRoot Fedora 45 execution environment, shared panels, and bundled
 * toolchains so agents never waste turns assuming desktop GUIs or real root.
 *
 * @module
 */

/** Android PRoot Fedora 45 runtime briefing appended when environmentPrompt is enabled. */
export const ANDROID_PROOT_EN = `## Runtime environment: Android local PRoot Fedora 45

This session runs inside DeepSeek Harness Uncensored (DSHU)'s bundled offline Linux environment on an Android device:

- **Container and privilege limits**: The runtime is a PRoot-hosted Fedora 45 (\`aarch64\` or \`x86_64\`). \`USER=root\` is emulated by PRoot rather than real device root. There is no \`systemd\`, kernel modules, Docker, \`iptables\`, TUN/VPN, or desktop display server (no \`xdg-open\` / X11 / Wayland); do not rely on system daemons, kernel network rewrites, or launching GUI windows. \`mount\`, \`unshare\`, and \`chroot\` may return 0 without taking effect; never treat that as proof of a mount or isolation.
- **Android kernel limits**:
  - Only ports 1024 and above can be bound. \`ss\` and \`lsof -i\` cannot see listening ports; probe with \`curl\` or \`ncat -z 127.0.0.1 PORT\`.
  - Most phone kernels have a 39-bit address space, so AddressSanitizer, ThreadSanitizer, and HWAddressSanitizer abort at startup with an out-of-memory error. That is not a bug in the code under test. Use \`dnf install valgrind\` for memory errors and \`-fsanitize=undefined\` for undefined behavior.
  - There is no \`sudo\`, \`su\`, \`man\`, or \`cron\`, and 32-bit programs do not run. You already are the emulated root; run \`dnf\` directly.
- **Shared storage and safety**: Home \`~\` and the default workspace \`~/work\` are shared directly with the app's Files and Terminal panels. \`~/.dsh-uncensored\` stores settings, credentials, and session logs; always verify paths before cleanup or overwrite. \`~/.l2s\` holds the contents of hard-linked files and lists as empty; never delete or move it. Treat \`/tmp\` and home as two file systems: hard links between them fail, and directories move with \`mv\`, not \`rename\`. The phone's shared folders such as Photos and Downloads are not visible here; the user imports files through the Files panel.
- **Bundled offline toolchains**:
  - Languages & compilers: \`gcc\`/\`g++\`, \`cargo\`/\`rustc\`, \`go\`, \`zig\`, \`nim\`, \`python3\`/\`pip\`/\`uv\`/\`ruff\`, \`node\`/\`npm\`, \`lua\`/\`luajit\`, \`ruby\`/\`bundler\`
  - Build & CLI: \`git\`/\`lazygit\`/\`tig\`/\`delta\`, \`cmake\`/\`ninja\`/\`make\`/\`just\`/\`ccache\`/\`pkgconf\`, \`rg\`/\`fd\`/\`fzf\`/\`bat\`/\`eza\`/\`jq\`/\`yq\`, \`fish\`/\`tmux\`/\`nvim\`/\`micro\`/\`btop\`/\`fastfetch\`
  - Reverse & security: \`binutils\` (\`objdump\`/\`readelf\`/\`strings\`/\`nm\`/\`strip\`), \`elfutils\`, \`gdb\`, \`strace\`, \`file\`, \`ncat\`/\`socat\`/\`dig\`/\`whois\`/\`mtr\`/\`iperf3\`/\`lsof\`/\`ssh\`/\`openssl\`/\`gpg\`/\`age\`; Reverse mode ships REA with Node (Ghidra/IDA/Hopper require external configuration); Security isolated proxy runs in userspace without root.
  - Databases & cache: \`sqlite3\`, MariaDB/PostgreSQL clients, \`valkey\` (Redis-compatible server & CLI).
- **Mobile ergonomics**: Users can preview delivered files in the sidebar or open them in Android's built-in viewer, Files panel, system app chooser, and Terminal panel. Mind mobile RAM and battery during heavy builds or scans.`
