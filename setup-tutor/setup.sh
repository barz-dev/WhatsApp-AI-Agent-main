#!/usr/bin/env bash
# ==============================================================================
# ONE-CLICK INSTALLER: BARZ SENA AGENT (WHATSAPP + OPENCODE)
# Kompatibel: Ubuntu 22.04 / 24.04 / Debian (amd64 & arm64)
#
# Pemakaian:
#   bash setup-tutor/setup.sh
#   OWNER_NUMBER=62xxx BOT_NUMBER=62yyy bash setup-tutor/setup.sh
#   SKIP_PAIRING=1 bash setup-tutor/setup.sh
#
# Env opsional:
#   USE_PM2=1           paksa bot dikelola pm2 (default: systemd bila tersedia)
#   PM2_NAME=...        nama proses pm2 (default: sena)
#   INSTALL_AUTOCLIP=0  lewati AutoClip MCP
#
# Script ini idempotent: aman dijalankan ulang berkali-kali.
# ==============================================================================
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
USER_HOME="$HOME"
CURRENT_USER="$(whoami)"
ARCH="$(uname -m)"

OWNER_NUMBER="${OWNER_NUMBER:-}"
BOT_NUMBER="${BOT_NUMBER:-}"
INSTALL_AUTOCLIP="${INSTALL_AUTOCLIP:-1}"
SKIP_PAIRING="${SKIP_PAIRING:-0}"
USE_PM2="${USE_PM2:-auto}"
PM2_NAME="${PM2_NAME:-sena}"

SUDO=()
if [ "$(id -u)" -ne 0 ]; then
    if command -v sudo >/dev/null 2>&1; then SUDO=(sudo); else
        echo "Error: butuh root atau sudo."; exit 1
    fi
fi

trap 'status=$?; printf "\n\033[1;31m  ✗ Ada perintah gagal (exit %s) di baris %s.\033[0m\n" "$status" "$LINENO" >&2' ERR

step() { printf '\n\033[1;36m[%s]\033[0m \033[1m%s\033[0m\n' "$1" "$2"; }
ok()   { printf '\033[1;32m  ✓ %s\033[0m\n' "$1"; }
warn() { printf '\033[1;33m  ! %s\033[0m\n' "$1"; }
die()  { printf '\033[1;31m  ✗ %s\033[0m\n' "$1" >&2; exit 1; }
digits() { printf '%s' "$1" | tr -cd '0-9'; }
have_systemd() { [ -d /run/systemd/system ]; }

APT_UPDATED=0
apt_update() {
    if [ "$APT_UPDATED" -eq 1 ]; then return 0; fi
    "${SUDO[@]}" apt-get update -y || warn "apt-get update ada repo bermasalah; lanjut"
    APT_UPDATED=1
}
apt_install() {
    apt_update
    DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y \
        -o Dpkg::Options::=--force-confdef \
        -o Dpkg::Options::=--force-confold "$@"
}

# Pastikan venv sehat: python valid, pip ada (self-heal kalau rusak).
ensure_venv() {
    local venv="$1"
    if [ ! -x "$venv/bin/python" ] || ! "$venv/bin/python" -c 'import sys' >/dev/null 2>&1; then
        warn "venv rusak, dibuat ulang: $venv"
        rm -rf "$venv"
        python3 -m venv "$venv" || return 1
    fi
    if ! "$venv/bin/python" -m pip --version >/dev/null 2>&1; then
        warn "pip tidak ada di $venv, memperbaiki dengan ensurepip..."
        "$venv/bin/python" -m ensurepip --upgrade >/dev/null 2>&1 || true
    fi
    "$venv/bin/python" -m pip --version >/dev/null 2>&1
}

node_is_ok() {
    command -v node >/dev/null 2>&1 || return 1
    node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=12)?0:1)'
}

[ -f "$BOT_DIR/index.js" ] || die "index.js tidak ditemukan di $BOT_DIR (jalankan script dari dalam repo bot)."

echo "=========================================================="
echo "  MEMULAI SETUP OTOMATIS: BARZ SENA AGENT (OPENCODE)"
echo "  Target User : $CURRENT_USER"
echo "  Bot Path    : $BOT_DIR"
echo "  Arsitektur  : $ARCH"
echo "=========================================================="

# ------------------------------------------------------------------------------
step "1/10" "Paket dasar OS"
if command -v apt-get >/dev/null 2>&1; then
    apt_install curl wget git build-essential python3 python3-pip python3-venv \
        ffmpeg jq ca-certificates gnupg unzip
    ok "Paket OS siap"
else
    warn "apt-get tidak tersedia; lewati instalasi paket OS (pastikan dependency sudah ada)"
fi

# ------------------------------------------------------------------------------
step "2/10" "Node.js >= 20.12"
if ! node_is_ok; then
    echo "  Memasang Node.js 22 LTS via NodeSource..."
    curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
    "${SUDO[@]}" bash /tmp/nodesource_setup.sh
    apt_install nodejs
fi
node_is_ok || die "Node.js gagal dipasang / versi terlalu lama."
ok "Node.js $(node -v) • npm $(npm -v)"

# ------------------------------------------------------------------------------
step "3/10" "Google Chrome headless"
CHROME_BIN="$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)"
if [ -z "$CHROME_BIN" ]; then
    case "$ARCH" in
        x86_64|amd64)
            "${SUDO[@]}" install -d -m 0755 /etc/apt/keyrings
            wget -q -O - https://dl.google.com/linux/linux_signing_key.pub \
                | gpg --dearmor | "${SUDO[@]}" tee /etc/apt/keyrings/google-chrome.gpg >/dev/null
            echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] http://dl.google.com/linux/chrome/deb/ stable main" \
                | "${SUDO[@]}" tee /etc/apt/sources.list.d/google-chrome.list >/dev/null
            APT_UPDATED=0
            apt_install google-chrome-stable || apt_install chromium || true
            ;;
        *)
            apt_install chromium || apt_install chromium-browser || true
            ;;
    esac
    CHROME_BIN="$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)"
fi
if [ -n "$CHROME_BIN" ] && [ ! -x /opt/google/chrome/chrome ]; then
    "${SUDO[@]}" mkdir -p /opt/google/chrome
    "${SUDO[@]}" ln -sfn "$CHROME_BIN" /opt/google/chrome/chrome
fi
ok "Chrome: ${CHROME_BIN:-tidak ditemukan (chrome_devtools MCP tidak akan jalan)}"

# ------------------------------------------------------------------------------
step "4/10" "Dependensi Node.js (bot + chrome-devtools MCP)"
install_npm_deps() {
    local dir="$1"
    [ -d "$dir" ] || { warn "Folder tidak ada: $dir"; return 0; }
    ( cd "$dir"
      if [ -f package-lock.json ] && npm ci --no-audit --no-fund; then
          :
      else
          npm install --no-audit --no-fund
      fi
    )
}
install_npm_deps "$BOT_DIR"
install_npm_deps "$BOT_DIR/mcp/chrome-devtools"
ok "Dependensi npm terpasang"

# ------------------------------------------------------------------------------
step "5/10" "Python venv + dependensi MCP"
VENV_BOT="$USER_HOME/venv-bot"
ensure_venv "$VENV_BOT" || die "venv-bot gagal dibuat. Pastikan python3-venv terpasang."
"$VENV_BOT/bin/python" -m pip install --quiet --upgrade pip setuptools wheel
"$VENV_BOT/bin/python" -m pip install --quiet httpx mcp
ok "venv-bot siap: $VENV_BOT"

if [ "$INSTALL_AUTOCLIP" = "1" ]; then
    VENV_AUTOCLIP="$USER_HOME/venv-autoclip"
    if ensure_venv "$VENV_AUTOCLIP"; then
        "$VENV_AUTOCLIP/bin/python" -m pip install --quiet --upgrade pip
        "$VENV_AUTOCLIP/bin/python" -m pip install --quiet autoclip-mcp || warn "AutoClip MCP gagal dipasang (opsional)"
    else
        warn "venv-autoclip gagal disiapkan; AutoClip dilewati"
    fi
fi

# ------------------------------------------------------------------------------
step "6/10" "OpenCode: binary, service, project config"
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

OC_WORKDIR="${SENA_OPENCODE_WORKDIR:-$USER_HOME/.sena-opencode}"
mkdir -p "$OC_WORKDIR/.opencode"
PYTHON_BIN="$VENV_BOT/bin/python"
NODE_BIN="$(command -v node)"
CHROME_PATH="${CHROME_PATH:-/opt/google/chrome/chrome}"
[ -x "$CHROME_PATH" ] || CHROME_PATH="${CHROME_BIN:-/opt/google/chrome/chrome}"
OC_TEMPLATE="$BOT_DIR/setup-tutor/templates/opencode/opencode.jsonc"
OC_CONFIG="$OC_WORKDIR/.opencode/opencode.jsonc"
if [ -f "$OC_TEMPLATE" ]; then
    if [ -f "$OC_CONFIG" ]; then
        cp -a "$OC_CONFIG" "$OC_CONFIG.bak.$(date +%Y%m%d-%H%M%S)"
        ok "Backup config lama: $OC_CONFIG.bak.*"
    fi
    sed -e "s|{{REPO}}|$BOT_DIR|g" \
        -e "s|{{WORKDIR}}|$OC_WORKDIR|g" \
        -e "s|{{PYTHON}}|$PYTHON_BIN|g" \
        -e "s|{{NODE}}|$NODE_BIN|g" \
        -e "s|{{CHROME}}|$CHROME_PATH|g" \
        "$OC_TEMPLATE" > "$OC_CONFIG"
    ok "Project config: $OC_CONFIG"
fi
( cd "$OC_WORKDIR" && "$OPENCODE_BIN" mcp list 2>/dev/null | grep -E 'wa_control|chrome_devtools' || warn "MCP belum terbaca; akan dibuat ulang oleh bot saat berjalan" )
( cd "$OC_WORKDIR" && "$OPENCODE_BIN" debug agents 2>/dev/null | grep -E 'wa-owner|wa-delegate|wa-user' || true )
echo "  Jika belum ada provider terautentikasi, jalankan: opencode auth login"

# ------------------------------------------------------------------------------
step "7/10" "pm2 (process manager global)"
if command -v pm2 >/dev/null 2>&1; then
    ok "pm2 sudah terpasang: $(pm2 -v 2>/dev/null | tail -1)"
else
    echo "  Memasang pm2 global via npm..."
    "${SUDO[@]}" npm install -g pm2 --no-audit --no-fund
    hash -r
    command -v pm2 >/dev/null 2>&1 || die "pm2 gagal dipasang."
    ok "pm2 terpasang: $(pm2 -v 2>/dev/null | tail -1)"
fi

SERVICE_MODE="pm2"
if have_systemd && [ "$USE_PM2" != "1" ]; then
    SERVICE_MODE="systemd"
fi
ok "Mode service bot: $SERVICE_MODE"

# ------------------------------------------------------------------------------
step "8/10" "Konfigurasi Owner + registrasi service"
SETTINGS_FILE="$BOT_DIR/control/settings.js"
if [ ! -f "$SETTINGS_FILE" ] && [ -f "$BOT_DIR/setup-tutor/templates/settings.js" ]; then
    cp "$BOT_DIR/setup-tutor/templates/settings.js" "$SETTINGS_FILE"
fi
if [ -z "$OWNER_NUMBER" ] && [ -t 0 ]; then
    read -rp "  Nomor WhatsApp Owner (628xxx): " OWNER_NUMBER
fi
OWNER_NUMBER="$(digits "$OWNER_NUMBER")"
if [ -n "$OWNER_NUMBER" ] && [ -f "$SETTINGS_FILE" ]; then
    node -e "
const fs=require('fs');
const p=process.argv[1];
let s=fs.readFileSync(p,'utf8');
s=s.replace(/global\.owner = \[[^\]]*\]/, 'global.owner = [\"$OWNER_NUMBER\"]');
fs.writeFileSync(p,s);
" "$SETTINGS_FILE"
    ok "Owner diset: $OWNER_NUMBER"
else
    warn "Nomor Owner tidak diisi; edit manual control/settings.js"
fi

if [ "$SERVICE_MODE" = "systemd" ]; then
    sed -e "s|{{SERVICE_USER}}|$CURRENT_USER|g" \
        -e "s|{{USER_HOME}}|$USER_HOME|g" \
        -e "s|{{BOT_DIR}}|$BOT_DIR|g" \
        -e "s|{{NODE_BIN}}|$NODE_BIN|g" \
        "$BOT_DIR/setup-tutor/templates/sena-bot.service" | "${SUDO[@]}" tee /etc/systemd/system/sena-bot.service >/dev/null
    "${SUDO[@]}" systemctl daemon-reload
    "${SUDO[@]}" systemctl enable sena-bot >/dev/null 2>&1 || true
    ok "Unit sena-bot.service terpasang (systemd)"
    if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then
        pm2 delete "$PM2_NAME" >/dev/null 2>&1 || true
        warn "Proses pm2 '$PM2_NAME' lama dihapus agar tidak dobel dengan systemd"
    fi
else
    if have_systemd && [ -f /etc/systemd/system/sena-bot.service ]; then
        "${SUDO[@]}" systemctl disable --now sena-bot >/dev/null 2>&1 || true
        warn "Service systemd sena-bot dimatikan agar tidak dobel dengan pm2"
    fi
    if have_systemd; then
        "${SUDO[@]}" env PATH="$PATH" pm2 startup systemd -u "$CURRENT_USER" --hp "$USER_HOME" >/dev/null 2>&1 \
            && ok "pm2 startup aktif (bot hidup lagi otomatis saat boot)" \
            || warn "pm2 startup gagal; jalankan manual: sudo pm2 startup"
    fi
    ok "Bot akan dikelola pm2 dengan nama '$PM2_NAME'"
fi

# ------------------------------------------------------------------------------
step "9/10" "Pairing WhatsApp"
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
step "10/10" "Menjalankan bot + verifikasi MCP"
start_bot() {
    if [ "$SERVICE_MODE" = "systemd" ]; then
        "${SUDO[@]}" systemctl restart sena-bot
    else
        ( cd "$BOT_DIR"
          if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then
              pm2 restart "$PM2_NAME" --update-env
          else
              pm2 start index.js --name "$PM2_NAME"
          fi
          pm2 save >/dev/null 2>&1 || true
        )
    fi
}

if [ -f "$BOT_DIR/session/creds.json" ]; then
    if start_bot; then
        ok "Bot dijalankan via $SERVICE_MODE"
    else
        warn "Gagal menjalankan bot via $SERVICE_MODE; cek log di bawah"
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
        SMOKE_CHAT="${SMOKE_CHAT:-}"
        if [ -z "$SMOKE_CHAT" ] && [ -f "$BOT_DIR/session/creds.json" ]; then
            SMOKE_CHAT="$(node -e "try{const c=require('$BOT_DIR/session/creds.json');console.log(c.me?.id||'')}catch(e){}" 2>/dev/null || true)"
        fi
        if [ -n "$SMOKE_CHAT" ]; then
            "$VENV_BOT/bin/python" "$BOT_DIR/mcp/smoke_test.py" --chat "$SMOKE_CHAT" || warn "Smoke test wa_control gagal (lihat output di atas)"
        else
            warn "Smoke test wa_control dilewati (isi SMOKE_CHAT=<group@g.us> untuk mengaktifkan)"
        fi
        if python3 "$BOT_DIR/mcp/smoke_test_chrome.py" >/tmp/sena_chrome_smoke.log 2>&1; then
            ok "Smoke test chrome_devtools lulus"
        else
            warn "Smoke test chrome_devtools gagal (opsional; detail: /tmp/sena_chrome_smoke.log)"
        fi
    else
        warn "Control API belum siap; cek log bot"
    fi
else
    warn "Bot belum dijalankan karena sesi WhatsApp belum ada"
fi

echo
echo "=========================================================="
echo "  SETUP SELESAI"
echo "  1. Owner number : $BOT_DIR/control/settings.js"
echo "  2. Jalankan bot : cd $BOT_DIR && node index.js"
if [ "$SERVICE_MODE" = "systemd" ]; then
    echo "  3. Service      : sudo systemctl status sena-bot"
    echo "  4. Log bot      : sudo journalctl -u sena-bot -f"
else
    echo "  3. Service      : pm2 status ($PM2_NAME)"
    echo "  4. Log bot      : pm2 logs $PM2_NAME"
fi
echo "  5. Cek AI       : /sena opencode status   (dari WhatsApp Owner)"
echo "  Panduan lengkap : $BOT_DIR/setup-tutor/09_SETUP_OPENCODE_ENGINE.md"
echo "=========================================================="
