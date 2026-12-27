// ===================================================
//  OpenCode Engine - Model Helpers
//  Model.Ref = { providerID, id, variant? }
// ===================================================
// Cooldown model yang kena limit. Global supaya bertahan saat plugin reload
// di proses yang sama; key = "providerID/id" (variant diabaikan).
if (!global.__opencodeModelCooldowns) global.__opencodeModelCooldowns = new Map();
const MODEL_COOLDOWNS = global.__opencodeModelCooldowns;

class OpencodeModels {
    static normalize(ref) {
        if (!ref) return null;
        if (typeof ref === 'string') return this.parse(ref);
        if (typeof ref === 'object' && ref.providerID && ref.id) {
            return { providerID: String(ref.providerID), id: String(ref.id), ...(ref.variant ? { variant: String(ref.variant) } : {}) };
        }
        return null;
    }

    static parse(input) {
        const raw = String(input || '').trim();
        if (!raw) return null;
        let rest = raw;
        let variant;
        const hashIdx = rest.lastIndexOf('#');
        if (hashIdx > 0) {
            variant = rest.slice(hashIdx + 1).trim() || undefined;
            rest = rest.slice(0, hashIdx);
        }
        const slash = rest.indexOf('/');
        if (slash <= 0 || slash === rest.length - 1) return null;
        const providerID = rest.slice(0, slash).trim();
        const id = rest.slice(slash + 1).trim();
        if (!providerID || !id) return null;
        return { providerID, id, ...(variant ? { variant } : {}) };
    }

    static format(ref) {
        const r = this.normalize(ref);
        if (!r) return '';
        return `${r.providerID}/${r.id}${r.variant ? `#${r.variant}` : ''}`;
    }

    static same(a, b) {
        const x = this.normalize(a);
        const y = this.normalize(b);
        if (!x || !y) return false;
        return x.providerID === y.providerID && x.id === y.id && (x.variant || '') === (y.variant || '');
    }

    static isFree(model) {
        if (!model) return false;
        if (String(model.providerID) === 'opencode' && String(model.settings?.apiKey || 'public') === 'public') return true;
        const costs = Array.isArray(model.cost) ? model.cost : [];
        if (costs.length === 0) return false;
        return costs.every(c => {
            const input = Number(c.input || 0);
            const output = Number(c.output || 0);
            const read = Number(c.cache?.read || 0);
            const write = Number(c.cache?.write || 0);
            return input === 0 && output === 0 && read === 0 && write === 0;
        });
    }

    static select(models, selector) {
        const list = Array.isArray(models) ? models : [];
        const raw = String(selector || '').trim();
        if (!raw) return null;
        if (/^\d+$/.test(raw)) {
            const idx = parseInt(raw, 10) - 1;
            return idx >= 0 && idx < list.length ? list[idx] : null;
        }
        const ref = this.parse(raw);
        if (ref) {
            const exact = list.find(m =>
                String(m.providerID) === ref.providerID && String(m.id) === ref.id
            );
            if (exact) return exact;
        }
        const byId = list.find(m => String(m.id) === raw);
        if (byId) return byId;
        return null;
    }

    static toRef(model, variant) {
        if (!model) return null;
        return {
            providerID: String(model.providerID),
            id: String(model.id),
            ...(variant ? { variant: String(variant) } : {})
        };
    }

    static variantsOf(model) {
        if (!model || !Array.isArray(model.variants)) return [];
        return model.variants.map((variant) => {
            if (typeof variant === 'string' && variant.trim()) {
                return { id: variant.trim(), settings: null };
            }
            if (variant && typeof variant === 'object' && variant.id) {
                return { id: String(variant.id), settings: variant.settings || null };
            }
            return null;
        }).filter(Boolean);
    }

    static variantIds(model) {
        return this.variantsOf(model).map((variant) => variant.id);
    }

    static findModel(models, ref) {
        const wanted = this.normalize(ref);
        if (!wanted) return null;
        const list = Array.isArray(models) ? models : [];
        return list.find((model) =>
            String(model.providerID) === wanted.providerID && String(model.id) === wanted.id
        ) || null;
    }

    static resolveVariant(model, selector) {
        const raw = String(selector || '').trim();
        if (!raw) return null;
        const variants = this.variantsOf(model);
        if (!variants.length) return null;
        if (/^\d+$/.test(raw)) {
            const idx = parseInt(raw, 10) - 1;
            return idx >= 0 && idx < variants.length ? variants[idx].id : null;
        }
        const lower = raw.toLowerCase();
        const found = variants.find((variant) => variant.id.toLowerCase() === lower);
        return found ? found.id : null;
    }

    static withVariant(ref, variant) {
        const base = this.normalize(ref);
        if (!base) return null;
        return this.toRef(base, variant || undefined);
    }

    static variantDetail(variant) {
        const settings = variant?.settings;
        if (!settings || typeof settings !== 'object') return '';
        const effort = settings.reasoningEffort;
        return effort ? `reasoningEffort: ${effort}` : '';
    }

    // Deteksi error limit/quota dari Error object, body API, event data, atau string.
    static isLimitError(err) {
        if (!err) return false;
        const status = Number(
            err.status ?? err.statusCode ?? err.response?.status ??
            err.error?.statusCode ?? err.error?.status ?? 0
        );
        if (status === 429 || status === 402) return true;
        let text = '';
        if (typeof err === 'string') {
            text = err;
        } else {
            text = `${err.name || ''} ${err.message || ''}`;
            try { text += ' ' + JSON.stringify(err.body ?? err.error ?? err.data ?? err); } catch (_) {}
        }
        return /rate[-\s_]?limit|too many requests|quota|limit exceeded|usage limit|limit reached|insufficient (balance|credits?|quota|funds)|payment required|billing|out of credits?|credits? exhausted|overloaded|at capacity|service unavailable|\b429\b/i.test(text);
    }

    static cooldownKey(ref) {
        const r = this.normalize(ref);
        return r ? `${r.providerID}/${r.id}` : '';
    }

    static markLimited(ref, cooldownMs = 10 * 60 * 1000) {
        const key = this.cooldownKey(ref);
        if (!key) return;
        MODEL_COOLDOWNS.set(key, Date.now() + Math.max(0, Number(cooldownMs) || 0));
    }

    static isCoolingDown(ref) {
        const key = this.cooldownKey(ref);
        if (!key) return false;
        const until = MODEL_COOLDOWNS.get(key) || 0;
        if (until && until > Date.now()) return true;
        if (until) MODEL_COOLDOWNS.delete(key);
        return false;
    }

    static cooldownSnapshot() {
        const now = Date.now();
        const out = [];
        for (const [key, until] of MODEL_COOLDOWNS.entries()) {
            if (until > now) out.push({ model: key, retryAfterSec: Math.ceil((until - now) / 1000) });
            else MODEL_COOLDOWNS.delete(key);
        }
        return out;
    }

    // Kandidat rotate SIAPA -> berikutnya. Urutan: fallback eksplisit dari
    // settings, lalu model gratis dari katalog, lalu sisanya. Model yang
    // sedang dipakai, yang sudah dicoba turn ini (options.exclude), dan yang
    // masih cooldown dilewati; kalau semua cooldown, cooldown diabaikan.
    static rotationCandidates(models, currentRef, options = {}) {
        const list = Array.isArray(models) ? models : [];
        const exclude = new Set((options.exclude || []).map((r) => this.cooldownKey(r)).filter(Boolean));
        const currentKey = this.cooldownKey(currentRef);
        if (currentKey) exclude.add(currentKey);

        const collect = (ignoreCooldown) => {
            const seen = new Set();
            const refs = [];
            const push = (ref) => {
                const key = this.cooldownKey(ref);
                if (!key || seen.has(key) || exclude.has(key)) return;
                if (!ignoreCooldown && this.isCoolingDown(ref)) return;
                seen.add(key);
                refs.push(this.toRef(ref));
            };
            const explicit = Array.isArray(options.fallbackModels) ? options.fallbackModels : [];
            for (const item of explicit) {
                const ref = this.normalize(item);
                if (!ref) continue;
                if (list.length && !this.findModel(list, ref)) continue;
                push(ref);
            }
            const ordered = [...list.filter((m) => this.isFree(m)), ...list.filter((m) => !this.isFree(m))];
            for (const model of ordered) push(this.toRef(model));
            return refs;
        };

        const candidates = collect(false);
        return candidates.length ? candidates : collect(true);
    }

    static nextRotationModel(models, currentRef, options = {}) {
        return this.rotationCandidates(models, currentRef, options)[0] || null;
    }

    static pickDefault(defModel, models) {
        const list = Array.isArray(models) ? models : [];
        const def = this.normalize(defModel);
        if (def) {
            const found = list.find(m => String(m.providerID) === def.providerID && String(m.id) === def.id);
            if (found) return this.toRef(found, def.variant);
            return def;
        }
        const free = list.find(m => this.isFree(m));
        if (free) return this.toRef(free);
        return list.length ? this.toRef(list[0]) : null;
    }

    static displayLine(model, { activeRef = null, defaultRef = null, index = null } = {}) {
        const ref = this.toRef(model);
        const refStr = this.format(ref);
        const normalizedActive = this.normalize(activeRef);
        const normalizedDefault = this.normalize(defaultRef);
        const sameModel = (a, b) => Boolean(a && b && a.providerID === b.providerID && a.id === b.id);
        const isActive = sameModel(normalizedActive, ref);
        const isDefault = sameModel(normalizedDefault, ref);
        const mark = isActive ? '[AKTIF] ' : (isDefault ? '[DEFAULT] ' : '');
        const cost = this.isFree(model) ? 'GRATIS' : 'berbayar';
        const ctx = model.limit?.context ? `${model.limit.context}` : 'n/a';
        const prefix = index ? `${index}. ` : '';
        const variantIds = this.variantIds(model);
        const activeVariant = isActive ? normalizedActive.variant : null;
        const lines = [
            `*${prefix}${mark}${model.name || model.id}* [${cost}]`,
            `   - ID : \`${refStr}\``,
            `   - Provider : ${model.providerID || '-'}`,
            `   - Context : ${ctx}`
        ];
        if (variantIds.length) {
            const rendered = variantIds.map((id) => id === activeVariant ? `${id} [aktif]` : id).join(', ');
            lines.push(`   - Variant : ${rendered}`);
        }
        return lines.join('\n');
    }
}

module.exports = OpencodeModels;
