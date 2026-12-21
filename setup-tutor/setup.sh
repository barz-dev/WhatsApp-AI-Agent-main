#!/usr/bin/env bash
# ==============================================================================
# ONE-CLICK INSTALLER: BARZ LLAMA AGENT (WHATSAPP + OPENCODE)
# Kompatibel: Ubuntu 22.04 / 24.04 / Debian
#
# Pemakaian:
#   bash setup-tutor/setup.sh
#   OWNER_NUMBER=62xxx BOT_NUMBER=62yyy bash setup-tutor/setup.sh
#   SKIP_PAIRING=1 bash setup-tutor/setup.sh
# ==============================================================================
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
USER_HOME="$HOME"
CURRENT_USER="$(whoami)"

OWNER_NUMBER="${OWNER_NUMBER:-}"
BOT_NUMBER="${BOT_NUMBER:-}"
INSTALL_AUTOCLIP="${INSTALL_AUTOCLIP:-1}"
SKIP_PAIRING="${SKIP_PAIRING:-0}"

SUDO=""
if [ "$(id -u)" -ne 0 ]; then
    if command -v sudo >/dev/null 2>&1; then SUDO="sudo"; else
        echo "Error: butuh root atau sudo."; exit 1
    fi
fi

step() { printf '\n\033[1;36m[%s]\033[0m \033[1m%s\033[0m\n' "$1" "$2"; }
ok()   { printf '\033[1;32m  ✓ %s\033[0m\n' "$1"; }
warn() { printf '\033[1;33m  ! %s\033[0m\n' "$1"; }
die()  { printf '\033[1;31m  ✗ %s\033[0m\n' "$1" >&2; exit 1; }
digits() { printf '%s' "$1" | tr -cd '0-9'; }
have_systemd() {
    [ -d /run/systemd/system ] && have_systemd
}

echo "=========================================================="
echo "  MEMULAI SETUP OTOMATIS: BARZ LLAMA AGENT (OPENCODE)"
echo "  Target User: $CURRENT_USER"
echo "  Bot Path   : $BOT_DIR"
echo "=========================================================="

# ------------------------------------------------------------------------------
step "1/9" "Paket dasar OS"
if command -v apt-get >/dev/null 2>&1; then
    $SUDO apt-get update -y
    $SUDO apt-get install -y curl wget git build-essential python3 python3-pip python3-venv ffmpeg jq ca-certificates gnupg
    ok "Paket OS terpasang"
else
    warn "apt-get tidak tersedia; lewati instalasi paket OS"
fi

# ------------------------------------------------------------------------------
step "2/9" "Node.js >= 20.12"
NEED_NODE=0
if command -v node >/dev/null 2>&1; then
    NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
    NODE_MINOR=$(node -p "process.versions.node.split('.')[1]")
    if [ "$NODE_MAJOR" -lt 20 ] || { [ "$NODE_MAJOR" -eq 20 ] && [ "$NODE_MINOR" -lt 12 ]; }; then
        NEED_NODE=1
    fi
else
    NEED_NODE=1
fi
if [ "$NEED_NODE" -eq 1 ]; then
    echo "  Memasang Node.js 22 LTS via NodeSource..."
    curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
    $SUDO bash /tmp/nodesource_setup.sh
    $SUDO apt-get install -y nodejs
fi
ok "Node.js $(node -v)"

# ------------------------------------------------------------------------------
step "3/9" "Google Chrome headless"
if ! command -v google-chrome >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
    wget -q -O - https://dl.google.com/linux/linux_signing_key.pub \
        | gpg --dearmor | $SUDO tee /etc/apt/keyrings/google-chrome.gpg >/dev/null
    echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] http://dl.google.com/linux/chrome/deb/ stable main" \
        | $SUDO tee /etc/apt/sources.list.d/google-chrome.list >/dev/null
    $SUDO apt-get update -y
    $SUDO apt-get install -y google-chrome-stable || $SUDO apt-get install -y chromium || true
fi
CHROME_BIN=$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)
if [ -n "$CHROME_BIN" ] && [ ! -e /opt/google/chrome/chrome ]; then
    $SUDO mkdir -p /opt/google/chrome
    $SUDO ln -sf "$CHROME_BIN" /opt/google/chrome/chrome
fi
ok "Chrome: ${CHROME_BIN:-tidak ditemukan}"

# ------------------------------------------------------------------------------
step "4/9" "Dependensi Node.js (bot + chrome-devtools MCP)"
cd "$BOT_DIR"
if [ -f package-lock.json ]; then
    npm ci --no-audit --no-fund
else
    npm install --no-audit --no-fund
fi
cd "$BOT_DIR/mcp/chrome-devtools"
if [ -f package-lock.json ]; then
    npm ci --no-audit --no-fund
else
    npm install --no-audit --no-fund
fi
cd "$BOT_DIR"
ok "Dependensi npm terpasang"

# ------------------------------------------------------------------------------
step "5/9" "Python venv + dependensi MCP"
VENV_BOT="$USER_HOME/venv-bot"
if [ ! -d "$VENV_BOT" ]; then
    python3 -m venv "$VENV_BOT"
fi
"$VENV_BOT/bin/pip" install --quiet --upgrade pip
"$VENV_BOT/bin/pip" install --quiet httpx mcp
ok "venv-bot siap: $VENV_BOT"

if [ "$INSTALL_AUTOCLIP" = "1" ]; then
    VENV_AUTOCLIP="$USER_HOME/venv-autoclip"
    [ -d "$VENV_AUTOCLIP" ] || python3 -m venv "$VENV_AUTOCLIP"
    "$VENV_AUTOCLIP/bin/pip" install --quiet autoclip-mcp || warn "AutoClip MCP gagal dipasang (opsional)"
fi

# ------------------------------------------------------------------------------
step "6/9" "OpenCode: binary, service, project config"
OPENCODE_BIN="$(command -v opencode 2>/dev/null || true)"
if [ -z "$OPENCODE_BIN" ] && [ -x "$USER_HOME/.opencode/bin/opencode" ]; then
    OPENCODE_BIN="$USER_HOME/.opencode/bin/opencode"
fi
if [ -z "$OPENCODE_BIN" ]; then
    echo "  OpenCode belum terpasang; menjalankan installer resmi..."
    curl -fsSL https://opencode.ai/install | bash || true
    export PATH="$USER_HOME/.opencode/bin:$PATH"
    OPENCODE_BIN="$(command -v opencode 2>/dev/null || true)"
fi
[ -n "$OPENCODE_BIN" ] || die "OpenCode gagal dipasang. Pasang manual: curl -fsSL https://opencode.ai/install | bash"
ok "OpenCode: $("$OPENCODE_BIN" --version 2>/dev/null | head -1)"

"$OPENCODE_BIN" service status >/dev/null 2>&1 || "$OPENCODE_BIN" service start >/dev/null 2>&1 || true
if ! "$OPENCODE_BIN" service status >/dev/null 2>&1; then
    warn "OpenCode service belum merespons; cek dengan: opencode service status"
fi

OC_WORKDIR="${LLAMA_OPENCODE_WORKDIR:-$USER_HOME/.llamalys-opencode}"
mkdir -p "$OC_WORKDIR/.opencode"
PYTHON_BIN="$VENV_BOT/bin/python"
NODE_BIN="$(command -v node)"
CHROME_PATH="${CHROME_PATH:-/opt/google/chrome/chrome}"
[ -x "$CHROME_PATH" ] || CHROME_PATH="$(command -v google-chrome || command -v chromium || echo /opt/google/chrome/chrome)"
OC_TEMPLATE="$BOT_DIR/setup-tutor/templates/opencode/opencode.jsonc"
if [ -f "$OC_TEMPLATE" ]; then
    sed -e "s|{{REPO}}|$BOT_DIR|g" \
        -e "s|{{WORKDIR}}|$OC_WORKDIR|g" \
        -e "s|{{PYTHON}}|$PYTHON_BIN|g" \
        -e "s|{{NODE}}|$NODE_BIN|g" \
        -e "s|{{CHROME}}|$CHROME_PATH|g" \
        "$OC_TEMPLATE" > "$OC_WORKDIR/.opencode/opencode.jsonc"
    ok "Project config: $OC_WORKDIR/.opencode/opencode.jsonc"
fi
( cd "$OC_WORKDIR" && "$OPENCODE_BIN" mcp list 2>/dev/null | grep -E 'wa_control|chrome_devtools' || warn "MCP belum terbaca; akan dibuat ulang oleh bot saat berjalan" )
( cd "$OC_WORKDIR" && "$OPENCODE_BIN" debug agents 2>/dev/null | grep -E 'wa-owner|wa-delegate|wa-user' || true )
echo "  Jika belum ada provider terautentikasi, jalankan: opencode auth login"

# ------------------------------------------------------------------------------
step "7/9" "Konfigurasi Owner + service systemd"
if [ -z "$OWNER_NUMBER" ] && [ -t 0 ]; then
    read -rp "  Nomor WhatsApp Owner (628xxx): " OWNER_NUMBER
fi
OWNER_NUMBER="$(digits "$OWNER_NUMBER")"
if [ -n "$OWNER_NUMBER" ]; then
    node -e "
const fs=require('fs');
const p='$BOT_DIR/control/settings.js';
let s=fs.readFileSync(p,'utf8');
s=s.replace(/global\.owner = \[[^\]]*\]/, 'global.owner = [\"$OWNER_NUMBER\"]');
fs.writeFileSync(p,s);
"
    ok "Owner diset: $OWNER_NUMBER"
else
    warn "Nomor Owner tidak diisi; edit manual control/settings.js"
fi

if have_systemd; then
    sed -e "s|{{SERVICE_USER}}|$CURRENT_USER|g" \
        -e "s|{{USER_HOME}}|$USER_HOME|g" \
        -e "s|{{BOT_DIR}}|$BOT_DIR|g" \
        -e "s|{{NODE_BIN}}|$NODE_BIN|g" \
        "$BOT_DIR/setup-tutor/templates/llamalys-bot.service" | $SUDO tee /etc/systemd/system/llamalys-bot.service >/dev/null
    $SUDO systemctl daemon-reload
    $SUDO systemctl enable llamalys-bot >/dev/null 2>&1 || true
    ok "Unit llamalys-bot.service terpasang"
elif command -v pm2 >/dev/null 2>&1; then
    (cd "$BOT_DIR" && { pm2 restart sena-byte >/dev/null 2>&1 || pm2 start index.js --name sena-byte >/dev/null 2>&1; } && pm2 save >/dev/null 2>&1 || true)
    ok "systemd tidak tersedia; bot dikelola via pm2 (sena-byte)"
else
    warn "systemctl/pm2 tidak tersedia; jalankan bot manual: node index.js"
fi

# ------------------------------------------------------------------------------
step "8/9" "Pairing WhatsApp"
cd "$BOT_DIR"
if [ "$SKIP_PAIRING" = "1" ]; then
    warn "Pairing dilewati (SKIP_PAIRING=1)"
elif [ -f "$BOT_DIR/session/creds.json" ]; then
    ok "Sesi WhatsApp sudah ada; pairing dilewati"
else
    if [ -z "$BOT_NUMBER" ] && [ -t 0 ]; then
        read -rp "  Nomor WhatsApp bot yang akan dipairing (628xxx): " BOT_NUMBER
    fi
    BOT_NUMBER="$(digits "$BOT_NUMBER")"
    if [ -n "$BOT_NUMBER" ] && [ -t 0 ]; then
        echo "  Menjalankan pairing (masukkan kode 8 digit di WhatsApp HP)..."
        if PAIR_ONLY=1 PAIRING_NUMBER="$BOT_NUMBER" node index.js; then
            ok "Pairing selesai"
        else
            warn "Pairing gagal/dibatalkan; kamu bisa ulangi dengan: node index.js"
        fi
    else
        warn "Pairing butuh terminal interaktif. Jalankan nanti: cd $BOT_DIR && node index.js"
    fi
fi

# ------------------------------------------------------------------------------
step "9/9" "Menjalankan bot + verifikasi MCP"
if [ -f "$BOT_DIR/session/creds.json" ]; then
    if have_systemd; then
        $SUDO systemctl restart llamalys-bot
        ok "llamalys-bot berjalan"
    elif command -v pm2 >/dev/null 2>&1; then
        pm2 restart sena-byte >/dev/null 2>&1 || pm2 start "$BOT_DIR/index.js" --name sena-byte >/dev/null 2>&1 || true
        pm2 save >/dev/null 2>&1 || true
        ok "Bot berjalan via pm2"
    else
        warn "Jalankan bot manual: cd $BOT_DIR && node index.js"
    fi

    CONTROL_TOKEN_FILE="$BOT_DIR/control/control_token"
    READY=0
    for _ in $(seq 1 60); do
        if [ -f "$CONTROL_TOKEN_FILE" ]; then
            CODE=$(curl -s -o /dev/null -w '%{http_code}' \
                -H "x-control-token: $(cat "$CONTROL_TOKEN_FILE")" \
                http://127.0.0.1:5685/health || true)
            if [ "$CODE" = "200" ]; then READY=1; break; fi
        fi
        sleep 2
    done
    if [ "$READY" = "1" ]; then
        ok "Control API :5685 online"
        "$VENV_BOT/bin/python" "$BOT_DIR/mcp/smoke_test.py" || warn "Smoke test wa_control gagal (lihat output di atas)"
        python3 "$BOT_DIR/mcp/smoke_test_chrome.py" || warn "Smoke test chrome_devtools gagal (lihat output di atas)"
    else
        warn "Control API belum siap; cek: pm2 logs sena-byte (atau journalctl -u llamalys-bot)"
    fi
else
    warn "Bot belum dijalankan karena sesi WhatsApp belum ada"
fi

echo
echo "=========================================================="
echo "  SETUP SELESAI"
echo "  1. Owner number : $BOT_DIR/control/settings.js"
echo "  2. Jalankan bot : cd $BOT_DIR && node index.js"
echo "  3. Service      : pm2 status  (atau: sudo systemctl status llamalys-bot)"
echo "  4. Cek AI        : /llama opencode status   (dari WhatsApp Owner)"
echo "  Panduan lengkap : $BOT_DIR/setup-tutor/09_SETUP_OPENCODE_ENGINE.md"
echo "=========================================================="
