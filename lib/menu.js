

function categorySections(plugins, prefix) {
    const registry = plugins?.getCategories ? plugins : require("./plugins");
    const categories = registry.getCategories();
    const keys = Object.keys(categories).sort((a, b) => a.localeCompare(b));
    return [{
        title: "Pilihan Menu Plugins",
        rows: keys.map(category => ({
            title: `${category.charAt(0).toUpperCase()}${category.slice(1)} Menu`,
            description: category === 'mimo' ? 'Panduan lengkap perintah MiMo Agent Quad-Engine' : `Lihat daftar fitur ${category}`,
            id: category === 'mimo' ? `${prefix}mimo help` : `${prefix}menu ${category}`
        }))
    }];
}

module.exports = { categorySections };
