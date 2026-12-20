// Pastikan cache modul internal llama-agent dibersihkan saat plugin di-reload
for (const k of Object.keys(require.cache)) {
    if (k.includes('/llama-agent/')) {
        delete require.cache[k];
    }
}

const ConfigManager = require('../../llama-agent/config/ConfigManager');
const RoleManager = require('../../llama-agent/permissions/RoleManager');
const SessionManager = require('../../llama-agent/sessions/SessionManager');
const OpencodeEngine = require('../../llama-agent/engine/OpencodeEngine');
const OpencodeBootstrap = require('../../llama-agent/opencode/OpencodeBootstrap');
const OpencodeModels = require('../../llama-agent/opencode/OpencodeModels');
const OpencodeAgents = require('../../llama-agent/opencode/OpencodeAgents');
const OpencodeProviders = require('../../llama-agent/opencode/OpencodeProviders');
const OpencodeWizard = require('../../llama-agent/opencode/OpencodeWizard');
const SkillManager = require('../../llama-agent/utils/SkillManager');
const { sendRichCard } = require('../../llama-agent/utils/RichCardHelper');

async function buildOpencodeModelLines(prefix, options = {}) {
    const settings = ConfigManager.getSettings();
    const client = OpencodeEngine.client;
    const dir = OpencodeBootstrap.paths().workdir;
    let models = [];
    let def = null;
    let listError = null;
    let defaultError = null;
    try { models = await client.listModels(dir); } catch (err) { listError = err.message; }
    try { def = await client.defaultModel(dir); } catch (err) { defaultError = err.message; }
    const active = OpencodeModels.normalize(settings.opencodeModel);
    const defRef = def ? OpencodeModels.toRef(def) : null;
    const free = models.filter(m => OpencodeModels.isFree(m));
    const paid = models.filter(m => !OpencodeModels.isFree(m));
    const onlyFree = options.onlyFree === true;
    const lines = [
        '> Engine      : *OpenCode (Shared Service)*',
        `> Total Model : *${models.length}* (*${free.length} gratis*)`,
        `> Model Aktif : *${active ? OpencodeModels.format(active) : 'Belum dipilih'}*`,
        `> Default     : *${defRef ? OpencodeModels.format(defRef) : 'Tidak terbaca'}*`,
        ''
    ];
    if (listError && models.length === 0) lines.push(`> Error       : *${listError}*`);
    if (defaultError && !defRef) lines.push(`> Error Def   : *${defaultError}*`);

    if (free.length > 0) {
        lines.push('*Model Gratis (OpenCode)*');
        free.forEach((mod, idx) => {
            lines.push(...OpencodeModels.displayLine(mod, {
                activeRef: active,
                defaultRef: defRef,
                index: idx + 1
            }).split('\n'));
        });
    } else if (!listError) {
        lines.push('_Tidak ada model gratis yang terdeteksi._');
    }

    if (!onlyFree && paid.length > 0) {
        lines.push('');
        lines.push('*Model Berbayar / Provider Lain*');
        paid.slice(0, 20).forEach((mod, idx) => {
            lines.push(...OpencodeModels.displayLine(mod, {
                activeRef: active,
                defaultRef: defRef,
                index: free.length + idx + 1
            }).split('\n'));
        });
        if (paid.length > 20) lines.push(`_... dan ${paid.length - 20} model lainnya._`);
    }

    lines.push('');
    lines.push(`_Gunakan ${prefix}Sena Byte opencode model <nomor|provider/model#variant>._`);
    lines.push(`_Variant model aktif: ${prefix}Sena Byte opencode variant._`);
    if (free.length > 0) lines.push(`_Filter gratis: ${prefix}Sena Byte opencode models free_`);
    return lines;
}

async function loadOpencodeModelCatalog(attempts = 5) {
    const client = OpencodeEngine.client;
    const dir = OpencodeBootstrap.paths().workdir;
    let models = [];
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
            const next = await client.listModels(dir);
            if (Array.isArray(next)) models = next;
            if (models.length) break;
        } catch (_) {}
        if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, 500));
    }
    return models;
}

async function resolveOpencodeCurrentModel(context) {
    const settings = ConfigManager.getSettings();
    const binding = OpencodeEngine.getBinding(context);
    const client = OpencodeEngine.client;
    const dir = OpencodeBootstrap.paths().workdir;
    const models = await loadOpencodeModelCatalog();

    const bindingRef = OpencodeModels.normalize(binding?.model);
    const settingsRef = OpencodeModels.normalize(settings.opencodeModel);
    let effective = null;
    let source = '';
    if (bindingRef) {
        effective = bindingRef;
        source = 'Sesi chat ini';
    } else if (settingsRef) {
        effective = settingsRef;
        source = 'Pengaturan global';
    }

    let defaultCatalog = null;
    if (!effective) {
        let def = null;
        try { def = await client.defaultModel(dir); } catch (_) {}
        defaultCatalog = def || null;
        effective = OpencodeModels.pickDefault(def, models);
        source = 'Default server';
    }

    let catalog = OpencodeModels.findModel(models, effective);
    if (!catalog && defaultCatalog && effective
        && String(defaultCatalog.providerID) === effective.providerID
        && String(defaultCatalog.id) === effective.id) {
        catalog = defaultCatalog;
    }

    return { settings, binding, effective, source, models, catalog };
}

async function selectOpencodeModel(context, prefix, target) {
    const settings = ConfigManager.getSettings();
    let models = [];
    try {
        models = await OpencodeEngine.client.listModels(OpencodeBootstrap.paths().workdir);
    } catch (err) {
        return { error: `*Gagal membaca model OpenCode:* ${err.message}` };
    }
    const found = OpencodeModels.select(models, target);
    if (!found) {
        return { error: `*Model '${target}' tidak ditemukan.* Gunakan \`${prefix}Sena Byte opencode models\` untuk melihat daftar.` };
    }
    const parsedRef = OpencodeModels.parse(target);
    let canonicalVariant = null;
    if (parsedRef?.variant) {
        canonicalVariant = OpencodeModels.resolveVariant(found, parsedRef.variant);
        if (!canonicalVariant) {
            const ids = OpencodeModels.variantIds(found);
            return { error: `*Variant '${parsedRef.variant}' tidak tersedia untuk ${found.providerID}/${found.id}.*\nVariant tersedia: ${ids.length ? ids.join(', ') : '(model ini tidak punya variant)'}\nGunakan \`${prefix}Sena Byte opencode variant\` untuk melihat daftar.` };
        }
    }
    const ref = OpencodeModels.toRef(found, canonicalVariant);
    settings.opencodeModel = ref;
    ConfigManager.saveSettings(settings);
    const binding = OpencodeEngine.getBinding(context);
    if (binding?.sessionID) {
        try { await OpencodeEngine.client.setModel(binding.sessionID, ref); } catch (_) {}
        OpencodeEngine.sessions.update(SessionManager.getBaseSessionKey(context), { model: ref });
    }
    return {
        lines: [
            '> Engine   : *OpenCode (Shared Service)*',
            `> Model ID : *${OpencodeModels.format(ref)}*`,
            `> Nama     : *${found.name || found.id}*`,
            `> Variant  : *${canonicalVariant || 'Default model'}*`,
            `> Biaya    : *${OpencodeModels.isFree(found) ? 'GRATIS' : 'berbayar'}*`
        ]
    };
}

function buildOpencodeSessionsLines(prefix) {
    const list = OpencodeEngine.listSessions();
    const lines = [
        '> Engine : *OpenCode (Shared Service)*',
        `> Total  : *${list.length} Sesi Terikat*`,
        ''
    ];
    if (list.length === 0) {
        lines.push('_Belum ada sesi OpenCode yang terikat ke chat WhatsApp._');
    } else {
        list.slice(0, 15).forEach((s) => {
            lines.push(`*${s.key}*`);
            lines.push(`   - Session ID : \`${s.sessionID || '-'}\``);
            lines.push(`   - Agent      : \`${s.agent || '-'}\``);
            if (s.title) lines.push(`   - Judul      : ${s.title}`);
        });
    }
    lines.push('');
    lines.push(`_Gunakan ${prefix}Sena Byte opencode new untuk memulai sesi baru._`);
    return lines;
}

async function buildOpencodeStatusLines(prefix) {
    const st = await OpencodeEngine.status().catch((err) => ({ online: false, error: err.message }));
    const settings = ConfigManager.getSettings();
    const lines = [
        '> Engine       : *OpenCode (Shared Service)*',
        `> Status Server: *[${st.online ? 'ONLINE' : 'OFFLINE'}]*`,
        `> Server URL   : *${st.serverUrl || '-'}*`,
        `> Versi        : *${st.version || '-'}*`,
        `> Model Aktif  : *${st.model ? OpencodeModels.format(st.model) : 'Belum dipilih'}*`,
        `> Variant Aktif: *${st.model?.variant || 'Default model'}*`,
        `> Model Default: *${st.defaultModel ? OpencodeModels.format(st.defaultModel) : '-'}*`,
        `> Turn Aktif   : *${st.activeTurns || 0}*`,
        `> Sesi Terikat : *${st.bindings || 0}*`,
        `> Status Agent : *[${settings.enabled ? 'AKTIF' : 'NONAKTIF'}]*`,
        `> Mode Respon  : *[${settings.responseMode === 'own' ? 'KHUSUS OWNER' : 'SEMUA USER'}]*`,
        `> SSE          : *[${st.events?.connected ? 'CONNECTED' : 'RECONNECTING'}]*`,
        `> Workdir      : \`${st.workdir || '-'}\``
    ];
    const pf = OpencodeBootstrap.preflight();
    lines.push(`> Binary       : *[${pf.binary ? 'OK' : 'MISSING'}]*`);
    lines.push(`> Python MCP   : *[${pf.pythonMcp ? 'OK' : 'MISSING'}]*`);
    lines.push(`> Chrome       : *[${pf.chrome ? 'OK' : 'MISSING'}]*`);
    if (!pf.binary) lines.push(`> OpenCode Bin : \`${pf.binaryPath}\``);
    if (!pf.pythonMcp) lines.push(`> Python Bin   : \`${pf.pythonPath}\``);

    const cfg = OpencodeBootstrap.configSummary();
    if (cfg.ok) {
        lines.push(`> Skills       : *${(cfg.skills || []).length} path*`);
        lines.push(`> MCP Servers  : *${(cfg.mcpServers || []).join(', ') || '-'}*`);
        lines.push(`> Agents       : *${(cfg.agents || []).join(', ') || '-'}*`);
    } else {
        lines.push(`> Config       : *ERROR (${cfg.error})*`);
    }
    lines.push('');
    lines.push(`_Ketik ${prefix}Sena Byte opencode help untuk daftar perintah._`);
    return lines;
}

function buildOpencodeHelpLines(prefix) {
    return [
        '> Engine Aktif : *OpenCode (Shared Service)*',
        '> _Semua fitur berjalan di atas satu engine OpenCode._',
        '',
        '`Global:`',
        `> ${prefix}Sena Byte on / off`,
        `> ${prefix}Sena Byte setresponse [own|all]`,
        `> ${prefix}Sena Byte skills`,
        `> ${prefix}Sena Byte status`,
        '',
        '`OpenCode:`',
        `> ${prefix}Sena Byte opencode status`,
        `> ${prefix}Sena Byte opencode models [free]`,
        `> ${prefix}Sena Byte opencode model <nomor|provider/model#variant>`,
        `> ${prefix}Sena Byte opencode variant [nama|nomor|default]`,
        `> ${prefix}Sena Byte opencode agents`,
        `> ${prefix}Sena Byte opencode sessions`,
        `> ${prefix}Sena Byte opencode resume [nomor|session_id]`,
        `> ${prefix}Sena Byte opencode new | reset`,
        `> ${prefix}Sena Byte opencode kill [all]`,
        `> ${prefix}Sena Byte opencode mcp | tools`,
        `> ${prefix}Sena Byte opencode providers`,
        `> ${prefix}Sena Byte opencode server`,
        `> ${prefix}Sena Byte opencode addmodel  (wizard 7 langkah: provider, nama, endpoint, apiKey, modelID, ctx, max)`,
        `> ${prefix}Sena Byte opencode addmodel <provider> <nama> <baseURL> <apiKey|-> <modelID> [ctx] [max]`,
        `> ${prefix}Sena Byte opencode editmodel <provider/model> <baseurl|apikey|name|ctx|max> <nilai>`,
        `> ${prefix}Sena Byte opencode delmodel <provider/model>`,
        '',
        '_Semua perintah di atas juga bisa dipanggil tanpa namespace, contoh `.Sena Byte models` atau `.Sena Byte kill all`._'
    ];
}

module.exports = {
    name: 'Sena_Byte',
    category: 'sena',
    command: ['sena', '.sena', '/sena', '!sena'],
    description: 'Konfigurasi dan manajemen AI Agent Sena Byte (OpenCode Engine)',
    owner: true,
    run: async (context) => {
        const { m, args, prefix, isCreator, isOwner, reply, sender } = context;
        const rawBody = String(context.body || context.text || context.budy || '').trim();
        const sub = String(args[0] || '').toLowerCase();
        const isAdmin = isCreator || isOwner || RoleManager.resolveRole(context) === 'OWNER';

        // 1. MUTLAK: Jangan pernah respon pesan dari bot sendiri (anti-loop)
        if (m?.key?.fromMe) {
            return;
        }

        // 2. Abaikan pesan output internal sistem Sena Byte atau Tool
        if (
            rawBody.startsWith('[Sena Byte') ||
            rawBody.startsWith('[TOOL') ||
            rawBody.includes('[GUARDRAIL]') ||
            rawBody.includes('Sena Byte Sedang Berpikir') ||
            rawBody.includes('Sena Byte was thinking of the best solution') ||
            rawBody.startsWith('*Running ') ||
            rawBody.startsWith('Running ') ||
            rawBody.startsWith('*Success ') ||
            rawBody.startsWith('Success ') ||
            rawBody.startsWith('Menjalankan ') ||
            rawBody.startsWith('Selesai ')
        ) {
            return;
        }

        // 3. Hak Akses Mutlak: Seluruh perintah /Sena Byte khusus untuk Owner Bot
        if (!isAdmin) {
            return reply('*Khusus Owner bot.*');
        }

        // 4. Cek prefix eksplisit
        const hasExplicitPrefix = rawBody.startsWith('/') || rawBody.startsWith('.') || rawBody.startsWith('!') || (prefix && rawBody.startsWith(prefix));
        const validSubs = [
            'on', 'off', 'setresponse', 'skills', 'status', 'help',
            'opencode', 'oc',
            'models', 'listmodels', 'model', 'selectmodel',
            'variant', 'variants', 'effort', 'agents', 'sessions',
            'new', 'newsession', 'reset', 'clear', 'resume',
            'kill', 'abort', 'stop', 'mcp', 'tools', 'toolsets',
            'providers', 'server', 'addmodel', 'editmodel', 'delmodel', 'deletemodel', 'rmmodel'
        ];

        if (!hasExplicitPrefix && !validSubs.includes(sub)) {
            return;
        }

        if (hasExplicitPrefix && sub && !validSubs.includes(sub)) {
            return reply(`*Perintah '${sub}' tidak dikenali. Ketik ${prefix}Sena Byte help untuk melihat daftar perintah.*`);
        }

        const isNamespace = sub === 'opencode' || sub === 'oc';
        const subCmd = isNamespace ? String(args[1] || 'status').toLowerCase() : sub;
        const subArgs = isNamespace ? args.slice(2) : args.slice(1);
        const rest = subArgs.join(' ').trim();

        // Command: .Sena Byte skills
        if (subCmd === 'skills') {
            const skills = SkillManager.listSkills();
            const lines = [
                '> Lokasi Folder : `skills/`',
                '> Indeks Master : `skills/skills.md`',
                `> Total Terpasang: *${skills.length} Skills*`,
                ''
            ];
            if (skills.length === 0) {
                lines.push('_Belum ada skill di folder `skills/`._');
            } else {
                skills.forEach((sk, idx) => {
                    const desc = sk.description.length > 110 ? `${sk.description.slice(0, 107)}...` : sk.description;
                    lines.push(`*${idx + 1}. ${sk.name}*`);
                    lines.push(`   - Path : \`${sk.relativePath}\``);
                    lines.push(`   - Info : ${desc}`);
                });
            }
            return sendRichCard(context, 'Daftar Skills Independen Bot', lines);
        }

        // Command: .Sena Byte on
        if (subCmd === 'on') {
            ConfigManager.setEnabled(true);
            return sendRichCard(context, 'Sena Byte Status', [
                '> Status Agent : *[AKTIF]*',
                '> Engine       : *OpenCode (Shared Service)*',
                '> Keterangan   : Agent Sena Byte siap merespons interaksi.'
            ]);
        }

        // Command: .Sena Byte off
        if (subCmd === 'off') {
            ConfigManager.setEnabled(false);
            return sendRichCard(context, 'Sena Byte Status', [
                '> Status Agent : *[NONAKTIF]*',
                '> Engine       : *OpenCode (Shared Service)*',
                '> Keterangan   : Agent Sena Byte dinonaktifkan sementara.'
            ]);
        }

        // Command: .Sena Byte setresponse [own|all]
        if (subCmd === 'setresponse') {
            const targetMode = String(subArgs[0] || '').toLowerCase();
            if (!['own', 'all'].includes(targetMode)) {
                return sendRichCard(context, 'Sena Byte Set Response', [
                    `> Penggunaan : *${prefix}Sena Byte setresponse own* atau *all*`,
                    '> own        : Hanya merespons Owner',
                    '> all        : Merespons seluruh pengguna'
                ]);
            }
            ConfigManager.setResponseMode(targetMode);
            return sendRichCard(context, 'Sena Byte Response Mode', [
                `> Mode Respon : *[${targetMode.toUpperCase()}]*`,
                `> Keterangan  : Agent akan merespons *${targetMode === 'own' ? 'Khusus Owner' : 'Semua Pengguna'}*.`
            ]);
        }

        // Command: .Sena Byte models / listmodels
        if (subCmd === 'models' || subCmd === 'listmodels') {
            const filter = String(subArgs[0] || '').toLowerCase();
            const onlyFree = filter === 'free' || filter === 'gratis';
            return sendRichCard(context, 'Daftar Model OpenCode', await buildOpencodeModelLines(prefix, { onlyFree }));
        }

        // Command: .Sena Byte model / selectmodel [target]
        if (subCmd === 'model' || subCmd === 'selectmodel') {
            const target = rest;
            if (!target) {
                return sendRichCard(context, 'Daftar Model OpenCode', await buildOpencodeModelLines(prefix));
            }
            const res = await selectOpencodeModel(context, prefix, target);
            if (res.error) return reply(res.error);
            return sendRichCard(context, 'Model OpenCode Diperbarui', res.lines);
        }

        // Command: .Sena Byte variant / variants / effort [target]
        if (subCmd === 'variant' || subCmd === 'variants' || subCmd === 'effort') {
            const target = rest;
            let resolved;
            try {
                resolved = await resolveOpencodeCurrentModel(context);
            } catch (err) {
                return reply(`*Gagal membaca model OpenCode aktif:* ${err.message}`);
            }
            const { effective, catalog, source } = resolved;
            if (!effective) {
                return reply(`*Model OpenCode aktif tidak ditemukan.* Pilih dulu dengan \`${prefix}Sena Byte opencode model <nomor|provider/model>\`.`);
            }
            if (!catalog) {
                return reply(`*Model aktif ${effective.providerID}/${effective.id} tidak ditemukan di katalog OpenCode saat ini.* Coba \`${prefix}Sena Byte opencode models\` terlebih dahulu.`);
            }

            const variants = OpencodeModels.variantsOf(catalog);
            const currentVariant = effective.variant || null;
            const variantListText = variants.length
                ? variants.map((variant, idx) => {
                    const detail = OpencodeModels.variantDetail(variant);
                    const activeMark = variant.id === currentVariant ? ' [AKTIF]' : '';
                    return `${idx + 1}. ${variant.id}${activeMark}${detail ? ` (${detail})` : ''}`;
                }).join('\n')
                : '(model ini tidak menawarkan variant / reasoning effort)';

            if (!target) {
                return sendRichCard(context, 'Variant Model OpenCode', [
                    '> Engine        : *OpenCode (Shared Service)*',
                    `> Model         : *${catalog.name || catalog.id}* (\`${effective.providerID}/${effective.id}\`)`,
                    `> Variant Aktif : *${currentVariant || 'Default model'}*`,
                    `> Sumber        : *${source}*`,
                    '',
                    '*Variant tersedia:*',
                    ...variantListText.split('\n').map(line => `> ${line}`),
                    '',
                    `> ${prefix}Sena Byte opencode variant <nama|nomor>`,
                    `> ${prefix}Sena Byte opencode variant default   (kembali ke default model)`,
                    `> ${prefix}Sena Byte opencode model ${effective.providerID}/${effective.id}#<variant>   (via model)`
                ]);
            }

            const lower = target.toLowerCase();
            let nextRef;
            let nextVariantLabel;
            if (lower === 'default' || lower === 'reset') {
                nextRef = OpencodeModels.toRef(catalog);
                nextVariantLabel = 'Default model';
            } else {
                if (!variants.length) {
                    return reply(`*Model ${catalog.providerID}/${catalog.id} tidak memiliki variant.*\nVariant tersedia: ${variantListText}`);
                }
                const canonical = OpencodeModels.resolveVariant(catalog, target);
                if (!canonical) {
                    return reply(`*Variant '${target}' tidak tersedia untuk ${catalog.providerID}/${catalog.id}.*\nVariant tersedia: ${OpencodeModels.variantIds(catalog).join(', ')}\nGunakan \`${prefix}Sena Byte opencode variant\` untuk melihat daftar.`);
                }
                nextRef = OpencodeModels.toRef(catalog, canonical);
                nextVariantLabel = canonical;
            }

            const settings = ConfigManager.getSettings();
            settings.opencodeModel = nextRef;
            ConfigManager.saveSettings(settings);

            let sessionStatus = 'Belum ada sesi chat; berlaku pada pesan berikutnya.';
            const binding = OpencodeEngine.getBinding(context);
            if (binding?.sessionID) {
                try {
                    await OpencodeEngine.client.setModel(binding.sessionID, nextRef);
                    sessionStatus = 'Sesi chat ini diperbarui.';
                } catch (_) {
                    sessionStatus = 'Pengaturan disimpan; sesi diselaraskan pada turn berikutnya.';
                }
                try {
                    OpencodeEngine.sessions.update(SessionManager.getBaseSessionKey(context), { model: nextRef });
                } catch (_) {}
            }

            return sendRichCard(context, 'Variant OpenCode Diperbarui', [
                '> Engine        : *OpenCode (Shared Service)*',
                `> Model         : *${catalog.name || catalog.id}* (\`${effective.providerID}/${effective.id}\`)`,
                `> Variant Lama  : *${currentVariant || 'Default model'}*`,
                `> Variant Baru  : *${nextVariantLabel}*`,
                `> Model Ref     : \`${OpencodeModels.format(nextRef)}\``,
                `> Status        : *${sessionStatus}*`
            ]);
        }

        // Command: .Sena Byte agents
        if (subCmd === 'agents') {
            const cfg = OpencodeBootstrap.agentSummary();
            const lines = [
                '> Engine : *OpenCode (Shared Service)*',
                `> Total  : *${cfg.ok ? cfg.agents.length : 0} Agent*`,
                ''
            ];
            for (const id of OpencodeAgents.all()) {
                lines.push(`*${id}* -> ${OpencodeAgents.label(id)}`);
            }
            if (cfg.ok && cfg.agents.length) {
                lines.push('');
                lines.push(`> Agent Terdeteksi : \`${cfg.agents.join(', ')}\``);
            } else if (!cfg.ok) {
                lines.push(`> Error : ${cfg.error}`);
            }
            return sendRichCard(context, 'Daftar Agent OpenCode', lines);
        }

        // Command: .Sena Byte sessions
        if (subCmd === 'sessions') {
            return sendRichCard(context, 'Sesi OpenCode', buildOpencodeSessionsLines(prefix));
        }

        // Command: .Sena Byte new / newsession / reset / clear
        if (subCmd === 'new' || subCmd === 'newsession' || subCmd === 'reset' || subCmd === 'clear') {
            const baseKey = OpencodeEngine.clearSession(context);
            return sendRichCard(context, 'OpenCode Session Reset', [
                `> Sesi Chat : *${baseKey}*`,
                '> Engine    : *OpenCode (Shared Service)*',
                '> Status    : *Binding dihapus. Pesan berikutnya akan membuat sesi OpenCode baru.*'
            ]);
        }

        // Command: .Sena Byte resume [nomor|session_id]
        if (subCmd === 'resume') {
            const target = rest;
            if (target) {
                const res = await OpencodeEngine.resumeSession(context, target);
                if (!res.success) return reply(`*Gagal:* ${res.message}`);
                return sendRichCard(context, 'Sesi OpenCode Dipulihkan', [
                    `> Chat      : \`${res.baseKey}\``,
                    `> Session ID: \`${res.session.id}\``,
                    `> Judul     : *${res.session.title || '-'}*`,
                    '> Status    : *Pesan berikutnya otomatis masuk ke sesi ini.*'
                ]);
            }
            let list = [];
            try { list = await OpencodeEngine.client.listSessions(20, OpencodeBootstrap.paths().workdir); } catch (err) {
                return reply(`*Gagal membaca sesi OpenCode:* ${err.message}`);
            }
            const sessions = Array.isArray(list) ? list : (list?.sessions || []);
            const lines = [
                '> Engine     : *OpenCode (Shared Service)*',
                `> Total Sesi : *${sessions.length} (Terbaru)*`,
                ''
            ];
            if (!sessions.length) {
                lines.push('_Belum ada sesi OpenCode._');
            } else {
                sessions.forEach((s, idx) => {
                    lines.push(`*${idx + 1}. ${s.title || 'Sesi OpenCode'}*`);
                    lines.push(`   - ID : \`${s.id}\``);
                    if (s.model) lines.push(`   - Model : ${s.model.providerID}/${s.model.id}`);
                });
                lines.push('');
                lines.push(`_Gunakan ${prefix}Sena Byte opencode resume <nomor|session_id>._`);
            }
            return sendRichCard(context, 'Daftar Sesi OpenCode', lines);
        }

        // Command: .Sena Byte kill [all] / abort / stop
        if (subCmd === 'kill' || subCmd === 'abort' || subCmd === 'stop') {
            const isAll = String(subArgs[0] || '').toLowerCase() === 'all';
            if (isAll) {
                const count = OpencodeEngine.killAll('Owner');
                return sendRichCard(context, 'OpenCode Guardrail Kill All', [
                    `> Total Turn Dihentikan : *${count} Turn Aktif*`,
                    '> Status               : *[GUARDRAIL KILLED]*',
                    '> Engine               : *OpenCode (Shared Service)*'
                ]);
            }
            const res = OpencodeEngine.killTurn(m.chat, 'Owner');
            if (!res.success) {
                return sendRichCard(context, 'OpenCode Kill Turn', [
                    '> Status     : *[IDLE]*',
                    `> Keterangan : *${res.message}*`
                ]);
            }
            return sendRichCard(context, 'OpenCode Guardrail Turn Interrupted', [
                '> Status     : *[GUARDRAIL KILLED]*',
                `> Session ID : *${res.sessionId || 'Active'}*`,
                `> Durasi     : *${res.duration || 0}s*`,
                '> Engine     : *OpenCode (Shared Service)*'
            ]);
        }

        // Command: .Sena Byte mcp / tools / toolsets
        if (subCmd === 'mcp' || subCmd === 'tools' || subCmd === 'toolsets') {
            const mcp = OpencodeBootstrap.mcpSummary();
            const cfg = OpencodeBootstrap.configSummary();
            const lines = [
                '> Engine : *OpenCode (Shared Service)*',
                `> Status : *${mcp.ok ? 'TERBACA' : 'ERROR'}*`,
                ''
            ];
            if (mcp.ok) {
                lines.push('```');
                lines.push(mcp.output || '(kosong)');
                lines.push('```');
            } else {
                lines.push(`> Error : ${mcp.error}`);
            }
            if (cfg.ok) {
                lines.push('');
                lines.push(`> MCP Config : *${(cfg.mcpServers || []).join(', ')}*`);
                lines.push(`> Skills     : *${(cfg.skills || []).length} path*`);
            }
            return sendRichCard(context, 'OpenCode MCP & Tools', lines);
        }

        // Command: .Sena Byte providers
        if (subCmd === 'providers') {
            let providers = [];
            try { providers = await OpencodeEngine.client.listProviders(OpencodeBootstrap.paths().workdir); } catch (err) {
                return reply(`*Gagal membaca provider OpenCode:* ${err.message}`);
            }
            const list = Array.isArray(providers) ? providers : [];
            const lines = [
                '> Engine : *OpenCode (Shared Service)*',
                `> Total  : *${list.length} Provider*`,
                ''
            ];
            list.forEach((p, idx) => {
                lines.push(`*${idx + 1}. ${p.name || p.id}*`);
                lines.push(`   - ID : \`${p.id}\``);
                lines.push(`   - Status : ${p.activation || 'unknown'}`);
            });
            const overlay = OpencodeProviders.list();
            lines.push('');
            lines.push(`*Custom Provider Overlay (${overlay.length})*`);
            if (!overlay.length) {
                lines.push('_Belum ada provider kustom dari bot._');
            } else {
                overlay.forEach((p) => {
                    lines.push(`*${p.name}* (\`${p.id}\`)`);
                    lines.push(`   - Base URL : ${p.baseURL || '-'}`);
                    lines.push(`   - Models   : ${p.models.join(', ') || '-'}`);
                });
            }
            return sendRichCard(context, 'Daftar Provider OpenCode', lines);
        }

        // Command: .Sena Byte server
        if (subCmd === 'server') {
            let info = null;
            let url = null;
            try { info = await OpencodeEngine.client.serverInfo(); url = OpencodeEngine.client.url(); } catch (_) {}
            return sendRichCard(context, 'OpenCode Server', [
                `> Status : *[${info ? 'ONLINE' : 'OFFLINE'}]*`,
                `> URL    : *${url || '-'}*`,
                `> Versi  : *${info?.version || '-'}*`,
                `> PID    : *${info?.pid || '-'}*`,
                '> Catatan: *Service dipakai bersama; tidak di-restart oleh bot.*'
            ]);
        }

        // Command: .Sena Byte addmodel
        if (subCmd === 'addmodel') {
            const providerID = subArgs[0];
            const name = subArgs[1];
            const baseURL = subArgs[2];
            const apiKey = subArgs[3];
            const modelID = subArgs[4];

            if (!providerID || !name || !baseURL || !apiKey || !modelID) {
                return reply(OpencodeWizard.startWizard(sender));
            }

            const parseOptional = (raw, field) => {
                if (raw === undefined || raw === null || raw === '' || raw === '-') return { ok: true, value: null };
                const n = Number(raw);
                if (!Number.isInteger(n) || n <= 0) return { ok: false, message: `${field} harus angka positif atau '-' untuk default.` };
                return { ok: true, value: n };
            };
            const ctx = parseOptional(subArgs[5], 'Context window');
            if (!ctx.ok) return reply(`*Gagal:* ${ctx.message}`);
            const maxOut = parseOptional(subArgs[6], 'Max output tokens');
            if (!maxOut.ok) return reply(`*Gagal:* ${maxOut.message}`);

            const res = OpencodeProviders.upsertProvider({
                providerID,
                baseURL,
                apiKey,
                modelID,
                name,
                contextLength: ctx.value,
                maxTokens: maxOut.value
            });
            if (!res.success) return reply(`*Gagal:* ${res.message}`);
            OpencodeBootstrap.ensureProjectConfig();
            await OpencodeEngine.reloadLocationSafe();
            const visible = await OpencodeProviders.waitForModel(
                OpencodeEngine.client,
                OpencodeBootstrap.paths().workdir,
                providerID,
                modelID,
                10000
            );
            const ref = { providerID, id: modelID };
            const settings = ConfigManager.getSettings();
            settings.opencodeModel = ref;
            ConfigManager.saveSettings(settings);
            const binding = OpencodeEngine.getBinding(context);
            if (binding?.sessionID) {
                try { await OpencodeEngine.client.setModel(binding.sessionID, ref); } catch (_) {}
            }
            return sendRichCard(context, 'OpenCode Add Model Sukses', [
                `> Provider : *${providerID}*`,
                `> Nama     : *${name}*`,
                `> Base URL : *${baseURL}*`,
                `> Model ID : *${modelID}*`,
                `> Context  : *${ctx.value || 128000}*`,
                `> Max Out  : *${maxOut.value || 8192}*`,
                `> Model    : *${OpencodeModels.format(ref)}*`,
                `> Status   : *${visible ? 'Terdaftar & siap dipakai' : 'Ditulis, menunggu refresh registry OpenCode'}*`
            ]);
        }

        // Command: .Sena Byte editmodel <provider/model> <field> <value>
        if (subCmd === 'editmodel') {
            const target = subArgs[0];
            const field = subArgs[1];
            const value = subArgs.slice(2).join(' ').trim();
            const parsed = OpencodeModels.parse(target);
            if (!parsed || !field || !value) {
                return reply(`*Format:* \`${prefix}Sena Byte opencode editmodel <provider/model> <baseurl|apikey|name> <nilai>\``);
            }
            const res = OpencodeProviders.editModel({ providerID: parsed.providerID, modelID: parsed.id, field, value });
            if (!res.success) return reply(`*Gagal:* ${res.message}`);
            OpencodeBootstrap.ensureProjectConfig();
            await OpencodeEngine.reloadLocationSafe();
            return sendRichCard(context, 'OpenCode Edit Model', [
                `> Provider : *${parsed.providerID}*`,
                `> Model ID : *${parsed.id}*`,
                `> Field    : *${field}*`,
                '> Status   : *Diperbarui di overlay & lokasi di-reload.*'
            ]);
        }

        // Command: .Sena Byte delmodel <provider/model>
        if (subCmd === 'delmodel' || subCmd === 'deletemodel' || subCmd === 'rmmodel') {
            const target = subArgs[0];
            const parsed = OpencodeModels.parse(target);
            if (!parsed) {
                return reply(`*Format:* \`${prefix}Sena Byte opencode delmodel <provider/model>\``);
            }
            const res = OpencodeProviders.deleteModel({ providerID: parsed.providerID, modelID: parsed.id });
            if (!res.success) return reply(`*Gagal:* ${res.message}`);
            OpencodeBootstrap.ensureProjectConfig();
            const settings = ConfigManager.getSettings();
            if (OpencodeModels.same(settings.opencodeModel, { providerID: parsed.providerID, id: parsed.id })) {
                settings.opencodeModel = null;
                ConfigManager.saveSettings(settings);
            }
            await OpencodeEngine.reloadLocationSafe();
            return sendRichCard(context, 'OpenCode Model Dihapus', [
                `> Provider : *${parsed.providerID}*`,
                `> Model ID : *${parsed.id}*`,
                '> Status   : *Dihapus dari overlay.*'
            ]);
        }

        // Command: .Sena Byte help
        if (subCmd === 'help') {
            return sendRichCard(context, 'Panduan Lengkap Sena Byte OpenCode', buildOpencodeHelpLines(prefix));
        }

        // Default: .Sena Byte status
        return sendRichCard(context, 'Sena Byte Agent Settings', await buildOpencodeStatusLines(prefix));
    }
};
