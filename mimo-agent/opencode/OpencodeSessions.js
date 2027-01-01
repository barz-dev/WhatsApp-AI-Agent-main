// ===================================================
//  OpenCode Engine - Session Binding Store
//  chat key (gc_/pc_) -> { sessionID, directory, model, agent, title }
// ===================================================
const fs = require('fs');
const path = require('path');
const { BINDINGS_FILE } = require('./constants');

class OpencodeSessions {
    constructor() {
        this.file = BINDINGS_FILE;
    }

    _ensureDir() {
        try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); } catch (_) {}
    }

    load() {
        try {
            if (!fs.existsSync(this.file)) return {};
            const raw = fs.readFileSync(this.file, 'utf8');
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    save(data) {
        this._ensureDir();
        const tmp = this.file + '.tmp';
        try {
            fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
            fs.renameSync(tmp, this.file);
            return true;
        } catch (err) {
            try { fs.unlinkSync(tmp); } catch (_) {}
            console.error('[OPENCODE SESSIONS] Gagal menyimpan binding:', err.message);
            return false;
        }
    }

    get(baseKey) {
        const data = this.load();
        return data[baseKey] || null;
    }

    set(baseKey, value) {
        const data = this.load();
        data[baseKey] = { ...value, updatedAt: Date.now() };
        return this.save(data);
    }

    update(baseKey, patch) {
        const data = this.load();
        if (!data[baseKey]) return false;
        data[baseKey] = { ...data[baseKey], ...patch, updatedAt: Date.now() };
        return this.save(data);
    }

    remove(baseKey) {
        const data = this.load();
        if (!Object.prototype.hasOwnProperty.call(data, baseKey)) return false;
        delete data[baseKey];
        return this.save(data);
    }

    list() {
        return Object.entries(this.load()).map(([key, value]) => ({ key, ...value }));
    }

    count() {
        return Object.keys(this.load()).length;
    }
}

module.exports = OpencodeSessions;
