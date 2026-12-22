// ===================================================
//  Status Card Renderer (Canvas via SVG + sharp)
//  Dipakai oleh plugin .ping dan .uptime.
// ===================================================
const sharp = require('sharp');

const WIDTH = 1080;
const HEIGHT = 1080;

function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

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

function statCard(x, y, label, value, accent) {
    return `
    <g>
      <rect x="${x}" y="${y}" width="280" height="140" rx="28" fill="#ffffff" fill-opacity="0.035" stroke="#ffffff" stroke-opacity="0.09"/>
      <text x="${x + 28}" y="${y + 50}" font-family="Liberation Sans" font-size="19" font-weight="bold" letter-spacing="3" fill="${accent}">${esc(label)}</text>
      <text x="${x + 28}" y="${y + 99}" font-family="Liberation Sans" font-size="33" font-weight="bold" fill="#f1f5f9">${esc(value)}</text>
    </g>`;
}

/**
 * Render kartu status jadi PNG.
 * @param {object} opts
 * @param {'ping'|'uptime'} [opts.mode]
 * @param {number} [opts.latencyMs]
 * @param {number} [opts.uptimeSec]
 * @param {number} [opts.memoryMB]
 * @param {number} [opts.pid]
 * @param {string} [opts.nodeVersion]
 * @param {string} [opts.botName]
 * @param {string} [opts.botVersion]
 * @param {Date}   [opts.now]
 * @returns {Promise<Buffer>} PNG buffer
 */
async function renderStatusCard(opts = {}) {
    const mode = opts.mode === 'uptime' ? 'uptime' : 'ping';
    const latencyMs = Math.max(0, Math.round(Number(opts.latencyMs) || 0));
    const uptimeSec = Math.max(0, Number(opts.uptimeSec) || 0);
    const memoryMB = Math.max(0, Math.round(Number(opts.memoryMB) || 0));
    const pid = Number(opts.pid) || process.pid;
    const nodeVersion = opts.nodeVersion || process.version;
    const botName = String(opts.botName || 'Sena Byte').toUpperCase();
    const botVersion = String(opts.botVersion || '');
    const now = opts.now instanceof Date ? opts.now : new Date();

    const isPing = mode === 'ping';
    const mainValue = isPing ? String(latencyMs) : formatUptimeShort(uptimeSec);
    const mainUnit = isPing ? 'ms' : '';
    const mainLabel = isPing ? 'LATENCY' : 'UPTIME';
    const mainSize = isPing
        ? (mainValue.length >= 4 ? 110 : 150)
        : (mainValue.length > 7 ? 68 : mainValue.length > 5 ? 82 : 94);
    const ringFraction = isPing
        ? 1 - Math.min(1, latencyMs / 500)
        : Math.min(1, uptimeSec / 86400);

    const ringR = 188;
    const ringC = 2 * Math.PI * ringR;
    const ringDash = Math.max(0.001, ringFraction) * ringC;

    const subtitle = isPing
        ? `Respon pesan → bot • Uptime ${formatUptimeShort(uptimeSec)}`
        : `Bot sudah aktif selama ${formatUptimeLong(uptimeSec)}`;

    const cards = isPing
        ? [
            ['UPTIME', formatUptimeShort(uptimeSec), '#7dd3fc'],
            ['MEMORY', `${memoryMB} MB`, '#c4b5fd'],
            ['NODE', nodeVersion, '#5eead4']
        ]
        : [
            ['MEMORY', `${memoryMB} MB`, '#c4b5fd'],
            ['PID', String(pid), '#5eead4'],
            ['NODE', nodeVersion, '#7dd3fc']
        ];

    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#070b18"/>
      <stop offset="0.55" stop-color="#0d1330"/>
      <stop offset="1" stop-color="#170b2e"/>
    </linearGradient>
    <radialGradient id="glowA" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#7c5cff" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#7c5cff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#22d3ee" stop-opacity="0.40"/>
      <stop offset="1" stop-color="#22d3ee" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#22d3ee"/>
      <stop offset="0.5" stop-color="#818cf8"/>
      <stop offset="1" stop-color="#f472b6"/>
    </linearGradient>
    <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#22d3ee"/>
      <stop offset="0.55" stop-color="#818cf8"/>
      <stop offset="1" stop-color="#f472b6"/>
    </linearGradient>
    <linearGradient id="numGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#a5b4fc"/>
    </linearGradient>
    <pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse">
      <path d="M 60 0 L 0 0 0 60" fill="none" stroke="#ffffff" stroke-opacity="0.045" stroke-width="1"/>
    </pattern>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="70"/>
    </filter>
  </defs>

  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
  <circle cx="905" cy="170" r="330" fill="url(#glowA)"/>
  <circle cx="140" cy="905" r="350" fill="url(#glowB)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#grid)"/>

  <rect x="48" y="48" width="984" height="984" rx="56" fill="#ffffff" fill-opacity="0.015" stroke="#ffffff" stroke-opacity="0.10"/>
  <rect x="49" y="49" width="982" height="982" rx="55" fill="none" stroke="url(#accent)" stroke-opacity="0.18"/>

  <g transform="translate(96, 120)">
    <circle cx="10" cy="10" r="8" fill="#34d399"/>
    <circle cx="10" cy="10" r="16" fill="none" stroke="#34d399" stroke-opacity="0.35"/>
    <text x="40" y="18" font-family="Liberation Sans" font-size="27" font-weight="bold" letter-spacing="6" fill="#e2e8f0">${esc(botName)}</text>
  </g>
  <text x="984" y="138" text-anchor="end" font-family="Liberation Mono" font-size="21" letter-spacing="3" fill="#94a3b8">SYSTEM STATUS</text>

  <g transform="translate(540, 442)">
    <circle r="${ringR}" fill="none" stroke="#ffffff" stroke-opacity="0.07" stroke-width="18"/>
    <circle r="${ringR}" fill="none" stroke="url(#ringGrad)" stroke-width="18" stroke-linecap="round"
        stroke-dasharray="${ringDash.toFixed(2)} ${ringC.toFixed(2)}"
        transform="rotate(-90)"/>
    <circle r="150" fill="#ffffff" fill-opacity="0.02" stroke="#ffffff" stroke-opacity="0.06"/>
    <text x="0" y="${isPing ? 30 : 20}" text-anchor="middle" font-family="Liberation Sans" font-size="${mainSize}" font-weight="bold" fill="url(#numGrad)">${esc(mainValue)}</text>
    ${mainUnit ? `<text x="0" y="86" text-anchor="middle" font-family="Liberation Mono" font-size="40" fill="#94a3b8">${mainUnit}</text>` : ''}
    <text x="0" y="${isPing ? 140 : 90}" text-anchor="middle" font-family="Liberation Sans" font-size="24" font-weight="bold" letter-spacing="8" fill="#7dd3fc">${mainLabel}</text>
  </g>

  <text x="540" y="712" text-anchor="middle" font-family="Liberation Sans" font-size="27" fill="#cbd5e1">${esc(subtitle)}</text>

  ${statCard(96, 770, cards[0][0], cards[0][1], cards[0][2])}
  ${statCard(400, 770, cards[1][0], cards[1][1], cards[1][2])}
  ${statCard(704, 770, cards[2][0], cards[2][1], cards[2][2])}

  <line x1="96" y1="962" x2="984" y2="962" stroke="#ffffff" stroke-opacity="0.10"/>
  <text x="96" y="1004" font-family="Liberation Mono" font-size="21" fill="#94a3b8">${esc(formatClock(now))}</text>
  <text x="984" y="1004" text-anchor="end" font-family="Liberation Mono" font-size="21" fill="#94a3b8">${esc(botVersion ? botVersion + ' • ' : '')}sena</text>
</svg>`;

    return sharp(Buffer.from(svg))
        .png({ compressionLevel: 9 })
        .toBuffer();
}

module.exports = {
    renderStatusCard,
    formatUptimeShort,
    formatUptimeLong
};
