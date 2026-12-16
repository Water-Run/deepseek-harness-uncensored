#!/bin/bash

# rpmbuild runs an existing package's %postun after the incoming package's %post.
# Repair the command alternative and AppArmor profile after the transaction so an
# upgrade from a package whose %postun still removes them leaves a usable entry.
if [ ! -x '/opt/DeepSeek Harness Uncensored/deepseek-harness-uncensored' ]; then
    exit 0
fi

if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --install '/usr/bin/deepseek-harness-uncensored' 'deepseek-harness-uncensored' '/opt/DeepSeek Harness Uncensored/deepseek-harness-uncensored' 100 || ln -sf '/opt/DeepSeek Harness Uncensored/deepseek-harness-uncensored' '/usr/bin/deepseek-harness-uncensored'
else
    ln -sf '/opt/DeepSeek Harness Uncensored/deepseek-harness-uncensored' '/usr/bin/deepseek-harness-uncensored'
fi

APPARMOR_PROFILE_SOURCE='/opt/DeepSeek Harness Uncensored/resources/apparmor-profile'
APPARMOR_PROFILE_TARGET='/etc/apparmor.d/deepseek-harness-uncensored'
if [ -f "$APPARMOR_PROFILE_SOURCE" ] && apparmor_status --enabled > /dev/null 2>&1; then
    if apparmor_parser --skip-kernel-load --debug "$APPARMOR_PROFILE_SOURCE" > /dev/null 2>&1; then
        cp -f "$APPARMOR_PROFILE_SOURCE" "$APPARMOR_PROFILE_TARGET"
        if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
            apparmor_parser --replace --write-cache --skip-read-cache "$APPARMOR_PROFILE_TARGET" || true
        fi
    fi
fi
