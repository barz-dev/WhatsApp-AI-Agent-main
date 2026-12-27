const fs = require('fs');
const path = require('path');

const SETTINGS_FILE = path.join(__dirname, 'settings.json');

const DEFAULTS = {
    enabled: true,
    responseMode: 'all',
    opencodeModel: null,
    // Auto-rotate: kalau model limit di tengah turn, ganti ke model lain di sesi yang sama dan kirim ulang pesan user.
    modelAutoRotate: true,
    opencodeFallbackModels: [],
    modelRotationCooldownMinutes: 10,
    modelRotationMaxPerTurn: 3,
    opencodeTimeoutMs: 0,
    editDebounceMs: 1200,
    maxHistoryTurns: 10,
    typingIndicator: true,
    ignoredChats: [],
    alwaysRespondOwner: false
};

class ConfigManager {
    static getSettings() {
        try {
            if (fs.existsSync(SETTINGS_FILE)) {
                return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) };
            }
        } catch (_) {}
        return { ...DEFAULTS };
    }

    static saveSettings(settings) {
        fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8');
    }

    static setEnabled(val) {
        const s = this.getSettings();
        s.enabled = Boolean(val);
        this.saveSettings(s);
        return s.enabled;
    }

    static setResponseMode(mode) {
        const s = this.getSettings();
        s.responseMode = mode === 'own' ? 'own' : 'all';
        this.saveSettings(s);
        return s.responseMode;
    }
}

module.exports = ConfigManager;
