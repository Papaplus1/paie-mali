const Database = require('better-sqlite3');
const fs = require('fs');

// Créer ou ouvrir la base de données
const db = new Database('paie_mali.db');

// Lire le fichier schema.sql
const schema = fs.readFileSync('schema.sql', 'utf8');

// Exécuter le schema
db.exec(schema);

console.log('✅ Base de données créée avec succès !');
console.log('📁 Fichier : paie_mali.db');

// Vérifier les tables
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
console.log('📋 Tables créées :', tables.map(t => t.name).join(', '));

db.close();