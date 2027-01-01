// ===================================================
//  OpenCode Engine - SSE Event Router
//  Satu koneksi global; dispatch ke listener per sessionID.
// ===================================================
const { SSE_RECONNECT_MS } = require('./constants');
const ROUTER_VERSION = 2;

class EventRouter {
    constructor(client) {
        this.version = ROUTER_VERSION;
        this.client = client;
        this.listeners = new Set();
        this.running = false;
        this.stopped = false;
        this.abort = null;
        this.reconnectTimer = null;
        this.connected = false;
        this.lastEventAt = 0;
        this.lastError = null;
    }

    subscribe(fn) {
        this.listeners.add(fn);
        this.start();
        return () => {
            this.listeners.delete(fn);
            if (this.listeners.size === 0) this.stop();
        };
    }

    start() {
        if (this.running || this.stopped) return;
        this.running = true;
        this._loop();
    }

    async _loop() {
        while (!this.stopped) {
            try {
                await this._connectOnce();
            } catch (err) {
                this.lastError = err?.message || String(err);
                try { this.client.refreshUrl(); } catch (_) {}
            }
            this.connected = false;
            if (this.stopped) break;
            await new Promise(r => {
                this.reconnectTimer = setTimeout(r, SSE_RECONNECT_MS);
            });
            this.reconnectTimer = null;
        }
        this.running = false;
    }

    async _connectOnce() {
        this.abort = new AbortController();
        const headers = { ...this.client.authHeaders(), accept: 'text/event-stream' };
        const res = await fetch(this.client.eventUrl(), {
            method: 'GET',
            headers,
            signal: this.abort.signal
        });
        if (!res.ok || !res.body) {
            const err = new Error(`SSE OpenCode gagal (${res.status})`);
            err.status = res.status;
            throw err;
        }
        this.connected = true;
        this.lastError = null;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!this.stopped) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let idx;
            while ((idx = buffer.indexOf('\n\n')) !== -1) {
                const frame = buffer.slice(0, idx);
                buffer = buffer.slice(idx + 2);
                this._handleFrame(frame);
            }
        }
        try { reader.releaseLock(); } catch (_) {}
    }

    _handleFrame(frame) {
        const dataLines = [];
        for (const rawLine of frame.split(/\r?\n/)) {
            const line = rawLine.trimEnd();
            if (!line || line.startsWith(':')) continue;
            if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trimStart());
            }
        }
        if (dataLines.length === 0) return;
        const raw = dataLines.join('\n');
        if (raw === '[DONE]') return;
        let event;
        try {
            event = JSON.parse(raw);
        } catch (_) {
            return;
        }
        this.lastEventAt = Date.now();
        for (const fn of Array.from(this.listeners)) {
            try { fn(event); } catch (_) {}
        }
    }

    stop() {
        this.stopped = true;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.abort) {
            try { this.abort.abort(); } catch (_) {}
            this.abort = null;
        }
        this.connected = false;
        this.running = false;
    }

    async waitForConnected(timeoutMs = 3000) {
        const startedAt = Date.now();
        while (!this.connected && Date.now() - startedAt < timeoutMs) {
            await new Promise(r => setTimeout(r, 100));
        }
        return this.connected;
    }

    status() {
        return {
            connected: this.connected,
            lastEventAt: this.lastEventAt,
            lastError: this.lastError,
            subscribers: this.listeners.size
        };
    }
}

function getEventRouter(client) {
    const existing = global.__opencodeEventRouter;
    if (!existing || existing.version !== ROUTER_VERSION) {
        try { existing?.stop?.(); } catch (_) {}
        global.__opencodeEventRouter = new EventRouter(client);
        // Paksa engine baru memasang dispatcher pada router baru.
        global.__opencodeDispatchHooked = false;
    }
    return global.__opencodeEventRouter;
}

module.exports = {
    EventRouter,
    getEventRouter
};
