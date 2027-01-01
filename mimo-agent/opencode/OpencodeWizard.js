// ===================================================
//  OpenCode Engine - Add Model Wizard (7 langkah)
//  Menulis provider overlay project config, bukan config global.
// ===================================================
const OpencodeProviders = require('./OpencodeProviders');
const OpencodeBootstrap = require('./OpencodeBootstrap');
const ConfigManager = require('../config/ConfigManager');
const OpencodeEngine = require('../engine/OpencodeEngine');

const WIZARD_TIMEOUT_MS = 5 * 60 * 1000;

class OpencodeWizard {
    constructor() {
        if (!global.__opencodeWizardSessions) {
            global.__opencodeWizardSessions = new Map();
        }
        this.sessions = global.__opencodeWizardSessions;
    }

    hasActiveWizard(sender) {
        return this.sessions.has(sender);
    }

    clearWizard(sender) {
        const sess = this.sessions.get(sender);
        if (sess?.timer) clearTimeout(sess.timer);
        this.sessions.delete(sender);
    }

    startWizard(sender) {
        this.clearWizard(sender);
        const timer = setTimeout(() => this.clearWizard(sender), WIZARD_TIMEOUT_MS);
        this.sessions.set(sender, { step: 'PROVIDER', data: {}, timer });
        return [
            '`「 MiMo Agent OpenCode Add Model Wizard 」`',
            '> Langkah 1/7: Masukkan *Provider ID*',
            '> Contoh: *9router*, *openrouter*, *openai*, *custom*',
            '',
            "_Ketik 'batal' kapan saja untuk membatalkan._"
        ].join('\n');
    }

    _validatePositive(input, field) {
        if (input === '-') return { ok: true, value: null };
        const n = Number(input);
        if (!Number.isInteger(n) || n <= 0) {
            return { ok: false, message: `${field} harus angka positif, atau '-' untuk default.` };
        }
        return { ok: true, value: n };
    }

    async handleStep(sender, text, client) {
        if (!this.sessions.has(sender)) return null;
        const input = String(text || '').trim();
        if (input.toLowerCase() === 'batal') {
            this.clearWizard(sender);
            return '`「 MiMo Agent OpenCode Wizard 」`\n> Pendaftaran model OpenCode dibatalkan.';
        }
        const sess = this.sessions.get(sender);

        if (sess.step === 'PROVIDER') {
            if (!input) return '> Provider ID tidak boleh kosong.';
            sess.data.providerID = input;
            sess.step = 'NAME';
            return [
                '`「 MiMo Agent OpenCode Add Model Wizard 」`',
                `> Provider: *${input}*`,
                '> Langkah 2/7: Masukkan *Nama Tampilan Model*',
                '> Contoh: *DeepSeek V4 Flash*'
            ].join('\n');
        }

        if (sess.step === 'NAME') {
            if (!input) return '> Nama model tidak boleh kosong.';
            sess.data.name = input;
            sess.step = 'ENDPOINT';
            return [
                '`「 MiMo Agent OpenCode Add Model Wizard 」`',
                `> Nama: *${input}*`,
                '> Langkah 3/7: Masukkan *Endpoint Base URL* (OpenAI Compatible)',
                '> Contoh: *https://9router.stenly.id/v1*'
            ].join('\n');
        }

        if (sess.step === 'ENDPOINT') {
            if (!/^https?:\/\//i.test(input)) return '> Endpoint harus diawali http:// atau https://';
            sess.data.baseURL = input.replace(/\/+$/, '');
            sess.step = 'API_KEY';
            return [
                '`「 MiMo Agent OpenCode Add Model Wizard 」`',
                `> Endpoint: *${sess.data.baseURL}*`,
                '> Langkah 4/7: Masukkan *API Key*',
                "> Ketik '-' jika endpoint tidak memerlukan key."
            ].join('\n');
        }

        if (sess.step === 'API_KEY') {
            sess.data.apiKey = input === '-' ? '' : input;
            sess.step = 'MODEL_ID';
            return [
                '`「 MiMo Agent OpenCode Add Model Wizard 」`',
                `> API Key: *${sess.data.apiKey ? 'Tersimpan (disamarkan)' : 'Tanpa API Key'}*`,
                '> Langkah 5/7: Masukkan *Model ID* teknis',
                '> Contoh: *deepseek-v4.1-flash* atau *gpt-4o*'
            ].join('\n');
        }

        if (sess.step === 'MODEL_ID') {
            if (!input) return '> Model ID tidak boleh kosong.';
            sess.data.modelID = input;
            sess.step = 'CONTEXT_LENGTH';
            return [
                '`「 MiMo Agent OpenCode Add Model Wizard 」`',
                `> Model ID: *${input}*`,
                '> Langkah 6/7: Masukkan *Context Window* (token)',
                '> Contoh: *128000*, *200000*, atau *-* untuk default 128000.'
            ].join('\n');
        }

        if (sess.step === 'CONTEXT_LENGTH') {
            const v = this._validatePositive(input, 'Context window');
            if (!v.ok) return `> ${v.message}`;
            sess.data.contextLength = v.value;
            sess.step = 'MAX_TOKENS';
            return [
                '`「 MiMo Agent OpenCode Add Model Wizard 」`',
                `> Context: *${v.value || 'Default 128000'}*`,
                '> Langkah 7/7: Masukkan *Max Output Tokens*',
                '> Contoh: *8192*, *16384*, atau *-* untuk default 8192.'
            ].join('\n');
        }

        if (sess.step === 'MAX_TOKENS') {
            const v = this._validatePositive(input, 'Max output tokens');
            if (!v.ok) return `> ${v.message}`;
            sess.data.maxTokens = v.value;

            const data = { ...sess.data };
            this.clearWizard(sender);

            const res = OpencodeProviders.upsertProvider({
                providerID: data.providerID,
                baseURL: data.baseURL,
                apiKey: data.apiKey,
                modelID: data.modelID,
                name: data.name,
                contextLength: data.contextLength,
                maxTokens: data.maxTokens
            });
            if (!res.success) return `\`「 MiMo Agent OpenCode Add Model Gagal 」\`\n> ${res.message}`;

            OpencodeBootstrap.ensureProjectConfig();
            await OpencodeEngine.reloadLocationSafe();
            const visible = client
                ? await OpencodeProviders.waitForModel(client, OpencodeBootstrap.paths().workdir, data.providerID, data.modelID, 10000)
                : false;

            const ref = { providerID: data.providerID, id: data.modelID };
            const settings = ConfigManager.getSettings();
            settings.opencodeModel = ref;
            ConfigManager.saveSettings(settings);

            return [
                '`「 MiMo Agent OpenCode Add Model Sukses 」`',
                `> Provider       : *${data.providerID}*`,
                `> Nama           : *${data.name}*`,
                `> Endpoint       : *${data.baseURL}*`,
                `> Model ID       : *${data.modelID}*`,
                `> Context Window : *${data.contextLength || 128000}*`,
                `> Max Output     : *${data.maxTokens || 8192}*`,
                `> Status         : *${visible ? 'Terdaftar & siap dipakai' : 'Ditulis, menunggu refresh registry OpenCode'}*`
            ].join('\n');
        }

        return null;
    }
}

module.exports = new OpencodeWizard();
