#!/usr/bin/env bash
set -Eeuo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
# Kalau script dijalankan dari salinan di luar repo, cari root bot yang benar (ada sena-agent/).
if [ ! -d "$BOT_DIR/sena-agent" ] && [ -d "$BOT_DIR/sena/sena-agent" ]; then BOT_DIR="$BOT_DIR/sena"; fi
if [ ! -d "$BOT_DIR/sena-agent" ] && [ -d "$SCRIPT_DIR/../sena/sena-agent" ]; then BOT_DIR="$(cd "$SCRIPT_DIR/../sena" && pwd)"; fi
SAVED_BOT_NUMBER=""
[ -f "$BOT_DIR/control/bot_number.json" ] && SAVED_BOT_NUMBER="$(grep -oE '"number"[[:space:]]*:[[:space:]]*"[0-9]+"' "$BOT_DIR/control/bot_number.json" 2>/dev/null | grep -oE '[0-9]+' | head -n 1 || true)"
[ -z "$SAVED_BOT_NUMBER" ] && [ -f "$BOT_DIR/.env.sena" ] && SAVED_BOT_NUMBER="$(grep -E '^BOT_NUMBER=' "$BOT_DIR/.env.sena" 2>/dev/null | tail -n 1 | cut -d= -f2 | tr -cd '0-9' || true)"
USER_HOME="$HOME"
CURRENT_USER="$(whoami)"
ARCH="$(uname -m)"
OWNER_NUMBER="${OWNER_NUMBER:-}"
BOT_NUMBER="${BOT_NUMBER:-$SAVED_BOT_NUMBER}"
INSTALL_AUTOCLIP="${INSTALL_AUTOCLIP:-1}"
SKIP_PAIRING="${SKIP_PAIRING:-0}"
USE_PM2="${USE_PM2:-auto}"
PM2_NAME="${PM2_NAME:-sena}"
COLORS=(31 33 32 36 34 35 95 91 93 92 96 94)
get_color() { echo "${COLORS[$(( $(date +%s) % ${#COLORS[@]} ))]}"; }
rainbow() { local txt="$1" out="" i=0; for ((i=0;i<${#txt};i++)); do local ch="${txt:$i:1}"; local col="${COLORS[$(( (i + $(date +%s)) % ${#COLORS[@]} ))]}"; out+="\033[1;${col}m${ch}\033[0m"; done; printf "%b\n" "$out"; }
show_header() {
  clear
  local c1=$(get_color)
  printf "\033[1;%sm" "$c1"
  cat <<'BANNER'
██████╗  █████╗ ██████╗ ███████╗    ██╗   ██╗██████╗ ███████╗
██╔══██╗██╔══██╗██╔══██╗╚══███╔╝    ██║   ██║██╔══██╗██╔════╝
██████╔╝███████║██████╔╝  ███╔╝     ██║   ██║██████╔╝███████╗
██╔══██╗██╔══██║██╔══██╗ ███╔╝      ╚██╗ ██╔╝██╔═══╝ ╚════██║
██████╔╝██║  ██║██║  ██║███████╗     ╚████╔╝ ██║     ███████║
╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═╝╚══════╝      ╚═══╝  ╚═╝     ╚══════╝
BANNER
  printf "\033[0m"
  rainbow "  MiMo Agent - SETUP V5"
  rainbow "  Bot : $BOT_DIR"
}
SUDO=()
if [ "$(id -u)" -ne 0 ]; then
  if command -v sudo >/dev/null 2>&1; then SUDO=(sudo); else echo "Error: butuh root / sudo"; exit 1; fi
fi
ensure_cmd() {
  local cmd="$1" pkg="${2:-$1}"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    if command -v apt-get >/dev/null 2>&1; then DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y "$pkg" >/tmp/sena_auto.log 2>&1 || true; fi
  fi
}
SPIN_PID=""
spin_start() { local msg="$1"; printf '  %-22s [' "$msg"; ( while true; do for c in '⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏'; do col="${COLORS[$(( $(date +%s) % ${#COLORS[@]} ))]}"; printf "\r\033[1;%sm  %-22s [%s]\033[0m" "$col" "$msg" "$c"; sleep 0.08; done; done ) & SPIN_PID=$!; }
spin_stop_ok() { local msg="$1" detail="${2:-}"; kill $SPIN_PID 2>/dev/null || true; wait $SPIN_PID 2>/dev/null || true; local col=$(get_color); printf "\r\033[1;%sm  %-22s [██████████] Berhasil %s\033[0m\n" "$col" "$msg" "$detail"; }
spin_stop_fail() { local msg="$1"; kill $SPIN_PID 2>/dev/null || true; wait $SPIN_PID 2>/dev/null || true; printf '\r\033[1;31m  %-22s [░░░░░░░░░░] Gagal\033[0m\n' "$msg"; }
done_ok() { local col=$(get_color); printf "\033[1;%sm  %-22s [██████████] Berhasil %s\033[0m\n" "$col" "$1" "${2:-}"; }
done_warn() { printf "\033[1;33m  %-22s [████████░░] Lewati %s\033[0m\n" "$1" "${2:-}"; }
trap 'st=$?; [ -n "$SPIN_PID" ] && kill $SPIN_PID 2>/dev/null; [ "$st" -ne 141 ] && [ "$st" -ne 0 ] && printf "\n  ✗ Gagal di baris %s (exit %s)\n" "$LINENO" "$st" >&2; true' ERR
digits() { printf '%s' "$1" | tr -cd '0-9'; }

normalize_phone() {
  local n
  n="$(printf '%s' "$1" | tr -cd '0-9')"
  case "$n" in
    0*) n="62${n#0}" ;;
    8*) n="62$n" ;;
  esac
  printf '%s' "$n"
}
valid_phone() { [[ "$1" =~ ^[0-9]{9,15}$ ]]; }
prompt_phone() {
  local label="$1" saved="${2:-}" value=""
  while true; do
    if [ -n "$saved" ]; then printf '  %s [Enter = %s]: ' "$label" "$saved" >&2
    else printf '  %s: ' "$label" >&2; fi
    read -r value || true
    value="$(normalize_phone "$value")"
    [ -z "$value" ] && value="$saved"
    if valid_phone "$value"; then printf '%s' "$value"; return 0; fi
    printf '  Nomor tidak valid. Contoh: 6281234567890\n' >&2
  done
}
write_env_sena() {
  cat > "$BOT_DIR/.env.sena" <<EOF
OWNER_NUMBER=$OWNER_NUMBER
BOT_NUMBER=$BOT_NUMBER
UV_THREADPOOL_SIZE=$SAFE_THREADS
NODE_OPTIONS=--max-old-space-size=$((MEM_GB > 4 ? 2048 : 1024))
LLAMA_ARG_THREADS=$SAFE_THREADS
LLAMA_ARG_THREADS_BATCH=$SAFE_THREADS
EOF
}

count_cpus() { local list="$1" total=0; IFS=',' read -ra parts <<< "$list"; for p in "${parts[@]}"; do if [[ "$p" == *"-"* ]]; then a="${p%-*}"; b="${p#*-}"; total=$((total + b - a + 1)); else total=$((total+1)); fi; done; echo "$total"; }
show_header
IS_CONTAINER=0
[ -f /.dockerenv ] || [ -f /run/.containerenv ] && IS_CONTAINER=1
grep -qa "docker\|lxc\|kubepods\|pterodactyl" /proc/1/cgroup 2>/dev/null && IS_CONTAINER=1
HAS_SYSTEMD=0; [ -d /run/systemd/system ] && [ "$(ps -p 1 -o comm= 2>/dev/null)" = "systemd" ] && HAS_SYSTEMD=1
ensure_cmd taskset util-linux
ensure_cmd curl curl
ensure_cmd wget wget
ensure_cmd git git
ensure_cmd jq jq
AFFINITY_LIST=""
command -v taskset >/dev/null 2>&1 && AFFINITY_LIST="$(taskset -pc $$ 2>/dev/null | sed 's/.*: //')"
[ -z "$AFFINITY_LIST" ] && [ -f /sys/fs/cgroup/cpuset.cpus ] && AFFINITY_LIST="$(cat /sys/fs/cgroup/cpuset.cpus)"
[ -z "$AFFINITY_LIST" ] && AFFINITY_LIST="0-$(( $(nproc) - 1 ))"
AFFINITY_CPUS="$(count_cpus "$AFFINITY_LIST")"
SAFE_THREADS="$AFFINITY_CPUS"; [ "$SAFE_THREADS" -gt 16 ] && SAFE_THREADS=16
PIDS_MAX="max"; PIDS_CUR="?"; PIDS_TIGHT=0
[ -f /sys/fs/cgroup/pids.max ] && PIDS_MAX="$(cat /sys/fs/cgroup/pids.max)"
[ -f /sys/fs/cgroup/pids.current ] && PIDS_CUR="$(cat /sys/fs/cgroup/pids.current)"
if [ "$PIDS_MAX" != "max" ] && [ "$PIDS_MAX" != "unlimited" ]; then REMAIN=$((PIDS_MAX - PIDS_CUR)); [ "$REMAIN" -lt $((SAFE_THREADS * 4)) ] && PIDS_TIGHT=1; fi
MEM_GB=$(( $(grep MemTotal /proc/meminfo | awk '{print $2}') / 1024 / 1024 ))
[ -f /sys/fs/cgroup/memory.max ] && ML="$(cat /sys/fs/cgroup/memory.max)" && [ "$ML" != "max" ] && MEM_GB=$((ML / 1024 / 1024 / 1024))
spin_start "1. Cek Sistem"
sleep 0.4
[ -f "$BOT_DIR/index.js" ] || { spin_stop_fail "1. Cek Sistem"; echo "  ✗ index.js ga ketemu di $BOT_DIR"; exit 1; }
spin_stop_ok "1. Cek Sistem" "(${AFFINITY_CPUS} CPU, ${MEM_GB}G RAM, PIDS $PIDS_CUR/$PIDS_MAX)"
[ "$PIDS_TIGHT" = "1" ] && printf '     ! PIDS mepet, mode hemat thread: %s thread\n' "$SAFE_THREADS"
spin_start "2. Paket Dasar"
if command -v apt-get >/dev/null 2>&1; then
  "${SUDO[@]}" apt-get update -y >/tmp/sena_apt.log 2>&1 || true
  DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold curl wget git build-essential python3 python3-pip python3-venv ffmpeg jq ca-certificates gnupg unzip util-linux >/tmp/sena_apt.log 2>&1 || true
  spin_stop_ok "2. Paket Dasar"
else spin_stop_ok "2. Paket Dasar" "(apt tidak ada, lewati)"; fi
node_is_ok() { command -v node >/dev/null 2>&1 || return 1; node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>20||(a===20&&b>=12)?0:1)'; }
if node_is_ok; then done_ok "3. Node.js" "($(node -v))"
else
  spin_start "3. Node.js"
  curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh >/tmp/sena_node.log 2>&1
  "${SUDO[@]}" bash /tmp/nodesource_setup.sh >>/tmp/sena_node.log 2>&1
  DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y nodejs >>/tmp/sena_node.log 2>&1 || true
  node_is_ok && spin_stop_ok "3. Node.js" "($(node -v))" || { spin_stop_fail "3. Node.js"; cat /tmp/sena_node.log | tail -20; exit 1; }
fi
CHROME_BIN="$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)"
if [ -n "$CHROME_BIN" ]; then done_ok "4. Chrome" "($CHROME_BIN)"
else
  if [ "$PIDS_TIGHT" = "1" ] && [ "$MEM_GB" -lt 4 ]; then done_warn "4. Chrome" "(RAM kecil + PIDS mepet, dilewati)"
  else
    spin_start "4. Chrome"
    case "$ARCH" in x86_64|amd64)
      "${SUDO[@]}" install -d -m 0755 /etc/apt/keyrings >/dev/null 2>&1
      wget -q -O - https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor | "${SUDO[@]}" tee /etc/apt/keyrings/google-chrome.gpg >/dev/null 2>&1
      echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] http://dl.google.com/linux/chrome/deb/ stable main" | "${SUDO[@]}" tee /etc/apt/sources.list.d/google-chrome.list >/dev/null
      "${SUDO[@]}" apt-get update -y >/tmp/sena_chrome.log 2>&1 || true
      DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y google-chrome-stable >>/tmp/sena_chrome.log 2>&1 || DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y chromium >>/tmp/sena_chrome.log 2>&1 || true ;;
      *) DEBIAN_FRONTEND=noninteractive "${SUDO[@]}" apt-get install -y chromium chromium-browser >>/tmp/sena_chrome.log 2>&1 || true ;;
    esac
    CHROME_BIN="$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)"
    [ -n "$CHROME_BIN" ] && spin_stop_ok "4. Chrome" "($CHROME_BIN)" || spin_stop_ok "4. Chrome" "(tidak ketemu, MCP chrome off)"
  fi
fi
[ -n "$CHROME_BIN" ] && [ ! -x /opt/google/chrome/chrome ] && { "${SUDO[@]}" mkdir -p /opt/google/chrome; "${SUDO[@]}" ln -sfn "$CHROME_BIN" /opt/google/chrome/chrome; }
spin_start "5. Dependensi NPM"
NPM_SKIP=0
if [ -d "$BOT_DIR/node_modules" ] && [ -f "$BOT_DIR/node_modules/.package-lock.json" ]; then
  NPM_SKIP=1
else
  ( cd "$BOT_DIR"; if [ -f package-lock.json ]; then npm ci --no-audit --no-fund >/tmp/sena_npm.log 2>&1 || npm install --no-audit --no-fund >>/tmp/sena_npm.log 2>&1; else npm install --no-audit --no-fund >/tmp/sena_npm.log 2>&1; fi )
fi
if [ -d "$BOT_DIR/mcp/chrome-devtools" ] && [ ! -f "$BOT_DIR/mcp/chrome-devtools/node_modules/.package-lock.json" ]; then ( cd "$BOT_DIR/mcp/chrome-devtools"; npm install --no-audit --no-fund >>/tmp/sena_npm.log 2>&1 || true ); fi
[ "$NPM_SKIP" = "1" ] && spin_stop_ok "5. Dependensi NPM" "(sudah terinstall)" || spin_stop_ok "5. Dependensi NPM"
spin_start "6. Python + Venv"
ensure_cmd python3 python3
VENV_BOT="$USER_HOME/venv-bot"
if [ ! -x "$VENV_BOT/bin/python" ]; then rm -rf "$VENV_BOT"; python3 -m venv "$VENV_BOT" >>/tmp/sena_py.log 2>&1 || true; fi
venv_pkg_ok() { "$1" -c "import $2" >/dev/null 2>&1; }
if [ -x "$VENV_BOT/bin/python" ]; then
  "$VENV_BOT/bin/python" -m pip --version >/dev/null 2>&1 || "$VENV_BOT/bin/python" -m pip install --quiet --upgrade pip >>/tmp/sena_py.log 2>&1 || true
  for _pkg in pip setuptools wheel httpx mcp; do
    if ! venv_pkg_ok "$VENV_BOT/bin/python" "$_pkg"; then
      "$VENV_BOT/bin/python" -m pip install --quiet "$_pkg" >>/tmp/sena_py.log 2>&1 || true
    fi
  done
fi
if [ "$INSTALL_AUTOCLIP" = "1" ]; then
  VENV_AUTOCLIP="$USER_HOME/venv-autoclip"
  [ ! -x "$VENV_AUTOCLIP/bin/python" ] && { rm -rf "$VENV_AUTOCLIP"; python3 -m venv "$VENV_AUTOCLIP" >>/tmp/sena_py.log 2>&1 || true; }
  "$VENV_AUTOCLIP/bin/python" -m pip --version >/dev/null 2>&1 || "$VENV_AUTOCLIP/bin/python" -m pip install --quiet --upgrade pip >>/tmp/sena_py.log 2>&1 || true
  venv_pkg_ok "$VENV_AUTOCLIP/bin/python" autoclip-mcp || "$VENV_AUTOCLIP/bin/python" -m pip install --quiet autoclip-mcp >>/tmp/sena_py.log 2>&1 || true
fi
spin_stop_ok "6. Python + Venv"
spin_start "7. OpenCode"
OPENCODE_BIN="$(command -v opencode 2>/dev/null || true)"
[ -z "$OPENCODE_BIN" ] && [ -x "$USER_HOME/.opencode/bin/opencode" ] && OPENCODE_BIN="$USER_HOME/.opencode/bin/opencode"
if [ -z "$OPENCODE_BIN" ]; then curl -fsSL https://opencode.ai/install | bash >/tmp/sena_opencode.log 2>&1 || true; export PATH="$USER_HOME/.opencode/bin:$PATH"; OPENCODE_BIN="$(command -v opencode 2>/dev/null || true)"; fi
[ -n "$OPENCODE_BIN" ] || { spin_stop_fail "7. OpenCode"; exit 1; }
export UV_THREADPOOL_SIZE="$SAFE_THREADS" NODE_OPTIONS="--max-old-space-size=$((MEM_GB > 4 ? 2048 : 1024))"
if command -v taskset >/dev/null 2>&1; then taskset -c "$AFFINITY_LIST" "$OPENCODE_BIN" service status >/dev/null 2>&1 || taskset -c "$AFFINITY_LIST" "$OPENCODE_BIN" service start >/dev/null 2>&1 || true; else "$OPENCODE_BIN" service status >/dev/null 2>&1 || "$OPENCODE_BIN" service start >/dev/null 2>&1 || true; fi
OC_WORKDIR="${SENA_OPENCODE_WORKDIR:-$USER_HOME/.sena-opencode}"; mkdir -p "$OC_WORKDIR/.opencode"
PYTHON_BIN="$VENV_BOT/bin/python"; NODE_BIN="$(command -v node)"
CHROME_PATH="${CHROME_PATH:-/opt/google/chrome/chrome}"; [ -x "$CHROME_PATH" ] || CHROME_PATH="${CHROME_BIN:-/opt/google/chrome/chrome}"
OC_TEMPLATE="$BOT_DIR/setup-tutor/templates/opencode/opencode.jsonc"; OC_CONFIG="$OC_WORKDIR/.opencode/opencode.jsonc"
if [ -f "$OC_TEMPLATE" ]; then
  [ -f "$OC_CONFIG" ] && cp -a "$OC_CONFIG" "$OC_CONFIG.bak.$(date +%Y%m%d-%H%M%S)"
  sed -e "s|{{REPO}}|$BOT_DIR|g" -e "s|{{WORKDIR}}|$OC_WORKDIR|g" -e "s|{{PYTHON}}|$PYTHON_BIN|g" -e "s|{{NODE}}|$NODE_BIN|g" -e "s|{{CHROME}}|$CHROME_PATH|g" "$OC_TEMPLATE" > "$OC_CONFIG"
fi
spin_stop_ok "7. OpenCode" "($("$OPENCODE_BIN" --version 2>/dev/null | head -1))"
# 7b. OpenCode Auth Login (interaktif): link/kode verifikasi muncul di terminal,
# user verifikasi dulu, proses selesai baru setup lanjut ke step berikutnya.
OC_AUTH_TARGET="${OPENCODE_AUTH_TARGET:-opencode}"
if [ "${SKIP_OPENCODE_AUTH:-0}" = "1" ]; then
  done_warn "7b. OpenCode Auth" "(SKIP_OPENCODE_AUTH=1)"
elif "$OPENCODE_BIN" auth list 2>/dev/null | grep -qi "^${OC_AUTH_TARGET}[[:space:]]"; then
  done_ok "7b. OpenCode Auth" "(sudah login: $OC_AUTH_TARGET)"
elif [ -t 0 ]; then
  echo "  Login OpenCode ($OC_AUTH_TARGET): ikuti link verifikasi yang muncul di bawah ini..."
  echo "  (setup berhenti di sini sampai verifikasi selesai, tidak bisa di-skip di tengah)"
  if "$OPENCODE_BIN" auth login "$OC_AUTH_TARGET"; then
    done_ok "7b. OpenCode Auth" "($OC_AUTH_TARGET terhubung)"
    "$OPENCODE_BIN" service restart >/dev/null 2>&1 || "$OPENCODE_BIN" service start >/dev/null 2>&1 || true
  else
    done_warn "7b. OpenCode Auth" "(gagal/dibatalkan, ulangi nanti: $OPENCODE_BIN auth login $OC_AUTH_TARGET)"
  fi
else
  done_warn "7b. OpenCode Auth" "(butuh terminal interaktif, jalankan: $OPENCODE_BIN auth login $OC_AUTH_TARGET)"
fi
spin_start "8. PM2 + Owner"
if ! command -v pm2 >/dev/null 2>&1; then "${SUDO[@]}" npm install -g pm2 --no-audit --no-fund >/tmp/sena_pm2.log 2>&1; hash -r; fi
command -v pm2 >/dev/null 2>&1 || { spin_stop_fail "8. PM2 + Owner"; exit 1; }
SERVICE_MODE="pm2"; [ "$HAS_SYSTEMD" = "1" ] && [ "$USE_PM2" != "1" ] && [ "$IS_CONTAINER" = "0" ] && SERVICE_MODE="systemd"
spin_stop_ok "8. PM2 + Owner" "(mode: $SERVICE_MODE)"
SETTINGS_FILE="$BOT_DIR/control/settings.js"
[ ! -f "$SETTINGS_FILE" ] && [ -f "$BOT_DIR/setup-tutor/templates/settings.js" ] && cp "$BOT_DIR/setup-tutor/templates/settings.js" "$SETTINGS_FILE"
OWNER_NUMBER="$(normalize_phone "$OWNER_NUMBER")"
if ! valid_phone "$OWNER_NUMBER" && [ -t 0 ]; then OWNER_NUMBER="$(prompt_phone 'Nomor Owner (628xxx)')"; fi
if [ -n "$OWNER_NUMBER" ] && [ -f "$SETTINGS_FILE" ]; then
  node -e "const fs=require('fs');const p=process.argv[1];let s=fs.readFileSync(p,'utf8');s=s.replace(/global\.owner = \[[^\]]*\]/,'global.owner = [\"$OWNER_NUMBER\"]');fs.writeFileSync(p,s);" "$SETTINGS_FILE"
  done_ok "  Owner" "($OWNER_NUMBER)"
else done_warn "  Owner" "(belum diisi, edit control/settings.js)"; fi
BOT_NUMBER="$(normalize_phone "$BOT_NUMBER")"
write_env_sena
if [ "$SERVICE_MODE" = "systemd" ]; then
  sed -e "s|{{SERVICE_USER}}|$CURRENT_USER|g" -e "s|{{USER_HOME}}|$USER_HOME|g" -e "s|{{BOT_DIR}}|$BOT_DIR|g" -e "s|{{NODE_BIN}}|$NODE_BIN|g" "$BOT_DIR/setup-tutor/templates/sena-bot.service" | "${SUDO[@]}" tee /etc/systemd/system/sena-bot.service >/dev/null
  "${SUDO[@]}" systemctl daemon-reload; "${SUDO[@]}" systemctl enable sena-bot >/dev/null 2>&1 || true
  pm2 describe "$PM2_NAME" >/dev/null 2>&1 && pm2 delete "$PM2_NAME" >/dev/null 2>&1 || true
else
  [ "$HAS_SYSTEMD" = "1" ] && [ -f /etc/systemd/system/sena-bot.service ] && "${SUDO[@]}" systemctl disable --now sena-bot >/dev/null 2>&1 || true
  [ "$HAS_SYSTEMD" = "1" ] && "${SUDO[@]}" env PATH="$PATH" pm2 startup systemd -u "$CURRENT_USER" --hp "$USER_HOME" >/dev/null 2>&1 || true
fi
# Tes sesi dulu: creds ada DAN registered -> cukup reconnect, tidak perlu pairing ulang.
SESSION_OK=0
if [ -f "$BOT_DIR/session/creds.json" ] && node -e "try{const c=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));process.exit(c.registered?0:1)}catch(e){process.exit(1)}" "$BOT_DIR/session/creds.json" >/dev/null 2>&1; then SESSION_OK=1; fi
SESI_NUM=""
if [ "$SESSION_OK" = "1" ]; then
  SESI_NUM="$(node -e "try{const c=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));console.log(String(c.me?.id||'').split('@')[0].split(':')[0].replace(/\D/g,''))}catch(e){}" "$BOT_DIR/session/creds.json" 2>/dev/null || true)"
  SESI_NUM="$(normalize_phone "$SESI_NUM")"
fi
SESSION_CHOICE="${MIMO_SESSION_MODE:-}"
if [ "$SKIP_PAIRING" != "1" ] && [ "$SESSION_OK" = "1" ] && [ -t 0 ] && [ -z "$SESSION_CHOICE" ]; then
  echo
  echo "  Sesi lama ditemukan${SESI_NUM:+ untuk nomor bot $SESI_NUM}."
  echo "  1. Pakai sesi lama"
  echo "  2. Pakai nomor bot baru (pairing ulang)"
  while true; do
    printf '  Pilih 1/2 [1]: '; read -r SESSION_CHOICE || true
    SESSION_CHOICE="${SESSION_CHOICE:-1}"
    case "$SESSION_CHOICE" in 1|2|old|new) break ;; *) echo "  Pilihan harus 1 atau 2."; SESSION_CHOICE="" ;; esac
  done
fi
if [ "$SESSION_OK" = "1" ] && { [ "$SESSION_CHOICE" = "2" ] || [ "$SESSION_CHOICE" = "new" ]; }; then
  if [ -t 0 ]; then BOT_NUMBER="$(prompt_phone 'Nomor Bot baru (628xxx)')"
  else BOT_NUMBER="$(normalize_phone "$BOT_NUMBER")"; fi
  if valid_phone "$BOT_NUMBER"; then
    SESSION_BACKUP="$BOT_DIR/session_backup_$(date +%Y%m%d-%H%M%S)"
    mv "$BOT_DIR/session" "$SESSION_BACKUP"
    SESSION_OK=0
    write_env_sena
    done_warn "9. Pairing" "(sesi lama dibackup ke $(basename "$SESSION_BACKUP"), pairing ke nomor baru $BOT_NUMBER)"
  else
    done_warn "9. Pairing" "(nomor bot baru tidak valid, sesi lama tidak diubah)"
    SESSION_CHOICE="1"
  fi
fi
if [ "$SKIP_PAIRING" = "1" ]; then done_warn "9. Pairing" "(SKIP_PAIRING=1)"
elif [ "$SESSION_OK" = "1" ]; then
  [ -n "$SESI_NUM" ] && BOT_NUMBER="$SESI_NUM"
  write_env_sena
  done_ok "9. Pairing" "(sesi lama terdaftar${SESI_NUM:+: $SESI_NUM}, reconnect saja)"
else
  [ -f "$BOT_DIR/session/creds.json" ] && done_warn "9. Pairing" "(sesi ada tapi tidak valid/logout — pairing ulang)"
  BOT_NUMBER="$(normalize_phone "$BOT_NUMBER")"
  if ! valid_phone "$BOT_NUMBER" && [ -t 0 ]; then BOT_NUMBER="$(prompt_phone 'Nomor Bot (628xxx)')"; fi
  write_env_sena
  if valid_phone "$BOT_NUMBER" && [ -t 0 ]; then
    echo "  Pairing MiMo Agent ke nomor bot $BOT_NUMBER - masukkan kode 8 digit di WA HP..."
    if (cd "$BOT_DIR" && PAIR_ONLY=1 MIMO_SKIP_WIZARD=1 OWNER_NUMBER="$OWNER_NUMBER" PAIRING_NUMBER="$BOT_NUMBER" BOT_NUMBER="$BOT_NUMBER" node index.js); then
      done_ok "9. Pairing" "(terhubung ke $BOT_NUMBER)"
      write_env_sena
    else done_warn "9. Pairing" "(gagal, ulangi: cd $BOT_DIR && node index.js)"; fi
  else done_warn "9. Pairing" "(butuh nomor bot + terminal, atau set BOT_NUMBER lalu jalankan ulang setup.sh)"; fi
fi
spin_start "10. Jalankan Bot"
start_bot() {
  if [ "$SERVICE_MODE" = "systemd" ]; then "${SUDO[@]}" systemctl restart sena-bot
  else
    ( cd "$BOT_DIR"
      if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then pm2 restart "$PM2_NAME" --update-env >/dev/null 2>&1
      else
        if command -v taskset >/dev/null 2>&1; then pm2 start "taskset -c $AFFINITY_LIST node index.js" --name "$PM2_NAME" --env UV_THREADPOOL_SIZE="$SAFE_THREADS" >/dev/null 2>&1
        else pm2 start index.js --name "$PM2_NAME" --env UV_THREADPOOL_SIZE="$SAFE_THREADS" >/dev/null 2>&1; fi
      fi
      pm2 save >/dev/null 2>&1 || true )
  fi
}
if [ -f "$BOT_DIR/session/creds.json" ]; then
  start_bot && spin_stop_ok "10. Jalankan Bot" "(via $SERVICE_MODE, $AFFINITY_CPUS CPU)"
  CONTROL_TOKEN_FILE="$BOT_DIR/control/control_token"; READY=0
  for _ in $(seq 1 30); do
    [ -f "$CONTROL_TOKEN_FILE" ] && CODE=$(curl -s -o /dev/null -w '%{http_code}' -H "x-control-token: $(cat "$CONTROL_TOKEN_FILE")" http://127.0.0.1:5685/health || true) && [ "$CODE" = "200" ] && { READY=1; break; }; sleep 2
  done
  [ "$READY" = "1" ] && done_ok "  Control API" "(:5685 online)" || done_warn "  Control API" "(belum siap, cek pm2 logs)"
else spin_stop_ok "10. Jalankan Bot" "(sesi belum ada, pairing dulu)"; fi
echo
PM2_NAME="${PM2_NAME:-sena}"
rainbow "=========================================================="
rainbow "  MiMo Agent - SETUP SELESAI"
rainbow "  CPU: [$AFFINITY_LIST] = $AFFINITY_CPUS CPU -> thread $SAFE_THREADS"
rainbow "  PIDS: $PIDS_CUR / $PIDS_MAX | RAM: ${MEM_GB}G"
rainbow "  1. Owner : ${OWNER_NUMBER:-belum diisi} ($BOT_DIR/control/settings.js)"
rainbow "     Bot   : ${BOT_NUMBER:-belum pairing}"
rainbow "  2. Jalankan : cd $BOT_DIR && node index.js"
if [ "$SERVICE_MODE" = "systemd" ]; then rainbow "  3. Service : sudo systemctl status sena-bot"; rainbow "  4. Log : sudo journalctl -u sena-bot -f"; else rainbow "  3. Service : pm2 status ($PM2_NAME)"; rainbow "  4. Log : pm2 logs $PM2_NAME"; fi
rainbow "  5. Cek AI : .mimo opencode status (dari WA Owner)"
rainbow "  Log detail kalo gagal: /tmp/sena_*.log"
rainbow "=========================================================="