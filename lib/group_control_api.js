
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERSION = '1.10.0';
const PORT = Number(process.env.WA_CONTROL_PORT || 5685);
const HOST = '127.0.0.1';
const TOKEN_FILE = path.join(__dirname, '../control/control_token');

function readToken() {
    try {
        if (process.env.WA_CONTROL_TOKEN) return process.env.WA_CONTROL_TOKEN.trim();
        if (fs.existsSync(TOKEN_FILE)) {
            const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
            if (t) return t;
        }
        const fresh = crypto.randomBytes(24).toString('hex');
        fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
        fs.writeFileSync(TOKEN_FILE, fresh + '\n', { mode: 0o600 });
        console.log('[CONTROL API] Token baru dibuat di', TOKEN_FILE);
        return fresh;
    } catch (e) {
        console.error('[CONTROL API] Gagal baca/buat token:', e.message);
        return '';
    }
}

const TOKEN = readToken();

/* ------------------------------ helpers ------------------------------ */

function digits(input) {
    if (!input) return '';
    return String(input)
        .replace(/:\d+(?=@)/, '')
        .split('@')[0]
        .replace(/[^0-9]/g, '');
}

function toJid(input) {
    if (!input) return null;
    const s = String(input).trim();
    if (s.endsWith('@g.us') || s.endsWith('@lid') || s.endsWith('@s.whatsapp.net') || s.endsWith('@broadcast') || s.endsWith('@newsletter')) {
        return s;
    }
    let d = digits(s);
    if (!d) return null;
    if (d.length >= 15) return `${d}@g.us`;
    if (d.startsWith('0')) d = '62' + d.slice(1);
    return `${d}@s.whatsapp.net`;
}

function botIds(sock) {
    return [sock?.user?.id, sock?.user?.lid]
        .filter(Boolean)
        .map(v => String(v).replace(/:\d+(?=@)/, ''));
}

function isBotAdminIn(metadata, sock) {
    if (!metadata || !Array.isArray(metadata.participants)) return false;
    const ids = botIds(sock);
    const nums = ids.map(digits).filter(Boolean);
    return metadata.participants.some(p => {
        if (!p.admin) return false;
        const pids = [p.id, p.lid, p.phoneNumber].filter(Boolean).map(v => String(v).replace(/:\d+(?=@)/, ''));
        if (pids.some(v => ids.includes(v))) return true;
        const pnums = [p.id, p.phoneNumber].filter(Boolean).map(digits).filter(Boolean);
        return pnums.some(n => nums.includes(n));
    });
}

function participantView(p) {
    return {
        jid: p.id,
        number: digits(p.id) || digits(p.phoneNumber) || null,
        phoneNumber: p.phoneNumber || null,
        lid: p.lid || null,
        admin: p.admin || null,
        isAdmin: Boolean(p.admin),
        isSuperAdmin: p.admin === 'superadmin'
    };
}

function findParticipant(metadata, input) {
    if (!metadata || !Array.isArray(metadata.participants)) return null;
    const raw = String(input || '').trim().replace(/:\d+(?=@)/, '');
    const exact = metadata.participants.find(p =>
        [p.id, p.lid, p.phoneNumber].filter(Boolean)
            .some(v => String(v).replace(/:\d+(?=@)/, '') === raw)
    );
    if (exact) return exact;
    const d = digits(raw);
    if (!d) return null;
    const d62 = d.startsWith('0') ? '62' + d.slice(1) : d;
    return metadata.participants.find(p =>
        [p.id, p.lid, p.phoneNumber].filter(Boolean)
            .map(digits)
            .some(n => n && (n === d || n === d62))
    ) || null;
}

function resolveGroupJid(chat) {
    let s = String(chat || '').trim();
    if (!s) {
        s = getLastActiveChat() || '';
    }
    if (!s) return null;
    if (s.endsWith('@g.us')) return s;
    const d = digits(s);
    if (d && d.length >= 15) return `${d}@g.us`;
    if (s.endsWith('@lid') || s.endsWith('@s.whatsapp.net')) return null;
    return d ? `${d}@g.us` : null;
}

function resolveAnyChatJid(chat) {
    let s = String(chat || '').trim();
    if (!s) {
        s = getLastActiveChat() || '';
    }
    if (!s) return null;
    if (s.endsWith('@g.us') || s.endsWith('@lid') || s.endsWith('@s.whatsapp.net') || s.endsWith('@broadcast') || s.endsWith('@newsletter')) {
        return s;
    }
    const d = digits(s);
    if (d.length >= 15) return `${d}@g.us`;
    if (d) return toJid(s);
    return s;
}

async function metadataOf(sock, chat) {
    const resolved = resolveGroupJid(chat);
    if (!resolved || !String(resolved).endsWith('@g.us')) {
        const err = new Error('Field "chat" harus JID grup (@g.us) atau tidak ada grup aktif yang terdeteksi');
        err.code = 'NOT_A_GROUP';
        throw err;
    }
    const meta = await sock.groupMetadata(resolved);
    if (!meta) {
        const err = new Error('Metadata grup tidak tersedia');
        err.code = 'NO_METADATA';
        throw err;
    }
    return meta;
}

async function freshMetadata(sock, chat) {
    const resolved = resolveGroupJid(chat);
    try {
        if (typeof sock.groupFetchAllParticipating === 'function') {
            const all = await sock.groupFetchAllParticipating();
            if (all && all[resolved]) return all[resolved];
        }
    } catch (e) {
        console.warn('[CONTROL API] freshMetadata gagal:', e.message);
    }
    return metadataOf(sock, resolved);
}

async function requireBotAdmin(sock, chat) {
    const meta = await metadataOf(sock, chat);
    if (!isBotAdminIn(meta, sock)) {
        const err = new Error('Bot bukan admin di grup ini');
        err.code = 'BOT_NOT_ADMIN';
        throw err;
    }
    return meta;
}


async function listGroups(sock) {
    const all = await sock.groupFetchAllParticipating();
    return Object.values(all || {}).map(g => ({
        chat: g.id,
        name: g.subject,
        members: Array.isArray(g.participants) ? g.participants.length : 0,
        closed: Boolean(g.announce),
        botIsAdmin: isBotAdminIn(g, sock)
    })).sort((a, b) => b.members - a.members);
}

async function groupInfo(sock, chat, opts = {}) {
    const targetChat = resolveGroupJid(chat);
    const meta = opts.fresh ? await freshMetadata(sock, targetChat) : await metadataOf(sock, targetChat);
    const parts = (meta.participants || []).map(participantView);
    return {
        chat: meta.id || targetChat,
        name: meta.subject,
        description: meta.desc || null,
        closed: Boolean(meta.announce),
        locked: Boolean(meta.restrict),
        members: parts.length,
        admins: parts.filter(p => p.isAdmin).length,
        botIsAdmin: isBotAdminIn(meta, sock),
        owner: meta.owner || null,
        ephemeralSeconds: meta.ephemeralDuration || null,
        createdAt: meta.creation || null
    };
}

async function groupMembers(sock, chat, opts = {}) {
    const meta = await metadataOf(sock, chat);
    const targetChat = meta.id;
    let parts = (meta.participants || []).map(participantView);
    const filter = String(opts.filter || 'all').toLowerCase();
    if (filter === 'admin') parts = parts.filter(p => p.isAdmin);
    if (filter === 'member') parts = parts.filter(p => !p.isAdmin);
    const total = parts.length;
    const limit = Math.max(1, Math.min(Number(opts.limit) || 50, 1000));
    const offset = Math.max(0, Number(opts.offset) || 0);
    return { chat: targetChat, total, returned: Math.min(limit, Math.max(0, total - offset)), members: parts.slice(offset, offset + limit) };
}

async function groupSetting(sock, chat, mode, opts = {}) {
    const meta = await requireBotAdmin(sock, chat);
    const targetChat = meta.id;
    const m = String(mode || '').toLowerCase();
    if (m === 'close' || m === 'tutup') {
        await sock.groupSettingUpdate(targetChat, 'announcement');
    } else if (m === 'open' || m === 'buka') {
        await sock.groupSettingUpdate(targetChat, 'not_announcement');
    } else if (m === 'locked' || m === 'kunci') {
        await sock.groupSettingUpdate(targetChat, 'locked');
    } else if (m === 'unlocked') {
        await sock.groupSettingUpdate(targetChat, 'unlocked');
    } else if (m === 'temp_close') {
        const minutes = Number(opts.durationMinutes || opts.duration || 60);
        if (!Number.isFinite(minutes) || minutes <= 0) {
            const err = new Error('durationMinutes harus angka positif');
            err.code = 'INVALID_DURATION';
            throw err;
        }
        await sock.groupSettingUpdate(targetChat, 'announcement');
        const { tempCloseGroup } = require('./group_manager');
        await tempCloseGroup(sock, targetChat, minutes, { isOwner: true, adminName: opts.adminName || 'MCP' });
    } else {
        const err = new Error('mode tidak dikenal: pakai open | close | temp_close | locked | unlocked');
        err.code = 'INVALID_MODE';
        throw err;
    }
    await new Promise(r => setTimeout(r, 1200));
    const fresh = await freshMetadata(sock, targetChat);
    const expectClosed = (m === 'close' || m === 'tutup' || m === 'temp_close') ? true
        : (m === 'open' || m === 'buka') ? false : null;
    return {
        chat: targetChat,
        mode: m,
        closed: Boolean(fresh.announce),
        locked: Boolean(fresh.restrict),
        verified: expectClosed === null ? null : Boolean(fresh.announce) === expectClosed
    };
}

async function groupMembersAction(sock, chat, action, numbers) {
    const meta = await requireBotAdmin(sock, chat);
    const targetChat = meta.id;
    const act = String(action || '').toLowerCase();
    const map = { kick: 'remove', remove: 'remove', add: 'add', promote: 'promote', demote: 'demote' };
    const baileysAction = map[act];
    if (!baileysAction) {
        const err = new Error('action tidak dikenal: pakai kick | add | promote | demote');
        err.code = 'INVALID_ACTION';
        throw err;
    }
    const list = Array.isArray(numbers) ? numbers : (numbers ? [numbers] : []);
    if (!list.length) {
        const err = new Error('numbers wajib diisi');
        err.code = 'NO_TARGET';
        throw err;
    }

    const resolved = [];
    const unresolved = [];
    for (const raw of list) {
        const found = findParticipant(meta, raw);
        if (found) {
            resolved.push(found.id);
        } else if (baileysAction === 'add') {
            const jid = toJid(raw);
            if (jid) resolved.push(jid); else unresolved.push(String(raw));
        } else {
            unresolved.push(String(raw));
        }
    }
    if (!resolved.length) {
        return { chat: targetChat, action: act, success: false, code: 'NO_PARTICIPANT_MATCH', unresolved, message: 'Tidak ada target yang cocok dengan anggota grup.' };
    }

    const results = await sock.groupParticipantsUpdate(targetChat, resolved, baileysAction);
    const mapped = (results || []).map(r => ({
        jid: r.jid,
        status: String(r.status),
        ok: String(r.status) === '200'
    }));
    return {
        chat: targetChat,
        action: act,
        success: mapped.some(r => r.ok),
        requested: resolved.length,
        results: mapped,
        unresolved
    };
}

async function groupInvite(sock, chat, revoke) {
    const meta = await requireBotAdmin(sock, chat);
    const targetChat = meta.id;
    const code = revoke ? await sock.groupRevokeInvite(targetChat) : await sock.groupInviteCode(targetChat);
    return {
        chat: targetChat,
        revoked: Boolean(revoke),
        code: code || null,
        link: code ? `https://chat.whatsapp.com/${code}` : null
    };
}

async function groupRename(sock, chat, subject) {
    const meta = await requireBotAdmin(sock, chat);
    const targetChat = meta.id;
    if (!subject || !String(subject).trim()) {
        const err = new Error('subject wajib diisi');
        err.code = 'NO_SUBJECT';
        throw err;
    }
    const before = meta.subject;
    await sock.groupUpdateSubject(targetChat, String(subject).trim());
    return { chat: targetChat, before, after: String(subject).trim() };
}



/* --------------------------- group profile photo --------------------------- */

const GROUP_PHOTO_DIR = process.env.WA_GROUP_PHOTO_DIR || path.join(__dirname, 'database', 'group_photos');
const MAX_GROUP_PHOTO_BYTES = 16 * 1024 * 1024;

const PHOTO_SIGNATURES = [
    { mime: 'image/jpeg', ext: 'jpg', match: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { mime: 'image/png', ext: 'png', match: b => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
    { mime: 'image/webp', ext: 'webp', match: b => b.length >= 12 && b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP' },
    { mime: 'image/gif', ext: 'gif', match: b => b.length >= 6 && b.slice(0, 3).toString('latin1') === 'GIF' }
];

function detectPhotoType(buf) {
    if (!Buffer.isBuffer(buf)) return null;
    return PHOTO_SIGNATURES.find(sig => sig.match(buf)) || null;
}

function photoSourceOf(data = {}) {
    return String(
        data.filePath || data.file_path || data.path || data.file
        || data.url || data.imageUrl || data.image_url || data.source || ''
    ).trim();
}

async function readPhotoBytes(source) {
    if (!source) {
        const err = new Error('Sumber gambar wajib: isi filePath (file lokal) atau url (http/https).');
        err.code = 'NO_PHOTO_SOURCE';
        throw err;
    }
    if (/^https?:\/\//i.test(source)) {
        const { getBuffer } = require('./myfunc');
        const buf = await getBuffer(source, {
            timeout: 30000,
            maxContentLength: MAX_GROUP_PHOTO_BYTES,
            maxBodyLength: MAX_GROUP_PHOTO_BYTES
        });
        if (!Buffer.isBuffer(buf)) {
            const err = new Error(`Gagal mengunduh gambar: ${buf?.message || 'tidak ada respons'}`);
            err.code = 'PHOTO_DOWNLOAD_FAILED';
            throw err;
        }
        return buf;
    }
    const resolved = path.resolve(source);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
        const err = new Error(`File tidak ditemukan: ${resolved}`);
        err.code = 'NOT_FOUND';
        throw err;
    }
    const size = fs.statSync(resolved).size;
    if (size > MAX_GROUP_PHOTO_BYTES) {
        const err = new Error(`Gambar terlalu besar (${size} byte, maks ${MAX_GROUP_PHOTO_BYTES} byte)`);
        err.code = 'TOO_LARGE';
        throw err;
    }
    return fs.readFileSync(resolved);
}

function assertPhotoBuffer(buf) {
    const kind = detectPhotoType(buf);
    if (!kind) {
        const err = new Error('File bukan gambar yang didukung (JPEG/PNG/WEBP/GIF).');
        err.code = 'NOT_AN_IMAGE';
        throw err;
    }
    if (buf.length > MAX_GROUP_PHOTO_BYTES) {
        const err = new Error(`Gambar terlalu besar (${buf.length} byte, maks ${MAX_GROUP_PHOTO_BYTES} byte)`);
        err.code = 'TOO_LARGE';
        throw err;
    }
    return kind;
}

async function photoSnapshot(sock, chat) {
    let url = null;
    try {
        url = await sock.profilePictureUrl(chat, 'image', 8000) || null;
    } catch (_) {
        url = null;
    }
    if (!url) return { url: null, hash: null, bytes: null };
    try {
        const buf = await readPhotoBytes(url);
        return {
            url,
            hash: crypto.createHash('sha256').update(buf).digest('hex'),
            bytes: buf.length
        };
    } catch (_) {
        return { url, hash: null, bytes: null };
    }
}

async function waitForPhotoChange(sock, chat, beforeHash, attempts = 4, delayMs = 1000) {
    let last = null;
    for (let i = 0; i < attempts; i++) {
        last = await photoSnapshot(sock, chat);
        if (last.url && (!beforeHash || (last.hash && last.hash !== beforeHash))) return last;
        if (i < attempts - 1) await new Promise(r => setTimeout(r, delayMs));
    }
    return last || { url: null, hash: null, bytes: null };
}

async function waitForPhotoRemoved(sock, chat, attempts = 4, delayMs = 1000) {
    let url = 'unknown';
    for (let i = 0; i < attempts; i++) {
        try {
            url = await sock.profilePictureUrl(chat, 'image', 8000) || null;
        } catch (_) {
            url = null;
        }
        if (!url) return null;
        if (i < attempts - 1) await new Promise(r => setTimeout(r, delayMs));
    }
    return url;
}

/**
 * Ambil foto profil grup. URL WhatsApp bersifat sementara, jadi secara default
 * gambarnya diunduh juga ke lib/database/group_photos supaya bisa dilihat/dikirim ulang.
 */
async function groupPhotoGet(sock, chat, opts = {}) {
    const meta = await metadataOf(sock, chat);
    const targetChat = meta.id;
    const result = {
        success: true,
        chat: targetChat,
        name: meta.subject || null,
        hasPhoto: false,
        url: null,
        previewUrl: null
    };
    try {
        result.url = await sock.profilePictureUrl(targetChat, 'image', 10000) || null;
    } catch (_) { /* grup tanpa foto */ }
    try {
        result.previewUrl = await sock.profilePictureUrl(targetChat, 'preview', 10000) || null;
    } catch (_) { /* abaikan */ }

    result.hasPhoto = Boolean(result.url || result.previewUrl);
    if (!result.hasPhoto || opts.download === false) return result;

    try {
        const buf = await readPhotoBytes(result.url || result.previewUrl);
        const kind = assertPhotoBuffer(buf);
        fs.mkdirSync(GROUP_PHOTO_DIR, { recursive: true });
        const file = path.join(GROUP_PHOTO_DIR, `group_${digits(targetChat) || 'photo'}_${Date.now()}.${kind.ext}`);
        fs.writeFileSync(file, buf);
        result.file_path = file;
        result.filePath = file;
        result.bytes = buf.length;
        result.mime = kind.mime;
    } catch (e) {
        result.download_error = e.message;
        result.download_error_code = e.code || 'ERROR';
    }
    return result;
}

/**
 * Pasang/ganti foto grup dari file lokal atau URL. Bot wajib admin.
 * Verifikasi dilakukan dengan membandingkan hash gambar sebelum vs sesudah.
 */
async function groupPhotoSet(sock, chat, data = {}) {
    const meta = await requireBotAdmin(sock, chat);
    const targetChat = meta.id;
    const buf = await readPhotoBytes(photoSourceOf(data));
    const kind = assertPhotoBuffer(buf);

    const before = await photoSnapshot(sock, targetChat);
    await sock.updateProfilePicture(targetChat, buf);
    const after = await waitForPhotoChange(sock, targetChat, before.hash);

    return {
        chat: targetChat,
        success: true,
        bytes: buf.length,
        mime: kind.mime,
        hadPhotoBefore: Boolean(before.url),
        changed: Boolean(after.url) && (!before.hash || (after.hash ? after.hash !== before.hash : false)),
        verified: Boolean(after.url),
        photoUrl: after.url || null
    };
}

/** Hapus foto grup (bot wajib admin, butuh confirm=true). */
async function groupPhotoRemove(sock, chat, confirm) {
    const meta = await requireBotAdmin(sock, chat);
    const targetChat = meta.id;
    if (confirm !== true) {
        const err = new Error('Hapus foto grup butuh confirm=true.');
        err.code = 'NEED_CONFIRM';
        throw err;
    }
    const before = await photoSnapshot(sock, targetChat);
    await sock.removeProfilePicture(targetChat);
    const leftover = await waitForPhotoRemoved(sock, targetChat);

    return {
        chat: targetChat,
        success: true,
        hadPhoto: Boolean(before.url),
        removed: !leftover,
        photoUrl: leftover || null
    };
}

const MAX_DOC_BYTES = 100 * 1024 * 1024;

const EXT_MIME = {
    '.pdf': 'application/pdf', '.zip': 'application/zip', '.tar': 'application/x-tar',
    '.gz': 'application/gzip', '.tgz': 'application/gzip', '.7z': 'application/x-7z-compressed',
    '.json': 'application/json', '.txt': 'text/plain', '.log': 'text/plain',
    '.js': 'text/javascript', '.mjs': 'text/javascript', '.cjs': 'text/javascript',
    '.ts': 'text/plain', '.py': 'text/x-python', '.md': 'text/markdown',
    '.html': 'text/html', '.css': 'text/css', '.csv': 'text/csv', '.sql': 'text/plain',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
    '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg'
};

const BLOCKED_PATHS = ['/session/', '/session_backup_', '/.pm2/', '/control/control_token', 'state.db', 'auth.json'];

let lastActiveChat = null;

function setLastActiveChat(chat) {
    if (chat && typeof chat === 'string') {
        lastActiveChat = chat.trim();
        global.__waLastActiveChat = lastActiveChat;
    }
}

function getLastActiveChat() {
    return lastActiveChat || global.__waLastActiveChat || null;
}

function setActiveTurnActor(chat, actor) {
    if (!global.__waActiveTurnActors) {
        global.__waActiveTurnActors = new Map();
    }
    const key = String(chat || getLastActiveChat() || '').trim();
    const payload = {
        role: String(actor?.role || 'USER').toUpperCase(),
        senderJid: actor?.senderJid || null,
        pushName: actor?.pushName || null,
        timestamp: Date.now()
    };
    if (key) {
        global.__waActiveTurnActors.set(key, payload);
    }
    global.__waLastActiveActor = payload;
}

function getActiveTurnActor(chat) {
    const key = String(chat || getLastActiveChat() || '').trim();
    if (key && global.__waActiveTurnActors && global.__waActiveTurnActors.has(key)) {
        return global.__waActiveTurnActors.get(key);
    }
    return global.__waLastActiveActor || { role: 'USER' };
}

const MAX_MEDIA_BYTES = {
    image: 16 * 1024 * 1024,
    video: 16 * 1024 * 1024,
    audio: 16 * 1024 * 1024,
    sticker: 2 * 1024 * 1024,
    document: 100 * 1024 * 1024
};

function inferMediaType(filePath, requestedType) {
    if (requestedType) {
        const req = String(requestedType).toLowerCase().trim();
        if (['image', 'video', 'audio', 'document', 'sticker'].includes(req)) return req;
    }
    const ext = path.extname(filePath || '').toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.gif', '.bmp'].includes(ext)) {
        return 'image';
    }
    if (ext === '.webp') {
        return 'sticker';
    }
    if (['.mp4', '.mkv', '.mov', '.webm', '.avi', '.3gp'].includes(ext)) {
        return 'video';
    }
    if (['.mp3', '.ogg', '.opus', '.m4a', '.wav', '.flac', '.aac'].includes(ext)) {
        return 'audio';
    }
    return 'document';
}

async function resolveSendJid(sock, to) {
    const raw = to || getLastActiveChat();
    const resolved = resolveAnyChatJid(raw);
    const jid = toJid(resolved || raw);
    if (!jid) return null;
    if (!jid.endsWith('@s.whatsapp.net')) return jid;
    try {
        const lid = await sock?.signalRepository?.lidMapping?.getLIDForPN?.(jid);
        if (lid) return lid;
    } catch (_) {}
    return jid;
}

async function sendMedia(sock, to, filePath, opts = {}) {
    const targetChat = to || opts.to || opts.chat || opts.target || getLastActiveChat();
    if (!targetChat) {
        const e = new Error('Target chat (to) wajib diisi atau tidak diketahui');
        e.code = 'NO_TARGET';
        throw e;
    }
    if (!filePath) {
        const e = new Error('filePath wajib diisi');
        e.code = 'NO_FILE';
        throw e;
    }

    const abs = path.resolve(String(filePath));
    const norm = abs.replace(/\\/g, '/');
    if (BLOCKED_PATHS.some(b => norm.includes(b))) {
        const e = new Error('Path diblokir: file kredensial/sesi tidak boleh dikirim');
        e.code = 'BLOCKED_PATH';
        throw e;
    }
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
        const e = new Error(`File tidak ditemukan: ${abs}`);
        e.code = 'NO_FILE';
        throw e;
    }

    const size = fs.statSync(abs).size;
    const ext = path.extname(abs).toLowerCase();
    const kind = inferMediaType(abs, opts.type || opts.kind);
    const cap = MAX_MEDIA_BYTES[kind] || MAX_MEDIA_BYTES.document;

    if (size > cap) {
        const e = new Error(`File ${(size / 1024 / 1024).toFixed(1)} MB melebihi batas ${kind} (${(cap / 1024 / 1024).toFixed(0)} MB)`);
        e.code = 'TOO_LARGE';
        throw e;
    }

    const jid = await resolveSendJid(sock, targetChat);
    if (!jid) {
        const e = new Error(`Target tidak valid: ${targetChat}`);
        e.code = 'INVALID_TARGET';
        throw e;
    }

    const buffer = fs.readFileSync(abs);
    const mimetype = opts.mimetype || EXT_MIME[ext] || (kind === 'document' ? 'application/octet-stream' : undefined);
    const fileName = opts.fileName || path.basename(abs);
    const caption = opts.caption ? String(opts.caption).replace(/\*\*(.+?)\*\*/g, '*$1*') : undefined;

    let messageContent;
    if (kind === 'image') {
        messageContent = { image: buffer, mimetype: mimetype || 'image/jpeg', caption };
    } else if (kind === 'video') {
        messageContent = { video: buffer, mimetype: mimetype || 'video/mp4', caption };
    } else if (kind === 'audio') {
        messageContent = { audio: buffer, mimetype: mimetype || 'audio/mp4', ptt: opts.ptt === true };
    } else if (kind === 'sticker') {
        messageContent = { sticker: buffer };
    } else {
        messageContent = { document: buffer, mimetype: mimetype || 'application/octet-stream', fileName, caption };
    }

    const replyTo = opts.replyTo || opts.reply_to || opts.quotedId || opts.quoted_id || null;
    const quoted = resolveReplyTarget(sock, jid, replyTo);
    const sent = await sock.sendMessage(jid, messageContent, quoted ? { quoted } : undefined);
    return {
        success: true,
        to: jid,
        addressing: jid.endsWith('@lid') ? 'lid' : 'pn',
        keyRemoteJid: sent?.key?.remoteJid || null,
        messageId: sent?.key?.id || null,
        replyToMessageId: quoted?.key?.id || null,
        kind,
        fileName,
        mimetype: messageContent.mimetype || mimetype,
        bytes: size
    };
}

async function sendDocument(sock, to, filePath, opts = {}) {
    return sendMedia(sock, to, filePath, { ...opts, type: 'document' });
}

/**
 * Bangun objek quoted untuk reply dari cache pesan.
 * Urutan: raw message asli -> quoted raw -> rekonstruksi dari record cache.
 */
function buildQuotedFromCache(sock, chat, id) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    const want = String(id || '').trim();
    if (!targetChat || !want) return null;

    const raw = Cache.rawGet(targetChat, want);
    if (raw) {
        if (raw.raw?.key && raw.raw?.message) return raw.raw;
        if (raw.key && raw.message) {
            return {
                key: raw.key,
                message: raw.message,
                ...(raw.pushName ? { pushName: raw.pushName } : {})
            };
        }
    }

    const quotedRaw = Cache.quotedRawGet(targetChat, want);
    if (quotedRaw?.key && quotedRaw?.message) return quotedRaw;

    const rec = Cache.get(targetChat, want);
    if (!rec) return null;
    const key = { id: rec.id, remoteJid: targetChat, fromMe: Boolean(rec.fromMe) };
    if (!rec.fromMe && rec.sender && String(targetChat).endsWith('@g.us')) key.participant = rec.sender;
    const text = rec.text || (rec.media ? `[${rec.type || 'media'}]` : '');
    return {
        key,
        message: { conversation: text || '-' },
        ...(rec.pushName ? { pushName: rec.pushName } : {})
    };
}

const MAX_CAROUSEL_CARDS = 10;

/**
 * Kirim banyak gambar sebagai satu pesan carousel (kartu geser horizontal).
 * Jika WhatsApp/client menolak carousel, otomatis fallback ke gambar terpisah.
 */
async function sendCarousel(sock, to, data = {}) {
    const rawTarget = to || data.to || data.chat || data.target || getLastActiveChat();
    if (!rawTarget) {
        const e = new Error('Target chat (to) wajib diisi');
        e.code = 'NO_TARGET';
        throw e;
    }

    const cardsInput = Array.isArray(data.cards) ? data.cards : [];
    if (cardsInput.length === 0) {
        const e = new Error('cards wajib diisi (array minimal 1 kartu gambar)');
        e.code = 'NO_CARDS';
        throw e;
    }
    if (cardsInput.length > MAX_CAROUSEL_CARDS) {
        const e = new Error(`Maksimal ${MAX_CAROUSEL_CARDS} kartu per carousel (dikirim ${cardsInput.length})`);
        e.code = 'TOO_MANY_CARDS';
        throw e;
    }

    const jid = await resolveSendJid(sock, rawTarget);
    if (!jid) {
        const e = new Error(`Target tidak valid: ${rawTarget}`);
        e.code = 'INVALID_TARGET';
        throw e;
    }

    const prepared = [];
    for (let i = 0; i < cardsInput.length; i += 1) {
        const card = cardsInput[i] || {};
        const source = photoSourceOf(card);
        if (!source) {
            const e = new Error(`Kartu #${i + 1} tidak punya filePath/url gambar`);
            e.code = 'NO_PHOTO_SOURCE';
            throw e;
        }
        const buf = await readPhotoBytes(source);
        assertPhotoBuffer(buf);
        const caption = card.caption ?? card.text ?? null;
        const buttons = Array.isArray(card.buttons) ? card.buttons : [];
        const nativeFlow = buttons.map(b => {
            const text = String(b?.text || b?.label || 'Buka');
            if (b?.url) return { text, url: String(b.url), ...(b.useWebview !== false ? { useWebview: true } : {}) };
            if (b?.copy) return { text, copy: String(b.copy) };
            if (b?.call) return { text, call: String(b.call) };
            return { text, id: String(b?.id || '#card') };
        });
        prepared.push({
            source,
            buffer: buf,
            caption: caption ? String(caption) : undefined,
            card: {
                image: buf,
                nativeFlow,
                ...(caption ? { caption: String(caption) } : {}),
                ...(card.title ? { title: String(card.title) } : {}),
                ...(card.footer ? { footer: String(card.footer) } : {})
            }
        });
    }

    const text = String(data.text ?? data.message ?? data.body ?? '').trim();
    const footer = data.footer ? String(data.footer) : null;
    const payload = {
        ...(text ? { text } : {}),
        ...(footer ? { footer } : {}),
        cards: prepared.map(item => item.card)
    };

    try {
        const sent = await sock.sendMessage(jid, payload);
        return {
            success: true,
            mode: 'carousel',
            to: jid,
            cards: prepared.length,
            messageId: sent?.key?.id || null,
            text: text || null,
            footer: footer || null
        };
    } catch (err) {
        console.warn('[CONTROL API] carousel ditolak, fallback ke gambar terpisah:', err.message);
        const sentItems = [];
        for (const item of prepared) {
            const sent = await sock.sendMessage(jid, {
                image: item.buffer,
                ...(item.caption ? { caption: item.caption } : {})
            });
            sentItems.push({ messageId: sent?.key?.id || null });
        }
        return {
            success: true,
            mode: 'fallback',
            fallbackReason: err.message,
            to: jid,
            cards: prepared.length,
            sent: sentItems
        };
    }
}

function resolveReplyTarget(sock, chat, value) {
    if (!value) return null;
    if (typeof value === 'object') return value;
    const quoted = buildQuotedFromCache(sock, chat, value);
    if (!quoted) {
        const e = new Error(`Pesan yang mau dibalas tidak ditemukan di cache: ${value}. Cek id lewat wa_message_recent/wa_message_search/wa_message_get.`);
        e.code = 'NOT_FOUND';
        throw e;
    }
    return quoted;
}

async function sendText(sock, to, text, opts = {}) {
    const rawTarget = to || opts.to || opts.chat || opts.target || getLastActiveChat();
    if (!rawTarget) {
        const e = new Error('Target chat (to) wajib diisi');
        e.code = 'NO_TARGET';
        throw e;
    }
    const messageText = String(text ?? opts.text ?? opts.message ?? '').trim();
    if (!messageText) {
        const e = new Error('Teks pesan (text) wajib diisi');
        e.code = 'NO_TEXT';
        throw e;
    }

    const jid = await resolveSendJid(sock, rawTarget);
    if (!jid) {
        const e = new Error(`Target tidak valid: ${rawTarget}`);
        e.code = 'INVALID_TARGET';
        throw e;
    }

    let formatted = messageText.replace(/\*\*(.+?)\*\*/g, '*$1*');
    let mentionJids = [];
    if (Array.isArray(opts.mentions) && opts.mentions.length > 0) {
        const TaskScheduler = require('./task_scheduler');
        const resolved = await TaskScheduler.resolveMentions(sock, jid, opts.mentions);
        mentionJids = resolved.mentionJids || [];
        formatted = TaskScheduler.buildTextWithMentions(formatted, resolved.mentionTags || []);
    }

    const replyTo = opts.replyTo || opts.reply_to || opts.quotedId || opts.quoted_id || null;
    const quoted = resolveReplyTarget(sock, jid, replyTo);

    const sent = await sock.sendMessage(jid, {
        text: formatted,
        ...(mentionJids.length > 0 ? { mentions: mentionJids } : {})
    }, quoted ? { quoted } : undefined);
    return {
        success: true,
        to: jid,
        addressing: jid.endsWith('@lid') ? 'lid' : (jid.endsWith('@g.us') ? 'group' : 'pn'),
        keyRemoteJid: sent?.key?.remoteJid || null,
        messageId: sent?.key?.id || null,
        replyToMessageId: quoted?.key?.id || null,
        mentions: mentionJids,
        text: formatted
    };
}

async function contactSearch(sock, query, { chat = null, limit = 15 } = {}) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) {
        const e = new Error('Parameter query wajib diisi untuk mencari orang/kontak.');
        e.code = 'NO_TARGET';
        throw e;
    }

    const maxItems = Math.max(1, Math.min(50, Number(limit) || 15));
    const storeContacts = globalThis.__waStore?.contacts || {};
    const results = [];
    const seen = new Set();

    const addCandidate = (entry) => {
        const num = digits(entry.number || entry.jid || entry.lid);
        const key = num || entry.jid || entry.lid;
        if (!key || seen.has(key)) return;
        const haystack = [entry.name, entry.number, entry.jid, entry.lid]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
        if (!haystack.includes(q)) return;
        seen.add(key);
        results.push(entry);
    };

    // 1. Cari di grup target/aktif jika tersedia
    const targetGroup = resolveGroupJid(chat || getLastActiveChat());
    if (targetGroup && sock) {
        try {
            const meta = await sock.groupMetadata(targetGroup);
            for (const p of meta?.participants || []) {
                const jid = p.phoneNumber || p.id;
                const c = storeContacts[p.id] || storeContacts[jid] || {};
                const name = p.name || p.notify || c.name || c.notify || c.verifiedName || '';
                addCandidate({
                    name: name || null,
                    number: digits(p.phoneNumber) || digits(p.id) || null,
                    jid,
                    lid: p.lid || (String(p.id || '').endsWith('@lid') ? p.id : null),
                    isAdmin: Boolean(p.admin),
                    source: 'group',
                    groupJid: targetGroup
                });
            }
        } catch (_) {}
    }

    // 2. Cari di store.contacts (PM / daftar kontak tersimpan)
    for (const [jid, c] of Object.entries(storeContacts)) {
        if (!c || typeof c !== 'object') continue;
        if (String(jid).endsWith('@g.us')) continue;
        const name = c.name || c.notify || c.verifiedName || '';
        if (!name && !digits(jid).includes(q)) continue;
        addCandidate({
            name: name || null,
            number: digits(jid) || null,
            jid,
            lid: String(jid).endsWith('@lid') ? jid : null,
            isAdmin: false,
            source: 'contact'
        });
    }

    // 3. Cari di riwayat pesan terbaru (PM maupun grup)
    try {
        const Cache = require('./message_cache');
        const st = Cache.stats();
        for (const chatId of Object.keys(st.perChat || {})) {
            const recentMsgs = Cache.recent(chatId, { limit: 40 });
            for (const msg of recentMsgs) {
                if (!msg?.sender) continue;
                const name = msg.senderName || '';
                if (!name && !digits(msg.sender).includes(q)) continue;
                addCandidate({
                    name: name || null,
                    number: digits(msg.sender) || null,
                    jid: msg.sender,
                    lid: String(msg.sender).endsWith('@lid') ? msg.sender : null,
                    isAdmin: false,
                    source: String(chatId).endsWith('@g.us') ? 'group_history' : 'pm_history',
                    chatJid: chatId
                });
            }
        }
    } catch (_) {}

    return {
        success: true,
        query,
        count: Math.min(results.length, maxItems),
        results: results.slice(0, maxItems)
    };
}

async function groupTagAll(sock, chat, message, { hidetag = false, excludeBot = true } = {}) {
    const targetChat = resolveGroupJid(chat);
    if (!targetChat) {
        const e = new Error('chat grup wajib diisi atau tidak ada grup aktif');
        e.code = 'NOT_A_GROUP';
        throw e;
    }

    const meta = await sock.groupMetadata(targetChat);
    if (!isBotAdminIn(meta, sock)) {
        const e = new Error('Bot wajib menjadi admin di grup ini untuk melakukan tagall / mention all.');
        e.code = 'BOT_NOT_ADMIN';
        throw e;
    }

    const myIds = new Set(botIds(sock).map(digits).filter(Boolean));
    const mentionJids = [];
    const mentionTags = [];

    for (const p of meta.participants || []) {
        const jid = p.id || p.phoneNumber;
        if (!jid) continue;
        const d = digits(p.phoneNumber) || digits(p.id);
        if (excludeBot && d && myIds.has(d)) continue;
        if (!mentionJids.includes(jid)) mentionJids.push(jid);
        if (d) mentionTags.push(`@${d}`);
    }

    const baseMsg = String(message || 'Perhatian untuk seluruh anggota grup.').trim();
    const finalText = hidetag
        ? baseMsg
        : `${baseMsg}\n\n${mentionTags.join(' ')}`.trim();

    const sent = await sock.sendMessage(targetChat, {
        text: finalText,
        mentions: mentionJids
    });

    return {
        success: true,
        chat: targetChat,
        hidetag: Boolean(hidetag),
        mentionedCount: mentionJids.length,
        messageId: sent?.key?.id || null
    };
}

function parseClock(value, field) {
    const text = String(value === undefined || value === null ? '' : value).trim();
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(text)) {
        const err = new Error(`${field} wajib format HH:MM 24 jam, contoh 23:00`);
        err.code = 'INVALID_TIME';
        throw err;
    }
    return text;
}

async function groupSchedule(sock, chat, closeTime, openTime, enabled = true) {
    const targetChat = resolveGroupJid(chat);
    if (!targetChat) { const e = new Error('chat wajib diisi atau tidak ada grup aktif'); e.code = 'NO_TARGET'; throw e; }
    const { setDailySchedule, disableDailySchedule, getGroupStatus } = require('./group_manager');

    if (enabled === false) {
        const off = await disableDailySchedule(sock, targetChat, { isOwner: true, adminName: 'control-api' });
        const status = await getGroupStatus(sock, targetChat);
        return {
            chat: targetChat,
            ...off,
            dailySchedule: status.dailySchedule || null,
            closed: status.isClosed,
            verified: !status.dailySchedule
        };
    }

    const close = parseClock(closeTime, 'closeTime');
    const open = parseClock(openTime, 'openTime');
    if (close === open) {
        const err = new Error('closeTime dan openTime tidak boleh sama');
        err.code = 'INVALID_TIME';
        throw err;
    }

    const result = await setDailySchedule(sock, targetChat, close, open, { isOwner: true, adminName: 'control-api' });
    const status = await getGroupStatus(sock, targetChat);
    const saved = status.dailySchedule || null;
    return {
        chat: targetChat,
        ...result,
        dailySchedule: saved,
        closed: status.isClosed,
        verified: Boolean(saved && saved.closeTime === close && saved.openTime === open)
    };
}

async function groupScheduleStatus(sock, chat) {
    const targetChat = resolveGroupJid(chat);
    if (!targetChat) { const e = new Error('chat wajib diisi atau tidak ada grup aktif'); e.code = 'NO_TARGET'; throw e; }
    const { getGroupStatus } = require('./group_manager');
    const status = await getGroupStatus(sock, targetChat);
    if (status.success === false) {
        const err = new Error(status.message || 'Gagal membaca status grup');
        err.code = 'NOT_A_GROUP';
        throw err;
    }
    return {
        chat: targetChat,
        success: true,
        groupName: status.groupName,
        botIsAdmin: status.isBotAdmin,
        closed: status.isClosed,
        currentMode: status.currentMode,
        totalMembers: status.totalMembers,
        dailySchedule: status.dailySchedule || null,
        tempClose: status.tempClose || null
    };
}

function messageRecent(chat, { limit = 10, sinceMinutes = null, sender = null } = {}) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    if (!targetChat) { const e = new Error('chat wajib diisi atau tidak ada chat aktif'); e.code = 'NO_TARGET'; throw e; }
    const sinceMs = sinceMinutes ? Date.now() - Number(sinceMinutes) * 60000 : null;
    const list = Cache.recent(targetChat, { limit: Number(limit) || 10, sinceMs, sender });
    return {
        success: true,
        chat: targetChat,
        count: list.length,
        messages: list.map((r) => ({
            id: r.id,
            time: r.iso,
            relative: Cache.relativeFrom(r.ts),
            sender: r.sender,
            senderNumber: r.senderNumber,
            pushName: r.pushName,
            type: r.type,
            text: r.text,
            media: r.media,
            quotedId: r.quoted?.id || null
        }))
    };
}

async function messageRecentGroups(sock, { groupQueries = null, limitPerGroup = 5, maxGroups = 15, sinceMinutes = null } = {}) {
    const Cache = require('./message_cache');
    const sinceMs = sinceMinutes ? Date.now() - Number(sinceMinutes) * 60000 : null;
    const perLimit = Math.max(1, Math.min(Number(limitPerGroup) || 5, 25));
    const groupCap = Math.max(1, Math.min(Number(maxGroups) || 15, 50));

    let participating = {};
    try {
        if (sock && typeof sock.groupFetchAllParticipating === 'function') {
            participating = await sock.groupFetchAllParticipating();
        }
    } catch (_) {}

    const allGroups = Object.values(participating || {}).map((g) => ({
        jid: g.id,
        name: g.subject || g.id
    }));

    let queries = [];
    if (Array.isArray(groupQueries)) {
        queries = groupQueries.map(q => String(q || '').trim()).filter(Boolean);
    } else if (typeof groupQueries === 'string' && groupQueries.trim()) {
        queries = groupQueries.split(',').map(q => q.trim()).filter(Boolean);
    }

    let selectedGroups = [];
    if (queries.length > 0) {
        const lowerQueries = queries.map(q => q.toLowerCase());
        selectedGroups = allGroups.filter((g) => {
            const jidLow = String(g.jid || '').toLowerCase();
            const nameLow = String(g.name || '').toLowerCase();
            return lowerQueries.some(q => jidLow === q || jidLow.includes(q) || nameLow.includes(q));
        });
        // Fallback jika grup ada di cache tapi tidak muncul di participating
        if (selectedGroups.length === 0) {
            const cachedChats = Cache.stats().detail.filter(c => String(c.chat).endsWith('@g.us'));
            selectedGroups = cachedChats
                .filter(c => lowerQueries.some(q => String(c.chat).toLowerCase().includes(q) || String(c.name || '').toLowerCase().includes(q)))
                .map(c => ({ jid: c.chat, name: c.name || c.chat }));
        }
    } else {
        const cachedMap = new Map();
        for (const c of Cache.stats().detail) {
            if (String(c.chat).endsWith('@g.us')) {
                cachedMap.set(c.chat, c.lastTs || 0);
            }
        }
        selectedGroups = [...allGroups].sort((a, b) => (cachedMap.get(b.jid) || 0) - (cachedMap.get(a.jid) || 0));
    }

    selectedGroups = selectedGroups.slice(0, groupCap);
    const groupsOut = [];

    for (const grp of selectedGroups) {
        let list = Cache.recent(grp.jid, { limit: perLimit, sinceMs });
        if (list.length === 0) {
            try {
                ingestFromStore(grp.jid, Math.max(perLimit, 20), grp.name);
                list = Cache.recent(grp.jid, { limit: perLimit, sinceMs });
            } catch (_) {}
        }
        if (queries.length === 0 && list.length === 0) continue;
        groupsOut.push({
            groupJid: grp.jid,
            groupName: grp.name,
            count: list.length,
            messages: list.map((r) => ({
                id: r.id,
                time: r.iso,
                relative: Cache.relativeFrom(r.ts),
                sender: r.senderNumber || r.sender,
                pushName: r.pushName,
                type: r.type,
                text: r.text,
                media: r.media
            }))
        });
    }

    return {
        success: true,
        filtered: queries.length > 0,
        queries,
        matchedGroups: selectedGroups.length,
        returnedGroups: groupsOut.length,
        groups: groupsOut
    };
}

function messageGet(chat, id) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    if (!targetChat || !id) { const e = new Error('chat dan id wajib diisi'); e.code = 'NO_TARGET'; throw e; }
    const rec = Cache.get(targetChat, id);
    if (!rec) { const e = new Error('pesan tidak ada di cache'); e.code = 'NOT_FOUND'; throw e; }
    return { success: true, message: rec };
}

function messageSearch(chat, query, { limit = 20 } = {}) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    if (!targetChat) { const e = new Error('chat wajib diisi atau tidak ada chat aktif'); e.code = 'NO_TARGET'; throw e; }
    if (!query || !String(query).trim()) { const e = new Error('query wajib diisi'); e.code = 'NO_TARGET'; throw e; }
    const list = Cache.search(targetChat, query, { limit: Number(limit) || 20 });
    return {
        success: true,
        chat: targetChat,
        query: String(query),
        count: list.length,
        messages: list.map((r) => ({
            id: r.id,
            time: r.iso,
            sender: r.sender,
            pushName: r.pushName,
            type: r.type,
            text: r.text,
            media: r.media
        }))
    };
}

const LOCATION_REVERSE_TIMEOUT_MS = 8000;

/** Reverse geocode (koordinat -> alamat) via OpenStreetMap Nominatim. */
async function reverseGeocodeLocation(latitude, longitude) {
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return { success: false, error: 'Koordinat tidak valid' };
    }
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;
    try {
        const { fetchJson } = require('./myfunc');
        const data = await fetchJson(url, {
            timeout: LOCATION_REVERSE_TIMEOUT_MS,
            headers: {
                'User-Agent': 'MiMoAgent/1.0 (WhatsApp bot)',
                'Accept': 'application/json'
            }
        });
        if (!data || data instanceof Error || data.error) {
            return { success: false, error: data?.message || 'reverse geocode gagal' };
        }
        return {
            success: true,
            displayName: data.display_name || null,
            address: data.address || null,
            osmType: data.osm_type || null,
            osmId: data.osm_id || null,
            provider: 'OpenStreetMap Nominatim'
        };
    } catch (e) {
        return { success: false, error: e.message };
    }
}

/**
 * Ambil isi pesan share location (locationMessage / liveLocationMessage).
 * id dikosongkan -> pakai lokasi terbaru di cache chat tersebut.
 */
async function locationGet(sock, chat, data = {}) {
    const Cache = require('./message_cache');
    const LocationHelper = require('../mimo-agent/utils/LocationHelper');
    const targetChat = resolveAnyChatJid(chat);
    if (!targetChat) {
        const e = new Error('chat wajib diisi atau tidak ada chat aktif');
        e.code = 'NO_TARGET';
        throw e;
    }

    const wantedId = String(data.id || data.messageId || data.ref || '').trim();
    let found = null;

    if (wantedId) {
        const raw = Cache.rawGet(targetChat, wantedId) || Cache.quotedRawGet(targetChat, wantedId);
        if (raw) {
            const loc = LocationHelper.locationFromMessage(raw.raw || raw);
            if (loc) found = { location: loc, source: raw.quoted ? 'quoted_raw' : 'raw', record: null };
        }
        if (!found) {
            const record = Cache.get(targetChat, wantedId);
            const loc = LocationHelper.locationFromRecord(record);
            if (loc) found = { location: loc, source: 'cache', record };
        }
    } else {
        const list = Cache.recent(targetChat, { limit: Math.min(300, Cache.MAX_PER_CHAT) });
        for (let i = list.length - 1; i >= 0; i -= 1) {
            const record = list[i];
            const raw = Cache.rawGet(targetChat, record.id);
            const loc = (raw && LocationHelper.locationFromMessage(raw.raw || raw))
                || LocationHelper.locationFromRecord(record);
            if (loc) {
                found = { location: loc, source: raw ? 'raw' : 'cache', record };
                break;
            }
        }
    }

    if (!found) {
        const e = new Error('Tidak ada pesan share location yang ditemukan di cache chat ini');
        e.code = 'NOT_FOUND';
        throw e;
    }

    const record = found.record;
    const out = {
        success: true,
        chat: targetChat,
        id: record?.id || wantedId || null,
        source: found.source,
        sender: record?.sender || null,
        pushName: record?.pushName || null,
        time: record?.iso || null,
        ...found.location
    };

    if (data.reverse === true) {
        out.reverse = await reverseGeocodeLocation(out.latitude, out.longitude);
    }

    return out;
}

async function messageFetch(sock, chat, { count = 50, waitMs = 6000, anchorId = null, anchorTs = null, fromMe = null } = {}) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    if (!targetChat) { const e = new Error('chat wajib diisi atau tidak ada chat aktif'); e.code = 'NO_TARGET'; throw e; }
    if (!sock || typeof sock.fetchMessageHistory !== 'function') {
        const e = new Error('socket tidak mendukung fetchMessageHistory'); e.code = 'LIVE_UNSUPPORTED'; throw e;
    }
    
    
    const known = Cache.recent(targetChat, { limit: Cache.MAX_PER_CHAT });
    
    
    
    const anchorMsg = anchorId
        ? { id: String(anchorId), ts: Number(anchorTs) || Date.now(), fromMe: fromMe === null ? false : Boolean(fromMe), iso: null }
        : known[0];
    if (!anchorMsg) {
        const e = new Error('belum ada pesan di cache chat ini, tidak ada anchor untuk minta riwayat');
        e.code = 'NO_ANCHOR'; throw e;
    }
    const requested = Math.max(1, Math.min(Number(count) || 50, 200));
    const startedAt = Date.now();
    const result = await sock.fetchMessageHistory(
        requested,
        { remoteJid: targetChat, fromMe: Boolean(anchorMsg.fromMe), id: anchorMsg.id },
        Math.floor((anchorMsg.ts || Date.now()) / 1000)
    );
    let ingested = 0;
    let totalCached = known.length;
    while (Date.now() - startedAt < Math.max(1000, Number(waitMs) || 6000)) {
        await new Promise((r) => setTimeout(r, 500));
        const now = Cache.recent(targetChat, { limit: Cache.MAX_PER_CHAT });
        totalCached = now.length;
        ingested = Math.max(0, now.length - known.length);
        if (ingested > 0) break;
        
        if (!sock?.user) break;
    }
    let storeResult = { available: false, ingested: 0, received: 0 };
    if (ingested === 0) {
        storeResult = ingestFromStore(targetChat, Math.max(requested, 100));
        if (storeResult.ingested > 0) totalCached = Cache.recent(targetChat, { limit: Cache.MAX_PER_CHAT }).length;
    }

    return {
        success: true,
        chat: targetChat,
        requested,
        anchorId: anchorMsg.id,
        anchorTime: anchorMsg.iso,
        ingested,
        totalCached,
        waitedMs: Date.now() - startedAt,
        peerRequestId: result?.id || null,
        store: storeResult,
        note: ingested > 0
            ? 'riwayat masuk ke memory (on-demand history)'
            : (storeResult.ingested > 0
                ? 'on-demand history tidak dijawab server, tapi store memory memberi tambahan pesan'
                : 'server tidak mengirim riwayat dan store tidak punya pesan tambahan untuk chat ini')
    };
}

function ingestFromStore(chat, count = 100, chatName = null) {
    const Cache = require('./message_cache');
    const store = globalThis.__waStore;
    if (!store || typeof store.loadMessages !== 'function') {
        return { available: false, ingested: 0, received: 0, reason: 'store belum terpasang (perlu restart bot sekali)' };
    }
    try {
        const messages = store.loadMessages(chat, Math.max(1, Number(count) || 100)) || [];
        const res = Cache.ingestRaw(messages, { chatName, source: 'store' });
        return { available: true, ingested: res.ingested, received: messages.length };
    } catch (err) {
        return { available: true, ingested: 0, received: 0, error: err.message };
    }
}

async function messageThreadWithLive(sock, chat, id, opts = {}) {
    const Cache = require('./message_cache');
    let data = messageThread(chat, id, opts);
    if (!data.found && opts.live) {
        try {
            const storeTry = ingestFromStore(chat, opts.fetchCount || 200);
            if (storeTry.ingested > 0) data = messageThread(chat, id, opts);
            if (data.found) {
                data.liveFetch = { attempted: true, source: 'store', ingested: storeTry.ingested, received: storeTry.received };
                return data;
            }
            const fetched = await messageFetch(sock, chat, { count: opts.fetchCount || 50, waitMs: opts.waitMs || 5000 });
            data = messageThread(chat, id, opts);
            data.liveFetch = { attempted: true, ingested: fetched.ingested, waitedMs: fetched.waitedMs, note: fetched.note, store: fetched.store };
        } catch (err) {
            data.liveFetch = { attempted: true, error: err.code || 'LIVE_FAILED', message: err.message };
        }
    }
    return data;
}

async function deleteOwnMessage(sock, chat, id) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    const targetId = String(id || '').trim();
    if (!targetChat || !targetId) {
        const e = new Error('chat dan id pesan wajib diisi'); e.code = 'NO_TARGET'; throw e;
    }

    let rec = Cache.get(targetChat, targetId);
    if (rec?.chat === targetChat && rec.id === targetId && rec.fromMe !== true && rec.quotedId) {
        const quoted = Cache.get(targetChat, rec.quotedId);
        if (quoted?.chat === targetChat && quoted.id === rec.quotedId && quoted.fromMe === true) {
            rec = quoted;
        }
    }
    if (!rec) {
        const e = new Error('pesan target tidak ada di cache; pastikan ID benar dan chat cocok'); e.code = 'NOT_FOUND'; throw e;
    }
    if (rec.chat !== targetChat || rec.fromMe !== true) {
        const e = new Error('hanya pesan yang dikirim bot sendiri yang bisa dihapus'); e.code = 'NOT_OWN_MESSAGE'; throw e;
    }
    const resolvedId = rec.id;

     if (!sock || typeof sock.sendMessage !== 'function') {
        const e = new Error('socket WhatsApp tidak tersedia'); e.code = 'SOCKET_UNAVAILABLE'; throw e;
    }

    const key = {
        remoteJid: targetChat,
        id: resolvedId,
        fromMe: true,
        ...(targetChat.endsWith('@g.us') && rec.sender ? { participant: rec.sender } : {})
    };
    await sock.sendMessage(targetChat, { delete: key });
    return { success: true, chat: targetChat, id: resolvedId, deleted: true };
}

async function messageGetWithLive(sock, chat, id, opts = {}) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    let rec = targetChat ? Cache.get(targetChat, id) : null;
    if (!rec && opts.live && targetChat) {
        try {
            ingestFromStore(targetChat, opts.fetchCount || 200);
            rec = Cache.get(targetChat, id);
            if (rec) return { success: true, message: rec, source: 'store' };
            const fetched = await messageFetch(sock, targetChat, { count: opts.fetchCount || 50, waitMs: opts.waitMs || 5000 });
            rec = Cache.get(targetChat, id);
            if (!rec) {
                const e = new Error('pesan tidak ada di cache setelah live fetch');
                e.code = 'NOT_FOUND';
                e.detail = { ingested: fetched.ingested, note: fetched.note };
                throw e;
            }
        } catch (err) {
            if (err.code === 'NOT_FOUND') throw err;
            const e = new Error(`pesan tidak ada di cache (live fetch gagal: ${err.code || err.message})`);
            e.code = 'NOT_FOUND';
            throw e;
        }
    }
    if (!rec) { const e = new Error('pesan tidak ada di cache'); e.code = 'NOT_FOUND'; throw e; }
    return { success: true, message: rec };
}

function messageThread(chat, id, { before = 5, after = 5, depth = 4, head = 3 } = {}) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    if (!targetChat || !id) { const e = new Error('chat dan id wajib diisi'); e.code = 'NO_TARGET'; throw e; }
    const t = Cache.thread(targetChat, id, {
        before: Number(before) || 0,
        after: Number(after) || 0,
        depth: Number(depth) || 4,
        head: Number(head) || 0
    });
    const brief = (r) => (r ? {
        id: r.id,
        time: r.iso || null,
        relative: r.ts ? Cache.relativeFrom(r.ts) : null,
        sender: r.sender || null,
        senderNumber: r.senderNumber || null,
        pushName: r.pushName || null,
        type: r.type || null,
        text: r.text || null,
        media: r.media || null,
        quotedId: r.quoted?.id || null
    } : null);

    return {
        success: true,
        chat: targetChat,
        id,
        found: Boolean(t.target),
        target: brief(t.target),
        chain: t.chain.map((c) => ({
            level: c.level,
            inCache: c.inCache,
            message: brief(c.record)
        })),
        before: t.before.map(brief),
        after: t.after.map(brief),
        head: t.head.map(brief),
        totalCached: t.totalCached
    };
}

function messageStats() {
    const Cache = require('./message_cache');
    return { success: true, ...Cache.stats() };
}

async function antiforwardStatus(chat) {
    const Store = require('./antiforward_store');
    const state = Store.readState();
    const scope = chat ? (resolveGroupJid(chat) || String(chat).trim()) : null;
    return {
        success: true,
        enabledAll: state.enabled_all === true,
        group: scope ? { chat: scope, enabled: Store.isGroupEnabled(state, scope), salesGuard: Store.isSalesGuardEnabled(state, scope) } : null,
        exempt: scope ? Store.listExempt(state, scope) : {
            groups: Object.keys(state.exempt || {})
        }
    };
}

async function antiforwardExempt(sock, chat, type, target, action, addedBy) {
    const Store = require('./antiforward_store');
    const scope = (chat && String(chat).trim())
        ? (resolveGroupJid(chat) || String(chat).trim())
        : Store.GLOBAL_KEY;
    const kind = String(type || 'sender').toLowerCase();
    const act = String(action || 'add').toLowerCase();
    if (!['add', 'remove'].includes(act)) {
        const err = new Error("action wajib 'add' atau 'remove'");
        err.code = 'INVALID_ACTION';
        throw err;
    }
    if (!target || !String(target).trim()) {
        const err = new Error('target wajib diisi (nomor, JID, atau JID @newsletter)');
        err.code = 'NO_TARGET';
        throw err;
    }

    const state = Store.readState();
    const who = addedBy || 'control-api';

    if (kind === 'channel' || kind === 'newsletter') {
        const jid = String(target).trim();
        const res = act === 'add'
            ? Store.addChannel(state, scope, { jid, addedBy: who })
            : Store.removeChannel(state, scope, jid);
        Store.writeState(state);
        const after = Store.listExempt(Store.readState(), scope);
        return {
            success: true,
            scope,
            type: 'channel',
            action: act,
            target: jid,
            changed: act === 'add' ? res.added : res.removed,
            alreadyExists: Boolean(res.alreadyExists),
            entry: res.entry || null,
            verified: act === 'add'
                ? after.channels.some((e) => e.jid === Store.normJid(jid))
                : !after.channels.some((e) => e.jid === Store.normJid(jid))
        };
    }

    if (kind !== 'sender') {
        const err = new Error("type wajib 'sender' atau 'channel'");
        err.code = 'INVALID_ACTION';
        throw err;
    }

    const raw = String(target).trim();
    const isJid = raw.includes('@');
    let jid = isJid ? raw : `${Store.digitsOf(raw)}@s.whatsapp.net`;
    let lid = isJid && raw.endsWith('@lid') ? raw : null;
    const number = Store.digitsOf(raw) || null;

    if (!isJid && !number) {
        const err = new Error('nomor tidak valid');
        err.code = 'INVALID_TARGET';
        throw err;
    }

    if (act === 'add' && !lid && sock?.signalRepository?.lidMapping?.getLIDForPN) {
        try {
            const resolved = await sock.signalRepository.lidMapping.getLIDForPN(jid);
            if (resolved) lid = resolved;
        } catch (_) {}
    }

    const res = act === 'add'
        ? Store.addSender(state, scope, { jid, lid, number, addedBy: who })
        : Store.removeSender(state, scope, jid);
    Store.writeState(state);

    const after = Store.listExempt(Store.readState(), scope);
    const stillThere = after.senders.some((e) => Store.samePerson(e.jid, jid) || (lid && Store.samePerson(e.lid, lid)));

    return {
        success: true,
        scope,
        type: 'sender',
        action: act,
        target: raw,
        jid: Store.normJid(jid),
        lid: lid ? Store.normJid(lid) : null,
        changed: act === 'add' ? res.added : res.removed,
        alreadyExists: Boolean(res.alreadyExists),
        entry: res.entry || null,
        verified: act === 'add' ? stillThere : !stillThere
    };
}

async function groupDescription(sock, chat, desc) {
    const meta = await requireBotAdmin(sock, chat);
    const targetChat = meta.id;
    if (desc === undefined || desc === null) {
        const err = new Error('desc wajib diisi (kirim string kosong hanya kalau memang mau menghapus deskripsi)');
        err.code = 'NO_DESC';
        throw err;
    }
    const text = String(desc).trim();
    const before = meta.desc;
    await sock.groupUpdateDescription(targetChat, text);
    return {
        chat: targetChat,
        success: true,
        beforeLength: String(before || '').length,
        afterLength: text.length
    };
}

async function groupJoinRequests(sock, chat, action, numbers) {
    const meta = await requireBotAdmin(sock, chat);
    const targetChat = meta.id;
    const act = String(action || 'list').toLowerCase();
    if (act === 'list') {
        const pending = await sock.groupRequestParticipantsList(targetChat);
        return {
            chat: targetChat,
            total: (pending || []).length,
            requests: (pending || []).map(p => ({
                jid: p.jid,
                number: digits(p.jid) || null,
                requestedAt: p.request_time || null
            }))
        };
    }
    if (act === 'approve' || act === 'reject') {
        const list = Array.isArray(numbers) ? numbers : (numbers ? [numbers] : []);
        const jids = list.map(n => findParticipant(meta, n)).filter(Boolean).map(p => p.id);
        const targets = jids.length ? jids : list.map(toJid).filter(Boolean);
        if (!targets.length) {
            const err = new Error('numbers wajib diisi');
            err.code = 'NO_TARGET';
            throw err;
        }
        const results = await sock.groupRequestParticipantsUpdate(targetChat, targets, act);
        return {
            chat: targetChat,
            action: act,
            success: (results || []).some(r => String(r.status) === '200'),
            results: (results || []).map(r => ({ jid: r.jid, status: String(r.status), ok: String(r.status) === '200' }))
        };
    }
    const err = new Error('action tidak dikenal: pakai list | approve | reject');
    err.code = 'INVALID_ACTION';
    throw err;
}

function parseInviteCode(input) {
    if (!input || typeof input !== 'string' || !input.trim()) {
        const err = new Error('Field "link" wajib diisi: URL undangan grup atau kode undangannya');
        err.code = 'NO_LINK';
        throw err;
    }
    let raw = input.trim();
    const fromUrl = raw.match(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{8,})/i);
    if (fromUrl) raw = fromUrl[1];
    raw = raw.split('?')[0].split('#')[0].trim();
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(raw)) {
        const err = new Error('Kode undangan tidak valid. Kirim URL https://chat.whatsapp.com/... atau kode mentahnya.');
        err.code = 'INVALID_LINK';
        throw err;
    }
    return raw;
}

function upsertDiag(chat = null) {
    const list = globalThis.__waUpsertDiag || [];
    const targetChat = chat ? resolveAnyChatJid(chat) : null;
    const out = targetChat ? list.filter(x => x.chat === targetChat) : list;
    return { total: list.length, items: out.slice(-20).reverse() };
}

async function messageRawDiag(sock, chat, id) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(chat);
    const attempts = [];
    let raw = null;
    let source = null;

    const mem = targetChat ? Cache.rawGet(targetChat, id) : null;
    attempts.push({ path: 'memory', hit: Boolean(mem) });
    if (mem) { raw = mem.raw || mem; source = 'memory'; }

    if (!raw && targetChat) {
        const quo = Cache.quotedRawGet(targetChat, id);
        attempts.push({ path: 'quoted', hit: Boolean(quo) });
        if (quo) { raw = quo.raw || quo; source = 'quoted'; }
    }

    if (!raw && targetChat) {
        try {
            const store = globalThis.__waStore;
            const list = typeof store?.loadMessages === 'function' ? await store.loadMessages(targetChat, 200) : [];
            const found = (list || []).find(x => x?.key?.id === id || x?.id === id);
            attempts.push({ path: 'store', hit: Boolean(found), scanned: (list || []).length });
            if (found) { raw = found; source = 'store'; }
        } catch (e) {
            attempts.push({ path: 'store', hit: false, error: e.message });
        }
    }

    if (!raw) {
        const err = new Error('Pesan mentah tidak ada di memory/quoted/store; coba balas pesannya dengan mention bot atau kirim ulang');
        err.code = 'NOT_FOUND';
        err.attempts = attempts;
        throw err;
    }

    const topKeys = Object.keys(raw?.message || {});
    const { type, body } = Cache.unwrapMessage(raw?.message);
    return {
        id,
        chat,
        source,
        attempts,
        topKeys,
        viewOnce: Cache.viewOnceOf(raw?.message),
        type,
        bodyKeys: body && typeof body === 'object' ? Object.keys(body) : [],
        hasUrl: Boolean(body?.url),
        hasDirectPath: Boolean(body?.directPath),
        hasMediaKey: Boolean(body?.mediaKey),
        hasFileSha: Boolean(body?.fileSha256),
        fileLength: body?.fileLength ? Number(body.fileLength) : null,
        mimetype: body?.mimetype || null,
        mtype: raw?.mtype || null,
        messageNull: !raw?.message
    };
}

async function groupJoin(sock, link) {
    const code = parseInviteCode(link);

    let info = null;
    try {
        info = await sock.groupGetInviteInfo(code);
    } catch (e) {
        const err = new Error('Undangan tidak bisa dibaca (mungkin sudah dicabut/kedaluwarsa): ' + (e.message || 'unknown'));
        err.code = 'INVITE_INVALID';
        err.detail = e.message || null;
        throw err;
    }

    const preview = {
        jid: info?.id || null,
        name: info?.subject || null,
        participants: typeof info?.size === 'number' ? info.size : (Array.isArray(info?.participants) ? info.participants.length : null),
        approvalRequired: Boolean(info?.joinApprovalMode),
        announce: Boolean(info?.announce)
    };

    
    if (preview.jid) {
        try {
            const meta = await sock.groupMetadata(preview.jid);
            if (meta && Array.isArray(meta.participants)) {
                return { joined: true, alreadyMember: true, pending: false, ...preview, inviteCode: code };
            }
        } catch (e) {
            
        }
    }

    let accepted = null;
    let acceptError = null;
    try {
        accepted = await sock.groupAcceptInvite(code);
    } catch (e) {
        acceptError = e;
    }

    const jid = preview.jid
        || (typeof accepted === 'string' ? accepted : accepted?.id)
        || null;

    let meta = null;
    if (jid) {
        try {
            meta = await sock.groupMetadata(jid);
        } catch (e) {
            meta = null;
        }
    }
    const isMember = Boolean(meta && Array.isArray(meta.participants));

    if (!isMember) {
        if (preview.approvalRequired) {
            return {
                joined: false,
                pending: true,
                approvalRequired: true,
                jid,
                name: preview.name,
                participants: preview.participants,
                inviteCode: code,
                note: 'Grup memakai persetujuan admin. Permintaan join sudah dikirim, tinggal tunggu admin approve.'
            };
        }
        const err = new Error('Gagal join grup: ' + (acceptError?.message || 'status keanggotaan tidak terkonfirmasi'));
        err.code = 'JOIN_FAILED';
        err.detail = acceptError?.message || null;
        throw err;
    }

    return {
        joined: true,
        pending: false,
        approvalRequired: preview.approvalRequired,
        jid,
        name: meta.subject || preview.name,
        participants: meta.participants.length,
        announce: Boolean(meta.announce),
        inviteCode: code
    };
}

async function groupLeave(sock, chat, confirm) {
    if (confirm !== true) {
        const err = new Error('Set confirm=true untuk keluar grup. Aksi ini tidak bisa dibatalkan.');
        err.code = 'NEED_CONFIRM';
        throw err;
    }
    const meta = await metadataOf(sock, chat);
    const targetChat = meta.id;
    await sock.groupLeave(targetChat);
    return { chat: targetChat, left: true, name: meta.subject };
}


async function mediaSave(sock, chat, id, { tags = null, note = null, live = true } = {}) {
    const Store = require('./media_store');
    const targetChat = resolveAnyChatJid(chat);
    if (!targetChat || !id) { const e = new Error('chat dan id wajib diisi'); e.code = 'NO_TARGET'; throw e; }
    const res = await Store.save(sock, { chat: targetChat, id, tags, note, live: live !== false });
    return { chat: targetChat, messageId: id || null, ...res };
}

async function voiceTranscribe(sock, chat, id, { live = true } = {}) {
    const Store = require('./media_store');
    const targetChat = resolveAnyChatJid(chat);
    if (!targetChat || !id) { const e = new Error('chat dan id wajib diisi'); e.code = 'NO_TARGET'; throw e; }
    const { execFile } = require('child_process');
    const { promisify } = require('util');
    const execFileAsync = promisify(execFile);
    const tmpDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'wa-stt-'));
    const audioPath = path.join(tmpDir, 'voice.ogg');
    try {
        const audio = await Store.downloadRawMedia(sock, { chat: targetChat, id, live: live !== false });
        const MAX_AUDIO_BYTES = 16 * 1024 * 1024;
        if (audio.buffer.length > MAX_AUDIO_BYTES) {
            const e = new Error('audio melebihi batas 16 MB'); e.code = 'TOO_LARGE'; throw e;
        }
        fs.writeFileSync(audioPath, audio.buffer, { mode: 0o600, flag: 'wx' });
        audio.buffer = null;
        const sttPython = process.env.WA_STT_PYTHON
            || (fs.existsSync('/root/venv-bot/bin/python') ? '/root/venv-bot/bin/python' : 'python3');
        const { stdout } = await execFileAsync(
            sttPython,
            [path.join(__dirname, 'voice_transcribe.py'), '--input', audioPath],
            { timeout: 300000, maxBuffer: 1024 * 1024, env: { PATH: '/usr/bin:/bin', HOME: '/root', WA_STT_MODEL_DIR: '/root/.cache/whisper', WA_STT_MODEL: process.env.WA_STT_MODEL || 'small' } }
        );
        const result = JSON.parse(stdout);
        if (!result.success) { const e = new Error(result.error || 'transkripsi gagal'); e.code = 'TRANSCRIPTION_FAILED'; throw e; }
        return { chat: targetChat, messageId: id, text: result.text, language: result.language, duration: result.duration, source: audio.source, localOnly: true };
    } finally {
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
    }
}

async function runVoiceTranscription(sock, chat, id, opts = {}) {
    try { return await voiceTranscribe(sock, chat, id, opts); }
    catch (err) {
        if (!err.code) {
            err.code = err.killed ? 'TRANSCRIPTION_TIMEOUT' : 'TRANSCRIPTION_FAILED';
            if (err.stderr) err.message = String(err.stderr).slice(-1200).trim() || err.message;
        }
        throw err;
    }
}

async function voiceTranscriberStatus() {
    try {
        const { stdout } = await require('util').promisify(require('child_process').execFile)(
            process.env.WA_STT_PYTHON || 'python3', ['-c', 'import faster_whisper; print("ready")'],
            { timeout: 10000, maxBuffer: 1024, env: { PATH: '/usr/bin:/bin', HOME: '/root' } }
        );
        return { available: stdout.trim() === 'ready', localOnly: true, model: process.env.WA_STT_MODEL || 'small' };
    } catch (err) { return { available: false, localOnly: true, error: err.message }; }
}

function mediaList({ tags = null, kind = null, chat = null, q = null, limit = 20, offset = 0 } = {}) {
    const chatFilter = chat ? resolveAnyChatJid(chat) : null;
    return require('./media_store').list({ tags, kind, chat: chatFilter, q, limit, offset });
}

function mediaGet(ref) {
    if (!ref) { const e = new Error('ref wajib diisi (sha atau potongan sha)'); e.code = 'NO_TARGET'; throw e; }
    return require('./media_store').get(ref);
}

function mediaTag(ref, { add = null, remove = null, replace = null } = {}) {
    if (!ref) { const e = new Error('ref wajib diisi (sha atau potongan sha)'); e.code = 'NO_TARGET'; throw e; }
    return require('./media_store').tag(ref, { add, remove, replace });
}

function mediaStats() {
    const out = require('./media_store').stats();
    
    
    try {
        const Cache = require('./message_cache');
        if (typeof Cache.rawStats === 'function') out.raw = Cache.rawStats();
        out.cacheTap = {
            attached: !!global.__waControlSock?.__waCacheTap,
            ingested: Number(global.__waCacheTapCount) || 0
        };
        const st = globalThis.__waStore;
        out.store = {
            available: !!(st && typeof st.loadMessages === 'function'),
            note: st ? null : 'store Baileys belum tertangkap proses; aktif setelah pesan berikutnya masuk atau bot restart'
        };
    } catch {  }
    return out;
}

async function mediaDelete(ref) {
    if (!ref) { const e = new Error('ref wajib diisi (sha atau potongan sha)'); e.code = 'NO_TARGET'; throw e; }
    return require('./media_store').remove(ref);
}

async function mediaSend(sock, ref, { to = null, caption = null, asDocument = false, replyTo = null, reply_to = null, quotedId = null, quoted_id = null } = {}) {
    const Store = require('./media_store');
    const { item, payload } = Store.payloadFor(ref, { caption, asDocument });
    const target = to || item.source?.chat || getLastActiveChat();
    if (!target) { const e = new Error('tujuan kirim tidak diketahui, isi to'); e.code = 'NO_TARGET'; throw e; }
    const jid = await resolveSendJid(sock, target);
    if (!jid) { const e = new Error(`Target tidak valid: ${target}`); e.code = 'INVALID_TARGET'; throw e; }
    const quoted = resolveReplyTarget(sock, jid, replyTo || reply_to || quotedId || quoted_id);
    const sent = await sock.sendMessage(jid, payload, quoted ? { quoted } : undefined);
    return {
        success: true,
        to: jid,
        addressing: jid.endsWith('@lid') ? 'lid' : (jid.endsWith('@g.us') ? 'group' : 'pn'),
        messageId: sent?.key?.id || null,
        replyToMessageId: quoted?.key?.id || null,
        item
    };
}


const MAX_STICKER_BURST = 10;

/** Reaction ke pesan tertentu (satu reaction per akun per pesan; kirim ulang = ganti emoji). */
async function reactToMessage(sock, chat, data = {}) {
    const Cache = require('./message_cache');
    const targetChat = resolveAnyChatJid(data.chat || chat);
    const targetId = String(data.id || data.messageId || data.ref || '').trim();
    if (!targetChat || !targetId) {
        const e = new Error('chat dan id pesan wajib diisi'); e.code = 'NO_TARGET'; throw e;
    }
    if (!sock || typeof sock.sendMessage !== 'function') {
        const e = new Error('socket WhatsApp tidak tersedia'); e.code = 'SOCKET_UNAVAILABLE'; throw e;
    }
    const emoji = String(data.emoji || data.reaction || data.text || '').trim();
    if (!emoji) { const e = new Error('emoji reaction wajib diisi'); e.code = 'INVALID_EMOJI'; throw e; }

    const rec = Cache.get(targetChat, targetId);
    if (!rec && data.fromMe === undefined) {
        const e = new Error('Pesan tidak ada di cache. Panggil wa_message_get dulu, atau isi fromMe/participant.'); e.code = 'NOT_FOUND'; throw e;
    }
    const fromMe = data.fromMe !== undefined ? Boolean(data.fromMe) : Boolean(rec?.fromMe);
    const participant = data.participant || (!fromMe ? rec?.sender : null) || null;
    const key = { remoteJid: targetChat, fromMe, id: targetId };
    if (String(targetChat).endsWith('@g.us') && participant) key.participant = participant;

    await sock.sendMessage(targetChat, { react: { key, text: emoji } });
    return { success: true, chat: targetChat, id: targetId, emoji, key };
}

/** Simpan stiker dari pesan atau file dengan id & nama. */
async function stickerSave(sock, data = {}) {
    const Sticker = require('./sticker_store');
    const name = data.name || data.label || null;
    const id = data.id || data.stickerId || data.sticker_id || null;
    const filePath = data.filePath || data.file_path || data.path;
    if (filePath) {
        return { success: true, sticker: Sticker.saveFromFile({ filePath, id, name }) };
    }
    const chat = data.chat || getLastActiveChat();
    const messageId = data.messageId || data.message_id || data.ref || data.message;
    return { success: true, sticker: await Sticker.saveFromMessage(sock, { chat, messageId, id, name }) };
}

function stickerList(data = {}) {
    const Sticker = require('./sticker_store');
    const items = Sticker.list();
    return {
        success: true,
        count: items.length,
        stickers: items.map(item => ({
            id: item.id, name: item.name, bytes: item.bytes, savedAt: item.savedAt
        }))
    };
}

/** Kirim stiker tersimpan, bisa 1-10 kali, opsional sebagai reply. */
async function stickerSend(sock, data = {}) {
    const Sticker = require('./sticker_store');
    const ref = data.ref || data.id || data.name || data.sticker;
    if (!ref) { const e = new Error('id/nama stiker wajib diisi'); e.code = 'NO_STICKER'; throw e; }
    const item = Sticker.get(ref);
    if (!item) { const e = new Error(`Stiker '${ref}' tidak ditemukan`); e.code = 'STICKER_NOT_FOUND'; throw e; }

    const rawTarget = data.to || data.chat || data.target || getLastActiveChat();
    if (!rawTarget) { const e = new Error('Target chat (to) wajib diisi'); e.code = 'NO_TARGET'; throw e; }
    const jid = await resolveSendJid(sock, rawTarget);
    if (!jid) { const e = new Error(`Target tidak valid: ${rawTarget}`); e.code = 'INVALID_TARGET'; throw e; }

    const count = Math.max(1, Math.min(MAX_STICKER_BURST, Number(data.count) || 1));
    const quoted = resolveReplyTarget(sock, jid, data.replyTo || data.reply_to || data.quotedId || data.quoted_id);
    const buffer = fs.readFileSync(item.path);
    const messageIds = [];
    for (let i = 0; i < count; i += 1) {
        if (i > 0) await new Promise(r => setTimeout(r, 350));
        const sent = await sock.sendMessage(jid, { sticker: buffer }, quoted ? { quoted } : undefined);
        messageIds.push(sent?.key?.id || null);
    }
    return {
        success: true,
        to: jid,
        sticker: { id: item.id, name: item.name },
        count,
        messageIds,
        replyToMessageId: quoted?.key?.id || null
    };
}

/**
 * "Reaction" memakai stiker: kirim stiker sebagai associated child
 * (AssociationType.STICKER_ANNOTATION) ke pesan induk.
 */
async function stickerAnnotate(sock, data = {}) {
    const fs = require('fs');
    const Sticker = require('./sticker_store');
    const Cache = require('./message_cache');
    const { prepareWAMessageMedia, generateWAMessageFromContent, AssociationType } = require('llamabaileys');

    const item = Sticker.get(data.ref || data.id || data.name || data.sticker);
    if (!item) { const e = new Error('stiker tidak ditemukan'); e.code = 'STICKER_NOT_FOUND'; throw e; }

    const rawTarget = data.to || data.chat || data.target || getLastActiveChat();
    if (!rawTarget) { const e = new Error('Target chat (to) wajib diisi'); e.code = 'NO_TARGET'; throw e; }
    const target = await resolveSendJid(sock, rawTarget);
    if (!target) { const e = new Error(`Target tidak valid: ${rawTarget}`); e.code = 'INVALID_TARGET'; throw e; }

    const parentId = String(
        data.parent_id || data.parentId || data.reply_to || data.replyTo || data.messageId || data.message_id || ''
    ).trim();
    if (!parentId) {
        const e = new Error('id pesan yang akan di-reaction wajib diisi (parent_id/reply_to)');
        e.code = 'NO_TARGET'; throw e;
    }
    const parentRec = Cache.get(target, parentId);
    if (!parentRec && data.fromMe === undefined) {
        const e = new Error('Pesan induk tidak ada di cache. Panggil wa_message_get dulu, atau isi fromMe/participant.');
        e.code = 'NOT_FOUND'; throw e;
    }
    const fromMe = data.fromMe !== undefined ? Boolean(data.fromMe) : Boolean(parentRec?.fromMe);
    const participant = data.participant || (!fromMe ? parentRec?.sender : null) || null;
    const parentKey = { remoteJid: target, id: parentId, fromMe };
    if (String(target).endsWith('@g.us') && participant) parentKey.participant = participant;

    const media = await prepareWAMessageMedia(
        { sticker: fs.readFileSync(item.path) },
        { upload: sock.waUploadToServer, jid: target }
    );
    const content = {
        stickerMessage: media.stickerMessage,
        messageContextInfo: {
            messageAssociation: {
                associationType: AssociationType.STICKER_ANNOTATION,
                parentMessageKey: parentKey
            }
        }
    };
    const full = generateWAMessageFromContent(target, content, { userJid: sock.user?.id });
    await sock.relayMessage(target, full.message, { messageId: full.key.id });
    return {
        success: true,
        to: target,
        parentId,
        associationType: AssociationType.STICKER_ANNOTATION,
        sticker: { id: item.id, name: item.name },
        messageId: full.key.id
    };
}

function stickerDelete(data = {}) {
    const Sticker = require('./sticker_store');
    return Sticker.remove(data.ref || data.id || data.name || data.sticker);
}

function json(res, code, payload) {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
}

function authorized(req, url) {
    if (!TOKEN) return false;
    const header = req.headers['x-control-token'] || req.headers['authorization'];
    const token = String(header || '').replace(/^Bearer\s+/i, '').trim();
    if (token && token === TOKEN) return true;
    const q = url.searchParams.get('token');
    return Boolean(q && q === TOKEN);
}

function createHandler(getSock) {
    return function handler(req, res) {
        const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
        const route = url.pathname.replace(/\/+$/, '') || '/';

        if (!authorized(req, url)) {
            return json(res, 401, { success: false, error: 'Unauthorized: header x-control-token tidak valid' });
        }

        const sock = typeof getSock === 'function' ? getSock() : null;

        if (route === '/health') {
            return json(res, 200, {
                success: true,
                service: 'WhatsApp Group Control API',
                version: VERSION,
                botConnected: Boolean(sock?.user?.id),
                botId: sock?.user?.id || null,
                botLid: sock?.user?.lid || null,
                port: PORT,
                actions: ['add', 'antiforward_exempt', 'antiforward_status', 'ban_user', 'banned_list', 'carousel', 'contact_search', 'delegate_grant', 'delegate_list', 'delegate_revoke', 'demote', 'desc', 'description', 'group_links_clear', 'group_links_list', 'group_photo_get', 'group_photo_remove', 'group_photo_set', 'group_tagall', 'invite', 'jadwal', 'jadwal_status', 'join', 'join_group', 'join_requests', 'kick', 'leave', 'location_get', 'masuk', 'media_delete', 'media_get', 'media_list', 'media_save', 'media_send', 'media_stats', 'media_tag', 'members', 'message', 'message_delete_own', 'message_fetch', 'message_get', 'message_raw', 'message_recent', 'message_recent_groups', 'message_search', 'message_stats', 'message_thread', 'mute_user', 'muted_list', 'photo_get', 'photo_remove', 'photo_set', 'promote', 'react', 'reaction', 'rename', 'schedule', 'schedule_status', 'send_carousel', 'send_document', 'send_file', 'send_media', 'send_message', 'send_text', 'setting', 'sticker_annotate', 'sticker_delete', 'sticker_list', 'sticker_react', 'sticker_save', 'sticker_send', 'task_cancel', 'task_create', 'task_list', 'task_run_now', 'unban_user', 'unmute_user', 'upsert_diag', 'voice_transcribe', 'voice_transcriber_status']
            });
        }

        if (!sock) {
            return json(res, 503, { success: false, error: 'Socket WhatsApp belum terhubung' });
        }

        const run = async () => {
            try {
                if (req.method === 'GET' && route === '/groups') {
                    return json(res, 200, { success: true, groups: await listGroups(sock) });
                }
                if (req.method === 'GET' && route === '/group/info') {
                    const fresh = ['1', 'true', 'yes'].includes(String(url.searchParams.get('fresh') || '').toLowerCase());
                    const chatParam = url.searchParams.get('chat') || url.searchParams.get('to') || url.searchParams.get('target');
                    return json(res, 200, { success: true, ...(await groupInfo(sock, chatParam, { fresh })) });
                }
                if (req.method === 'GET' && route === '/group/members') {
                    const chatParam = url.searchParams.get('chat') || url.searchParams.get('to') || url.searchParams.get('target');
                    const data = await groupMembers(sock, chatParam, {
                        filter: url.searchParams.get('filter'),
                        limit: url.searchParams.get('limit'),
                        offset: url.searchParams.get('offset')
                    });
                    return json(res, 200, { success: true, ...data });
                }
                if (req.method === 'POST' && (route === '/send-document' || route === '/send-media' || route === '/send-file')) {
                    let body = '';
                    for await (const chunk of req) body += chunk;
                    const data = JSON.parse(body || '{}');
                    const target = data.to || data.chat || data.target;
                    const filePath = data.filePath || data.path || data.file;
                    const result = await sendMedia(sock, target, filePath, data);
                    return json(res, 200, result);
                }
                if (req.method === 'POST' && (route === '/send-message' || route === '/send-text')) {
                    let body = '';
                    for await (const chunk of req) body += chunk;
                    const data = JSON.parse(body || '{}');
                    const target = data.to || data.chat || data.target;
                    const result = await sendText(sock, target, data.text || data.message || data.body);
                    return json(res, 200, result);
                }
                if (req.method === 'POST' && route === '/group/action') {
                    let body = '';
                    for await (const chunk of req) body += chunk;
                    const data = JSON.parse(body || '{}');
                    const chat = data.chat || data.groupId || data.target;
                    const action = String(data.action || '').toLowerCase();

                    let result;
                    if (action === 'setting') {
                        result = await groupSetting(sock, chat, data.mode, data);
                    } else if (action === 'members' || action === 'kick' || action === 'add' || action === 'promote' || action === 'demote') {
                        const act = action === 'members' ? data.memberAction : action;
                        const nums = data.numbers || data.number;
                        const actLower = String(act || '').toLowerCase();
                        if (actLower === 'remove' || actLower === 'kick' || actLower === 'demote') {
                            const BannedManager = require('./banned_manager');
                            const list = Array.isArray(nums) ? nums : (nums ? [nums] : []);
                            const protectedTarget = list.find(n => BannedManager.isOwnerOrBot(n));
                            if (protectedTarget) {
                                return json(res, 403, {
                                    success: false,
                                    code: 'PROTECTED_TARGET',
                                    error: 'Akses ditolak: Owner dan Bot kebal terhadap aksi kick/demote.'
                                });
                            }
                        }
                        result = await groupMembersAction(sock, chat, act, nums);
                    } else if (action === 'invite') {
                        result = await groupInvite(sock, chat, Boolean(data.revoke));
                    } else if (action === 'rename') {
                        result = await groupRename(sock, chat, data.subject);
                    } else if (action === 'description' || action === 'desc') {
                        result = await groupDescription(sock, chat, data.desc ?? data.description);
                    } else if (action === 'group_photo_get' || action === 'photo_get') {
                        result = await groupPhotoGet(sock, chat, { download: data.download !== false });
                    } else if (action === 'group_photo_set' || action === 'photo_set') {
                        result = await groupPhotoSet(sock, chat, data);
                    } else if (action === 'group_photo_remove' || action === 'photo_remove') {
                        result = await groupPhotoRemove(sock, chat, data.confirm === true);
                    } else if (action === 'join_requests') {
                        result = await groupJoinRequests(sock, chat, data.requestAction, data.numbers || data.number);
                    } else if (action === 'upsert_diag') {
                        result = upsertDiag(chat || null);
                    } else if (action === 'message_raw') {
                        result = await messageRawDiag(sock, chat, data.id || data.messageId);
                    } else if (action === 'join' || action === 'join_group' || action === 'masuk') {
                        result = await groupJoin(sock, data.link || data.url || data.invite || data.code);
                    } else if (action === 'leave') {
                        result = await groupLeave(sock, chat, data.confirm === true);
                    } else if (action === 'schedule' || action === 'jadwal') {
                        result = await groupSchedule(sock, chat, data.closeTime || data.close, data.openTime || data.open, data.enabled !== false);
                    } else if (action === 'schedule_status' || action === 'jadwal_status') {
                        result = await groupScheduleStatus(sock, chat);
                    } else if (action === 'location_get') {
                        result = await locationGet(sock, data.chat || chat, data);
                    } else if (action === 'message_recent') {
                        result = messageRecent(chat, { limit: data.limit, sinceMinutes: data.sinceMinutes || data.since_minutes, sender: data.sender });
                    } else if (action === 'message_fetch') {
                        result = await messageFetch(sock, chat, { count: data.count, waitMs: data.waitMs, anchorId: data.anchorId || data.anchor_id || null, anchorTs: data.anchorTs || data.anchor_ts || null, fromMe: data.fromMe ?? null });
                    } else if (action === 'message_get') {
                        result = await messageGetWithLive(sock, chat, data.id || data.messageId, { live: data.live !== false });
                    } else if (action === 'message_search') {
                        result = messageSearch(chat, data.query || data.q, { limit: data.limit });
                    } else if (action === 'message_thread') {
                        result = await messageThreadWithLive(sock, chat, data.id || data.messageId, {
                            before: data.before, after: data.after, depth: data.depth, head: data.head,
                            live: data.live !== false
                        });
                    } else if (action === 'message_stats') {
                        result = messageStats();
                    } else if (action === 'message_delete_own') {
                        result = await deleteOwnMessage(sock, chat, data.id || data.messageId);
                    } else if (action === 'voice_transcribe') {
                        result = await runVoiceTranscription(sock, chat, data.id || data.messageId, { live: data.live !== false });
                    } else if (action === 'voice_transcriber_status') {
                        result = await voiceTranscriberStatus();
                    } else if (action === 'media_save') {
                        result = await mediaSave(sock, chat, data.id || data.messageId, {
                            tags: data.tags, note: data.note, live: data.live !== false
                        });
                    } else if (action === 'media_list') {
                        result = mediaList({
                            tags: data.tags, kind: data.kind || data.type, chat: data.chatFilter || null,
                            q: data.query || data.q, limit: data.limit, offset: data.offset
                        });
                    } else if (action === 'media_get') {
                        result = mediaGet(data.ref || data.sha256 || data.sha);
                    } else if (action === 'media_tag') {
                        result = mediaTag(data.ref || data.sha256 || data.sha, {
                            add: data.add || data.tags, remove: data.remove, replace: data.replace
                        });
                    } else if (action === 'media_send') {
                        result = await mediaSend(sock, data.ref || data.sha256 || data.sha, {
                            to: data.to, caption: data.caption, asDocument: Boolean(data.asDocument),
                            replyTo: data.replyTo || data.reply_to || data.quotedId || data.quoted_id
                        });
                    } else if (action === 'media_delete') {
                        result = await mediaDelete(data.ref || data.sha256 || data.sha);
                    } else if (action === 'media_stats') {
                        result = mediaStats();
                    } else if (action === 'antiforward_status') {
                        result = await antiforwardStatus(chat);
                    } else if (action === 'antiforward_exempt') {
                        result = await antiforwardExempt(sock, chat, data.type, data.target, data.exemptAction || data.action2 || data.operation || 'add', data.addedBy);
                    } else if (action === 'send_document' || action === 'send_media' || action === 'send_file') {
                        result = await sendMedia(sock, data.to || data.chat || data.target || chat, data.filePath || data.path || data.file, data);
                    } else if (action === 'send_carousel' || action === 'carousel') {
                        result = await sendCarousel(sock, data.to || data.chat || data.target || chat, data);
                    } else if (action === 'react' || action === 'reaction') {
                        result = await reactToMessage(sock, chat, data);
                    } else if (action === 'sticker_save') {
                        result = await stickerSave(sock, data);
                    } else if (action === 'sticker_list') {
                        result = stickerList(data);
                    } else if (action === 'sticker_annotate' || action === 'sticker_react') {
                        result = await stickerAnnotate(sock, data);
                    } else if (action === 'sticker_send') {
                        result = await stickerSend(sock, data);
                    } else if (action === 'sticker_delete') {
                        result = stickerDelete(data);
                    } else if (action === 'send_message' || action === 'send_text' || action === 'message') {
                        result = await sendText(sock, data.to || data.chat || data.target || chat, data.text || data.message || data.body, {
                            mentions: data.mentions,
                            replyTo: data.replyTo || data.reply_to || data.quotedId || data.quoted_id || data.quoted || null
                        });
                    } else if (action === 'contact_search') {
                        result = await contactSearch(sock, data.query || data.q || data.name, {
                            chat: data.chat || chat,
                            limit: data.limit
                        });
                    } else if (action === 'group_tagall') {
                        const targetChat = resolveGroupJid(data.chat || chat);
                        const actor = getActiveTurnActor(targetChat);
                        if (actor.role !== 'OWNER' && actor.role !== 'DELEGATE') {
                            return json(res, 403, {
                                success: false,
                                code: 'FORBIDDEN',
                                error: 'Akses ditolak: Hanya Verified Owner atau Tangan Kanan yang boleh melakukan tagall.'
                            });
                        }
                        if (actor.role === 'DELEGATE') {
                            const activeChat = getLastActiveChat();
                            if (activeChat && targetChat !== activeChat) {
                                return json(res, 403, {
                                    success: false,
                                    code: 'FORBIDDEN',
                                    error: 'Akses ditolak: Tangan Kanan hanya boleh tagall di grup aktifnya.'
                                });
                            }
                        }
                        result = await groupTagAll(sock, targetChat, data.message || data.text, {
                            hidetag: Boolean(data.hidetag),
                            excludeBot: data.excludeBot !== false
                        });
                    } else if (action === 'ban_user') {
                        const BannedManager = require('./banned_manager');
                        result = await BannedManager.banUser({
                            target: data.target || data.user || data.number,
                            reason: data.reason,
                            bannedBy: data.bannedBy || 'barz (Owner)',
                            sock,
                            chat: data.chat || chat,
                            name: data.name
                        });
                    } else if (action === 'unban_user') {
                        const BannedManager = require('./banned_manager');
                        result = await BannedManager.unbanUser({
                            target: data.target || data.user || data.number,
                            sock,
                            chat: data.chat || chat
                        });
                    } else if (action === 'banned_list') {
                        const BannedManager = require('./banned_manager');
                        const list = BannedManager.listBanned();
                        result = { success: true, count: list.length, banned: list };
                    } else if (action === 'mute_user') {
                        const MutedManager = require('./muted_manager');
                        result = await MutedManager.muteUser({
                            chat: data.chat || chat,
                            target: data.target || data.user || data.number,
                            sock,
                            mutedBy: data.mutedBy || 'barz (Owner)',
                            name: data.name,
                            reason: data.reason
                        });
                    } else if (action === 'unmute_user') {
                        const MutedManager = require('./muted_manager');
                        result = await MutedManager.unmuteUser({
                            chat: data.chat || chat,
                            target: data.target || data.user || data.number,
                            sock
                        });
                    } else if (action === 'muted_list') {
                        const MutedManager = require('./muted_manager');
                        const list = MutedManager.listMuted(data.chat || chat);
                        result = { success: true, count: list.length, muted: list };
                    } else if (action === 'delegate_grant') {
                        const actor = getActiveTurnActor(data.chat || chat);
                        if (actor.role !== 'OWNER') {
                            return json(res, 403, {
                                success: false,
                                code: 'OWNER_ONLY',
                                error: 'Akses ditolak: Hanya Verified Owner yang berhak mengangkat Tangan Kanan (Group Delegate).'
                            });
                        }
                        const DelegateManager = require('./delegate_manager');
                        result = await DelegateManager.grantDelegate({
                            chat: resolveAnyChatJid(data.chat || chat),
                            target: data.target || data.user || data.number,
                            sock,
                            grantedBy: data.grantedBy || 'barz (Owner)',
                            name: data.name,
                            roleLabel: data.roleLabel || data.role_label
                        });
                    } else if (action === 'delegate_revoke') {
                        const actor = getActiveTurnActor(data.chat || chat);
                        if (actor.role !== 'OWNER') {
                            return json(res, 403, {
                                success: false,
                                code: 'OWNER_ONLY',
                                error: 'Akses ditolak: Hanya Verified Owner yang berhak mencabut akses Tangan Kanan (Group Delegate).'
                            });
                        }
                        const DelegateManager = require('./delegate_manager');
                        result = await DelegateManager.revokeDelegate({
                            chat: resolveAnyChatJid(data.chat || chat),
                            target: data.target || data.user || data.number,
                            sock
                        });
                    } else if (action === 'delegate_list') {
                        const DelegateManager = require('./delegate_manager');
                        const targetChat = resolveAnyChatJid(data.chat || chat);
                        const list = DelegateManager.listDelegates(targetChat);
                        result = { success: true, chat: targetChat, count: list.length, delegates: list };
                    } else if (action === 'task_create') {
                        const targetChat = resolveAnyChatJid(data.chat || chat);
                        const actor = getActiveTurnActor(targetChat);
                        const taskType = String(data.taskType || data.task_type || 'remind').toLowerCase();
                        if (actor.role !== 'OWNER' && actor.role !== 'DELEGATE') {
                            return json(res, 403, {
                                success: false,
                                code: 'FORBIDDEN',
                                error: 'Akses ditolak: Hanya Verified Owner atau Group Delegate yang dapat membuat jadwal.'
                            });
                        }
                        if (actor.role === 'DELEGATE') {
                            const activeChat = getLastActiveChat();
                            if (taskType === 'agent_task') {
                                return json(res, 403, {
                                    success: false,
                                    code: 'OWNER_ONLY',
                                    error: 'Akses ditolak: Hanya Verified Owner yang dapat menjadwalkan autonomous agent_task.'
                                });
                            }
                            if (activeChat && targetChat !== activeChat) {
                                return json(res, 403, {
                                    success: false,
                                    code: 'FORBIDDEN',
                                    error: 'Akses ditolak: Tangan Kanan hanya boleh membuat jadwal untuk grup aktif saat ini.'
                                });
                            }
                        }
                        const TaskScheduler = require('./task_scheduler');
                        result = TaskScheduler.createTask({
                            taskType,
                            chat: targetChat,
                            message: data.message,
                            prompt: data.prompt,
                            mentions: data.mentions,
                            delayMinutes: data.delayMinutes ?? data.delay_minutes,
                            delaySeconds: data.delaySeconds ?? data.delay_seconds,
                            runAt: data.runAt || data.run_at,
                            repeat: data.repeat || 'once',
                            intervalMinutes: data.intervalMinutes ?? data.interval_minutes,
                            cronExpr: data.cronExpr || data.cron_expr,
                            createdBy: actor.pushName || (actor.role === 'OWNER' ? 'barz (Owner)' : 'Group Delegate'),
                            creatorRole: actor.role
                        });
                    } else if (action === 'task_list') {
                        const TaskScheduler = require('./task_scheduler');
                        const targetChat = data.allChats ? null : resolveAnyChatJid(data.chat || chat);
                        const list = TaskScheduler.listTasks({
                            chat: targetChat,
                            includeCompleted: Boolean(data.includeCompleted || data.include_completed)
                        });
                        result = { success: true, count: list.length, tasks: list };
                    } else if (action === 'task_cancel') {
                        const targetChat = resolveAnyChatJid(data.chat || chat);
                        const actor = getActiveTurnActor(targetChat);
                        if (actor.role !== 'OWNER' && actor.role !== 'DELEGATE') {
                            return json(res, 403, {
                                success: false,
                                code: 'FORBIDDEN',
                                error: 'Akses ditolak: Hanya Verified Owner atau Group Delegate yang dapat membatalkan jadwal.'
                            });
                        }
                        const TaskScheduler = require('./task_scheduler');
                        result = TaskScheduler.cancelTask(data.taskId || data.task_id || data.id, {
                            actorRole: actor.role,
                            activeChat: getLastActiveChat()
                        });
                    } else if (action === 'task_run_now') {
                        const targetChat = resolveAnyChatJid(data.chat || chat);
                        const actor = getActiveTurnActor(targetChat);
                        if (actor.role !== 'OWNER') {
                            return json(res, 403, {
                                success: false,
                                code: 'OWNER_ONLY',
                                error: 'Akses ditolak: Hanya Verified Owner yang dapat memicu eksekusi jadwal secara langsung.'
                            });
                        }
                        const TaskScheduler = require('./task_scheduler');
                        result = await TaskScheduler.runTaskById(data.taskId || data.task_id || data.id);
                    } else if (action === 'message_recent_groups') {
                        const actor = getActiveTurnActor(data.chat || chat || getLastActiveChat());
                        if (actor.role !== 'OWNER') {
                            return json(res, 403, {
                                success: false,
                                code: 'OWNER_ONLY',
                                error: 'Akses ditolak: Hanya Verified Owner yang dapat membaca pesan terbaru lintas grup.'
                            });
                        }
                        result = await messageRecentGroups(sock, {
                            groupQueries: data.groupQueries || data.group_queries || data.groups || null,
                            limitPerGroup: data.limitPerGroup || data.limit_per_group || 5,
                            maxGroups: data.maxGroups || data.max_groups || 15,
                            sinceMinutes: data.sinceMinutes || data.since_minutes || null
                        });
                    } else if (action === 'group_links_list') {
                        const actor = getActiveTurnActor(data.chat || chat || getLastActiveChat());
                        if (actor.role !== 'OWNER') {
                            return json(res, 403, {
                                success: false,
                                code: 'OWNER_ONLY',
                                error: 'Akses ditolak: Hanya Verified Owner yang dapat melihat arsip link grup WhatsApp.'
                            });
                        }
                        const GroupLinkStore = require('./group_link_store');
                        result = await GroupLinkStore.listLinks({
                            sock,
                            enrich: data.enrich !== false,
                            limit: data.limit || 50,
                            groupQuery: data.groupQuery || data.group_query || data.query || null
                        });
                    } else if (action === 'group_links_clear') {
                        const actor = getActiveTurnActor(data.chat || chat || getLastActiveChat());
                        if (actor.role !== 'OWNER') {
                            return json(res, 403, {
                                success: false,
                                code: 'OWNER_ONLY',
                                error: 'Akses ditolak: Hanya Verified Owner yang dapat menghapus arsip link grup WhatsApp.'
                            });
                        }
                        const GroupLinkStore = require('./group_link_store');
                        result = GroupLinkStore.clearLinks();
                    } else {
                        return json(res, 400, { success: false, error: 'action tidak dikenal', valid: ['add', 'antiforward_exempt', 'antiforward_status', 'ban_user', 'banned_list', 'carousel', 'contact_search', 'delegate_grant', 'delegate_list', 'delegate_revoke', 'demote', 'desc', 'description', 'group_links_clear', 'group_links_list', 'group_photo_get', 'group_photo_remove', 'group_photo_set', 'group_tagall', 'invite', 'jadwal', 'jadwal_status', 'join', 'join_group', 'join_requests', 'kick', 'leave', 'location_get', 'masuk', 'media_delete', 'media_get', 'media_list', 'media_save', 'media_send', 'media_stats', 'media_tag', 'members', 'message', 'message_delete_own', 'message_fetch', 'message_get', 'message_raw', 'message_recent', 'message_recent_groups', 'message_search', 'message_stats', 'message_thread', 'mute_user', 'muted_list', 'photo_get', 'photo_remove', 'photo_set', 'promote', 'react', 'reaction', 'rename', 'schedule', 'schedule_status', 'send_carousel', 'send_document', 'send_file', 'send_media', 'send_message', 'send_text', 'setting', 'sticker_annotate', 'sticker_delete', 'sticker_list', 'sticker_react', 'sticker_save', 'sticker_send', 'task_cancel', 'task_create', 'task_list', 'task_run_now', 'unban_user', 'unmute_user', 'upsert_diag', 'voice_transcribe', 'voice_transcriber_status'] });
                    }
                    return json(res, 200, { success: result.success !== false, ...result });
                }
                return json(res, 404, { success: false, error: `Route ${route} tidak ada` });
            } catch (err) {
                const code = err.code === 'BOT_NOT_ADMIN' ? 409
                    : ['NOT_A_GROUP', 'INVALID_MODE', 'INVALID_ACTION', 'NEED_CONFIRM', 'NO_TARGET', 'INVALID_DURATION', 'INVALID_TIME', 'LIMIT_REACHED', 'NOT_FOUND', 'NO_ANCHOR', 'LIVE_UNSUPPORTED', 'NO_SUBJECT', 'NO_DESC', 'NO_FILE', 'NO_TEXT', 'BLOCKED_PATH', 'TOO_LARGE', 'INVALID_TARGET', 'NO_MEDIA', 'MEDIA_NOT_FOUND', 'AMBIGUOUS_REF', 'STORE_FULL', 'DOWNLOAD_FAILED', 'DOWNLOAD_TIMEOUT', 'NOT_OWN_MESSAGE', 'SOCKET_UNAVAILABLE', 'NOT_AN_IMAGE', 'NO_PHOTO_SOURCE', 'PHOTO_DOWNLOAD_FAILED', 'NO_CARDS', 'TOO_MANY_CARDS', 'NO_STICKER', 'STICKER_NOT_FOUND', 'NOT_WEBP', 'INVALID_EMOJI'].includes(err.code) ? 400
                        : 500;
                return json(res, code, { success: false, error: err.message, code: err.code || 'ERROR' });
            }
        };

        run().catch(e => json(res, 500, { success: false, error: e.message }));
    };
}

function install(getSock) {
    global.__waControlHandler = createHandler(getSock);

    try {
        const TaskScheduler = require('./task_scheduler');
        TaskScheduler.start(getSock);
    } catch (e) {
        console.error('[TASK_SCHEDULER] Gagal start watcher:', e.message);
    }

    const existing = global.__waControlServer;
    if (existing && existing.listening) return existing;

    const server = http.createServer((req, res) => {
        const h = global.__waControlHandler;
        if (typeof h === 'function') return h(req, res);
        return json(res, 503, { success: false, error: 'Handler belum siap' });
    });

    server.on('error', (e) => {
        console.error('[CONTROL API] Server error:', e.message);
    });

    server.listen(PORT, HOST, () => {
        console.log(`[CONTROL API] v${VERSION} listening on http://${HOST}:${PORT} (token: ${TOKEN_FILE})`);
    });

    global.__waControlServer = server;
    return server;
}

function stop() {
    const s = global.__waControlServer;
    if (s) {
        try { s.close(); } catch (_) {}
        global.__waControlServer = null;
        console.log('[CONTROL API] Stopped');
    }
}

module.exports = {
    install,
    stop,
    PORT,
    VERSION,
    TOKEN_FILE,
    setLastActiveChat,
    getLastActiveChat,
    setActiveTurnActor,
    getActiveTurnActor,
    sendMedia,
    sendDocument,
    sendText,
    sendCarousel,
    messageFetch,
    locationGet,
    mediaSave,
    mediaList,
    mediaGet,
    mediaTag,
    mediaSend,
    reactToMessage,
    stickerSave,
    stickerList,
    stickerSend,
    stickerAnnotate,
    stickerDelete,
    mediaDelete,
    mediaStats,
    groupJoin,
    groupPhotoGet,
    groupPhotoSet,
    groupPhotoRemove,
    messageRawDiag,
    upsertDiag,
    parseInviteCode,
    _internal: { digits, toJid, findParticipant, isBotAdminIn, participantView, createHandler, deleteOwnMessage, detectPhotoType, photoSourceOf, buildQuotedFromCache, reverseGeocodeLocation }
};
