const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const SKILLS_DIR = path.join(REPO_ROOT, 'skills');
const SKILLS_INDEX_FILE = path.join(SKILLS_DIR, 'skills.md');

function parseFrontmatter(content) {
    const match = String(content || '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!match) return { name: '', description: '' };

    const lines = match[1].split(/\r?\n/);
    let name = '';
    let description = '';
    let collectingDesc = false;
    const descParts = [];

    for (const rawLine of lines) {
        if (/^[a-zA-Z0-9_-]+\s*:/.test(rawLine)) {
            if (collectingDesc) collectingDesc = false;
            const idx = rawLine.indexOf(':');
            const key = rawLine.slice(0, idx).trim();
            const val = rawLine.slice(idx + 1).trim();
            if (key === 'name') {
                name = val.replace(/^['"]|['"]$/g, '');
            } else if (key === 'description') {
                if (val === '>-' || val === '|' || val === '>') {
                    collectingDesc = true;
                } else {
                    description = val.replace(/^['"]|['"]$/g, '');
                }
            }
        } else if (collectingDesc) {
            const trimmed = rawLine.trim();
            if (trimmed) descParts.push(trimmed);
        }
    }

    if (descParts.length > 0 && !description) {
        description = descParts.join(' ');
    }
    return { name, description };
}

class SkillManager {
    static getSkillsDir() {
        return SKILLS_DIR;
    }

    static getSkillsIndexPath() {
        return SKILLS_INDEX_FILE;
    }

    static listSkills() {
        if (!fs.existsSync(SKILLS_DIR)) return [];
        const entries = fs.readdirSync(SKILLS_DIR, { withFileTypes: true });
        const skills = [];

        for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const slug = entry.name;
            const skillDir = path.join(SKILLS_DIR, slug);
            const skillMd = path.join(skillDir, 'SKILL.md');
            if (!fs.existsSync(skillMd)) continue;

            let meta = { name: slug, description: '' };
            try {
                const raw = fs.readFileSync(skillMd, 'utf8').slice(0, 4096);
                meta = parseFrontmatter(raw);
            } catch (_) {}

            skills.push({
                slug,
                name: meta.name || slug,
                description: meta.description || 'Tidak ada deskripsi.',
                relativePath: `skills/${slug}/SKILL.md`,
                absolutePath: skillMd
            });
        }

        return skills.sort((a, b) => a.slug.localeCompare(b.slug));
    }

    static getPromptCatalog() {
        const skills = this.listSkills();
        const header = `- Indeks Skills Independen: \`${SKILLS_INDEX_FILE}\` (berlaku untuk engine OpenCode). Jika ada tugas spesialisasi, baca \`skills/skills.md\` lalu baca \`SKILL.md\` skill terkait sebelum mengeksekusi.`;
        if (skills.length === 0) return header;
        const lines = skills.map(s => `  * \`${s.name}\` (\`${s.relativePath}\`): ${s.description.slice(0, 140)}`);
        return `${header}\n${lines.join('\n')}`;
    }
}

module.exports = SkillManager;
