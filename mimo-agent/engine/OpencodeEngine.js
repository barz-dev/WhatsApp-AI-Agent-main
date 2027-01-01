// ===================================================
//  OpenCode Engine - Orchestrator
//  Full terpisah: hanya aktif saat settings.engine === "opencode".
// ===================================================
const ConfigManager = require('../config/ConfigManager');
const SessionManager = require('../sessions/SessionManager');
const RoleManager = require('../permissions/RoleManager');
const WhatsAppStreamWriter = require('../streaming/WhatsAppStreamWriter');
const PromptContextHelper = require('../utils/PromptContextHelper');

const OpencodeClient = require('../opencode/OpencodeClient');
const OpencodeBootstrap = require('../opencode/OpencodeBootstrap');
const OpencodeModels = require('../opencode/OpencodeModels');
const OpencodeSessions = require('../opencode/OpencodeSessions');
const OpencodeAgents = require('../opencode/OpencodeAgents');
const { getEventRouter } = require('../opencode/OpencodeEvents');
const {
    WORKDIR,
    SOURCE_TAG,
    DEFAULT_TIMEOUT_MS,
    MAX_PROMPT_CHARS
} = require('../opencode/constants');

class OpencodeEngine {
    constructor() {
        this.client = new OpencodeClient();
        this.sessions = new OpencodeSessions();
        if (!global.__opencodeActiveRuns) global.__opencodeActiveRuns = new Map();
        if (!global.__opencodeSessionHandlers) global.__opencodeSessionHandlers = new Map();
        this.activeRuns = global.__opencodeActiveRuns;
        this.handlers = global.__opencodeSessionHandlers;
    }

    _hookDispatcher() {
        if (global.__opencodeDispatchHooked) return;
        global.__opencodeDispatchHooked = true;
        const router = getEventRouter(this.client);
        router.subscribe((event) => {
            const sid = event?.data?.sessionID;
            if (!sid) return;
            const handler = this.handlers.get(sid);
            if (typeof handler !== 'function') return;
            try { handler(event); } catch (err) {
                console.error('[OPENCODE EVENT ERROR]:', err?.message || err);
            }
        });
    }

    getActiveRunsCount() {
        return this.activeRuns.size;
    }

    hasActiveTurn(chatJid) {
        return this.activeRuns.has(chatJid);
    }

    _buildTitle(context, isGroup, pushName, chatJid) {
        if (isGroup) {
            const name = context.groupName || context.m?.groupName || '';
            return name ? `WhatsApp Grup: ${name}` : `WhatsApp Grup: ${chatJid}`;
        }
        return pushName ? `WhatsApp DM: ${pushName}` : `WhatsApp DM: ${chatJid}`;
    }

    _mediaFiles(mediaItems) {
        const files = [];
        for (const item of Array.isArray(mediaItems) ? mediaItems : []) {
            if (!item || item.error) continue;
            let uri = null;
            if (item.dataUrl) uri = item.dataUrl;
            else if (item.localPath) uri = `file://${item.localPath}`;
            if (!uri) continue;
            files.push({
                uri,
                ...(item.fileName ? { name: item.fileName } : {})
            });
            if (files.length >= 8) break;
        }
        return files;
    }

    _toolName(data, run = null) {
        const fromMap = run?.toolNames?.get(data?.id);
        if (fromMap) return String(fromMap);
        const native = data?.native || {};
        return String(
            native.name || native.tool || native.toolName ||
            data?.input?.tool || data?.input?.name ||
            data?.name || 'tool'
        );
    }

    _toolOutput(data) {
        if (data?.error?.message) return data.error.message;
        const content = Array.isArray(data?.content) ? data.content : [];
        const parts = [];
        for (const item of content) {
            if (!item) continue;
            if (typeof item === 'string') parts.push(item);
            else if (item.text) parts.push(String(item.text));
            else if (item.content) parts.push(String(item.content));
            else if (item.type) parts.push(String(item.type));
        }
        if (parts.length) return parts.join('\n');
        return data?.metadata ? JSON.stringify(data.metadata) : 'Berhasil dieksekusi';
    }

    async _ensureSession(context, role, modelRef, title, baseKey) {
        let binding = this.sessions.get(baseKey);
        const agent = OpencodeAgents.agentForRole(role);

        if (binding?.sessionID) {
            try {
                await this.client.getSession(binding.sessionID);
            } catch (err) {
                if (err.status === 404) {
                    binding = null;
                } else {
                    throw err;
                }
            }
        }

        if (!binding?.sessionID) {
            const created = await this.client.createSession({
                directory: WORKDIR,
                title,
                agent,
                model: modelRef,
                metadata: {
                    source: SOURCE_TAG,
                    chat: context.m?.chat || context.from || null,
                    baseKey
                }
            });
            const sessionID = created?.id || created?.sessionID;
            if (!sessionID) throw new Error('OpenCode tidak mengembalikan session ID.');
            binding = {
                sessionID,
                directory: WORKDIR,
                model: modelRef,
                agent,
                title
            };
            this.sessions.set(baseKey, binding);
            return { binding, sessionID, agent, switched: true };
        }

        if (binding.agent !== agent) {
            await this.client.setAgent(binding.sessionID, agent);
            binding.agent = agent;
        }
        if (modelRef && !OpencodeModels.same(binding.model, modelRef)) {
            await this.client.setModel(binding.sessionID, modelRef);
            binding.model = modelRef;
        }
        binding.directory = WORKDIR;
        this.sessions.set(baseKey, binding);
        return { binding, sessionID: binding.sessionID, agent, switched: false };
    }

    _rotationSettings(settings) {
        return {
            enabled: settings?.modelAutoRotate !== false,
            cooldownMs: Math.max(0, Number(settings?.modelRotationCooldownMinutes ?? 10)) * 60000,
            maxPerTurn: Math.max(1, Number(settings?.modelRotationMaxPerTurn ?? 3)),
            fallbackModels: Array.isArray(settings?.opencodeFallbackModels) ? settings.opencodeFallbackModels : []
        };
    }

    async _pickRotationModel(run, settings) {
        const rot = this._rotationSettings(settings);
        if (!rot.enabled) return null;
        let models = [];
        try { models = await this.client.listModels(WORKDIR); } catch (_) {}
        return OpencodeModels.nextRotationModel(models, run?.modelRef, {
            exclude: Array.from(run?.triedModels || []),
            fallbackModels: rot.fallbackModels
        });
    }

    // Model limit di tengah turn: tandai cooldown, ganti model di sesi yang
    // sama (setModel, konteks sesi utuh), lalu kirim ulang pesan user turn ini.
    // Return true kalau pesan berhasil dikirim ulang ke model baru.
    async _tryRotateModel(run, settings) {
        if (!run || run.done || run.rotating) return false;
        const rot = this._rotationSettings(settings);
        if (!rot.enabled) return false;
        run.rotating = true;
        try {
            while (!run.done && run.rotations < rot.maxPerTurn) {
                const oldRef = run.modelRef;
                OpencodeModels.markLimited(oldRef, rot.cooldownMs);
                const next = await this._pickRotationModel(run, settings);
                if (!next) return false;
                try {
                    await this.client.setModel(run.sessionID, next);
                    const text = run.hadProgress
                        ? `[Model sebelumnya limit di tengah tugas. Lanjutkan dari titik terakhir dan selesaikan, jangan ulangi langkah yang sudah selesai.\n\nTugas asli:\n${run.promptText}]`
                        : run.promptText;
                    await this.client.prompt(run.sessionID, text, run.files?.length ? { files: run.files } : {});
                } catch (err) {
                    run.triedModels.add(OpencodeModels.cooldownKey(next));
                    run.modelRef = next;
                    run.rotations += 1;
                    if (OpencodeModels.isLimitError(err)) continue; // model baru ikut limit -> rotate lagi
                    console.warn('[OPENCODE ROTATE] Gagal lanjut ke model baru:', err?.message || err);
                    return false;
                }
                run.modelRef = next;
                run.triedModels.add(OpencodeModels.cooldownKey(next));
                run.rotations += 1;
                run.accumulated = '';
                run.messageID = null;
                try { this.sessions.update(run.baseKey, { model: next }); } catch (_) {}
                console.log(`[OPENCODE ROTATE] ${OpencodeModels.format(oldRef)} limit -> ${OpencodeModels.format(next)} (chat ${run.chat}, rotate ${run.rotations}/${rot.maxPerTurn})`);
                try { run.writer?.onToolDone('Auto-rotate model', `${OpencodeModels.format(oldRef)} limit, lanjut ke ${OpencodeModels.format(next)}`); } catch (_) {}
                return true;
            }
            return false;
        } finally {
            run.rotating = false;
        }
    }

    async reloadLocationSafe() {
        if (this.activeRuns.size > 0) {
            global.__opencodePendingReload = true;
            return false;
        }
        try {
            await this.client.reloadLocation(WORKDIR);
            return true;
        } catch (err) {
            console.warn('[OPENCODE] Reload location gagal:', err.message);
            return false;
        }
    }

    _finalize(run, text, errMessage) {
        if (!run || run.done) return;
        if (process.env.MIMO_OPENCODE_DEBUG) {
            console.log('[OC FINAL]', JSON.stringify(String(text || '')).slice(0, 160), errMessage || '');
        }
        run.done = true;
        if (run.timer) clearTimeout(run.timer);
        this.handlers.delete(run.sessionID);
        this.activeRuns.delete(run.chat);
        if (global.__opencodePendingReload && this.activeRuns.size === 0) {
            global.__opencodePendingReload = false;
            this.client.reloadLocation(WORKDIR).catch(() => {});
        }
        const finish = async () => {
            try {
                if (errMessage) await run.writer.error(errMessage);
                else await run.writer.finish(text || '');
            } catch (_) {}
            try { run.resolve(true); } catch (_) {}
        };
        void finish();
    }

    async _readFinalText(sessionID) {
        for (let attempt = 0; attempt < 6; attempt++) {
            try {
                const data = await this.client.sessionMessages(sessionID);
                const list = Array.isArray(data) ? data : (data?.messages || data?.data || []);
                for (let i = list.length - 1; i >= 0; i--) {
                    const msg = list[i];
                    if (!msg) continue;
                    const role = msg.role || msg.type;
                    if (role !== 'assistant') continue;
                    if (typeof msg.content === 'string' && msg.content.trim()) return msg.content;
                    const parts = Array.isArray(msg.content) ? msg.content : [];
                    const text = parts
                        .filter(p => !p || !p.type || p.type === 'text')
                        .map(p => (typeof p === 'string' ? p : (p?.text || '')))
                        .join('');
                    if (text.trim()) return text;
                }
            } catch (_) {}
            if (attempt < 5) await new Promise(r => setTimeout(r, 200));
        }
        return '';
    }

    async handleMessage(context) {
        const { sock, m } = context;
        const settings = ConfigManager.getSettings();
        if (!settings.enabled) return false;

        const userRole = RoleManager.resolveRole(context);
        if (settings.responseMode === 'own' && userRole !== 'OWNER') return false;

        const enriched = await PromptContextHelper.buildEnrichedPrompt(context, userRole);
        if (!enriched) return false;

        // SSE hanya dibuka saat engine OpenCode benar-benar dipakai.
        this._hookDispatcher();
        const router = getEventRouter(this.client);
        if (typeof router.waitForConnected === 'function') {
            await router.waitForConnected(3000);
        }
        if (process.env.MIMO_OPENCODE_DEBUG) {
            console.log('[OC DEBUG] connected=', router.connected, 'url=', (() => { try { return this.client.url(); } catch (_) { return null; } })());
        }

        // Bootstrap project config + default model (otomatis, tanpa setup manual).
        const cfg = OpencodeBootstrap.ensureProjectConfig();
        if (cfg.changed) await this.reloadLocationSafe();
        const modelRef = await OpencodeBootstrap.ensureDefaultModel(
            this.client,
            settings,
            (next) => ConfigManager.saveSettings(next)
        );
        if (!modelRef) {
            throw new Error('Tidak ada model OpenCode yang tersedia dari server.');
        }

        // Model default masih cooldown (baru saja limit): langsung pakai model rotate untuk turn ini.
        if (settings.modelAutoRotate !== false && OpencodeModels.isCoolingDown(modelRef)) {
            try {
                const models = await this.client.listModels(WORKDIR);
                const replacement = OpencodeModels.nextRotationModel(models, modelRef, {
                    fallbackModels: Array.isArray(settings.opencodeFallbackModels) ? settings.opencodeFallbackModels : []
                });
                if (replacement && !OpencodeModels.same(replacement, modelRef)) {
                    console.log(`[OPENCODE ROTATE] ${OpencodeModels.format(modelRef)} masih cooldown, turn ini pakai ${OpencodeModels.format(replacement)}.`);
                    modelRef = replacement;
                }
            } catch (_) {}
        }

        const chatJid = m.chat || context.from;
        const isGroup = String(chatJid).endsWith('@g.us');
        const baseKey = SessionManager.getBaseSessionKey(context);
        const title = this._buildTitle(context, isGroup, enriched.pushName, chatJid);

        const { sessionID } = await this._ensureSession(context, userRole, modelRef, title, baseKey);

        try {
            const { setLastActiveChat, setActiveTurnActor } = require('../../lib/group_control_api');
            setLastActiveChat(chatJid);
            setActiveTurnActor(chatJid, {
                role: userRole,
                senderJid: context.accessSender || context.sender || m.sender || m.key?.participant || null,
                pushName: enriched.pushName
            });
        } catch (_) {}

        const writer = new WhatsAppStreamWriter(sock, m, {
            editDebounceMs: settings.editDebounceMs || 1200
        });
        await writer.init();

        const run = {
            chat: chatJid,
            sessionID,
            baseKey,
            writer,
            accumulated: '',
            messageID: null,
            toolNames: new Map(),
            startedAt: Date.now(),
            done: false,
            aborted: false,
            timer: null,
            resolve: null,
            role: userRole,
            modelRef,
            promptText: '',
            files: [],
            triedModels: new Set([OpencodeModels.cooldownKey(modelRef)].filter(Boolean)),
            rotations: 0,
            rotating: false,
            hadProgress: false
        };

        return new Promise((resolve) => {
            run.resolve = resolve;
            this.activeRuns.set(chatJid, run);

            const timeoutMs = Number.isFinite(Number(settings.opencodeTimeoutMs))
                ? Number(settings.opencodeTimeoutMs)
                : DEFAULT_TIMEOUT_MS;
            run.timer = timeoutMs > 0 ? setTimeout(() => {
                if (run.done) return;
                run.aborted = true;
                this.client.interrupt(sessionID).catch(() => {});
                this._finalize(run, '', `Waktu tunggu OpenCode habis (timeout ${Math.round(timeoutMs / 60000)} menit).`);
            }, timeoutMs) : null;

            const handler = async (event) => {
                if (run.done) return;
                const type = event?.type || '';
                const data = event?.data || {};
                if (process.env.MIMO_OPENCODE_DEBUG) {
                    console.log('[OC EVENT]', type, JSON.stringify(data).slice(0, 160));
                }

                if (type === 'session.text.ended') {
                    if (data.text && (!run.messageID || data.assistantMessageID === run.messageID)) {
                        run.messageID = data.assistantMessageID || run.messageID;
                        run.accumulated = data.text;
                    }
                    return;
                }
                if (type === 'session.text.delta') {
                    run.hadProgress = true;
                    if (data.assistantMessageID && data.assistantMessageID !== run.messageID) {
                        run.messageID = data.assistantMessageID;
                        run.accumulated = '';
                    }
                    if (data.delta) {
                        run.accumulated += data.delta;
                        writer.onTextToken(data.delta, run.accumulated);
                    }
                    return;
                }
                if (type === 'session.tool.input.started') {
                    if (data.id) run.toolNames.set(data.id, data.name || 'tool');
                    return;
                }
                if (type === 'session.tool.called') {
                    run.hadProgress = true;
                    writer.onToolStart(this._toolName(data, run), data.input || {});
                    return;
                }
                if (type === 'session.tool.success') {
                    writer.onToolDone(this._toolName(data, run), this._toolOutput(data));
                    return;
                }
                if (type === 'session.tool.failed') {
                    writer.onToolDone(this._toolName(data, run), this._toolOutput(data));
                    return;
                }
                if (type === 'permission.asked') {
                    try {
                        await this.client.replyPermission(data.sessionID || sessionID, data.id, 'reject');
                    } catch (_) {}
                    return;
                }
                if (type === 'session.execution.succeeded') {
                    let text = run.accumulated;
                    if (!text.trim()) {
                        await new Promise(r => setTimeout(r, 150));
                        text = await this._readFinalText(sessionID);
                    }
                    this._finalize(run, text);
                    return;
                }
                if (type === 'session.execution.failed') {
                    if (OpencodeModels.isLimitError(data) && (run.rotating || await this._tryRotateModel(run, settings))) return;
                    this._finalize(run, '', data?.error?.message || 'OpenCode execution gagal.');
                    return;
                }
                if (type === 'session.execution.interrupted') {
                    if (!run.aborted) this._finalize(run, run.accumulated || '> *[GUARDRAIL] Turn OpenCode dihentikan.*');
                    return;
                }
                if (type === 'session.idle') {
                    if (!run.done && run.accumulated.trim()) {
                        this._finalize(run, run.accumulated);
                    }
                    return;
                }
                if (type === 'session.step.failed') {
                    if (!run.done && !(OpencodeModels.isLimitError(data) && (run.rotating || await this._tryRotateModel(run, settings)))) {
                        this._finalize(run, '', data?.error?.message || 'OpenCode step gagal.');
                    }
                }
            };

            this.handlers.set(sessionID, handler);

            const files = this._mediaFiles(enriched.mediaItems);
            const promptText = String(enriched.fullPrompt || '').slice(0, MAX_PROMPT_CHARS);
            run.promptText = promptText;
            run.files = files;
            run.modelRef = modelRef;

            const send = async (attempt = 0) => {
                try {
                    await this.client.prompt(sessionID, promptText, files.length ? { files } : {});
                } catch (err) {
                    if (run.done) return;
                    if (run.rotating) return; // rotasi dari event sedang berjalan
                    if (OpencodeModels.isLimitError(err) && await this._tryRotateModel(run, settings)) return;
                    if (err.status === 409 && attempt === 0) {
                        try { await this.client.interrupt(sessionID); } catch (_) {}
                        await new Promise(r => setTimeout(r, 800));
                        return send(1);
                    }
                    if (err.status === 404 && attempt === 0) {
                        this.sessions.remove(baseKey);
                        try {
                            const recreated = await this.client.createSession({
                                directory: WORKDIR,
                                title,
                                agent: OpencodeAgents.agentForRole(userRole),
                                model: run.modelRef || modelRef,
                                metadata: { source: SOURCE_TAG, chat: chatJid, baseKey }
                            });
                            const newId = recreated?.id || recreated?.sessionID;
                            if (newId) {
                                run.sessionID = newId;
                                this.handlers.delete(sessionID);
                                this.handlers.set(newId, handler);
                                this.activeRuns.set(chatJid, run);
                                return send(1);
                            }
                        } catch (_) {}
                    }
                    this._finalize(run, '', `OpenCode prompt gagal: ${err.message}`);
                }
            };
            void send(0);
        });
    }

    killTurn(chatJid, actor = 'Owner') {
        const run = this.activeRuns.get(chatJid);
        if (!run) {
            return { success: false, message: 'Tidak ada sesi OpenCode yang sedang berjalan di chat ini.' };
        }
        run.aborted = true;
        this.client.interrupt(run.sessionID).catch(() => {});
        const duration = Math.round((Date.now() - run.startedAt) / 1000);
        this._finalize(run, `> *[GUARDRAIL] Turn OpenCode di-kill oleh ${actor}.*`);
        return { success: true, sessionId: run.sessionID, duration };
    }

    killAll(actor = 'Owner') {
        let count = 0;
        for (const chat of Array.from(this.activeRuns.keys())) {
            if (this.killTurn(chat, actor).success) count++;
        }
        return count;
    }

    clearSession(context) {
        const baseKey = SessionManager.getBaseSessionKey(context);
        this.sessions.remove(baseKey);
        return baseKey;
    }

    listSessions() {
        return this.sessions.list();
    }

    getBinding(context) {
        return this.sessions.get(SessionManager.getBaseSessionKey(context));
    }

    async resumeSession(context, selector) {
        const baseKey = SessionManager.getBaseSessionKey(context);
        const list = await this.client.listSessions(100, WORKDIR);
        const sessions = Array.isArray(list) ? list : (list?.sessions || []);
        const raw = String(selector || '').trim();
        let target = null;
        if (/^\d+$/.test(raw)) {
            const idx = parseInt(raw, 10) - 1;
            target = sessions[idx] || null;
        } else if (raw) {
            target = sessions.find(s => String(s.id) === raw || String(s.title || '').toLowerCase().includes(raw.toLowerCase())) || null;
        }
        if (!target) return { success: false, message: `Sesi OpenCode '${raw}' tidak ditemukan.` };
        this.sessions.set(baseKey, {
            sessionID: target.id,
            directory: WORKDIR,
            model: target.model ? { providerID: target.model.providerID, id: target.model.id, ...(target.model.variant ? { variant: target.model.variant } : {}) } : null,
            agent: target.agent || OpencodeAgents.agentForRole('USER'),
            title: target.title || ''
        });
        return { success: true, baseKey, session: target };
    }

    async status() {
        const settings = ConfigManager.getSettings();
        const info = await this.client.serverInfo().catch(() => null);
        const defaultModel = await this.client.defaultModel(WORKDIR).catch(() => null);
        return {
            online: Boolean(info),
            serverUrl: (() => { try { return this.client.url(); } catch (_) { return null; } })(),
            version: info?.version || null,
            model: OpencodeModels.normalize(settings.opencodeModel),
            modelAutoRotate: settings.modelAutoRotate !== false,
            modelCooldowns: OpencodeModels.cooldownSnapshot(),
            defaultModel: defaultModel ? OpencodeModels.toRef(defaultModel) : null,
            activeTurns: this.activeRuns.size,
            bindings: this.sessions.count(),
            events: getEventRouter(this.client).status(),
            agents: OpencodeAgents.all(),
            workdir: WORKDIR
        };
    }
}

module.exports = new OpencodeEngine();
