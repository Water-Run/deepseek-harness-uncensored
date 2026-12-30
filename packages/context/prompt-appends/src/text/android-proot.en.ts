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

- **Container and privilege limits**: The runtime is a PRoot-hosted Fedora 45 (\`aarch64\` or \`x86_64\`). \`USER=root\` is emulated by PRoot rather than real device root. There is no \`systemd\`, kernel modules, Docker, \`iptables\`, TUN/VPN, or desktop display server (no \`xdg-open\` / X11 / Wayland); do not rely on system daemons, kernel network rewrites, or launching GUI windows.
- **Shared storage and safety**: Home \`~\` and the default workspace \`~/work\` are shared directly with the app's Files and Terminal panels. \`~/.dsh-uncensored\` stores settings, credentials, and session logs; always verify paths before cleanup or overwrite.
- **Bundled offline toolchains**:
  - Languages & compilers: \`gcc\`/\`g++\`, \`cargo\`/\`rustc\`, \`go\`, \`zig\`, \`nim\`, \`python3\`/\`pip\`/\`uv\`/\`ruff\`, \`node\`/\`npm\`, \`lua\`/\`luajit\`, \`ruby\`/\`bundler\`
  - Build & CLI: \`git\`/\`lazygit\`/\`tig\`/\`delta\`, \`cmake\`/\`ninja\`/\`make\`/\`just\`/\`ccache\`/\`pkgconf\`, \`rg\`/\`fd\`/\`fzf\`/\`bat\`/\`eza\`/\`jq\`/\`yq\`, \`fish\`/\`tmux\`/\`nvim\`/\`micro\`/\`btop\`/\`fastfetch\`
  - Reverse & security: \`binutils\` (\`objdump\`/\`readelf\`/\`strings\`/\`nm\`/\`strip\`), \`elfutils\`, \`gdb\`, \`strace\`, \`file\`, \`ncat\`/\`socat\`/\`dig\`/\`whois\`/\`mtr\`/\`iperf3\`/\`lsof\`/\`ssh\`/\`openssl\`/\`gpg\`/\`age\`; Reverse mode ships REA with Node (Ghidra/IDA/Hopper require external configuration); Security isolated proxy runs in userspace without root.
  - Databases & cache: \`sqlite3\`, MariaDB/PostgreSQL clients, \`valkey\` (Redis-compatible server & CLI).
- **Mobile ergonomics**: Users can preview delivered files in the sidebar or open them in Android's built-in viewer, Files panel, system app chooser, and Terminal panel. Mind mobile RAM and battery during heavy builds or scans.`
