// ===================================================
//  OpenCode Engine - Agent Mapping
//  Role bot (OWNER/DELEGATE/USER) -> agent OpenCode
// ===================================================
const { AGENTS } = require('./constants');

class OpencodeAgents {
    static agentForRole(role) {
        const r = String(role || 'USER').toUpperCase();
        if (r === 'OWNER') return AGENTS.OWNER;
        if (r === 'DELEGATE') return AGENTS.DELEGATE;
        return AGENTS.USER;
    }

    static roleForAgent(agent) {
        const a = String(agent || '').toLowerCase();
        if (a === AGENTS.OWNER) return 'OWNER';
        if (a === AGENTS.DELEGATE) return 'DELEGATE';
        if (a === AGENTS.USER) return 'USER';
        return 'CUSTOM';
    }

    static label(agent) {
        const role = this.roleForAgent(agent);
        if (role === 'OWNER') return 'Verified Owner';
        if (role === 'DELEGATE') return 'Group Delegate (Tangan Kanan)';
        if (role === 'USER') return 'Regular User';
        return agent || 'Custom Agent';
    }

    static all() {
        return [AGENTS.OWNER, AGENTS.DELEGATE, AGENTS.USER];
    }
}

module.exports = OpencodeAgents;
