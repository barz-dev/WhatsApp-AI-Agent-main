// ===================================================
//  OpenCode Engine - HTTP Client (shared service)
//  Basic auth: opencode:<password dari service.json>
// ===================================================
const fs = require('fs');
const { execFileSync } = require('child_process');
const {
    SERVICE_CONFIG_FILE,
    SERVICE_USERNAME,
    OPENCODE_BIN
} = require('./constants');

class OpencodeClient {
    constructor() {
        this._url = null;
        this._password = null;
    }

    readPassword() {
        if (this._password) return this._password;
        const raw = fs.readFileSync(SERVICE_CONFIG_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.password) {
            throw new Error(`Password service OpenCode tidak ditemukan di ${SERVICE_CONFIG_FILE}`);
        }
        this._password = String(parsed.password);
        return this._password;
    }

    authHeaders() {
        const pass = this.readPassword();
        return {
            authorization: 'Basic ' + Buffer.from(`${SERVICE_USERNAME}:${pass}`).toString('base64')
        };
    }

    discoverServiceUrl() {
        if (process.env.OPENCODE_SERVER_URL) {
            this._url = process.env.OPENCODE_SERVER_URL.replace(/\/+$/, '');
            return this._url;
        }
        if (this._url) return this._url;

        const out = execFileSync(OPENCODE_BIN, ['service', 'status'], {
            encoding: 'utf8',
            timeout: 10000,
            env: { ...process.env }
        });
        const match = String(out || '').match(/https?:\/\/[^\s]+/);
        if (!match) {
            throw new Error('URL server OpenCode tidak ditemukan dari `opencode service status`.');
        }
        this._url = match[0].replace(/\/+$/, '');
        return this._url;
    }

    ensureService() {
        try {
            return this.discoverServiceUrl();
        } catch (err) {
            try {
                execFileSync(OPENCODE_BIN, ['service', 'start'], {
                    encoding: 'utf8',
                    timeout: 30000,
                    env: { ...process.env }
                });
            } catch (_) {}
            this._url = null;
            return this.discoverServiceUrl();
        }
    }

    url() {
        return this.ensureService();
    }

    refreshUrl() {
        this._url = null;
        this._password = null;
        return this.url();
    }

    _isRetryable(err, method) {
        if (err && err.status === 401) return true;
        if (method !== 'GET') return false;
        const msg = String(err?.message || '');
        const code = err?.cause?.code || err?.code || '';
        return ['ECONNREFUSED', 'ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT'].includes(code)
            || /fetch failed|ECONNREFUSED|ENOTFOUND|network/i.test(msg);
    }

    async request(method, route, body, options = {}) {
        const timeoutMs = Number(options.timeoutMs) || 30000;
        const canRetry = options.retry !== false;
        let lastErr = null;

        for (let attempt = 0; attempt < 2; attempt++) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                const base = this.url();
                const headers = { ...this.authHeaders(), accept: 'application/json' };
                let payload;
                if (body !== undefined && body !== null) {
                    headers['content-type'] = 'application/json';
                    payload = JSON.stringify(body);
                }
                const res = await fetch(base + route, {
                    method,
                    headers,
                    body: payload,
                    signal: controller.signal
                });
                const text = await res.text();
                let data = null;
                if (text) {
                    try { data = JSON.parse(text); } catch (_) { data = text; }
                }
                if (!res.ok) {
                    const err = new Error(`OpenCode API ${method} ${route} gagal (${res.status})`);
                    err.status = res.status;
                    err.body = data;
                    throw err;
                }
                return this.unwrap(data);
            } catch (err) {
                if (err.name === 'AbortError') {
                    const e = new Error(`Timeout ${timeoutMs}ms saat memanggil OpenCode ${method} ${route}`);
                    e.status = 408;
                    lastErr = e;
                    break;
                }
                lastErr = err;
                if (attempt === 0 && canRetry && this._isRetryable(err, method)) {
                    this._url = null;
                    this._password = null;
                    continue;
                }
                break;
            } finally {
                clearTimeout(timer);
            }
        }
        throw lastErr;
    }

    unwrap(data) {
        if (data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, 'data')) {
            return data.data;
        }
        return data;
    }

    _locationQuery(directory) {
        if (!directory) return '';
        const qs = new URLSearchParams();
        qs.set('location[directory]', String(directory));
        return `?${qs.toString()}`;
    }

    serverInfo() {
        return this.request('GET', '/api/info');
    }

    listModels(directory) {
        return this.request('GET', `/api/model${this._locationQuery(directory)}`);
    }

    defaultModel(directory) {
        return this.request('GET', `/api/model/default${this._locationQuery(directory)}`);
    }

    listProviders(directory) {
        return this.request('GET', `/api/provider${this._locationQuery(directory)}`);
    }

    async createSession({ directory, title, agent, model, metadata, id }) {
        const body = { location: { directory } };
        if (id) body.id = id;
        if (title) body.title = title;
        if (agent) body.agent = agent;
        if (model) body.model = model;
        if (metadata) body.metadata = metadata;
        return this.request('POST', '/api/session', body, { timeoutMs: 30000 });
    }

    getSession(sessionID) {
        return this.request('GET', `/api/session/${encodeURIComponent(sessionID)}`);
    }

    listSessions(limit = 50, directory) {
        const qs = new URLSearchParams();
        qs.set('limit', String(Number(limit) || 50));
        qs.set('order', 'desc');
        if (directory) qs.set('location[directory]', String(directory));
        return this.request('GET', `/api/session?${qs.toString()}`);
    }

    deleteSession(sessionID) {
        return this.request('DELETE', `/api/session/${encodeURIComponent(sessionID)}`);
    }

    prompt(sessionID, text, extra = {}) {
        const timeoutMs = Number(process.env.OPENCODE_PROMPT_TIMEOUT_MS) || 600000;
        return this.request('POST', `/api/session/${encodeURIComponent(sessionID)}/prompt`, {
            text,
            ...extra
        }, { timeoutMs });
    }

    interrupt(sessionID, resume = false) {
        return this.request('POST', `/api/session/${encodeURIComponent(sessionID)}/interrupt?resume=${resume ? 'true' : 'false'}`, {});
    }

    setModel(sessionID, model) {
        return this.request('POST', `/api/session/${encodeURIComponent(sessionID)}/model`, { model });
    }

    setAgent(sessionID, agent) {
        return this.request('POST', `/api/session/${encodeURIComponent(sessionID)}/agent`, { agent });
    }

    sessionMessages(sessionID) {
        return this.request('GET', `/api/session/${encodeURIComponent(sessionID)}/message`);
    }

    replyPermission(sessionID, requestID, reply = 'reject') {
        return this.request('POST',
            `/api/session/${encodeURIComponent(sessionID)}/permission/${encodeURIComponent(requestID)}/reply`,
            { decision: reply }
        );
    }

    reloadLocation(directory) {
        return this.request('POST', '/api/location/reload', { location: { directory } }, { timeoutMs: 15000 });
    }

    eventUrl() {
        return this.url() + '/api/event';
    }
}

module.exports = OpencodeClient;
