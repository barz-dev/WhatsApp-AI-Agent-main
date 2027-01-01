// ===================================================
//  Status Card Renderer (Neo-Brutalism 3D)
//  SVG -> PNG via sharp. Dipakai plugin .ping & .uptime.
// ===================================================
const os = require('os');
const fs = require('fs');
const sharp = require('sharp');

const W = 1080;
const H = 1350;
const M = 56;

const C = {
    ink: '#101010',
    paper: '#F3EEE5',
    white: '#FFFDF6',
    yellow: '#FFD23F',
    pink: '#FF5CA8',
    cyan: '#4DE1E8',
    lime: '#B8F24A',
    orange: '#FF7A33',
    purple: '#A78BFA'
};

function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ------------------------------------------------------------------
//  Format & kumpulkan data sistem
// ------------------------------------------------------------------
function formatUptimeShort(seconds) {
    let s = Math.max(0, Math.floor(Number(seconds) || 0));
    const d = Math.floor(s / 86400); s %= 86400;
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60);
    const sec = s % 60;
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${m}m`;
    if (m) return `${m}m ${sec}s`;
    return `${sec}s`;
}

function formatUptimeLong(seconds) {
    let s = Math.max(0, Math.floor(Number(seconds) || 0));
    const d = Math.floor(s / 86400); s %= 86400;
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return [
        d ? `${d} hari` : '',
        h ? `${h} jam` : '',
        m ? `${m} menit` : '',
        `${sec} detik`
    ].filter(Boolean).join(' ');
}

function formatClock(date) {
    try {
        const parts = new Intl.DateTimeFormat('id-ID', {
            timeZone: 'Asia/Jakarta',
            day: '2-digit', month: 'short', year: 'numeric',
            hour: '2-digit', minute: '2-digit', hour12: false
        }).formatToParts(date);
        const get = type => parts.find(p => p.type === type)?.value || '';
        return `${get('day')} ${get('month')} ${get('year')} • ${get('hour')}:${get('minute')} WIB`;
    } catch (_) {
        return date.toISOString().slice(0, 16).replace('T', ' ');
    }
}

function formatGB(bytes, decimals = 1) {
    const gb = Number(bytes || 0) / 1024 / 1024 / 1024;
    if (gb >= 100) return `${Math.round(gb)} GB`;
    return `${gb.toFixed(decimals)} GB`;
}

function formatMHz(mhz) {
    const n = Number(mhz) || 0;
    if (!n) return '-';
    return n >= 1000 ? `${(n / 1000).toFixed(1)} GHz` : `${n} MHz`;
}

function diskUsage(path = '/') {
    try {
        const st = fs.statfsSync(path);
        const total = st.bsize * st.blocks;
        const free = st.bsize * st.bavail;
        return { total, used: total - free, free };
    } catch (_) {
        return null;
    }
}

async function sampleCpuUsage(ms = 160) {
    const snap = () => os.cpus().map(cpu => {
        const t = cpu.times;
        return { idle: t.idle, total: t.user + t.nice + t.sys + t.idle + t.irq };
    });
    const before = snap();
    await new Promise(resolve => setTimeout(resolve, ms));
    const after = snap();
    let idle = 0;
    let total = 0;
    for (let i = 0; i < after.length; i++) {
        idle += after[i].idle - (before[i]?.idle || 0);
        total += after[i].total - (before[i]?.total || 0);
    }
    if (total <= 0) return 0;
    return Math.max(0, Math.min(100, 100 * (1 - idle / total)));
}

async function collectSystemStats(now = new Date()) {
    const cpus = os.cpus();
    const memTotal = os.totalmem();
    const memFree = os.freemem();
    const disk = diskUsage('/');
    const processRss = process.memoryUsage().rss;
    const cpuModel = (cpus[0]?.model || 'Unknown CPU').replace(/\s+/g, ' ').trim();
    const speedFromModel = /@\s*([\d.]+)\s*GHz/i.exec(cpuModel);
    return {
        now,
        cpuModel,
        cpuCores: cpus.length,
        cpuSpeed: cpus[0]?.speed || (speedFromModel ? Number(speedFromModel[1]) * 1000 : 0),
        cpuUsage: await sampleCpuUsage(),
        loadavg: os.loadavg()[0],
        memTotal,
        memUsed: memTotal - memFree,
        diskTotal: disk?.total || 0,
        diskUsed: disk?.used || 0,
        platform: `${os.platform()} ${os.arch()}`,
        kernel: os.release(),
        hostname: os.hostname(),
        serverUptime: os.uptime(),
        processUptime: process.uptime(),
        processRss,
        pid: process.pid,
        node: process.version
    };
}

// ------------------------------------------------------------------
//  Helper gambar
// ------------------------------------------------------------------
function fitSize(text, maxWidth, sizes, factor = 0.6) {
    const str = String(text ?? '');
    for (const size of sizes) {
        if (str.length * size * factor <= maxWidth) return size;
    }
    return sizes[sizes.length - 1];
}

function clip(text, max) {
    const s = String(text ?? '');
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function star(cx, cy, r, fill) {
    const k = r * 0.22;
    return `<path d="M ${cx} ${cy - r} L ${cx + k} ${cy - k} L ${cx + r} ${cy} L ${cx + k} ${cy + k} L ${cx} ${cy + r} L ${cx - k} ${cy + k} L ${cx - r} ${cy} L ${cx - k} ${cy - k} Z" fill="${fill}" stroke="${C.ink}" stroke-width="4" stroke-linejoin="round"/>`;
}

function cube(cx, cy, hw, hh, depth) {
    const p = (x, y) => `${x},${y}`;
    return `
    <g stroke="${C.ink}" stroke-width="6" stroke-linejoin="round">
      <polygon points="${p(cx, cy - hh)} ${p(cx + hw, cy)} ${p(cx, cy + hh)} ${p(cx - hw, cy)}" fill="${C.yellow}"/>
      <polygon points="${p(cx - hw, cy)} ${p(cx, cy + hh)} ${p(cx, cy + hh + depth)} ${p(cx - hw, cy + depth)}" fill="${C.pink}"/>
      <polygon points="${p(cx + hw, cy)} ${p(cx, cy + hh)} ${p(cx, cy + hh + depth)} ${p(cx + hw, cy + depth)}" fill="${C.cyan}"/>
    </g>`;
}

function statCard({ x, y, w = 468, h = 150, fill, label, value, sub = '', accent = C.ink, bar = null, barColor = C.lime }) {
    const valueSize = fitSize(value, w - 52, [38, 34, 30, 26, 22], 0.58);
    const barBlock = bar === null ? '' : `
      <rect x="${x + 26}" y="${y + 104}" width="${w - 52}" height="22" rx="6" fill="${C.white}" stroke="${C.ink}" stroke-width="4"/>
      <rect x="${x + 28}" y="${y + 106}" width="${Math.max(4, (w - 56) * Math.max(0, Math.min(100, bar)) / 100).toFixed(1)}" height="18" rx="4" fill="${barColor}"/>`;
    const subBlock = sub
        ? (bar === null
            ? `<text x="${x + 26}" y="${y + 124}" font-family="Liberation Mono" font-size="18" fill="${C.ink}" fill-opacity="0.75">${esc(sub)}</text>`
            : `<text x="${x + w - 26}" y="${y + 38}" text-anchor="end" font-family="Liberation Mono" font-size="18" fill="${C.ink}" fill-opacity="0.75">${esc(sub)}</text>`)
        : '';
    return `
    <g>
      <rect x="${x + 9}" y="${y + 9}" width="${w}" height="${h}" rx="18" fill="${C.ink}"/>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${fill}" stroke="${C.ink}" stroke-width="6"/>
      <rect x="${x + 26}" y="${y + 24}" width="16" height="16" fill="${accent}" stroke="${C.ink}" stroke-width="4"/>
      <text x="${x + 54}" y="${y + 38}" font-family="Liberation Mono" font-size="19" font-weight="bold" letter-spacing="2" fill="${C.ink}">${esc(label)}</text>
      <text x="${x + 26}" y="${y + 90}" font-family="Liberation Sans" font-size="${valueSize}" font-weight="bold" fill="${C.ink}">${esc(value)}</text>
      ${barBlock}
      ${subBlock}
    </g>`;
}

// ------------------------------------------------------------------
//  Render utama
// ------------------------------------------------------------------
/**
 * Render kartu status jadi PNG.
 * @param {object} opts
 * @param {'ping'|'uptime'} [opts.mode]
 * @param {number} [opts.latencyMs]
 * @param {object} [opts.stats] hasil collectSystemStats()
 * @param {string} [opts.botName]
 * @param {string} [opts.botVersion]
 * @returns {Promise<Buffer>} PNG buffer
 */
async function renderStatusCard(opts = {}) {
    const mode = opts.mode === 'uptime' ? 'uptime' : 'ping';
    const stats = opts.stats || await collectSystemStats();
    const latencyMs = Math.max(0, Math.round(Number(opts.latencyMs) || 0));
    const botName = String(opts.botName || 'MiMo Agent').toUpperCase();
    const botVersion = String(opts.botVersion || 'v1.0');
    const isPing = mode === 'ping';

    const uptimeShort = formatUptimeShort(stats.processUptime);
    const heroValue = isPing ? String(latencyMs) : uptimeShort;
    const heroLabel = isPing ? 'PING / LATENCY' : 'BOT UPTIME';
    const heroUnit = isPing ? 'ms' : '';
    const heroPill = isPing ? `UPTIME ${uptimeShort}` : `SERVER ${formatUptimeShort(stats.serverUptime)}`;
    const heroSize = isPing
        ? (heroValue.length >= 5 ? 132 : heroValue.length === 4 ? 168 : 196)
        : fitSize(heroValue, 420, [150, 130, 110, 92], 0.62);
    const heroUnitSize = isPing ? 60 : 0;

    const memPct = stats.memTotal ? (stats.memUsed / stats.memTotal) * 100 : 0;
    const diskPct = stats.diskTotal ? (stats.diskUsed / stats.diskTotal) * 100 : 0;

    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <pattern id="dots" width="32" height="32" patternUnits="userSpaceOnUse">
      <circle cx="3" cy="3" r="2.4" fill="${C.ink}" fill-opacity="0.10"/>
    </pattern>
    <pattern id="dotsPink" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="4" cy="4" r="3.2" fill="${C.pink}"/>
    </pattern>
  </defs>

  <rect width="${W}" height="${H}" fill="${C.paper}"/>
  <rect width="${W}" height="${H}" fill="url(#dots)"/>

  <!-- HEADER -->
  <rect x="${M + 9}" y="${M + 9}" width="968" height="104" rx="16" fill="${C.pink}"/>
  <rect x="${M}" y="${M}" width="968" height="104" rx="16" fill="${C.ink}"/>
  <circle cx="${M + 34}" cy="${M + 52}" r="9" fill="${C.lime}" stroke="${C.white}" stroke-width="3"/>
  <text x="${M + 58}" y="${M + 60}" font-family="Liberation Sans" font-size="34" font-weight="bold" letter-spacing="2" fill="${C.white}">${esc(botName)}</text>
  <text x="${M + 58}" y="${M + 86}" font-family="Liberation Mono" font-size="18" letter-spacing="3" fill="${C.cyan}">SYSTEM MONITOR</text>
  <g transform="rotate(-7 ${M + 870} ${M + 52})">
    <rect x="${M + 800}" y="${M + 24}" width="140" height="56" rx="10" fill="${C.yellow}" stroke="${C.ink}" stroke-width="5"/>
    <text x="${M + 870}" y="${M + 61}" text-anchor="middle" font-family="Liberation Mono" font-size="24" font-weight="bold" fill="${C.ink}">LIVE</text>
  </g>

  <!-- HERO -->
  <rect x="${M + 12}" y="204" width="968" height="320" rx="22" fill="${C.ink}"/>
  <rect x="${M}" y="192" width="968" height="320" rx="22" fill="${C.yellow}" stroke="${C.ink}" stroke-width="7"/>
  <circle cx="820" cy="352" r="128" fill="url(#dotsPink)" fill-opacity="0.55"/>
  ${cube(820, 300, 96, 48, 78)}
  <g transform="rotate(9 760 452)">
    <rect x="688" y="424" width="150" height="52" rx="10" fill="${C.white}" stroke="${C.ink}" stroke-width="5"/>
    <text x="763" y="459" text-anchor="middle" font-family="Liberation Mono" font-size="24" font-weight="bold" fill="${C.pink}">PONG!</text>
  </g>
  ${star(652, 232, 18, C.cyan)}
  ${star(566, 470, 12, C.pink)}

  <text x="${M + 40}" y="262" font-family="Liberation Mono" font-size="24" font-weight="bold" letter-spacing="4" fill="${C.ink}">${esc(heroLabel)}</text>
  <text x="${M + 40}" y="424" font-family="URW Gothic" font-size="${heroSize}" font-weight="bold" fill="${C.ink}">${esc(heroValue)}</text>
  ${heroUnit ? `<text x="${M + 40 + Math.round(heroValue.length * heroSize * 0.56) + 14}" y="424" font-family="Liberation Mono" font-size="${heroUnitSize}" font-weight="bold" fill="${C.ink}">${heroUnit}</text>` : ''}
  <rect x="${M + 40}" y="452" width="${Math.min(430, 90 + heroPill.length * 13)}" height="48" rx="24" fill="${C.ink}"/>
  <text x="${M + 64}" y="484" font-family="Liberation Mono" font-size="21" font-weight="bold" fill="${C.lime}">${esc(heroPill)}</text>

  <!-- STATS -->
  ${statCard({
      x: M, y: 548, fill: C.white, label: 'CPU', accent: C.orange,
      value: clip(stats.cpuModel, 30),
      sub: `${stats.cpuCores} core • ${formatMHz(stats.cpuSpeed)}`
  })}
  ${statCard({
      x: 556, y: 548, fill: C.lime, label: 'CPU LOAD', accent: C.ink,
      value: `${stats.cpuUsage.toFixed(0)}%`,
      bar: stats.cpuUsage, barColor: C.orange,
      sub: `load 1m ${stats.loadavg.toFixed(2)}`
  })}
  ${statCard({
      x: M, y: 722, fill: C.cyan, label: 'MEMORY', accent: C.ink,
      value: `${formatGB(stats.memUsed)} / ${formatGB(stats.memTotal)}`,
      bar: memPct, barColor: C.pink,
      sub: `terpakai ${memPct.toFixed(0)}%`
  })}
  ${statCard({
      x: 556, y: 722, fill: C.orange, label: 'STORAGE', accent: C.ink,
      value: `${formatGB(stats.diskUsed)} / ${formatGB(stats.diskTotal)}`,
      bar: diskPct, barColor: C.yellow,
      sub: `terpakai ${diskPct.toFixed(0)}%`
  })}
  ${statCard({
      x: M, y: 896, fill: C.pink, label: 'UPTIME', accent: C.ink,
      value: uptimeShort,
      sub: `server ${formatUptimeShort(stats.serverUptime)}`
  })}
  ${statCard({
      x: 556, y: 896, fill: C.white, label: 'RUNTIME', accent: C.cyan,
      value: `Node ${stats.node}`,
      sub: stats.platform
  })}
  ${statCard({
      x: M, y: 1070, fill: C.white, label: 'HOST', accent: C.purple,
      value: clip(stats.hostname, 24),
      sub: `kernel ${clip(stats.kernel, 22)}`
  })}
  ${statCard({
      x: 556, y: 1070, fill: C.purple, label: 'AGENT', accent: C.ink,
      value: `${Math.round(stats.processRss / 1024 / 1024)} MB`,
      sub: `PID ${stats.pid} • RSS proses`
  })}

  <!-- FOOTER -->
  <rect x="${M}" y="1266" width="968" height="52" rx="12" fill="${C.ink}"/>
  <text x="${M + 24}" y="1299" font-family="Liberation Mono" font-size="19" fill="${C.white}">${esc(formatClock(stats.now))}</text>
  <text x="${M + 944}" y="1299" text-anchor="end" font-family="Liberation Mono" font-size="19" fill="${C.cyan}">${esc(botVersion)} • SENA</text>
</svg>`;

    return sharp(Buffer.from(svg))
        .png({ compressionLevel: 9 })
        .toBuffer();
}

module.exports = {
    renderStatusCard,
    collectSystemStats,
    formatUptimeShort,
    formatUptimeLong
};
