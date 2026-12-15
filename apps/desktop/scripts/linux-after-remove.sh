#!/bin/bash

# FPM runs this as RPM %postun with the remaining instance count and as Debian
# postrm with an action word. Leave the command alternative and AppArmor profile
# to the incoming package during upgrades; rpmbuild runs the old %postun after
# the new %post.
case "$1" in
    upgrade|failed-upgrade|abort-install|abort-upgrade)
        exit 0
        ;;
esac
if [ -n "$1" ]; then
    case "$1" in
        *[!0-9]*) ;;
        *) [ "$1" -le 0 ] || exit 0 ;;
    esac
fi

# Delete the link to the binary
# update-alternatives --remove <name> <path>: 'path' must be the registered alternative binary,
# not the generic symlink — see https://man7.org/linux/man-pages/man1/update-alternatives.1.html
if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove '${executable}' '/opt/${sanitizedProductName}/${executable}'
else
    rm -f '/usr/bin/${executable}'
fi

APPARMOR_PROFILE_DEST='/etc/apparmor.d/${executable}'

# Remove and unload apparmor profile.
if [ -f "$APPARMOR_PROFILE_DEST" ]; then
  # Unload the profile from the running kernel before deleting the file, so the
  # policy is not left enforced until the next reboot. Mirror the chroot guard
  # used in the after-install script — live AppArmor operations are not
  # meaningful inside a chroot.
  if apparmor_status --enabled > /dev/null 2>&1; then
    if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
      apparmor_parser --remove "$APPARMOR_PROFILE_DEST" || true
    fi
  fi
  rm -f "$APPARMOR_PROFILE_DEST"
fi
