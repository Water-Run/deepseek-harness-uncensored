#!/system/bin/sh
# The Android launcher supplies separate arguments for paths and application commands.
set -eu
guest_dir="$1"
shift
# Hard-linked files keep their contents here for the shared home, and in the system's own store for Fedora.
export DSHU_HOME_LINKS="$HOME/.l2s"
mkdir -p "$DSHU_HOME_LINKS"
if [ "${PROOT_NO_SECCOMP:-}" = 1 ] && [ -f "$TERMUX__ROOTFS/host/lib/legacy-links.so" ]; then
    set -- "LD_PRELOAD=/opt/dshu/lib/legacy-links.so" "$@"
fi
# Android SELinux denies stat/opendir on host /sys subtrees, which makes C++ tools such as
# btop throw filesystem_error (EACCES) during startup. Shadow sensor and unreadable /sys
# subtrees with an empty directory while preserving readable CPU topology metadata.
sys_empty="$TERMUX__ROOTFS/tmp/dshu-sys-empty"
mkdir -p "$sys_empty"
if [ -n "${TZ:-}" ]; then
    set -- "TZ=$TZ" "$@"
fi
set -- -- /usr/bin/env HOME="$HOME" USER=root SHELL=/usr/bin/fish LANG=C.UTF-8 TERM=xterm-256color \
    COLORTERM=truecolor PATH=/opt/dshu/bin:/usr/local/bin:/usr/bin:/bin \
    XDG_CONFIG_DIRS=/opt/dshu/etc/xdg:/etc/xdg XDG_DATA_DIRS=/opt/dshu/share:/usr/local/share:/usr/share TMPDIR=/tmp \
    DSHU_ANDROID_ENV=1 \
    DSH_UNCENSORED_HOME="$HOME/.dsh-uncensored" DSH_HOME="$HOME/.dsh-uncensored" "$@"
for sys_path in /sys/devices/system/cpu/cpufreq /sys/devices/virtual/powercap /sys/devices/virtual/thermal \
    /sys/class/drm /sys/class/powercap /sys/class/power_supply /sys/class/thermal /sys/class/hwmon; do
    set -- --bind "$sys_empty:$sys_path" "$@"
done
if [ -r /sys/devices/system/cpu ] && ls /sys/devices/system/cpu >/dev/null 2>&1; then
    set -- --bind /sys/devices/system/cpu:/sys/devices/system/cpu "$@"
fi
for sys_path in /sys/fs/cgroup /sys/class/net /sys/dev/block /sys/block /sys/bus /sys/class /sys/devices; do
    if [ ! -r "$sys_path" ] || ! ls "$sys_path" >/dev/null 2>&1; then
        set -- --bind "$sys_empty:$sys_path" "$@"
    fi
done
exec "$PREFIX/bin/proot-distro" login dshu-fedora-45 --isolated \
    --bind "$HOME:$HOME" --bind "$TERMUX__ROOTFS/host:/opt/dshu" --work-dir "$guest_dir" "$@"
