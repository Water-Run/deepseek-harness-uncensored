#!/usr/bin/bash
set -eu
# Bound V8's old-generation heap on constrained devices so background GC runs
# before Android's low-memory killer ends the whole app. Capable devices keep
# Node's default heap.
heap_args=()
if [ -r /proc/meminfo ]; then
    while read -r key value _; do
        if [ "$key" = "MemTotal:" ]; then
            if [ "$value" -le 4194304 ]; then
                heap_args=(--max-old-space-size=1024)
            elif [ "$value" -le 8388608 ]; then
                heap_args=(--max-old-space-size=2048)
            fi
            break
        fi
    done < /proc/meminfo
fi
exec /usr/bin/node --expose-internals "${heap_args[@]}" /opt/dshu/node_modules/@deepseek-ai/dsh/lib/bin.js "$@"
