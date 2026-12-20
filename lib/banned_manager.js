const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'database', 'banned.json');

class BannedManager {
    constructor() {
        this.initDb();
    }

    initDb() {
        try {
            if (!fs.existsSync(DB_PATH)) {
                fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
                fs.writeFileSync(DB_PATH, JSON.stringify([], null, 2), 'utf8');
            }
        } catch (err) {
            console.error('[BANNED_MANAGER] Gagal inisialisasi DB:', err.message);
        }
    }

    readBanned() {
        try {
            if (fs.existsSync(DB_PATH)) {
                const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
                return Array.isArray(data) ? data : [];
            }
        } catch (_) {}
        return [];
    }

    writeBanned(list) {
        try {
            fs.writeFileSync(DB_PATH, JSON.stringify(list, null, 2), 'utf8');
            return true;
        } catch (err) {
            console.error('[BANNED_MANAGER] Gagal simpan DB:', err.message);
            return false;
        }
    }

    cleanDigits(input) {
        if (!input) return '';
        return String(input)
            .replace(/:\d+(?=@)/, '')
            .split('@')[0]
            .replace(/[^0-9]/g, '');
    }

    isOwnerOrBot(input) {
        const digits = this.cleanDigits(input);
        if (!digits) return false;

        // Cek owner list
        const owners = Array.isArray(global.owner) ? global.owner : ['6285199430173'];
        if (owners.some(o => this.cleanDigits(o) === digits)) return true;

        // Cek bot's own phone number & LID
        const botId = global.__waControlSock?.user?.id;
        const botLid = global.__waControlSock?.user?.lid;
        if (botId && this.cleanDigits(botId) === digits) return true;
        if (botLid && this.cleanDigits(botLid) === digits) return true;

        // Cek fallback creds.json jika global sock belum ter-set
        try {
            const creds = JSON.parse(fs.readFileSync(path.join(__dirname, '../session/creds.json'), 'utf8'));
            if (creds?.me?.id && this.cleanDigits(creds.me.id) === digits) return true;
            if (creds?.me?.lid && this.cleanDigits(creds.me.lid) === digits) return true;
        } catch (_) {}

        return false;
    }

    isBanned(sender) {
        if (!sender) return false;
        const digits = this.cleanDigits(sender);
        if (!digits) return false;

        // Owner dan Bot kebal ban
        if (this.isOwnerOrBot(digits)) return false;

        const list = this.readBanned();
        return list.some(item => {
            if (typeof item === 'string') {
                return this.cleanDigits(item) === digits;
            }
            if (item && typeof item === 'object') {
                return (item.number && this.cleanDigits(item.number) === digits) ||
                       (item.jid && this.cleanDigits(item.jid) === digits);
            }
            return false;
        });
    }

    async resolveTargetUser(sock, chat, rawTarget) {
        if (!rawTarget) return null;
        let target = String(rawTarget).trim();

        // 1. Jika berbentuk mention @628xxx atau nomor biasa
        const pureDigits = target.replace(/[^0-9]/g, '');
        if (pureDigits.length >= 8 && pureDigits.length <= 18) {
            let num = pureDigits;
            if (num.startsWith('0')) num = '62' + num.slice(1);
            return {
                jid: `${num}@s.whatsapp.net`,
                number: num,
                name: ''
            };
        }

        // 2. Jika berbentuk nama / query teks, cari di grup peserta
        if (chat && String(chat).endsWith('@g.us') && sock) {
            try {
                const meta = await sock.groupMetadata(chat).catch(() => null);
                if (meta?.participants) {
                    const cleanQ = target.toLowerCase().replace(/^[@~]+/, '').trim();
                    const matched = meta.participants.find(p => {
                        const pName = String(p.name || '').toLowerCase();
                        const pNotify = String(p.notify || '').toLowerCase();
                        const pNum = this.cleanDigits(p.id || p.phoneNumber);
                        return pName.includes(cleanQ) || pNotify.includes(cleanQ) || pNum === cleanQ;
                    });
                    if (matched) {
                        const num = this.cleanDigits(matched.phoneNumber || matched.id);
                        return {
                            jid: `${num}@s.whatsapp.net`,
                            number: num,
                            name: matched.name || matched.notify || ''
                        };
                    }
                }
            } catch (_) {}
        }

        // 3. Cari di store contact
        if (globalThis.__waStore?.contacts) {
            const cleanQ = target.toLowerCase().replace(/^[@~]+/, '').trim();
            for (const [jid, contact] of Object.entries(globalThis.__waStore.contacts)) {
                const cName = String(contact.name || contact.notify || contact.verifiedName || '').toLowerCase();
                const cNum = this.cleanDigits(jid);
                if (cName && cName.includes(cleanQ)) {
                    return {
                        jid: `${cNum}@s.whatsapp.net`,
                        number: cNum,
                        name: contact.name || contact.notify || contact.verifiedName || ''
                    };
                }
            }
        }

        // 4. Jika masih ada digit tersisa
        if (pureDigits.length >= 5) {
            let num = pureDigits;
            if (num.startsWith('0')) num = '62' + num.slice(1);
            return {
                jid: `${num}@s.whatsapp.net`,
                number: num,
                name: ''
            };
        }

        return null;
    }

    async banUser({ target, reason, bannedBy, sock, chat, name }) {
        const resolved = await this.resolveTargetUser(sock, chat, target);
        if (!resolved || !resolved.number) {
            return {
                success: false,
                error: `Target "${target}" tidak ditemukan. Silakan masukkan nomor WhatsApp (628xxx), tag @user, atau sebut nama anggota yang ada di grup.`
            };
        }

        if (this.isOwnerOrBot(resolved.number)) {
            return {
                success: false,
                error: `Nomor ${resolved.number} adalah Owner atau Bot dan tidak dapat di-banned.`
            };
        }

        const list = this.readBanned();
        const existingIdx = list.findIndex(item => {
            const num = typeof item === 'string' ? this.cleanDigits(item) : this.cleanDigits(item.number || item.jid);
            return num === resolved.number;
        });

        if (existingIdx !== -1) {
            return {
                success: false,
                error: `Pengguna ${resolved.number} (${list[existingIdx].name || 'Tanpa Nama'}) sudah berada dalam daftar banned.`
            };
        }

        const entry = {
            jid: resolved.jid,
            number: resolved.number,
            name: resolved.name || name || 'Pengguna WhatsApp',
            reason: reason || 'Pelanggaran ketentuan / Banned oleh Owner',
            bannedAt: new Date().toISOString(),
            bannedBy: bannedBy || 'barz (Owner)'
        };

        list.push(entry);
        this.writeBanned(list);

        return {
            success: true,
            banned: entry
        };
    }

    async unbanUser({ target, sock, chat }) {
        if (!target) {
            return { success: false, error: 'Target wajib diisi (nomor, tag, atau nama).' };
        }

        const list = this.readBanned();
        const cleanQ = String(target).toLowerCase().replace(/^@/, '').trim();
        const targetDigits = this.cleanDigits(target);

        const idx = list.findIndex(item => {
            const num = typeof item === 'string' ? this.cleanDigits(item) : this.cleanDigits(item.number || item.jid);
            const name = typeof item === 'object' ? String(item.name || '').toLowerCase() : '';
            if (targetDigits && num === targetDigits) return true;
            if (cleanQ && name && name.includes(cleanQ)) return true;
            return false;
        });

        if (idx === -1) {
            // Coba resolve jika target nama ada di grup
            const resolved = await this.resolveTargetUser(sock, chat, target);
            if (resolved?.number) {
                const subIdx = list.findIndex(item => {
                    const num = typeof item === 'string' ? this.cleanDigits(item) : this.cleanDigits(item.number || item.jid);
                    return num === resolved.number;
                });
                if (subIdx !== -1) {
                    const removed = list.splice(subIdx, 1)[0];
                    this.writeBanned(list);
                    return { success: true, unbanned: removed };
                }
            }
            return {
                success: false,
                error: `Pengguna "${target}" tidak ditemukan dalam daftar banned.`
            };
        }

        const removed = list.splice(idx, 1)[0];
        this.writeBanned(list);

        return {
            success: true,
            unbanned: removed
        };
    }

    listBanned() {
        return this.readBanned();
    }
}

module.exports = new BannedManager();
