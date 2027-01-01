

function categorySections(plugins, prefix) {
    const registry = plugins?.getCategories ? plugins : require("./plugins");
    const categories = registry.getCategories();
    const keys = Object.keys(categories).sort((a, b) => a.localeCompare(b));
    return [{
        title: "Pilihan Menu Plugins",
        rows: keys.map(category => ({
            title: `${category.charAt(0).toUpperCase()}${category.slice(1)} Menu`,
            description: category === 'sena' ? 'Panduan lengkap perintah MiMo Agent Quad-Engine' : `Lihat daftar fitur ${category}`,
            id: category === 'sena' ? `${prefix}sena help` : `${prefix}menu ${category}`
        }))
    }];
}

module.exports = { categorySections };
