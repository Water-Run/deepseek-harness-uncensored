#!/system/bin/sh
# The Android launcher supplies separate arguments for paths and application commands.
set -eu
guest_dir="$1"
shift
export DSHU_LOCAL_LINKS=1
if [ "${PROOT_NO_SECCOMP:-}" = 1 ] && [ -f "$TERMUX__ROOTFS/host/lib/legacy-links.so" ]; then
    set -- "LD_PRELOAD=/opt/dshu/lib/legacy-links.so" "$@"
fi
exec "$PREFIX/bin/proot-distro" login dshu-fedora-45 --isolated \
    --bind "$HOME:$HOME" --bind "$TERMUX__ROOTFS/host:/opt/dshu" --work-dir "$guest_dir" \
    -- /usr/bin/env HOME="$HOME" USER=root SHELL=/usr/bin/fish LANG=C.UTF-8 TERM=xterm-256color \
    COLORTERM=truecolor PATH=/opt/dshu/bin:/usr/local/bin:/usr/bin:/bin \
    XDG_CONFIG_DIRS=/opt/dshu/etc/xdg:/etc/xdg TMPDIR=/tmp \
    DSHU_ANDROID_ENV=1 \
    DSH_UNCENSORED_HOME="$HOME/.dsh-uncensored" DSH_HOME="$HOME/.dsh-uncensored" "$@"
