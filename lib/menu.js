

function categorySections(plugins, prefix) {
    const registry = plugins?.getCategories ? plugins : require("./plugins");
    const categories = registry.getCategories();
    const keys = Object.keys(categories).sort((a, b) => a.localeCompare(b));
    return [{
        title: "Pilihan Menu Plugins",
        rows: keys.map(category => ({
            title: `${category.charAt(0).toUpperCase()}${category.slice(1)} Menu`,
            description: category === 'llama' ? 'Panduan lengkap perintah Llama Quad-Engine' : `Lihat daftar fitur ${category}`,
            id: category === 'llama' ? `${prefix}llama help` : `${prefix}menu ${category}`
        }))
    }];
}

module.exports = { categorySections };
