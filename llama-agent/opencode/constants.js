// ===================================================
//  OpenCode Engine - Constants
// ===================================================
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const HOME = process.env.HOME || os.homedir() || '/root';

function findOpencodeBin() {
    const home = HOME;
    const candidates = [
        process.env.OPENCODE_BIN,
        path.join(home, '.opencode/bin/opencode'),
        path.join(home, '.local/bin/opencode'),
        '/usr/local/bin/opencode',
        '/usr/bin/opencode'
    ].filter(Boolean);
    for (const candidate of candidates) {
        try {
            if (fs.existsSync(candidate)) return candidate;
        } catch (_) {}
    }
    for (const dir of String(process.env.PATH || '').split(':')) {
        if (!dir) continue;
        const candidate = path.join(dir, 'opencode');
        try {
            if (fs.existsSync(candidate)) return candidate;
        } catch (_) {}
    }
    return 'opencode';
}

const OPENCODE_BIN = findOpencodeBin();

function findExecutable(candidates) {
    for (const candidate of candidates.filter(Boolean)) {
        try {
            if (fs.existsSync(candidate)) return candidate;
        } catch (_) {}
    }
    return null;
}

const PYTHON_BIN = process.env.OPENCODE_PYTHON
    || findExecutable([
        path.join(HOME, 'venv-bot/bin/python'),
        '/usr/local/bin/python3',
        '/usr/bin/python3'
    ])
    || 'python3';

const NODE_BIN = process.env.OPENCODE_NODE || process.execPath || 'node';

const CHROME_BIN = process.env.CHROME_PATH
    || findExecutable([
        '/opt/google/chrome/chrome',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser'
    ])
    || '/opt/google/chrome/chrome';

const WORKDIR = process.env.LLAMA_OPENCODE_WORKDIR || path.join(HOME, '.llamalys-opencode');
const PROJECT_CONFIG_DIR = path.join(WORKDIR, '.opencode');
const PROJECT_CONFIG_FILE = path.join(PROJECT_CONFIG_DIR, 'opencode.jsonc');
const PROVIDERS_OVERLAY_FILE = path.join(PROJECT_CONFIG_DIR, 'providers.runtime.json');
const TEMPLATE_FILE = path.join(REPO_ROOT, 'setup-tutor/templates/opencode/opencode.jsonc');
const MCP_MANIFEST_FILE = path.join(REPO_ROOT, 'mcp/servers.json');

const SERVICE_CONFIG_FILE = process.env.OPENCODE_SERVICE_CONFIG || path.join(HOME, '.config/opencode/service.json');
const SERVICE_USERNAME = 'opencode';

const BINDINGS_FILE = path.join(REPO_ROOT, 'llama-agent/sessions/store/opencode_session_bindings.json');

const AGENTS = {
    OWNER: 'wa-owner',
    DELEGATE: 'wa-delegate',
    USER: 'wa-user'
};

const SOURCE_TAG = 'llamalys-wa';
const DEFAULT_TIMEOUT_MS = Number(process.env.LLAMA_OPENCODE_TIMEOUT_MS || 480000);
const SSE_RECONNECT_MS = 3000;
const MAX_PROMPT_CHARS = 60000;

module.exports = {
    REPO_ROOT,
    OPENCODE_BIN,
    PYTHON_BIN,
    NODE_BIN,
    CHROME_BIN,
    WORKDIR,
    PROJECT_CONFIG_DIR,
    PROJECT_CONFIG_FILE,
    PROVIDERS_OVERLAY_FILE,
    TEMPLATE_FILE,
    MCP_MANIFEST_FILE,
    SERVICE_CONFIG_FILE,
    SERVICE_USERNAME,
    BINDINGS_FILE,
    AGENTS,
    SOURCE_TAG,
    DEFAULT_TIMEOUT_MS,
    SSE_RECONNECT_MS,
    MAX_PROMPT_CHARS
};
