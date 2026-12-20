const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const BannedManager = require('./banned_manager');

const DB_PATH = path.join(__dirname, 'database', 'scheduled_tasks.json');
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const TICK_INTERVAL_MS = 10000;

class TaskScheduler {
    constructor() {
        this.getSock = null;
        this.runningIds = new Set();
        this.initDb();
    }

    initDb() {
        try {
            if (!fs.existsSync(DB_PATH)) {
                fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
                fs.writeFileSync(DB_PATH, JSON.stringify([], null, 2), 'utf8');
            }
        } catch (err) {
            console.error('[TASK_SCHEDULER] Gagal inisialisasi DB:', err.message);
        }
    }

    readTasks() {
        try {
            if (fs.existsSync(DB_PATH)) {
                const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
                return Array.isArray(parsed) ? parsed : [];
            }
        } catch (_) {}
        return [];
    }

    writeTasks(tasks) {
        try {
            fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
            fs.writeFileSync(DB_PATH, JSON.stringify(tasks, null, 2), 'utf8');
            return true;
        } catch (err) {
            console.error('[TASK_SCHEDULER] Gagal simpan DB:', err.message);
            return false;
        }
    }

    toWibParts(ms) {
        const d = new Date(ms + WIB_OFFSET_MS);
        return {
            year: d.getUTCFullYear(),
            month: d.getUTCMonth() + 1,
            day: d.getUTCDate(),
            hour: d.getUTCHours(),
            minute: d.getUTCMinutes(),
            second: d.getUTCSeconds(),
            dow: d.getUTCDay()
        };
    }

    formatWib(ms) {
        if (!ms) return null;
        const p = this.toWibParts(ms);
        const pad = (n) => String(n).padStart(2, '0');
        return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)} WIB`;
    }

    parseWibDateTime(input) {
        if (!input) return null;
        const s = String(input).trim();
        if (!s) return null;

        // Format HH:MM -> hari ini WIB, atau besok WIB jika sudah lewat
        const hmMatch = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
        if (hmMatch) {
            const hh = Number(hmMatch[1]);
            const mm = Number(hmMatch[2]);
            const ss = Number(hmMatch[3] || 0);
            if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;

            const nowMs = Date.now();
            const p = this.toWibParts(nowMs);
            let targetMs = Date.UTC(p.year, p.month - 1, p.day, hh, mm, ss) - WIB_OFFSET_MS;
            if (targetMs <= nowMs + 1000) {
                targetMs += 24 * 60 * 60 * 1000;
            }
            return targetMs;
        }

        // Format YYYY-MM-DD HH:MM(:SS) tanpa timezone -> anggap WIB (+07:00)
        const ymdHmMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?$/);
        if (ymdHmMatch) {
            const [, y, mo, d, h, mi, sec] = ymdHmMatch;
            const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(sec || 0)) - WIB_OFFSET_MS;
            return Number.isNaN(ms) ? null : ms;
        }

        const parsed = Date.parse(s);
        return Number.isNaN(parsed) ? null : parsed;
    }

    matchCronField(expr, value, min, max) {
        const parts = String(expr || '*').split(',');
        for (const part of parts) {
            const trimmed = part.trim();
            if (!trimmed) continue;
            if (trimmed === '*') return true;

            const stepParts = trimmed.split('/');
            const step = stepParts[1] ? Number(stepParts[1]) : 1;
            if (!Number.isFinite(step) || step <= 0) continue;

            const base = stepParts[0];
            if (base === '*') {
                if ((value - min) % step === 0) return true;
                continue;
            }

            if (base.includes('-')) {
                const [startStr, endStr] = base.split('-');
                const start = Number(startStr);
                const end = Number(endStr);
                if (Number.isFinite(start) && Number.isFinite(end) && value >= start && value <= end && (value - start) % step === 0) {
                    return true;
                }
                continue;
            }

            const exact = Number(base);
            if (Number.isFinite(exact) && exact >= min && exact <= max && value === exact) {
                return true;
            }
        }
        return false;
    }

    computeNextCronRun(cronExpr, fromMs = Date.now()) {
        const fields = String(cronExpr || '').trim().split(/\s+/);
        if (fields.length !== 5) return null;
        const [minExpr, hourExpr, domExpr, monExpr, dowExpr] = fields;

        // Mulai cek dari menit berikutnya
        let probe = Math.floor(fromMs / 60000) * 60000 + 60000;
        const maxChecks = 60 * 24 * 35; // Maksimal cari 35 hari ke depan
        for (let i = 0; i < maxChecks; i++) {
            const p = this.toWibParts(probe);
            if (
                this.matchCronField(minExpr, p.minute, 0, 59) &&
                this.matchCronField(hourExpr, p.hour, 0, 23) &&
                this.matchCronField(domExpr, p.day, 1, 31) &&
                this.matchCronField(monExpr, p.month, 1, 12) &&
                this.matchCronField(dowExpr, p.dow, 0, 6)
            ) {
                return probe;
            }
            probe += 60000;
        }
        return null;
    }

    computeInitialNextRun({ delaySeconds, delayMinutes, runAt, repeat, cronExpr, intervalMinutes }) {
        const now = Date.now();
        if (Number(delaySeconds) > 0) {
            return now + Number(delaySeconds) * 1000;
        }
        if (Number(delayMinutes) > 0) {
            return now + Number(delayMinutes) * 60 * 1000;
        }
        if (runAt) {
            const parsed = this.parseWibDateTime(runAt);
            if (!parsed) {
                return { error: `Format waktu run_at '${runAt}' tidak valid. Gunakan 'YYYY-MM-DD HH:MM', 'HH:MM' (WIB), atau ISO-8601.` };
            }
            return parsed;
        }
        if (repeat === 'cron' && cronExpr) {
            const nextCron = this.computeNextCronRun(cronExpr, now);
            if (!nextCron) {
                return { error: `Ekspresi cron '${cronExpr}' tidak valid. Gunakan format 5 kolom (menit jam tanggal bulan hari).` };
            }
            return nextCron;
        }
        if (repeat === 'interval_minutes' && Number(intervalMinutes) > 0) {
            return now + Number(intervalMinutes) * 60 * 1000;
        }
        return { error: 'Waktu eksekusi belum ditentukan. Isi delay_minutes, delay_seconds, run_at, atau cron_expr.' };
    }

    computeFollowingRun(task, fromMs = Date.now()) {
        const repeat = String(task.repeat || 'once').toLowerCase();
        if (repeat === 'once' || !repeat) return null;
        if (repeat === 'hourly') return fromMs + 60 * 60 * 1000;
        if (repeat === 'daily') return fromMs + 24 * 60 * 60 * 1000;
        if (repeat === 'weekly') return fromMs + 7 * 24 * 60 * 60 * 1000;
        if (repeat === 'interval_minutes' && Number(task.intervalMinutes) > 0) {
            return fromMs + Number(task.intervalMinutes) * 60 * 1000;
        }
        if (repeat === 'cron' && task.cronExpr) {
            return this.computeNextCronRun(task.cronExpr, fromMs);
        }
        return null;
    }

    createTask(opts = {}) {
        const taskType = String(opts.taskType || 'remind').toLowerCase();
        const validTypes = ['remind', 'message', 'group_close', 'group_open', 'agent_task'];
        if (!validTypes.includes(taskType)) {
            return { success: false, message: `task_type '${taskType}' tidak valid. Pilihan: ${validTypes.join(', ')}` };
        }

        const chat = String(opts.chat || '').trim();
        if (!chat) {
            return { success: false, message: 'Target chat tidak boleh kosong.' };
        }
        if ((taskType === 'group_close' || taskType === 'group_open') && !chat.endsWith('@g.us')) {
            return { success: false, message: `Aksi '${taskType}' hanya dapat dijalankan pada grup (@g.us).` };
        }
        if ((taskType === 'remind' || taskType === 'message') && !opts.message && !opts.prompt) {
            return { success: false, message: 'Isi pesan pengingat tidak boleh kosong.' };
        }
        if (taskType === 'agent_task' && !opts.prompt && !opts.message) {
            return { success: false, message: 'Instruksi prompt untuk agent_task tidak boleh kosong.' };
        }

        const repeat = String(opts.repeat || 'once').toLowerCase();
        const validRepeats = ['once', 'hourly', 'daily', 'weekly', 'interval_minutes', 'cron'];
        if (!validRepeats.includes(repeat)) {
            return { success: false, message: `repeat '${repeat}' tidak valid. Pilihan: ${validRepeats.join(', ')}` };
        }

        const nextRunAt = this.computeInitialNextRun({
            delaySeconds: opts.delaySeconds,
            delayMinutes: opts.delayMinutes,
            runAt: opts.runAt,
            repeat,
            cronExpr: opts.cronExpr,
            intervalMinutes: opts.intervalMinutes
        });

        if (typeof nextRunAt === 'object' && nextRunAt?.error) {
            return { success: false, message: nextRunAt.error };
        }

        const id = 'tsk_' + crypto.randomBytes(4).toString('hex');
        const mentions = Array.isArray(opts.mentions)
            ? opts.mentions.map(v => String(v || '').trim()).filter(Boolean)
            : [];

        const task = {
            id,
            taskType,
            chat,
            message: opts.message ? String(opts.message) : '',
            prompt: opts.prompt ? String(opts.prompt) : '',
            mentions,
            repeat,
            intervalMinutes: Number(opts.intervalMinutes) > 0 ? Number(opts.intervalMinutes) : null,
            cronExpr: opts.cronExpr ? String(opts.cronExpr).trim() : null,
            createdBy: opts.createdBy || 'Owner',
            creatorRole: opts.creatorRole || 'OWNER',
            createdAt: new Date().toISOString(),
            nextRunAt,
            nextRunAtWib: this.formatWib(nextRunAt),
            enabled: true,
            completed: false,
            runCount: 0,
            lastRunAt: null,
            lastStatus: null,
            lastError: null
        };

        const tasks = this.readTasks();
        tasks.push(task);
        this.writeTasks(tasks);

        return {
            success: true,
            message: `Jadwal ${task.id} (${task.taskType}) berhasil disimpan untuk ${task.nextRunAtWib}.`,
            task
        };
    }

    listTasks({ chat = null, includeCompleted = false } = {}) {
        let tasks = this.readTasks();
        if (chat) {
            const target = String(chat).trim();
            tasks = tasks.filter(t => t.chat === target);
        }
        if (!includeCompleted) {
            tasks = tasks.filter(t => t.enabled && !t.completed);
        }
        return tasks.map(t => ({
            ...t,
            nextRunAtWib: t.nextRunAt ? this.formatWib(t.nextRunAt) : null
        }));
    }

    cancelTask(taskId, { actorRole = 'OWNER', activeChat = null } = {}) {
        const id = String(taskId || '').trim();
        if (!id) return { success: false, message: 'task_id tidak boleh kosong.' };

        const tasks = this.readTasks();
        const idx = tasks.findIndex(t => t.id === id);
        if (idx === -1) {
            return { success: false, message: `Jadwal dengan ID '${id}' tidak ditemukan.` };
        }

        const task = tasks[idx];
        if (actorRole !== 'OWNER') {
            if (!activeChat || task.chat !== activeChat || task.taskType === 'agent_task') {
                return { success: false, code: 'FORBIDDEN', message: 'Anda tidak memiliki izin untuk membatalkan jadwal ini.' };
            }
        }

        const [removed] = tasks.splice(idx, 1);
        this.writeTasks(tasks);
        return {
            success: true,
            message: `Jadwal ${removed.id} (${removed.taskType}) berhasil dibatalkan dan dihapus.`,
            removed
        };
    }

    async resolveMentions(sock, chat, rawMentions = []) {
        const mentionJids = [];
        const mentionTags = [];
        for (const raw of rawMentions) {
            try {
                const resolved = await BannedManager.resolveTargetUser(sock, chat, raw);
                if (resolved?.jid) {
                    if (!mentionJids.includes(resolved.jid)) mentionJids.push(resolved.jid);
                    const digits = BannedManager.cleanDigits(resolved.jid);
                    if (digits) mentionTags.push(`@${digits}`);
                } else {
                    const d = BannedManager.cleanDigits(raw);
                    if (d) {
                        const fallbackJid = `${d}@s.whatsapp.net`;
                        if (!mentionJids.includes(fallbackJid)) mentionJids.push(fallbackJid);
                        mentionTags.push(`@${d}`);
                    }
                }
            } catch (_) {}
        }
        return { mentionJids, mentionTags };
    }

    buildTextWithMentions(baseText, mentionTags = []) {
        let text = String(baseText || '').trim();
        const missingTags = mentionTags.filter(tag => !text.includes(tag));
        if (missingTags.length > 0) {
            text = `${missingTags.join(' ')}\n${text}`.trim();
        }
        return text;
    }

    async executeTask(task) {
        const sock = typeof this.getSock === 'function' ? this.getSock() : null;
        if (!sock || !sock.user?.id) {
            throw new Error('Socket WhatsApp belum terhubung.');
        }

        const { mentionJids, mentionTags } = await this.resolveMentions(sock, task.chat, task.mentions || []);

        if (task.taskType === 'remind' || task.taskType === 'message') {
            const text = this.buildTextWithMentions(task.message || task.prompt, mentionTags);
            await sock.sendMessage(task.chat, {
                text,
                ...(mentionJids.length > 0 ? { mentions: mentionJids } : {})
            });
            return 'Pesan pengingat terkirim.';
        }

        if (task.taskType === 'group_close' || task.taskType === 'group_open') {
            const setting = task.taskType === 'group_close' ? 'announcement' : 'not_announcement';
            await sock.groupSettingUpdate(task.chat, setting);
            if (task.message || mentionTags.length > 0) {
                const defaultMsg = task.taskType === 'group_close'
                    ? 'Grup ditutup sesuai jadwal otomatis.'
                    : 'Grup dibuka kembali sesuai jadwal otomatis.';
                const text = this.buildTextWithMentions(task.message || defaultMsg, mentionTags);
                await sock.sendMessage(task.chat, {
                    text,
                    ...(mentionJids.length > 0 ? { mentions: mentionJids } : {})
                });
            }
            return `Grup diubah ke ${setting}.`;
        }

        if (task.taskType === 'agent_task') {
            const ownerNumber = String((global.owner && global.owner[0]) || '6285199430173').replace(/[^0-9]/g, '');
            const ownerJid = `${ownerNumber}@s.whatsapp.net`;
            const instruction = [
                '[AUTONOMOUS SCHEDULED TASK EXECUTION]',
                `Task ID: ${task.id}`,
                `Target Chat: ${task.chat}`,
                mentionTags.length > 0 ? `Target Tag/Mention: ${mentionTags.join(', ')}` : '',
                `Instruksi Terjadwal dari Owner: ${task.prompt || task.message}`,
                'Jalankan tugas ini secara otonom sekarang. Gunakan tool/MCP yang relevan jika diperlukan, dan kirim hasil/pesan yang diminta ke Target Chat.'
            ].filter(Boolean).join('\n');

            const syntheticMessage = {
                key: {
                    remoteJid: task.chat,
                    fromMe: false,
                    id: `SCHED_${task.id}_${Date.now()}`,
                    participant: task.chat.endsWith('@g.us') ? ownerJid : undefined
                },
                chat: task.chat,
                sender: ownerJid,
                pushName: 'barz (Scheduled)',
                text: instruction
            };

            const context = {
                sock,
                m: syntheticMessage,
                chat: task.chat,
                from: task.chat,
                sender: ownerJid,
                isOwner: true,
                isCreator: true,
                isGroup: task.chat.endsWith('@g.us'),
                body: instruction,
                text: instruction,
                botNumber: sock.user?.id || '',
                reply: async (txt) => sock.sendMessage(task.chat, {
                    text: String(txt || ''),
                    ...(mentionJids.length > 0 ? { mentions: mentionJids } : {})
                })
            };

            const OpencodeEngine = require('../llama-agent/engine/OpencodeEngine');
            await OpencodeEngine.handleMessage(context);
            return 'Autonomous agent_task (opencode) dijalankan.';
        }

        throw new Error(`Tipe tugas tidak dikenal: ${task.taskType}`);
    }

    async runTaskById(taskId) {
        const tasks = this.readTasks();
        const task = tasks.find(t => t.id === taskId);
        if (!task) return { success: false, message: `Jadwal '${taskId}' tidak ditemukan.` };

        try {
            const detail = await this.executeTask(task);
            task.runCount = (task.runCount || 0) + 1;
            task.lastRunAt = new Date().toISOString();
            task.lastStatus = 'success';
            task.lastError = null;
            this.writeTasks(tasks);
            return { success: true, message: detail, task };
        } catch (err) {
            task.lastRunAt = new Date().toISOString();
            task.lastStatus = 'error';
            task.lastError = err.message;
            this.writeTasks(tasks);
            return { success: false, message: err.message, task };
        }
    }

    async tick() {
        const sock = typeof this.getSock === 'function' ? this.getSock() : null;
        if (!sock || !sock.user?.id) return;

        const now = Date.now();
        const tasks = this.readTasks();
        let dirty = false;

        for (const task of tasks) {
            if (!task.enabled || task.completed) continue;
            if (!task.nextRunAt || task.nextRunAt > now) continue;
            if (this.runningIds.has(task.id)) continue;

            this.runningIds.add(task.id);
            try {
                await this.executeTask(task);
                task.runCount = (task.runCount || 0) + 1;
                task.lastRunAt = new Date().toISOString();
                task.lastStatus = 'success';
                task.lastError = null;
            } catch (err) {
                task.lastRunAt = new Date().toISOString();
                task.lastStatus = 'error';
                task.lastError = err?.message || String(err);
                console.error(`[TASK_SCHEDULER] Gagal eksekusi ${task.id}:`, task.lastError);
            } finally {
                this.runningIds.delete(task.id);
            }

            const nextRun = this.computeFollowingRun(task, Math.max(now, task.nextRunAt));
            if (nextRun) {
                task.nextRunAt = nextRun;
                task.nextRunAtWib = this.formatWib(nextRun);
            } else {
                task.enabled = false;
                task.completed = true;
            }
            dirty = true;
        }

        if (dirty) {
            this.writeTasks(tasks);
        }
    }

    start(getSock) {
        this.getSock = getSock;
        if (global.__waTaskSchedulerTimer) {
            clearInterval(global.__waTaskSchedulerTimer);
        }
        global.__waTaskSchedulerTimer = setInterval(() => {
            this.tick().catch(err => console.error('[TASK_SCHEDULER] Tick error:', err?.message || err));
        }, TICK_INTERVAL_MS);
    }
}

module.exports = new TaskScheduler();
