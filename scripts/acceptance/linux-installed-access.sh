#!/bin/sh
# Run inside a clean DEB/RPM installation as an account other than the package owner.
set -eu
name=deepseek-harness-uncensored
app='/opt/DeepSeek Harness Uncensored'
if [ "$(uname -m)" = aarch64 ]; then
    app='/opt/DeepSeekHarnessUncensored'
fi
entry="/usr/share/applications/$name.desktop"
if [ "$(id -u)" = 0 ]; then
    echo 'Run this check as a non-root desktop user.' >&2
    exit 2
fi
fail() { echo "Linux installation check failed: $*" >&2; exit 1; }
case "${1:-}" in
  installed)
    [ "$(stat -c %u "$app")" = 0 ] || fail "expected root-owned installation at $app"
    [ -r "$app" ] && [ -x "$app" ] || fail "$app"
    for file in "$app/resources/app.asar" "$app/resources/tray.png" "$entry"; do
        [ -f "$file" ] && [ -r "$file" ] && [ -s "$file" ] || fail "$file"
    done
    for file in "$app/$name" "$app/resources/runtime/cli/bin/dsh-uncensored" "$app/resources/runtime/primary-runtime/dependencies/node/bin/node"; do
        [ -f "$file" ] && [ -r "$file" ] && [ -x "$file" ] || fail "$file"
    done
    [ "$(readlink -f "/usr/bin/$name")" = "$app/$name" ] && [ -x "/usr/bin/$name" ] || fail "/usr/bin/$name"
    grep -q "^Icon=$name$" "$entry" || fail "desktop icon reference"
    grep -Fxq 'Name=DeepSeek Harness Uncensored' "$entry" || fail "desktop product name"
    grep -Fq "$app/$name" "$entry" || fail "desktop executable path"
    ;;
  removed)
    for file in "/usr/bin/$name" "/etc/alternatives/$name" "$app/$name" "$entry"; do
        [ ! -e "$file" ] && [ ! -L "$file" ] || fail "remains after removal: $file"
    done
    ;;
  *) echo 'Usage: linux-installed-access.sh installed|removed' >&2; exit 2 ;;
esac
for size in 16 24 32 48 64 128 256 512; do
    icon="/usr/share/icons/hicolor/${size}x${size}/apps/$name.png"
    if [ "$1" = installed ]; then
        [ -f "$icon" ] && [ -r "$icon" ] && [ -s "$icon" ] || fail "$icon"
    else
        [ ! -e "$icon" ] && [ ! -L "$icon" ] || fail "remains after removal: $icon"
    fi
done
echo "Linux $1 access and launcher verified for uid $(id -u)"
