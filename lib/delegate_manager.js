const fs = require('fs');
const path = require('path');
const BannedManager = require('./banned_manager');

const DB_PATH = path.join(__dirname, 'database', 'delegates.json');

class DelegateManager {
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
            console.error('[DELEGATE_MANAGER] Gagal inisialisasi DB:', err.message);
        }
    }

    readDelegates() {
        try {
            if (fs.existsSync(DB_PATH)) {
                const data = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
                return data && typeof data === 'object' ? data : {};
            }
        } catch (_) {}
        return {};
    }

    writeDelegates(data) {
        try {
            fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
            fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
            return true;
        } catch (err) {
            console.error('[DELEGATE_MANAGER] Gagal simpan DB:', err.message);
            return false;
        }
    }

    cleanDigits(input) {
        return BannedManager.cleanDigits(input);
    }

    getLidToPn(lidDigits) {
        try {
            const clean = String(lidDigits || '').replace(/[^0-9]/g, '');
            if (!clean) return null;
            const filePath = path.join(__dirname, '..', 'session', `lid-mapping-${clean}_reverse.json`);
            if (fs.existsSync(filePath)) {
                return JSON.parse(fs.readFileSync(filePath, 'utf8'));
            }
        } catch (_) {}
        return null;
    }

    collectCandidateDigits(input) {
        const set = new Set();
        const addVal = (val) => {
            const d = this.cleanDigits(val);
            if (d) set.add(d);
        };
        addVal(input);
        for (const d of Array.from(set)) {
            const mapped = this.getLidToPn(d);
            if (mapped) addVal(mapped);
        }
        return set;
    }

    isDelegate(chat, sender) {
        return Boolean(this.getDelegate(chat, sender));
    }

    getDelegate(chat, sender) {
        if (!chat || !sender) return null;
        const groupJid = String(chat).trim();
        const senderDigitsSet = this.collectCandidateDigits(sender);
        if (senderDigitsSet.size === 0) return null;

        const all = this.readDelegates();
        const list = [
            ...(Array.isArray(all[groupJid]) ? all[groupJid] : []),
            ...(Array.isArray(all['*']) ? all['*'] : [])
        ];
        if (list.length === 0) return null;

        for (const item of list) {
            if (!item || typeof item !== 'object') continue;
            const itemDigits = [
                this.cleanDigits(item.number),
                this.cleanDigits(item.jid),
                this.cleanDigits(item.lid)
            ].filter(Boolean);
            if (itemDigits.some(d => senderDigitsSet.has(d))) {
                return item;
            }
        }
        return null;
    }

    async resolveParticipantDetails(sock, chat, resolved) {
        const details = {
            number: resolved?.number || null,
            jid: resolved?.jid || null,
            lid: null,
            name: resolved?.name || null
        };
        if (!sock || !chat || !chat.endsWith('@g.us')) return details;
        try {
            const meta = await sock.groupMetadata(chat).catch(() => null);
            if (!meta || !Array.isArray(meta.participants)) return details;
            const targetDigits = this.collectCandidateDigits(resolved?.jid || resolved?.number);
            const p = meta.participants.find(item => {
                const pDigits = [
                    this.cleanDigits(item.id),
                    this.cleanDigits(item.phoneNumber),
                    this.cleanDigits(item.lid)
                ].filter(Boolean);
                return pDigits.some(d => targetDigits.has(d));
            });
            if (p) {
                details.jid = details.jid || p.phoneNumber || p.id || null;
                details.lid = p.lid || (String(p.id || '').endsWith('@lid') ? p.id : null);
                details.number = this.cleanDigits(p.phoneNumber) || details.number || this.cleanDigits(p.id);
                details.name = details.name || p.name || p.notify || null;
            }
        } catch (_) {}
        return details;
    }

    async grantDelegate({ chat, target, sock, grantedBy = 'barz (Owner)', name = null, roleLabel = 'Tangan Kanan' }) {
        if (!chat || !String(chat).endsWith('@g.us')) {
            return { success: false, message: 'Group Delegate (Tangan Kanan) hanya dapat ditetapkan di dalam grup WhatsApp.' };
        }
        if (!target) {
            return { success: false, message: 'Target pengguna tidak disebutkan.' };
        }

        const resolved = await BannedManager.resolveTargetUser(sock, chat, target);
        if (!resolved || !resolved.number) {
            return {
                success: false,
                message: `Gagal menemukan target '${target}' di grup ini. Gunakan tag @user atau nomor WhatsApp.`
            };
        }

        if (BannedManager.isOwnerOrBot(resolved.jid || resolved.number)) {
            return {
                success: false,
                message: 'Owner atau Bot sendiri sudah memiliki akses tertinggi dan tidak perlu dijadikan Tangan Kanan.'
            };
        }

        const details = await this.resolveParticipantDetails(sock, chat, resolved);
        const finalNumber = details.number || resolved.number;
        const groupJid = String(chat).trim();
        const all = this.readDelegates();
        if (!Array.isArray(all[groupJid])) {
            all[groupJid] = [];
        }

        const existingIdx = all[groupJid].findIndex(item =>
            this.cleanDigits(item.number) === finalNumber ||
            (details.lid && this.cleanDigits(item.lid) === this.cleanDigits(details.lid))
        );

        const entry = {
            number: finalNumber,
            jid: details.jid || `${finalNumber}@s.whatsapp.net`,
            lid: details.lid || null,
            name: name || details.name || resolved.name || `User ${finalNumber}`,
            roleLabel: String(roleLabel || 'Tangan Kanan').trim() || 'Tangan Kanan',
            permissions: ['group_manage'],
            grantedBy,
            grantedAt: new Date().toISOString()
        };

        if (existingIdx >= 0) {
            all[groupJid][existingIdx] = entry;
        } else {
            all[groupJid].push(entry);
        }

        this.writeDelegates(all);

        return {
            success: true,
            updated: existingIdx >= 0,
            message: `${entry.name} (${entry.number}) kini resmi menjadi ${entry.roleLabel} di grup ini.`,
            delegate: entry
        };
    }

    async revokeDelegate({ chat, target, sock }) {
        if (!chat || !String(chat).endsWith('@g.us')) {
            return { success: false, message: 'Perintah ini harus dijalankan di dalam grup WhatsApp.' };
        }
        if (!target) {
            return { success: false, message: 'Target pengguna yang akan dicabut aksesnya tidak disebutkan.' };
        }

        const resolved = await BannedManager.resolveTargetUser(sock, chat, target);
        const targetDigits = this.collectCandidateDigits(resolved?.jid || resolved?.number || target);
        const groupJid = String(chat).trim();
        const all = this.readDelegates();
        const list = all[groupJid];

        if (!Array.isArray(list) || list.length === 0) {
            return { success: false, message: 'Belum ada Tangan Kanan yang terdaftar di grup ini.' };
        }

        const lowerTarget = String(target || '').trim().toLowerCase();
        const idx = list.findIndex(item => {
            const itemDigits = [
                this.cleanDigits(item.number),
                this.cleanDigits(item.jid),
                this.cleanDigits(item.lid)
            ].filter(Boolean);
            if (itemDigits.some(d => targetDigits.has(d))) return true;
            if (item.name && lowerTarget && item.name.toLowerCase().includes(lowerTarget)) return true;
            return false;
        });

        if (idx === -1) {
            return { success: false, message: `Pengguna '${target}' tidak ditemukan di daftar Tangan Kanan grup ini.` };
        }

        const removed = list.splice(idx, 1)[0];
        if (list.length === 0) {
            delete all[groupJid];
        } else {
            all[groupJid] = list;
        }
        this.writeDelegates(all);

        return {
            success: true,
            message: `Akses ${removed.roleLabel || 'Tangan Kanan'} untuk ${removed.name || removed.number} telah dicabut.`,
            removed
        };
    }

    listDelegates(chat) {
        if (!chat) return [];
        const all = this.readDelegates();
        return Array.isArray(all[String(chat).trim()]) ? all[String(chat).trim()] : [];
    }
}

module.exports = new DelegateManager();
