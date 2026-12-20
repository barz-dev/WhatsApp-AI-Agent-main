const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'database', 'collected_group_links.json');
const WA_INVITE_RE = /https?:\/\/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,32})/gi;

function ensureDbDir() {
    const dir = path.dirname(DB_FILE);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
}

function readStore() {
    try {
        if (fs.existsSync(DB_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
            if (parsed && Array.isArray(parsed.links)) return parsed;
        }
    } catch (_) {}
    return { updatedAt: null, links: [] };
}

function writeStore(data) {
    try {
        ensureDbDir();
        data.updatedAt = new Date().toISOString();
        fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (err) {
        console.error('[GROUP LINK STORE WRITE ERROR]:', err.message);
    }
}

function extractInviteCodes(text) {
    if (!text || typeof text !== 'string') return [];
    const codes = [];
    const seen = new Set();
    let m;
    WA_INVITE_RE.lastIndex = 0;
    while ((m = WA_INVITE_RE.exec(text)) !== null) {
        const code = m[1];
        if (code && !seen.has(code)) {
            seen.add(code);
            codes.push(code);
        }
    }
    return codes;
}

function captureFromRecord(rec) {
    if (!rec || !rec.chat || !String(rec.chat).endsWith('@g.us')) return 0;
    const combinedText = [rec.text, rec.quoted?.text].filter(Boolean).join('\n');
    const codes = extractInviteCodes(combinedText);
    if (codes.length === 0) return 0;

    const store = readStore();
    let added = 0;

    for (const code of codes) {
        const url = `https://chat.whatsapp.com/${code}`;
        const existing = store.links.find((item) => item.inviteCode === code);
        if (existing) {
            existing.count = Number(existing.count || 1) + 1;
            existing.lastSeenIso = rec.iso || new Date().toISOString();
            existing.lastSeenTs = rec.ts || Date.now();
            if (!existing.sourceGroupName && rec.chatName) {
                existing.sourceGroupName = rec.chatName;
            }
        } else {
            store.links.unshift({
                inviteCode: code,
                url,
                sourceGroupJid: rec.chat,
                sourceGroupName: rec.chatName || null,
                targetGroupName: null,
                targetMemberCount: null,
                senderJid: rec.sender || null,
                senderNumber: rec.senderNumber || null,
                senderName: rec.pushName || rec.senderNumber || 'Unknown',
                capturedAtIso: rec.iso || new Date().toISOString(),
                capturedAtTs: rec.ts || Date.now(),
                lastSeenIso: rec.iso || new Date().toISOString(),
                lastSeenTs: rec.ts || Date.now(),
                count: 1
            });
            added += 1;
        }
    }

    writeStore(store);
    return added;
}

async function listLinks({ sock = null, enrich = true, limit = 50, groupQuery = null } = {}) {
    const store = readStore();
    let dirty = false;

    if (enrich && sock && typeof sock.groupGetInviteInfo === 'function') {
        let enrichedCount = 0;
        for (const item of store.links) {
            if (item.targetGroupName !== null) continue;
            if (enrichedCount >= 10) break;
            enrichedCount += 1;
            try {
                const info = await Promise.race([
                    sock.groupGetInviteInfo(item.inviteCode),
                    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1800))
                ]);
                if (info && info.subject) {
                    item.targetGroupName = info.subject;
                    item.targetMemberCount = typeof info.size === 'number' ? info.size : null;
                    dirty = true;
                }
            } catch (_) {
                // Tandai string kosong agar invite kadaluarsa/invalid tidak di-query ulang terus
                item.targetGroupName = '';
                dirty = true;
            }
        }
        if (dirty) writeStore(store);
    }

    let items = store.links;
    if (groupQuery) {
        const q = String(groupQuery).trim().toLowerCase();
        items = items.filter((item) =>
            String(item.sourceGroupName || '').toLowerCase().includes(q) ||
            String(item.targetGroupName || '').toLowerCase().includes(q) ||
            String(item.sourceGroupJid || '').toLowerCase().includes(q) ||
            String(item.url || '').toLowerCase().includes(q)
        );
    }

    const max = Math.max(1, Math.min(Number(limit) || 50, 200));
    const sliced = items.slice(0, max).map((item) => ({
        ...item,
        targetGroupName: item.targetGroupName || null
    }));

    return {
        success: true,
        totalCollected: store.links.length,
        filteredCount: items.length,
        returnedCount: sliced.length,
        storageFile: DB_FILE,
        updatedAt: store.updatedAt,
        links: sliced
    };
}

function clearLinks() {
    const prev = readStore();
    const removed = prev.links.length;
    writeStore({ updatedAt: new Date().toISOString(), links: [] });
    return { success: true, removed, storageFile: DB_FILE };
}

module.exports = {
    DB_FILE,
    extractInviteCodes,
    captureFromRecord,
    listLinks,
    clearLinks
};
