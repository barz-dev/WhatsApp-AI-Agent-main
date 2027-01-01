const THINKING_TEXT = '> *_MiMo Agent was thinking of the best solution....._*';
const MIN_EDIT_INTERVAL_MS = 1500;
const STREAM_FLUSH_INTERVAL_MS = 2200;
const SecretEdit = require('./SecretEdit');

class WhatsAppStreamWriter {
    constructor(sock, m, options = {}) {
        this.sock = sock;
        this.m = m;
        this.chat = m.chat;
        this.targetKey = null;
        this.currentText = '';
        this.lastEditText = '';
        this.lastEditTime = 0;
        this.targetSecret = null;
        this.selfJid = '';
        this.secretEditDisabled = false;
        this.editCount = 0;
        this.typingTimer = null;
        this.toolDoneTimer = null;
        this.streamFlushTimer = null;
        this.isToolActive = false;
        this.hasFinalText = false;
        this.isClosed = false;
        this.editQueue = Promise.resolve();
        this.consecutiveEditFailures = 0;
        this.editDisabled = false;
    }

    formatThinkingText() {
        return THINKING_TEXT;
    }

    stripEmoji(str) {
        return this.normalizeWhatsAppBold(String(str || ''));
    }

    normalizeWhatsAppBold(str) {
        const input = String(str || '');
        if (!input.includes('**') && !/(?:^|\n)\s{0,3}#{1,6}\s/.test(input)) return input;
        // Lindungi code block (```...```) dan inline code (`...`) agar tidak diubah
        const parts = input.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
        return parts.map((part, idx) => {
            if (idx % 2 === 1) return part;
            let out = part.replace(/\*\*([^\n*](?:[^\n]*?[^\n*])?)\*\*/g, '*$1*');
            out = out.replace(/^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*$/gm, (_, title) => {
                const trimmed = title.trim();
                if (trimmed.startsWith('*') && trimmed.endsWith('*') && trimmed.length >= 2) {
                    return trimmed;
                }
                return `*${trimmed}*`;
            });
            return out;
        }).join('');
    }

    formatToolArgs(args) {
        let str = '';
        if (typeof args === 'object' && args !== null) {
            try {
                str = JSON.stringify(args);
            } catch (_) {
                str = String(args);
            }
        } else {
            str = String(args || '');
        }

        str = this.stripEmoji(str).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
        str = str.replace(/`/g, "'");

        const MAX_LEN = 250;
        if (str.length > MAX_LEN) {
            str = str.slice(0, MAX_LEN - 3) + '...';
        }
        return str || '{}';
    }

    formatToolOutput(output) {
        let str = '';
        if (typeof output === 'string') {
            try {
                const parsed = JSON.parse(output);
                if (parsed && typeof parsed === 'object') {
                    if (parsed.output !== undefined && parsed.output !== null) str = String(parsed.output);
                    else if (parsed.result !== undefined && parsed.result !== null) str = String(parsed.result);
                    else if (parsed.content !== undefined && parsed.content !== null) str = String(parsed.content);
                    else str = JSON.stringify(parsed);
                } else {
                    str = output;
                }
            } catch (_) {
                str = output;
            }
        } else if (typeof output === 'object' && output !== null) {
            if (output.output !== undefined && output.output !== null) str = String(output.output);
            else if (output.result !== undefined && output.result !== null) str = String(output.result);
            else if (output.content !== undefined && output.content !== null) str = String(output.content);
            else {
                try { str = JSON.stringify(output); } catch (_) { str = String(output); }
            }
        } else {
            str = String(output || '');
        }

        str = this.stripEmoji(str).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
        str = str.replace(/`/g, "'");

        const MAX_LEN = 350;
        if (str.length > MAX_LEN) {
            str = str.slice(0, MAX_LEN - 3) + '...';
        }
        return str || 'Berhasil dieksekusi';
    }

    enqueueEdit(task) {
        this.editQueue = this.editQueue
            .then(() => task())
            .catch(() => {});
        return this.editQueue;
    }

    async _sendSecretEdit(text) {
        if (this.secretEditDisabled || !this.targetSecret || !this.selfJid) {
            throw new Error('secret edit unavailable');
        }
        const content = SecretEdit.buildEditContent({
            targetKey: this.targetKey,
            secret: this.targetSecret,
            text,
            editorJid: this.selfJid
        });
        await this.sock.sendMessage(this.chat, { raw: true, ...content }, {
            additionalAttributes: { edit: '1' }
        });
    }

    async performSafeEdit(text, { allowFinalRetry = false } = {}) {
        if (!this.targetKey || this.editDisabled) return false;
        if (text === this.lastEditText && !allowFinalRetry) return true;

        const elapsed = Date.now() - this.lastEditTime;
        if (elapsed < MIN_EDIT_INTERVAL_MS) {
            await new Promise(r => setTimeout(r, MIN_EDIT_INTERVAL_MS - elapsed));
        }

        const maxAttempts = allowFinalRetry ? 2 : 1;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                await this._sendSecretEdit(text);
                this.lastEditText = text;
                this.lastEditTime = Date.now();
                this.editCount += 1;
                this.consecutiveEditFailures = 0;
                return true;
            } catch (editErr) {
                const errMsg = String(editErr?.message || editErr);
                const isRateLimit = errMsg.includes('rate-overlimit') || editErr?.data === 429;
                if (isRateLimit && attempt < maxAttempts) {
                    console.warn(`[STREAM WRITER] Edit terkena rate-overlimit, mencoba kembali dalam 1.8 detik (${attempt}/${maxAttempts})...`);
                    await new Promise(r => setTimeout(r, 1800));
                    continue;
                }
                this.consecutiveEditFailures += 1;
                if (this.consecutiveEditFailures >= 2) {
                    this.editDisabled = true;
                    console.warn('[STREAM WRITER] Edit gagal beruntun, mengaktifkan circuit breaker untuk turn ini:', errMsg);
                } else {
                    console.warn(`[STREAM WRITER] Edit gagal pada percobaan ${attempt}:`, errMsg);
                }
                return false;
            }
        }
        return false;
    }

    async init() {
        try {
            if (this.sock?.sendPresenceUpdate) {
                await this.sock.sendPresenceUpdate('composing', this.chat).catch(() => {});
                this.typingTimer = setInterval(() => {
                    if (!this.isClosed && this.sock?.sendPresenceUpdate) {
                        this.sock.sendPresenceUpdate('composing', this.chat).catch(() => {});
                    }
                }, 4000);
            }

            // Status awal tunggal tanpa interval edit detik agar tidak memicu spam MESSAGE_EDIT
            this.currentText = this.formatThinkingText();
            const secret = SecretEdit.randomSecret();
            let sent;
            try {
                sent = await this.sock.sendMessage(this.chat, SecretEdit.rawTextMessage(this.currentText, secret), { quoted: this.m });
                this.targetSecret = secret;
                this.selfJid = SecretEdit.selfJid(this.sock);
            } catch (secretErr) {
                console.warn('[STREAM WRITER] Placeholder secret-edit gagal, fallback tanpa edit:', secretErr?.message || secretErr);
                this.secretEditDisabled = true;
                this.targetSecret = null;
                sent = await this.sock.sendMessage(this.chat, {
                    text: this.currentText
                }, { quoted: this.m });
            }

            if (sent?.key?.id) {
                this.targetKey = {
                    remoteJid: sent.key.remoteJid || this.chat,
                    fromMe: true,
                    id: sent.key.id,
                    ...(sent.key.participant ? { participant: sent.key.participant } : {})
                };
            } else {
                this.targetKey = null;
            }
            this.lastEditText = this.currentText;
            this.lastEditTime = Date.now();
        } catch (err) {
            console.error('[STREAM WRITER] Gagal inisialisasi:', err);
        }
    }

    async flush() {
        if (!this.targetKey || this.isClosed || this.editDisabled) return;
        const snapshot = this.currentText;
        if (!snapshot || snapshot === this.lastEditText) return;

        await this.enqueueEdit(async () => {
            if (this.isClosed || this.editDisabled) return;
            await this.performSafeEdit(snapshot);
        });
    }

    onToolStart(toolName, rawArgs) {
        if (this.isClosed) return;
        this.isToolActive = true;
        if (this.toolDoneTimer) {
            clearTimeout(this.toolDoneTimer);
            this.toolDoneTimer = null;
        }
        if (this.streamFlushTimer) {
            clearTimeout(this.streamFlushTimer);
            this.streamFlushTimer = null;
        }

        const cleanArgs = this.formatToolArgs(rawArgs);
        const nextText = `*Running ${toolName} :* \`${cleanArgs}\``;
        this.currentText = nextText;

        this.enqueueEdit(async () => {
            if (this.isClosed || this.editDisabled) return;
            await this.performSafeEdit(nextText);
        });
    }

    onToolDone(toolName, rawOutput, durationMs = 0, isError = false) {
        if (this.isClosed) return;
        const cleanOut = this.formatToolOutput(rawOutput);
        const nextText = `*${isError ? 'Error' : 'Success'} ${toolName} :* \`${cleanOut}\``;
        this.currentText = nextText;

        this.enqueueEdit(async () => {
            if (this.isClosed || this.editDisabled) return;
            await this.performSafeEdit(nextText);
        });

        if (this.toolDoneTimer) clearTimeout(this.toolDoneTimer);
        this.toolDoneTimer = setTimeout(() => {
            if (!this.isClosed && !this.hasFinalText && !this.editDisabled) {
                this.isToolActive = false;
                this.currentText = this.formatThinkingText();
                this.flush();
            }
        }, 1800);
    }

    onTextToken(chunk, fullText) {
        if (this.isClosed) return;
        if (!this.hasFinalText) {
            this.hasFinalText = true;
            this.isToolActive = false;
            if (this.toolDoneTimer) {
                clearTimeout(this.toolDoneTimer);
                this.toolDoneTimer = null;
            }
        }

        const clean = this.stripEmoji(fullText);
        this.currentText = clean;

        if (!this.editDisabled && !this.streamFlushTimer && clean.trim().length >= 24) {
            this.streamFlushTimer = setTimeout(() => {
                this.streamFlushTimer = null;
                if (!this.isClosed && !this.editDisabled) {
                    this.flush();
                }
            }, STREAM_FLUSH_INTERVAL_MS);
        }
    }

    async finish(finalText) {
        if (this.isClosed) return;
        this.isClosed = true;
        this.closeTimers();

        let clean = this.stripEmoji(finalText || '').trim();
        if (
            !clean &&
            this.hasFinalText &&
            this.currentText &&
            !this.currentText.includes('MiMo Agent was thinking of the best solution') &&
            !this.currentText.includes('MiMo Agent Sedang Berpikir')
        ) {
            clean = this.currentText.trim();
        }

        await this.enqueueEdit(async () => {
            if (!clean) {
                if (this.targetKey) {
                    try {
                        await this.sock.sendMessage(this.chat, { delete: this.targetKey });
                    } catch (_) {}
                }
                return;
            }

            this.currentText = clean;
            try {
                if (this.targetKey && !this.editDisabled) {
                    const editSuccess = await this.performSafeEdit(clean, { allowFinalRetry: true });
                    if (!editSuccess) {
                        console.warn('[STREAM WRITER] Mengirim pesan baru sebagai fallback setelah edit gagal.');
                        await this.sock.sendMessage(this.chat, { text: clean }, { quoted: this.m });
                        try {
                            await this.sock.sendMessage(this.chat, { delete: this.targetKey });
                        } catch (_) {}
                    }
                } else if (this.targetKey && this.editDisabled) {
                    await this.sock.sendMessage(this.chat, { text: clean }, { quoted: this.m });
                    try {
                        await this.sock.sendMessage(this.chat, { delete: this.targetKey });
                    } catch (_) {}
                } else {
                    await this.sock.sendMessage(this.chat, { text: clean }, { quoted: this.m });
                }
            } catch (err) {
                console.error('[STREAM FINISH ERROR]:', err);
            }
        });
    }

    async error(errMsg) {
        if (this.isClosed) return;
        this.isClosed = true;
        this.closeTimers();

        const errText = `[MIMO ERROR] Terjadi kendala saat memproses: ${errMsg}`;
        this.currentText = errText;

        await this.enqueueEdit(async () => {
            try {
                if (this.targetKey && !this.editDisabled) {
                    const ok = await this.performSafeEdit(errText, { allowFinalRetry: false });
                    if (!ok) {
                        await this.sock.sendMessage(this.chat, { text: errText }, { quoted: this.m });
                        try {
                            await this.sock.sendMessage(this.chat, { delete: this.targetKey });
                        } catch (_) {}
                    }
                } else {
                    await this.sock.sendMessage(this.chat, { text: errText }, { quoted: this.m });
                    if (this.targetKey) {
                        try {
                            await this.sock.sendMessage(this.chat, { delete: this.targetKey });
                        } catch (_) {}
                    }
                }
            } catch (_) {}
        });
    }

    closeTimers() {
        if (this.typingTimer) {
            clearInterval(this.typingTimer);
            this.typingTimer = null;
        }
        if (this.toolDoneTimer) {
            clearTimeout(this.toolDoneTimer);
            this.toolDoneTimer = null;
        }
        if (this.streamFlushTimer) {
            clearTimeout(this.streamFlushTimer);
            this.streamFlushTimer = null;
        }
        if (this.sock?.sendPresenceUpdate) {
            this.sock.sendPresenceUpdate('paused', this.chat).catch(() => {});
        }
    }
}

module.exports = WhatsAppStreamWriter;
