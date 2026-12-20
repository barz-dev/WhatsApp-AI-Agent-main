#!/usr/bin/env bash
# Entrypoint container: siapkan HOME persisten lalu jalankan bot.
set -euo pipefail

export HOME="${HOME:-/data}"
export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"
mkdir -p "$HOME/.config/opencode" "$HOME/.llamalys-opencode"

cd /app

# OpenCode shared service (best effort; binary sudah ada di image).
if ! opencode service status >/dev/null 2>&1; then
    opencode service start >/dev/null 2>&1 || true
fi

# Egg/Pterodactyl dapat mengirim startup command sendiri sebagai argumen.
if [ "$#" -gt 0 ]; then
    exec "$@"
fi

exec node index.js
