#!/system/bin/sh
# The same profile launcher used by the embedded Web Host.
set -eu
runtime=$(dirname "$0")/..
exec "$PREFIX/bin/node" --expose-internals "$runtime/node_modules/@deepseek-ai/dsh/lib/bin.js" "$@"
