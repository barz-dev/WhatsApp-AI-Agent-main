#!/usr/bin/env bash
# ==============================================================================
# Pterodactyl/Pelican startup script.
# Dijalankan DI DALAM container, dari /home/container (tanpa root, tanpa apt,
# tanpa systemd). Image harus sudah menyediakan node, python3, chromium,
# ffmpeg, git, dan binary opencode.
# ==============================================================================
set -euo pipefail

cd "$(dirname "$0")/.."
export HOME="${HOME:-/home/container}"
export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"
export CHROME_PATH="${CHROME_PATH:-/usr/bin/chromium}"
export PATH="/usr/local/bin:/usr/bin:/bin:${PATH}"

mkdir -p "$HOME/.config/opencode" "$HOME/.llamalys-opencode"

# Dependensi Node (persisten di volume /home/container).
if [ ! -d node_modules ]; then
    echo "[PTERO] Memasang dependensi bot..."
    npm ci --no-audit --no-fund
fi
if [ ! -d mcp/chrome-devtools/node_modules ]; then
    echo "[PTERO] Memasang dependensi chrome-devtools MCP..."
    ( cd mcp/chrome-devtools && npm ci --no-audit --no-fund )
fi

# Virtualenv Python untuk MCP wa_control.
VENV_PY="$HOME/venv-bot/bin/python"
if [ ! -x "$VENV_PY" ]; then
    echo "[PTERO] Menyiapkan venv-bot..."
    python3 -m venv "$HOME/venv-bot"
    "$HOME/venv-bot/bin/pip" install --quiet --upgrade pip
    "$HOME/venv-bot/bin/pip" install --quiet httpx mcp
fi
export OPENCODE_PYTHON="$VENV_PY"

# Shared service OpenCode.
if ! opencode service status >/dev/null 2>&1; then
    opencode service start >/dev/null 2>&1 || true
fi

echo "[PTERO] Menjalankan LlamalysAgent..."
exec node index.js "$@"
