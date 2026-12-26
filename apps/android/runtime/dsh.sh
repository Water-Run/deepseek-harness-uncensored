#!/usr/bin/bash
set -eu
exec /usr/bin/node --expose-internals /opt/dshu/node_modules/@deepseek-ai/dsh/lib/bin.js "$@"
