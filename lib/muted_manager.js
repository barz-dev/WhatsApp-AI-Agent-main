const fs = require('fs');
const path = require('path');
const BannedManager = require('./banned_manager');

const DB_PATH = path.join(__dirname, 'database', 'muted.json');

class MutedManager {
    constructor() {
        this.initDb();
    }

    initDb() {
        try {
            if (!fs.existsSync(DB_PATH)) {
                fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
                fs.writeFileSync(DB_PATH, JSON.stringify({}, null, 2), 'utf8');
            }
        } catch (err) {
            console.error('[MUTED_MANAGER] Gagal inisialisasi DB:', err.message);
        }
    }

    readMuted() {
        try {
            if (fs.existsSync(DB_PATH)) {
                const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
                return data && typeof data === 'object' ? data : {};
            }
        } catch (_) {}
        return {};
    }

    writeMuted(data) {
        try {
            fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
            return true;
        } catch (err) {
            console.error('[MUTED_MANAGER] Gagal simpan DB:', err.message);
            return false;
        }
    }

    cleanDigits(input) {
        return BannedManager.cleanDigits(input);
    }

    isOwnerOrBot(input) {
        return BannedManager.isOwnerOrBot(input);
    }

    isMuted(chat, sender) {
        if (!chat || !sender) return false;
        const groupJid = String(chat).trim();
        const digits = this.cleanDigits(sender);
        if (!digits) return false;

        // Owner dan Bot kebal mute
        if (this.isOwnerOrBot(digits)) return false;

        const all = this.readMuted();
        const list = all[groupJid];
        if (!Array.isArray(list) || list.length === 0) return false;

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
        return BannedManager.resolveTargetUser(sock, chat, rawTarget);
    }

    async checkBotAdmin(sock, chat) {
        if (!sock || !chat) return false;
        try {
            const meta = await sock.groupMetadata(chat).catch(() => null);
            if (!meta || !meta.participants) return false;

            const botNumber = String(sock.user?.id || '').replace(/:\d+(?=@)/, '');
            const botLid = String(sock.user?.lid || '').replace(/:\d+(?=@)/, '');
            const botDigits = this.cleanDigits(botNumber);

            const botParticipant = meta.participants.find(p => {
                const pDigits = this.cleanDigits(p.phoneNumber || p.id);
                const pId = String(p.id || '').replace(/:\d+(?=@)/, '');
                return (botDigits && pDigits === botDigits) || pId === botNumber || pId === botLid;
            });

            return Boolean(botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin'));
        } catch (_) {
            return false;
        }
    }

    async muteUser({ chat, target, sock, mutedBy, name, reason }) {
        if (!chat || !String(chat).endsWith('@g.us')) {
            return {
                success: false,
                error: 'Fitur mute hanya berlaku di dalam grup WhatsApp.'
            };
        }

        // Cek apakah bot adalah admin di grup ini
        if (sock) {
            const isBotAdmin = await this.checkBotAdmin(sock, chat);
            if (!isBotAdmin) {
                return {
                    success: false,
                    error: 'Bot bukan admin di grup ini! Fitur mute memerlukan hak admin agar bot bisa otomatis menghapus pesan dari pengguna tersebut.'
                };
            }
        }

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
                error: `Nomor ${resolved.number} adalah Owner atau Bot dan tidak dapat di-mute.`
            };
        }

        const all = this.readMuted();
        const groupJid = String(chat).trim();
        if (!Array.isArray(all[groupJid])) {
            all[groupJid] = [];
        }

        const list = all[groupJid];
        const existingIdx = list.findIndex(item => {
            const num = typeof item === 'string' ? this.cleanDigits(item) : this.cleanDigits(item.number || item.jid);
            return num === resolved.number;
        });

        if (existingIdx !== -1) {
            return {
                success: false,
                error: `Pengguna ${resolved.number} (${list[existingIdx].name || 'Tanpa Nama'}) sudah berada dalam status mute di grup ini.`
            };
        }

        const entry = {
            jid: resolved.jid,
            number: resolved.number,
            name: resolved.name || name || 'Pengguna WhatsApp',
            reason: reason || 'Muted oleh Owner/Admin',
            mutedAt: new Date().toISOString(),
            mutedBy: mutedBy || 'barz (Owner)'
        };

        list.push(entry);
        all[groupJid] = list;
        this.writeMuted(all);

        return {
            success: true,
            muted: entry,
            group: groupJid
        };
    }

    async unmuteUser({ chat, target, sock }) {
        if (!chat || !String(chat).endsWith('@g.us')) {
            return {
                success: false,
                error: 'Fitur unmute memerlukan ID grup WhatsApp yang valid.'
            };
        }

        const groupJid = String(chat).trim();
        const all = this.readMuted();
        const list = all[groupJid];

        if (!Array.isArray(list) || list.length === 0) {
            return {
                success: false,
                error: 'Tidak ada pengguna yang sedang di-mute di grup ini.'
            };
        }

        const cleanQ = String(target || '').toLowerCase().replace(/^@/, '').trim();
        const targetDigits = this.cleanDigits(target);

        const idx = list.findIndex(item => {
            const num = typeof item === 'string' ? this.cleanDigits(item) : this.cleanDigits(item.number || item.jid);
            const name = typeof item === 'object' ? String(item.name || '').toLowerCase() : '';
            if (targetDigits && num === targetDigits) return true;
            if (cleanQ && name && name.includes(cleanQ)) return true;
            return false;
        });

        if (idx === -1) {
            const resolved = await this.resolveTargetUser(sock, chat, target);
            if (resolved?.number) {
                const subIdx = list.findIndex(item => {
                    const num = typeof item === 'string' ? this.cleanDigits(item) : this.cleanDigits(item.number || item.jid);
                    return num === resolved.number;
                });
                if (subIdx !== -1) {
                    const removed = list.splice(subIdx, 1)[0];
                    all[groupJid] = list;
                    this.writeMuted(all);
                    return { success: true, unmuted: removed, group: groupJid };
                }
            }
            return {
                success: false,
                error: `Pengguna "${target}" tidak ditemukan dalam daftar mute di grup ini.`
            };
        }

        const removed = list.splice(idx, 1)[0];
        all[groupJid] = list;
        this.writeMuted(all);

        return {
            success: true,
            unmuted: removed,
            group: groupJid
        };
    }

    listMuted(chat) {
        const all = this.readMuted();
        if (chat && String(chat).endsWith('@g.us')) {
            return all[String(chat).trim()] || [];
        }
        return all;
    }
}

module.exports = new MutedManager();
