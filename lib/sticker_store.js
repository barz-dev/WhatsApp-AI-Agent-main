// ===================================================
//  Sticker library: simpan stiker dengan id & nama,
//  lalu kirim kembali berdasarkan id/nama.
// ===================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = process.env.WA_STICKER_DIR || path.join(__dirname, 'database/stickers');
const INDEX_FILE = process.env.WA_STICKER_INDEX || path.join(__dirname, 'database/stickers.json');
const MAX_STICKER_BYTES = Number(process.env.WA_STICKER_MAX || 2 * 1024 * 1024);
const MAX_NAME_LEN = 64;

function err(message, code) {
    const e = new Error(message);
    e.code = code;
    return e;
}

function ensureDir() {
    fs.mkdirSync(DIR, { recursive: true });
}

function normKey(value) {
    return String(value || '').trim().toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, MAX_NAME_LEN);
}

function readIndex() {
    try {
        if (!fs.existsSync(INDEX_FILE)) return { _v: 1, items: {} };
        const parsed = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
        if (!parsed || typeof parsed !== 'object') return { _v: 1, items: {} };
        if (!parsed.items || typeof parsed.items !== 'object') parsed.items = {};
        return parsed;
    } catch (_) {
        return { _v: 1, items: {} };
    }
}

function writeIndex(index) {
    ensureDir();
    const tmp = INDEX_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(index, null, 2));
    fs.renameSync(tmp, INDEX_FILE);
}

function isWebP(buffer) {
    return Buffer.isBuffer(buffer)
        && buffer.length >= 12
        && buffer.slice(0, 4).toString('latin1') === 'RIFF'
        && buffer.slice(8, 12).toString('latin1') === 'WEBP';
}

function view(item) {
    if (!item) return null;
    return {
        id: item.id,
        name: item.name || item.id,
        sha256: item.sha256 || null,
        bytes: item.bytes || null,
        mimetype: item.mimetype || 'image/webp',
        savedAt: item.savedAt || null,
        source: item.source || null,
        path: path.join(DIR, item.file)
    };
}

function findByKey(index, key) {
    const k = normKey(key);
    if (!k) return null;
    if (index.items[k]) return { key: k, item: index.items[k] };
    const byName = Object.entries(index.items).find(([, item]) =>
        normKey(item.name) === k || normKey(item.id) === k
    );
    return byName ? { key: byName[0], item: byName[1] } : null;
}

function get(ref) {
    const found = findByKey(readIndex(), ref);
    return found ? view(found.item) : null;
}

function list() {
    const index = readIndex();
    return Object.values(index.items)
        .sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)))
        .map(view);
}

function register({ id, name, buffer, sha256, source }) {
    ensureDir();
    const key = normKey(id || name);
    if (!key) throw err('id atau name stiker wajib diisi', 'NO_STICKER');
    if (buffer.length > MAX_STICKER_BYTES) {
        throw err(`Stiker terlalu besar (${buffer.length} byte, maks ${MAX_STICKER_BYTES})`, 'TOO_LARGE');
    }
    if (!isWebP(buffer)) {
        throw err('File bukan stiker WebP yang valid', 'NOT_WEBP');
    }

    const index = readIndex();
    const existing = index.items[key];
    const fileName = `${key}.webp`;
    fs.writeFileSync(path.join(DIR, fileName), buffer);
    if (existing?.file && existing.file !== fileName) {
        try { fs.unlinkSync(path.join(DIR, existing.file)); } catch (_) {}
    }

    index.items[key] = {
        id: key,
        name: String(name || key).trim().slice(0, MAX_NAME_LEN) || key,
        file: fileName,
        sha256: sha256 || crypto.createHash('sha256').update(buffer).digest('hex'),
        bytes: buffer.length,
        mimetype: 'image/webp',
        source: source || null,
        savedAt: new Date().toISOString()
    };
    writeIndex(index);
    return view(index.items[key]);
}

function saveFromFile({ filePath, id, name }) {
    if (!filePath) throw err('filePath wajib diisi', 'NO_FILE');
    const abs = path.resolve(String(filePath));
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
        throw err(`File tidak ditemukan: ${abs}`, 'NO_FILE');
    }
    const buffer = fs.readFileSync(abs);
    return register({ id: id || name || path.basename(abs, path.extname(abs)), name, buffer, source: 'file' });
}

/** Simpan stiker dari pesan WhatsApp (butuh chat + id pesan). */
async function saveFromMessage(sock, { chat, messageId, id, name }) {
    if (!chat || !messageId) throw err('chat dan messageId wajib diisi', 'NO_TARGET');
    const Store = require('./media_store');
    const saved = await Store.save(sock, {
        chat,
        id: messageId,
        tags: ['sticker'],
        note: name || null
    });
    const item = saved.item;
    if (item.kind !== 'sticker') {
        throw err(`Pesan bukan stiker (jenis: ${item.kind || 'unknown'})`, 'NO_STICKER');
    }
    const buffer = fs.readFileSync(item.path);
    return register({
        id: id || name || item.sha256.slice(0, 12),
        name,
        buffer,
        sha256: item.sha256,
        source: item.source || null
    });
}

function remove(ref) {
    const index = readIndex();
    const found = findByKey(index, ref);
    if (!found) throw err(`Stiker '${ref}' tidak ditemukan`, 'STICKER_NOT_FOUND');
    const item = found.item;
    delete index.items[found.key];
    writeIndex(index);
    try { fs.unlinkSync(path.join(DIR, item.file)); } catch (_) {}
    return { success: true, removed: true, id: item.id, name: item.name || item.id };
}

module.exports = {
    DIR,
    INDEX_FILE,
    MAX_STICKER_BYTES,
    normKey,
    isWebP,
    get,
    list,
    register,
    saveFromFile,
    saveFromMessage,
    remove
};
