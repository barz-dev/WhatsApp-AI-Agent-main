const fs = require('fs');
const path = require('path');
const DelegateManager = require('../../lib/delegate_manager');

class RoleManager {
    static getLidToPn(lidDigits) {
        try {
            const clean = String(lidDigits || '').replace(/[^0-9]/g, '');
            if (!clean) return null;
            const filePath = path.join(__dirname, '../../session', `lid-mapping-${clean}_reverse.json`);
            if (fs.existsSync(filePath)) {
                return JSON.parse(fs.readFileSync(filePath, 'utf8'));
            }
        } catch (_) {}
        return null;
    }

    static resolveRole(context) {
        if (!context) return 'USER';
        if (context.isCreator || context.isOwner) {
            return 'OWNER';
        }

        const rawSender = String(
            context.accessSender ||
            context.sender ||
            context.m?.sender ||
            context.m?.key?.participant ||
            context.m?.key?.remoteJid ||
            ''
        ).replace(/:\d+/, '');

        const senderDigits = rawSender.split('@')[0].replace(/[^0-9]/g, '');

        const ownerDigitsList = [
            '6285199430173',
            ...(global.owner || []).map(v => String(v).replace(/[^0-9]/g, ''))
        ];

        // Cek langsung kecocokan digit
        if (senderDigits && ownerDigitsList.includes(senderDigits)) {
            return 'OWNER';
        }

        // Jika sender adalah LID, cek reverse mapping di session
        const mappedPn = this.getLidToPn(senderDigits);
        if (mappedPn) {
            const cleanMapped = String(mappedPn).replace(/[^0-9]/g, '');
            if (ownerDigitsList.includes(cleanMapped)) {
                return 'OWNER';
            }
        }

        // Cek apakah pengirim adalah Group Delegate (Tangan Kanan) di grup ini
        const chatJid = String(
            context.chat ||
            context.from ||
            context.m?.chat ||
            context.m?.key?.remoteJid ||
            ''
        ).trim();
        if (chatJid.endsWith('@g.us')) {
            if (DelegateManager.isDelegate(chatJid, rawSender) || (mappedPn && DelegateManager.isDelegate(chatJid, mappedPn))) {
                return 'DELEGATE';
            }
        }

        return 'USER';
    }
}

module.exports = RoleManager;
