// ============================================
// SCRIPT DE SAUVEGARDE AUTOMATIQUE
// Copie /data/paie_mali.db dans /data/backups/ avec la date
// ============================================

const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || 'paie_mali.db';
const backupDir = path.join(path.dirname(DB_PATH), 'backups');

if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
}

const now = new Date();
const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;
const backupFile = path.join(backupDir, `paie_mali_${stamp}.db`);

try {
    fs.copyFileSync(DB_PATH, backupFile);
    console.log(`✅ Sauvegarde créée : ${backupFile}`);

    // Garder seulement les 14 dernières sauvegardes (7 jours x 2 par jour)
    const files = fs.readdirSync(backupDir)
        .filter(f => f.startsWith('paie_mali_') && f.endsWith('.db'))
        .sort();

    while (files.length > 14) {
        const old = files.shift();
        fs.unlinkSync(path.join(backupDir, old));
        console.log(`🗑️ Ancienne sauvegarde supprimée : ${old}`);
    }
} catch (err) {
    console.error('❌ Erreur lors de la sauvegarde :', err);
    process.exit(1);
}