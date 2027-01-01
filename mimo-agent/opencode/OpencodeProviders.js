// ===================================================
//  OpenCode Engine - Custom Provider/Model Overlay
//  Disimpan terpisah, lalu di-merge oleh Bootstrap ke
//  .opencode/opencode.jsonc (satu-satunya config project
//  yang benar-benar dimuat runtime OpenCode).
// ===================================================
const fs = require('fs');
const path = require('path');
const { WORKDIR, PROVIDERS_OVERLAY_FILE } = require('./constants');

const PACKAGE = '@opencode/ai/providers/openai-compatible';

class OpencodeProviders {
    static file() {
        return PROVIDERS_OVERLAY_FILE;
    }

    static read() {
        try {
            if (!fs.existsSync(PROVIDERS_OVERLAY_FILE)) return { providers: {} };
            const raw = fs.readFileSync(PROVIDERS_OVERLAY_FILE, 'utf8');
            const parsed = JSON.parse(raw);
            if (!parsed.providers || typeof parsed.providers !== 'object') parsed.providers = {};
            return parsed;
        } catch (_) {
            return { providers: {} };
        }
    }

    static readProviders() {
        return this.read().providers || {};
    }

    static write(data) {
        fs.mkdirSync(path.dirname(PROVIDERS_OVERLAY_FILE), { recursive: true });
        fs.writeFileSync(PROVIDERS_OVERLAY_FILE, JSON.stringify({
            providers: data.providers || {}
        }, null, 2), 'utf8');
        try { fs.chmodSync(PROVIDERS_OVERLAY_FILE, 0o600); } catch (_) {}
        return true;
    }

    static upsertProvider({ providerID, baseURL, apiKey, modelID, name, family, contextLength, maxTokens }) {
        const pid = String(providerID || '').trim();
        const model = String(modelID || '').trim();
        if (!pid || !model) {
            return { success: false, message: 'Provider ID dan Model ID wajib diisi.' };
        }
        const data = this.read();
        const providers = data.providers || {};
        const current = providers[pid] || {
            name: pid,
            package: PACKAGE,
            settings: {},
            models: {}
        };
        current.name = current.name || pid;
        current.package = current.package || PACKAGE;
        current.settings = { ...(current.settings || {}) };
        if (baseURL) current.settings.baseURL = String(baseURL).replace(/\/+$/, '');
        if (apiKey !== undefined && apiKey !== null && apiKey !== '-') {
            if (String(apiKey).trim()) current.settings.apiKey = String(apiKey).trim();
            else delete current.settings.apiKey;
        }
        current.models = { ...(current.models || {}) };
        const prev = current.models[model] || {};
        const ctx = Number(contextLength) > 0 ? Number(contextLength) : (prev.limit?.context || 128000);
        const out = Number(maxTokens) > 0 ? Number(maxTokens) : (prev.limit?.output || 8192);
        current.models[model] = {
            ...prev,
            modelID: model,
            name: name || prev.name || model,
            family: family || prev.family || pid,
            capabilities: prev.capabilities || { tools: true, temperature: true },
            limit: { context: ctx, output: out }
        };
        providers[pid] = current;
        data.providers = providers;
        this.write(data);
        return { success: true, providerID: pid, modelID: model, provider: current };
    }

    static editModel({ providerID, modelID, field, value }) {
        const pid = String(providerID || '').trim();
        const model = String(modelID || '').trim();
        const data = this.read();
        const provider = data.providers?.[pid];
        if (!provider) return { success: false, message: `Provider '${pid}' tidak ditemukan di overlay.` };
        const f = String(field || '').toLowerCase();
        if (f === 'baseurl' || f === 'endpoint' || f === 'url') {
            provider.settings = { ...(provider.settings || {}), baseURL: String(value || '').replace(/\/+$/, '') };
        } else if (f === 'apikey' || f === 'key') {
            provider.settings = { ...(provider.settings || {}) };
            if (String(value || '').trim() && value !== '-') provider.settings.apiKey = String(value).trim();
            else delete provider.settings.apiKey;
        } else if ((f === 'name' || f === 'nama') && provider.models?.[model]) {
            provider.models[model].name = String(value || '').trim() || provider.models[model].name;
        } else if (['ctx', 'context', 'context_length', 'contextlength'].includes(f) && provider.models?.[model]) {
            const n = Number(value);
            if (!Number.isInteger(n) || n <= 0) return { success: false, message: 'Context length harus angka positif.' };
            provider.models[model].limit = { ...(provider.models[model].limit || {}), context: n };
        } else if (['max', 'max_tokens', 'maxtokens', 'max_token'].includes(f) && provider.models?.[model]) {
            const n = Number(value);
            if (!Number.isInteger(n) || n <= 0) return { success: false, message: 'Max output tokens harus angka positif.' };
            provider.models[model].limit = { ...(provider.models[model].limit || {}), output: n };
        } else {
            return { success: false, message: `Field '${field}' tidak dikenal. Gunakan: baseurl, apikey, name, ctx, max.` };
        }
        data.providers[pid] = provider;
        this.write(data);
        return { success: true, providerID: pid, modelID: model };
    }

    static deleteModel({ providerID, modelID }) {
        const pid = String(providerID || '').trim();
        const model = String(modelID || '').trim();
        const data = this.read();
        const provider = data.providers?.[pid];
        if (!provider) return { success: false, message: `Provider '${pid}' tidak ditemukan.` };
        if (!provider.models?.[model]) return { success: false, message: `Model '${model}' tidak ditemukan di provider '${pid}'.` };
        delete provider.models[model];
        if (Object.keys(provider.models).length === 0) delete data.providers[pid];
        else data.providers[pid] = provider;
        this.write(data);
        return { success: true, providerID: pid, modelID: model };
    }

    static async waitForModel(client, directory, providerID, modelID, timeoutMs = 8000) {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
            try {
                const models = await client.listModels(directory);
                if (Array.isArray(models) && models.some(m =>
                    String(m.providerID) === String(providerID) && String(m.id) === String(modelID)
                )) return true;
            } catch (_) {}
            await new Promise(r => setTimeout(r, 500));
        }
        return false;
    }

    static list() {
        const data = this.read();
        return Object.entries(data.providers || {}).map(([id, p]) => ({
            id,
            name: p.name || id,
            baseURL: p.settings?.baseURL || null,
            models: Object.keys(p.models || {})
        }));
    }

    static cleanupLegacyRootConfig() {
        const legacy = path.join(WORKDIR, 'opencode.jsonc');
        try {
            if (fs.existsSync(legacy)) fs.unlinkSync(legacy);
        } catch (_) {}
    }
}

module.exports = OpencodeProviders;
