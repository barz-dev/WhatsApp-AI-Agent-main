// ===================================================
//  Identitas pengirim (OWNER / creator) yang tahan LID
//  Dipakai handler pesan utama supaya pesan Owner yang
//  datang sebagai @lid tetap dikenali (bukan cuma PN).
// ===================================================

const fs = require('fs');
const path = require('path');

function digits(value) {
    return String(value || '')
        .replace(/:\d+(?=@)/, '')
        .split('@')[0]
        .replace(/[^0-9]/g, '');
}

function sessionDir() {
    return process.env.WA_SESSION_DIR || path.join(__dirname, '../session');
}

/** Baca mapping LID -> nomor telepon (PN) dari file Baileys. */
function pnForLid(lid, dir = sessionDir()) {
    const d = digits(lid);
    if (!d) return null;
    try {
        const file = path.join(dir, `lid-mapping-${d}_reverse.json`);
        if (!fs.existsSync(file)) return null;
        const pn = JSON.parse(fs.readFileSync(file, 'utf8'));
        return pn ? digits(pn) : null;
    } catch (_) {
        return null;
    }
}

/** Kumpulan digit JID yang dianggap creator/owner (bot + owner list). */
function creatorDigits(sock, ownerList = []) {
    const list = [
        sock?.user?.id,
        sock?.user?.lid,
        ...(ownerList || [])
    ];
    return new Set(list.map(digits).filter(Boolean));
}

/**
 * True jika pengirim adalah bot sendiri atau Owner, termasuk
 * pengirim yang datang sebagai LID (di-resolve ke PN dulu).
 */
function isCreatorSender({ sender, sock, ownerList = [], dir } = {}) {
    const allowed = creatorDigits(sock, ownerList);
    const raw = digits(sender);
    if (!raw) return false;
    if (allowed.has(raw)) return true;

    const mappedPn = pnForLid(raw, dir || sessionDir());
    if (mappedPn && allowed.has(mappedPn)) return true;

    return false;
}

module.exports = {
    digits,
    pnForLid,
    creatorDigits,
    isCreatorSender
};
