// ===================================================
//  Session key helpers for the OpenCode engine.
//  Satu sesi per chat: grup -> gc_<digits>, DM -> pc_<digits>.
// ===================================================

class SessionManager {
    getBaseSessionKey(context) {
        const isGroup = Boolean(
            context.isGroup ||
            (context.from && String(context.from).endsWith('@g.us')) ||
            (context.m?.chat && String(context.m.chat).endsWith('@g.us'))
        );
        if (isGroup) {
            const raw = context.from || context.m?.chat || '';
            const group = String(raw).split('@')[0].replace(/[^0-9]/g, '');
            return `gc_${group}`;
        }
        const sender = String(context.senderNumber || context.sender || context.m?.sender || '').replace(/[^0-9]/g, '');
        return `pc_${sender}`;
    }

    resolveSessionKey(context) {
        return this.getBaseSessionKey(context);
    }
}

module.exports = new SessionManager();
