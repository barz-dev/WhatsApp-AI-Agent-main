// ===================================================
//  OpenCode Engine - Bootstrap
//  Generate project config dari template repo, validasi,
//  dan ambil model default dinamis dari service.
// ===================================================
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const {
    REPO_ROOT,
    WORKDIR,
    PROJECT_CONFIG_DIR,
    PROJECT_CONFIG_FILE,
    TEMPLATE_FILE,
    MCP_MANIFEST_FILE,
    OPENCODE_BIN,
    PYTHON_BIN,
    NODE_BIN,
    CHROME_BIN
} = require('./constants');
const OpencodeModels = require('./OpencodeModels');
const OpencodeProviders = require('./OpencodeProviders');

class OpencodeBootstrap {
    static ensureWorkspace() {
        fs.mkdirSync(PROJECT_CONFIG_DIR, { recursive: true });
        return WORKDIR;
    }

    static renderTemplate() {
        if (!fs.existsSync(TEMPLATE_FILE)) {
            throw new Error(`Template project config OpenCode tidak ditemukan: ${TEMPLATE_FILE}`);
        }
        const raw = fs.readFileSync(TEMPLATE_FILE, 'utf8');
        return raw
            .replaceAll('{{REPO}}', REPO_ROOT)
            .replaceAll('{{WORKDIR}}', WORKDIR)
            .replaceAll('{{PYTHON}}', PYTHON_BIN)
            .replaceAll('{{NODE}}', NODE_BIN)
            .replaceAll('{{CHROME}}', CHROME_BIN);
    }

    static resolvePlaceholders(value) {
        if (typeof value === 'string') {
            return value
                .replaceAll('{{REPO}}', REPO_ROOT)
                .replaceAll('{{WORKDIR}}', WORKDIR)
                .replaceAll('{{PYTHON}}', PYTHON_BIN)
                .replaceAll('{{NODE}}', NODE_BIN)
                .replaceAll('{{CHROME}}', CHROME_BIN);
        }
        if (Array.isArray(value)) return value.map(item => this.resolvePlaceholders(item));
        if (value && typeof value === 'object') {
            const out = {};
            for (const [key, val] of Object.entries(value)) out[key] = this.resolvePlaceholders(val);
            return out;
        }
        return value;
    }

    static discoverSkills() {
        const skillsDir = path.join(REPO_ROOT, 'skills');
        try {
            if (!fs.existsSync(skillsDir)) return [];
            return fs.readdirSync(skillsDir, { withFileTypes: true })
                .filter(entry => entry.isDirectory())
                .filter(entry => fs.existsSync(path.join(skillsDir, entry.name, 'SKILL.md')))
                .map(entry => path.join(skillsDir, entry.name))
                .sort();
        } catch (_) {
            return [];
        }
    }

    static discoverMcpServers() {
        try {
            if (!fs.existsSync(MCP_MANIFEST_FILE)) return {};
            const raw = JSON.parse(fs.readFileSync(MCP_MANIFEST_FILE, 'utf8'));
            const servers = raw && (raw.servers || raw);
            if (!servers || typeof servers !== 'object') return {};
            return this.resolvePlaceholders(servers);
        } catch (err) {
            console.warn('[OPENCODE BOOTSTRAP] Gagal membaca manifest MCP:', err.message);
            return {};
        }
    }

    static ensureProjectConfig() {
        this.ensureWorkspace();
        OpencodeProviders.cleanupLegacyRootConfig();
        const rendered = this.renderTemplate();
        let parsed;
        try {
            parsed = JSON.parse(rendered);
        } catch (err) {
            throw new Error(`Template OpenCode tidak valid JSON: ${err.message}`);
        }
        const skills = this.discoverSkills();
        if (skills.length) parsed.skills = skills;

        const discoveredMcp = this.discoverMcpServers();
        parsed.mcp = parsed.mcp || {};
        parsed.mcp.servers = { ...(parsed.mcp.servers || {}), ...discoveredMcp };

        const overlayProviders = OpencodeProviders.readProviders();
        if (overlayProviders && Object.keys(overlayProviders).length) {
            parsed.providers = { ...(parsed.providers || {}), ...overlayProviders };
        }
        const content = JSON.stringify(parsed, null, 2) + '\n';
        let current = null;
        try {
            if (fs.existsSync(PROJECT_CONFIG_FILE)) {
                current = fs.readFileSync(PROJECT_CONFIG_FILE, 'utf8');
            }
        } catch (_) {}
        if (current === content) {
            return { changed: false, path: PROJECT_CONFIG_FILE };
        }
        fs.writeFileSync(PROJECT_CONFIG_FILE, content, 'utf8');
        return { changed: true, path: PROJECT_CONFIG_FILE };
    }

    static async reloadIfChanged(client, changed) {
        if (!changed) return false;
        try {
            await client.reloadLocation(WORKDIR);
            return true;
        } catch (err) {
            console.warn('[OPENCODE BOOTSTRAP] Reload location gagal:', err.message);
            return false;
        }
    }

    static async ensureDefaultModel(client, settings, saveSettings) {
        const existing = OpencodeModels.normalize(settings?.opencodeModel);
        if (existing) return existing;

        let def = null;
        let models = [];
        for (let i = 0; i < 10 && !def; i++) {
            try { def = await client.defaultModel(WORKDIR); } catch (_) {}
            if (!def) await new Promise(r => setTimeout(r, 500));
        }
        for (let i = 0; i < 5; i++) {
            try {
                models = await client.listModels(WORKDIR);
                if (Array.isArray(models) && models.length) break;
            } catch (_) {}
            await new Promise(r => setTimeout(r, 500));
        }

        const ref = OpencodeModels.pickDefault(def, models);
        if (ref && typeof saveSettings === 'function') {
            const next = { ...settings, opencodeModel: ref };
            try { saveSettings(next); } catch (_) {}
        }
        return ref;
    }

    static cli(args, cwd = WORKDIR) {
        return execFileSync(OPENCODE_BIN, args, {
            cwd,
            encoding: 'utf8',
            timeout: 20000,
            env: { ...process.env }
        });
    }

    static configSummary() {
        try {
            const raw = this.cli(['debug', 'config']);
            const parsed = JSON.parse(raw);
            const docs = Array.isArray(parsed) ? parsed : [parsed];
            const local = docs.find(d => String(d.path || '').includes('.llamalys-opencode'))
                || docs[docs.length - 1]
                || {};
            const info = local.info || {};
            return {
                ok: true,
                path: local.path || null,
                skills: info.skills || [],
                instructions: info.instructions || [],
                mcpServers: Object.keys(info.mcp?.servers || info.mcp || {}),
                agents: Object.keys(info.agents || {})
            };
        } catch (err) {
            return { ok: false, error: err.message };
        }
    }

    static mcpSummary() {
        const sleepSync = (ms) => {
            try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (_) {}
        };
        let last = { ok: false, error: 'Tidak ada output' };
        for (let i = 0; i < 3; i++) {
            try {
                const out = this.cli(['mcp', 'list']).trim();
                last = { ok: true, output: out };
                if (out && !/No MCP servers configured/i.test(out)) return last;
            } catch (err) {
                last = { ok: false, error: err.message };
            }
            if (i < 2) sleepSync(600);
        }
        return last;
    }

    static agentSummary() {
        try {
            const raw = this.cli(['debug', 'agents']);
            const parsed = JSON.parse(raw);
            return {
                ok: true,
                agents: (Array.isArray(parsed) ? parsed : []).map(a => a.id)
            };
        } catch (err) {
            return { ok: false, error: err.message };
        }
    }

    static preflight() {
        const result = {
            binary: false,
            pythonMcp: false,
            chrome: false,
            config: fs.existsSync(PROJECT_CONFIG_FILE),
            binaryPath: OPENCODE_BIN,
            pythonPath: PYTHON_BIN,
            chromePath: CHROME_BIN
        };
        try {
            execFileSync(OPENCODE_BIN, ['--version'], { encoding: 'utf8', timeout: 8000 });
            result.binary = true;
        } catch (_) {}
        try {
            execFileSync(PYTHON_BIN, ['-c', 'import mcp'], { encoding: 'utf8', timeout: 8000 });
            result.pythonMcp = true;
        } catch (_) {}
        try { result.chrome = fs.existsSync(CHROME_BIN); } catch (_) {}
        return result;
    }

    static exists() {
        return fs.existsSync(PROJECT_CONFIG_FILE);
    }

    static paths() {
        return {
            repo: REPO_ROOT,
            workdir: WORKDIR,
            configDir: PROJECT_CONFIG_DIR,
            configFile: PROJECT_CONFIG_FILE,
            template: TEMPLATE_FILE
        };
    }
}

module.exports = OpencodeBootstrap;
