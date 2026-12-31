// ============================================
// SERVER.JS — PAIE MALI
// ============================================

const express = require('express');
const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcrypt');
const session = require('express-session');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const jwt = require('jsonwebtoken');
const JWT_SECRET = process.env.JWT_SECRET || 'paie-mali-jwt-secret-2026';
const PDF_SECRET = process.env.PDF_SECRET || 'paie-mali-pdf-secret-2026';

const helmet = require('helmet');

const fs = require('fs');

const { calculerPaieComplete } = require('./calculs');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
// Sécurité : Helmet + HSTS
app.use(helmet({
    contentSecurityPolicy: false, // Désactivé pour Tailwind CDN
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
    }
}));

// Forcer HTTPS en production
if (process.env.NODE_ENV === 'production') {
    app.use((req, res, next) => {
        if (req.headers['x-forwarded-proto'] !== 'https') {
            return res.redirect(301, `https://${req.headers.host}${req.url}`);
        }
        next();
    });
}

const nodemailer = require('nodemailer');

// Configuration du transporteur email (exemple avec Gmail)
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER, // ex: krasotashop24@gmail.com
        pass: process.env.EMAIL_PASS  // mot de passe d'application Gmail (pas le mot de passe du compte)
    }
});
// ============================================
// BASE DE DONNÉES
// ============================================

const DB_PATH = process.env.DB_PATH || 'paie_mali.db';
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

// Initialisation automatique si la base est vide
const tableExist = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='entreprises'").get();
if (!tableExist && fs.existsSync('schema.sql')) {
    const schema = fs.readFileSync('schema.sql', 'utf8');
    db.exec(schema);
    console.log('✅ Base de données initialisée automatiquement');
}
// S'assurer que la limite du plan Gratuit est à 3 employés (après création des tables)
db.prepare("UPDATE plans SET max_employes = 3 WHERE nom = 'Gratuit'").run();

// ============================================
// MIDDLEWARES GÉNÉRAUX
// ============================================

app.use(express.json({ limit: '10mb' }));
app.use(express.static('public'));

// Dossier des sessions : /data sur Render, dossier courant en local
const SESSION_DIR = process.env.SESSION_DIR || (fs.existsSync('/data') ? '/data' : '.');
const SQLiteStore = require('better-sqlite3-session-store')(session);

app.use(session({
    store: new SQLiteStore({
        client: db,
        expired: {
            clear: true,
            intervalMs: 900000 // 15 minutes
        }
    }),
    secret: process.env.SESSION_SECRET || 'paie-mali-secret-2026',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

// Compter les jours d'absence d'un employé sur un mois donné
function compterJoursAbsence(employeId, mois, annee) {
    // Analyse manuelle du mois pour éviter les erreurs de format
    const moisMap = {
        'Janvier': 1, 'Février': 2, 'Mars': 3, 'Avril': 4, 'Mai': 5, 'Juin': 6,
        'Juillet': 7, 'Août': 8, 'Septembre': 9, 'Octobre': 10, 'Novembre': 11, 'Décembre': 12
    };
    const moisNum = moisMap[mois] || parseInt(mois, 10);
    if (!moisNum || !annee) return 0;

    const debutMois = `${annee}-${String(moisNum).padStart(2, '0')}-01`;
    const dernierJour = new Date(annee, moisNum, 0).getDate();
    const finMois = `${annee}-${String(moisNum).padStart(2, '0')}-${dernierJour}`;

    const conges = db.prepare(`
        SELECT date_debut, date_fin FROM conges
        WHERE employe_id = ? AND statut = 'valide'
        AND date_debut <= ? AND date_fin >= ?
    `).all(employeId, finMois, debutMois);

    let jours = 0;
    for (const c of conges) {
        // Analyse manuelle des dates au format YYYY-MM-DD
        const [d1, m1, y1] = c.date_debut.split('-').map(Number);
        const [d2, m2, y2] = c.date_fin.split('-').map(Number);
        const debut = new Date(y1, m1 - 1, d1);
        const fin = new Date(y2, m2 - 1, d2);

        if (isNaN(debut.getTime()) || isNaN(fin.getTime())) continue;

        const debutEffectif = debut > new Date(debutMois) ? debut : new Date(debutMois);
        const finEffective = fin < new Date(finMois) ? fin : new Date(finMois);
        
        if (debutEffectif <= finEffective) {
            jours += Math.floor((finEffective - debutEffectif) / (1000 * 60 * 60 * 24)) + 1;
        }
    }
    return jours;
}

// ============================================
// 1. ROUTES PUBLIQUES
// ============================================

app.get('/', (req, res) => {
    if (req.session.entrepriseId) {
        return res.redirect('/app.html');
    }
    res.sendFile(path.join(__dirname, 'public', 'landing.html'));
});

app.get('/api/test', (req, res) => {
    res.json({
        message: 'Le serveur de paie Mali fonctionne !',
        date: new Date().toISOString(),
        version: '1.0.0'
    });
});

// ============================================
// 2. ROUTES D'AUTHENTIFICATION (PUBLIQUES)
// ============================================

// Inscription
app.post('/api/auth/inscription', async (req, res) => {
    try {
        const { nom, email, mot_de_passe, nif } = req.body;

        const nomRegex = /^[A-Za-zÀ-ÿ0-9\s.\-'&]{2,100}$/;
        const emailRegex = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;

        if (!nom || !nomRegex.test(nom)) {
            return res.status(400).json({ error: 'Nom d\'entreprise invalide' });
        }
        if (!email || !emailRegex.test(email)) {
            return res.status(400).json({ error: 'Adresse email invalide' });
        }
        if (!nif || !/^[A-Za-z0-9]{13}$/.test(nif)) {
            return res.status(400).json({ error: 'Le NIF doit contenir exactement 13 caractères alphanumériques' });
        }
        if (!mot_de_passe || mot_de_passe.length < 6) {
            return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères' });
        }

        // Vérifier email
        const existeEmail = db.prepare('SELECT id FROM entreprises WHERE email = ?').get(email);
        if (existeEmail) {
            return res.status(409).json({ error: 'Cet email est déjà utilisé' });
        }

        // Vérifier NIF (empêche de créer plusieurs comptes avec le même NIF)
        const existeNif = db.prepare('SELECT id FROM entreprises WHERE nif = ?').get(nif);
        if (existeNif) {
            return res.status(409).json({ error: 'Ce NIF est déjà associé à un compte existant' });
        }

        const hash = await bcrypt.hash(mot_de_passe, 10);

        const result = db.prepare(`
            INSERT INTO entreprises (nom, email, mot_de_passe, nif, plan_id)
            VALUES (?, ?, ?, ?, 1)
        `).run(nom, email, hash, nif);

        req.session.entrepriseId = result.lastInsertRowid;

        res.status(201).json({
            id: result.lastInsertRowid,
            nom,
            message: 'Compte créé avec succès'
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Connexion
app.post('/api/auth/connexion', async (req, res) => {
    try {
        const { email, mot_de_passe } = req.body;
        if (!email || !mot_de_passe) {
            return res.status(400).json({ error: 'Email et mot de passe obligatoires' });
        }

        const emailNorm = email.trim().toLowerCase();

        // 1. Chercher dans entreprises
        const user = db.prepare('SELECT * FROM entreprises WHERE LOWER(email) = ?').get(emailNorm);
        if (user) {
            const ok = await bcrypt.compare(mot_de_passe, user.mot_de_passe);
            if (!ok) return res.status(401).json({ error: 'Email ou mot de passe incorrect' });

            req.session.entrepriseId = user.id;

            const token = jwt.sign(
                { entrepriseId: user.id, userId: null },
                JWT_SECRET,
                { expiresIn: '30d' }
            );

            return res.json({
                id: user.id,
                nom: user.nom,
                token: token,
                message: 'Connexion réussie'
            });
        }

        // 2. Chercher dans utilisateurs (comptables)
        const utilisateur = db.prepare('SELECT * FROM utilisateurs WHERE LOWER(email) = ?').get(emailNorm);
        if (!utilisateur) return res.status(401).json({ error: 'Email ou mot de passe incorrect' });

        const ok = await bcrypt.compare(mot_de_passe, utilisateur.mot_de_passe);
        if (!ok) return res.status(401).json({ error: 'Email ou mot de passe incorrect' });

        req.session.entrepriseId = utilisateur.entreprise_id;
        req.session.userId = utilisateur.id;
        req.session.role = utilisateur.role;

        const token = jwt.sign(
            { entrepriseId: utilisateur.entreprise_id, userId: utilisateur.id },
            JWT_SECRET,
            { expiresIn: '30d' }
        );

        return res.json({
            id: utilisateur.entreprise_id,
            nom: 'Comptable',
            token: token,
            message: 'Connexion réussie'
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Demander un code
app.post('/api/auth/mot-de-passe-oublie', async (req, res) => {
    const { email } = req.body;
    const user = db.prepare('SELECT id FROM entreprises WHERE email = ?').get(email)
        || db.prepare('SELECT id FROM utilisateurs WHERE email = ?').get(email);
    if (!user) return res.status(404).json({ error: 'Email introuvable' });

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expire = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    db.prepare('DELETE FROM reinitialisations WHERE email = ?').run(email);
    db.prepare('INSERT INTO reinitialisations (email, code, expire_at) VALUES (?, ?, ?)').run(email, code, expire);

        // Envoyer l'email
    try {
        await transporter.sendMail({
            from: `"Paie Mali" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: 'Réinitialisation de votre mot de passe — Paie Mali',
            text: `Bonjour,\n\nVoici votre code de réinitialisation : ${code}\n\nCe code expire dans 15 minutes.\n\nL'équipe Paie Mali`
        });
        res.json({ message: 'Code envoyé par email' });
    } catch (err) {
        console.error('Erreur envoi email:', err);
        res.status(500).json({ error: 'Impossible d\'envoyer l\'email' });
    }
});

// Réinitialiser
app.post('/api/auth/reinitialiser', async (req, res) => {
    const { email, code, nouveau_mdp } = req.body;
    const row = db.prepare('SELECT * FROM reinitialisations WHERE email = ? AND code = ?').get(email, code);
    if (!row) return res.status(400).json({ error: 'Code invalide' });
    if (new Date(row.expire_at) < new Date()) return res.status(400).json({ error: 'Code expiré' });

    const hash = await bcrypt.hash(nouveau_mdp, 10);

    const e = db.prepare('SELECT id FROM entreprises WHERE email = ?').get(email);
    if (e) {
        db.prepare('UPDATE entreprises SET mot_de_passe = ? WHERE id = ?').run(hash, e.id);
    } else {
        db.prepare('UPDATE utilisateurs SET mot_de_passe = ? WHERE email = ?').run(hash, email);
    }

    db.prepare('DELETE FROM reinitialisations WHERE email = ?').run(email);
    res.json({ message: 'Mot de passe réinitialisé' });
});

// Déconnexion
app.post('/api/auth/deconnexion', (req, res) => {
    req.session.destroy();
    res.json({ message: 'Déconnecté' });
});

// Vérifier la session en cours
app.get('/api/auth/moi', (req, res) => {
    if (!req.session.entrepriseId) {
        return res.status(401).json({ error: 'Non connecté' });
    }
    const entreprise = db.prepare('SELECT id, nom, email, plan_id FROM entreprises WHERE id = ?').get(req.session.entrepriseId);
    if (!entreprise) return res.status(401).json({ error: 'Session invalide' });
    res.json(entreprise);
});

// ============================================
// 3. MIDDLEWARE D'AUTHENTIFICATION
// ============================================

function requireAuth(req, res, next) {
    // 1. Session web (cookie)
    if (req.session.entrepriseId) {
        return next();
    }

    // 2. Token JWT (application mobile)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        try {
            const token = authHeader.slice(7);
            const decoded = jwt.verify(token, JWT_SECRET);
            req.session.entrepriseId = decoded.entrepriseId;
            req.session.userId = decoded.userId;
            return next();
        } catch (e) {
            // Token invalide
        }
    }

    return res.status(401).json({ error: 'Authentification requise' });
}

app.post('/api/utilisateurs', requireAuth, async (req, res) => {
    try {
        const { nom, email, mot_de_passe } = req.body;
        if (!email || !mot_de_passe) {
            return res.status(400).json({ error: 'Email et mot de passe obligatoires' });
        }

        const existe = db.prepare('SELECT id FROM utilisateurs WHERE email = ?').get(email);
        if (existe) return res.status(409).json({ error: 'Cet email est déjà utilisé' });

        const hash = await bcrypt.hash(mot_de_passe, 10);
        const result = db.prepare(`
            INSERT INTO utilisateurs (entreprise_id, email, mot_de_passe, nom, role)
            VALUES (?, ?, ?, ?, 'comptable')
        `).run(req.session.entrepriseId, email, hash, nom || 'Comptable');

        res.status(201).json({ id: result.lastInsertRowid, message: 'Comptable ajouté' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================
// 4. ROUTES PROTÉGÉES (MÉTIER)
// ============================================

// Lister l'entreprise connectée
app.get('/api/entreprises', requireAuth, (req, res) => {
    try {
        const row = db.prepare('SELECT id, nom, nif, adresse, email, telephone, plan_id FROM entreprises WHERE id = ?').get(req.session.entrepriseId);
        res.json(row ? [row] : []);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Ajouter un employé
app.post('/api/employes', requireAuth, (req, res) => {
    try {
        const { nom, prenom, salaire_base, situation_familiale, nombre_enfants, numero_orange_money, numero_wave, numero_whatsapp } = req.body;
        const entreprise_id = req.session.entrepriseId;

        if (!nom || !prenom || !salaire_base) {
            return res.status(400).json({ error: 'Champs obligatoires manquants' });
        }

        const entreprise = db.prepare('SELECT plan_id FROM entreprises WHERE id = ?').get(entreprise_id);
        if (!entreprise) return res.status(404).json({ error: 'Entreprise introuvable' });

        const plan = db.prepare('SELECT max_employes FROM plans WHERE id = ?').get(entreprise.plan_id);
        const count = db.prepare('SELECT COUNT(*) as total FROM employes WHERE entreprise_id = ?').get(entreprise_id).total;
        if (count >= plan.max_employes) {
            return res.status(403).json({ error: `Limite de ${plan.max_employes} employés atteinte. Passez à un plan supérieur.` });
        }

        const stmt = db.prepare(`
            INSERT INTO employes (entreprise_id, nom, prenom, salaire_base, situation_familiale, nombre_enfants, numero_orange_money, numero_wave, numero_whatsapp)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const result = stmt.run(
            entreprise_id, nom, prenom, salaire_base,
            situation_familiale || 'célibataire',
            nombre_enfants || 0,
            numero_orange_money, numero_wave, numero_whatsapp
        );

        res.status(201).json({ id: result.lastInsertRowid, message: 'Employé ajouté' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Supprimer (masquer) un employé — soft delete
app.delete('/api/employes/:id', requireAuth, (req, res) => {
    try {
        const emp = db.prepare(
            'SELECT id FROM employes WHERE id = ? AND entreprise_id = ?'
        ).get(req.params.id, req.session.entrepriseId);
        if (!emp) return res.status(404).json({ error: 'Employé introuvable' });

        // Soft delete : on marque actif = 0, on ne supprime pas la ligne
        db.prepare('UPDATE employes SET actif = 0 WHERE id = ?').run(req.params.id);
        res.json({ message: 'Employé retiré de la liste (la place reste occupée)' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/employes/:id/restaurer', requireAuth, (req, res) => {
    try {
        const emp = db.prepare(
            'SELECT id FROM employes WHERE id = ? AND entreprise_id = ?'
        ).get(req.params.id, req.session.entrepriseId);
        if (!emp) return res.status(404).json({ error: 'Employé introuvable' });

        db.prepare('UPDATE employes SET actif = 1 WHERE id = ?').run(req.params.id);
        res.json({ message: 'Employé restauré' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Lister les employés de l'entreprise connectée
app.get('/api/employes/:entrepriseId', requireAuth, (req, res) => {
    try {
        const rows = db.prepare('SELECT * FROM employes WHERE entreprise_id = ? AND actif = 1').all(req.session.entrepriseId);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Lancer le calcul de paie
app.post('/api/paies/calculer', requireAuth, (req, res) => {
    try {
        const { mois, annee } = req.body;
        const entreprise_id = req.session.entrepriseId;

        if (!mois || !annee) {
            return res.status(400).json({ error: 'mois et annee obligatoires' });
        }

        const deja = db.prepare(`
            SELECT id FROM paies WHERE entreprise_id = ? AND mois = ? AND annee = ?
        `).get(entreprise_id, mois, annee);

        if (deja) {
            return res.status(409).json({
                error: `Une paie existe déjà pour ${mois} ${annee}. Utilisez-la au lieu d'en créer une nouvelle.`,
                paie_id: deja.id
            });
        }

        const employes = db.prepare(
            'SELECT * FROM employes WHERE entreprise_id = ? AND actif = 1'
        ).all(entreprise_id);

        if (employes.length === 0) {
            return res.status(400).json({
                error: 'Aucun employé actif. Ajoutez des employés avant de lancer la paie.'
            });
        }

        const paieResult = db.prepare(`
            INSERT INTO paies (entreprise_id, mois, annee, statut)
            VALUES (?, ?, ?, 'brouillon')
        `).run(entreprise_id, mois, annee);
        const paieId = paieResult.lastInsertRowid;

        const details = [];
        for (const emp of employes) {
            const joursAbsence = compterJoursAbsence(emp.id, mois, annee);
            const joursTravailles = Math.max(0, 30 - joursAbsence);
            const salaireAjuste = (emp.salaire_base / 30) * joursTravailles;

            const calc = calculerPaieComplete(salaireAjuste, emp.situation_familiale, emp.nombre_enfants);

            const insertResult = db.prepare(`
                INSERT INTO details_paie (
                    paie_id, employe_id, salaire_brut,
                    inps_salarie, amo_salarie, its, salaire_net,
                    inps_patronal, amo_patronal, cfe, tfp, tej, tl,
                    total_charges_patronales, cout_employeur
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
                paieId, emp.id, calc.salaireBrut,
                calc.inpsSalarie, calc.amoSalarie, calc.its, calc.salaireNet,
                calc.inpsPatronal, calc.amoPatronal, calc.cfe, calc.tfp, calc.tej, calc.tl,
                calc.totalChargesPatronales, calc.coutEmployeur
            );

            details.push({
                id: insertResult.lastInsertRowid,
                employe: `${emp.prenom} ${emp.nom}`,
                ...calc,
                paiement_confirme: 0,
                mode_paiement: 'non_paye'
            });
        }

        res.status(201).json({ paie_id: paieId, mois, annee, details });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Récupérer une paie avec ses détails
app.get('/api/paies/:paieId', requireAuth, (req, res) => {
    try {
        const paie = db.prepare('SELECT * FROM paies WHERE id = ? AND entreprise_id = ?').get(req.params.paieId, req.session.entrepriseId);
        if (!paie) return res.status(404).json({ error: 'Paie introuvable' });

        const details = db.prepare(`
            SELECT d.*, e.nom, e.prenom, e.numero_whatsapp
            FROM details_paie d
            JOIN employes e ON d.employe_id = e.id
            WHERE d.paie_id = ?
        `).all(req.params.paieId);

        const formattedDetails = details.map(d => ({
            id: d.id,
            employe: `${d.prenom} ${d.nom}`,
            numeroWhatsApp: d.numero_whatsapp,
            salaireBrut: d.salaire_brut,
            inpsSalarie: d.inps_salarie,
            amoSalarie: d.amo_salarie,
            its: d.its,
            salaireNet: d.salaire_net,
            inpsPatronal: d.inps_patronal,
            amoPatronal: d.amo_patronal,
            cfe: d.cfe,
            tfp: d.tfp,
            tej: d.tej,
            tl: d.tl,
            totalChargesPatronales: d.total_charges_patronales,
            coutEmployeur: d.cout_employeur,
            paiement_confirme: d.paiement_confirme,
            mode_paiement: d.mode_paiement
        }));

        res.json({ paie, details: formattedDetails });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Lister les paies de l'entreprise connectée
app.get('/api/paies/entreprise/:entrepriseId', requireAuth, (req, res) => {
    try {
        const rows = db.prepare('SELECT * FROM paies WHERE entreprise_id = ? ORDER BY annee DESC, id DESC').all(req.session.entrepriseId);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Marquer un détail de paie comme payé
app.patch('/api/details-paie/:id/payer', requireAuth, (req, res) => {
    try {
        const { mode_paiement } = req.body;
        if (!mode_paiement) return res.status(400).json({ error: 'mode_paiement obligatoire' });

        const detail = db.prepare(`
            SELECT d.id, d.paie_id FROM details_paie d
            JOIN paies p ON d.paie_id = p.id
            WHERE d.id = ? AND p.entreprise_id = ?
        `).get(req.params.id, req.session.entrepriseId);

        if (!detail) return res.status(404).json({ error: 'Détail de paie introuvable' });

        db.prepare(`
            UPDATE details_paie 
            SET paiement_confirme = 1, mode_paiement = ?, date_paiement = CURRENT_TIMESTAMP
            WHERE id = ?
        `).run(mode_paiement, req.params.id);

        // ✅ Nouveau : passer la paie à "payée" si tous les détails sont payés
        const restants = db.prepare(
            'SELECT COUNT(*) as total FROM details_paie WHERE paie_id = ? AND paiement_confirme = 0'
        ).get(detail.paie_id).total;

        if (restants === 0) {
            db.prepare("UPDATE paies SET statut = 'payée' WHERE id = ?").run(detail.paie_id);
        }

        res.json({ message: 'Paiement confirmé', mode: mode_paiement });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Récupérer un détail de paie complet
app.get('/api/details-paie/:id', requireAuth, (req, res) => {
    try {
        const detail = db.prepare(`
            SELECT d.*, e.nom, e.prenom, p.mois, p.annee
            FROM details_paie d
            JOIN employes e ON d.employe_id = e.id
            JOIN paies p ON d.paie_id = p.id
            WHERE d.id = ? AND p.entreprise_id = ?
        `).get(req.params.id, req.session.entrepriseId);

        if (!detail) return res.status(404).json({ error: 'Détail introuvable' });

        res.json({
            id: detail.id,
            employe: `${detail.prenom} ${detail.nom}`,
            mois: detail.mois,
            annee: detail.annee,
            salaire_brut: detail.salaire_brut,
            inps_salarie: detail.inps_salarie,
            amo_salarie: detail.amo_salarie,
            its: detail.its,
            salaire_net: detail.salaire_net,
            inps_patronal: detail.inps_patronal,
            amo_patronal: detail.amo_patronal,
            cfe: detail.cfe,
            tfp: detail.tfp,
            tej: detail.tej,
            tl: detail.tl,
            total_charges_patronales: detail.total_charges_patronales,
            cout_employeur: detail.cout_employeur
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Générer un token éphémère (5 min) pour ouvrir un bulletin PDF depuis le mobile
app.get('/api/bulletin/:id/token', requireAuth, (req, res) => {
    try {
        const detail = db.prepare(`
            SELECT d.id FROM details_paie d
            JOIN paies p ON d.paie_id = p.id
            WHERE d.id = ? AND p.entreprise_id = ?
        `).get(req.params.id, req.session.entrepriseId);

        if (!detail) return res.status(404).json({ error: 'Détail introuvable' });

        const token = jwt.sign(
            { detailId: detail.id, entrepriseId: req.session.entrepriseId },
            PDF_SECRET,
            { expiresIn: '5m' }
        );

        res.json({ token });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// Générer le bulletin de paie en PDF (côté serveur)
app.get('/api/bulletin/:id.pdf', requireAuth, (req, res) => {
    try {
        const detail = db.prepare(`
            SELECT d.*, e.nom, e.prenom, p.mois, p.annee
            FROM details_paie d
            JOIN employes e ON d.employe_id = e.id
            JOIN paies p ON d.paie_id = p.id
            WHERE d.id = ? AND p.entreprise_id = ?
        `).get(req.params.id, req.session.entrepriseId);

        if (!detail) return res.status(404).json({ error: 'Détail introuvable' });

        const doc = new PDFDocument({ size: 'A4', margin: 40 });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition',
            `attachment; filename="bulletin_${detail.prenom}_${detail.nom}.pdf"`);

        doc.pipe(res);

        // En-tête
        doc.fontSize(18).fillColor('#175c52').text('Paie Mali', { align: 'center' });
        doc.fontSize(11).fillColor('#666666').text('Bulletin de paie', { align: 'center' });
        doc.fontSize(9).fillColor('#666666').text('Payi sɛbɛn (Bulletin de paie)', { align: 'center' });
        doc.moveDown();
        doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#175c52').stroke();
        doc.moveDown();

        // Infos employé
                // Infos employé et date du jour
        const aujourdHui = new Date().toLocaleDateString('fr-FR', {
            day: '2-digit', month: 'long', year: 'numeric'
        });
        doc.fontSize(11).fillColor('#000000');
        doc.text(`Employé : ${detail.prenom} ${detail.nom}`);
        doc.text(`Période : ${detail.mois} ${detail.annee}`);
        doc.text(`Date d'édition : ${aujourdHui}`);
        doc.moveDown();

        // Section salarié
        doc.fontSize(13).fillColor('#166534').text('Ce que le salarié reçoit');
        doc.fontSize(9).fillColor('#666666').text('Baara kɛli sara (Ce que le salarié reçoit)');
        doc.moveDown(0.3);
        doc.fontSize(11).fillColor('#000000');
        doc.text(`Salaire brut : ${detail.salaire_brut.toLocaleString('fr-FR')} FCFA`);
        doc.text(`- INPS salarié (3,6 %) : ${detail.inps_salarie.toLocaleString('fr-FR')} FCFA`);
        doc.text(`- AMO salarié (3,06 %) : ${detail.amo_salarie.toLocaleString('fr-FR')} FCFA`);
        doc.text(`- Impôt ITS : ${detail.its.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica-Bold').text(`Net à payer : ${detail.salaire_net.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica');
        doc.moveDown();

        // Section patronale
        doc.fontSize(13).fillColor('#92400e').text('Charges patronales');
        doc.moveDown(0.3);
        doc.fontSize(11).fillColor('#000000');
        doc.text(`INPS patronal : ${detail.inps_patronal.toLocaleString('fr-FR')} FCFA`);
        doc.text(`AMO patronal : ${detail.amo_patronal.toLocaleString('fr-FR')} FCFA`);
        doc.text(`CFE (3,5 %) : ${detail.cfe.toLocaleString('fr-FR')} FCFA`);
        doc.text(`TFP (2 %) : ${detail.tfp.toLocaleString('fr-FR')} FCFA`);
        doc.text(`TEJ (2 %) : ${detail.tej.toLocaleString('fr-FR')} FCFA`);
        doc.text(`TL (1 %) : ${detail.tl.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica-Bold').text(`Total charges : ${detail.total_charges_patronales.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica');
        doc.moveDown();

        // Coût employeur
        doc.fontSize(13).fillColor('#1e40af').text('Coût total employeur');
        doc.moveDown(0.3);
        doc.fontSize(11).fillColor('#000000');
        doc.text(`Salaire brut : ${detail.salaire_brut.toLocaleString('fr-FR')} FCFA`);
        doc.text(`+ Charges patronales : ${detail.total_charges_patronales.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica-Bold').text(`Coût total : ${detail.cout_employeur.toLocaleString('fr-FR')} FCFA`);

        doc.end();
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Version mobile : token en query pour ouvrir le PDF dans le navigateur
app.get('/api/bulletin/:id.pdf/mobile', (req, res) => {
    try {
        const token = req.query.token;
        if (!token) return res.status(401).json({ error: 'Token requis' });

        let decoded;
        try {
            decoded = jwt.verify(token, PDF_SECRET);
        } catch (e) {
            return res.status(401).json({ error: 'Token invalide ou expiré' });
        }

        // Vérifier que le token correspond bien à ce détail
        if (String(decoded.detailId) !== String(req.params.id)) {
            return res.status(403).json({ error: 'Token non valide pour ce bulletin' });
        }

        const detail = db.prepare(`
            SELECT d.*, e.nom, e.prenom, p.mois, p.annee
            FROM details_paie d
            JOIN employes e ON d.employe_id = e.id
            JOIN paies p ON d.paie_id = p.id
            WHERE d.id = ? AND p.entreprise_id = ?
        `).get(req.params.id, decoded.entrepriseId);

        if (!detail) return res.status(404).json({ error: 'Détail introuvable' });

        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition',
            `inline; filename="bulletin_${detail.prenom}_${detail.nom}.pdf"`);
        doc.pipe(res);

        doc.fontSize(18).fillColor('#175c52').text('Paie Mali', { align: 'center' });
        doc.fontSize(11).fillColor('#666666').text('Bulletin de paie', { align: 'center' });
        doc.moveDown();
        doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#175c52').stroke();
        doc.moveDown();

        const aujourdHui = new Date().toLocaleDateString('fr-FR', {
            day: '2-digit', month: 'long', year: 'numeric'
        });
        doc.fontSize(11).fillColor('#000000');
        doc.text(`Employé : ${detail.prenom} ${detail.nom}`);
        doc.text(`Période : ${detail.mois} ${detail.annee}`);
        doc.text(`Date d'édition : ${aujourdHui}`);
        doc.moveDown();

        doc.fontSize(13).fillColor('#166534').text('Ce que le salarié reçoit');
        doc.fontSize(11).fillColor('#000000');
        doc.text(`Salaire brut : ${detail.salaire_brut.toLocaleString('fr-FR')} FCFA`);
        doc.text(`- INPS salarié : ${detail.inps_salarie.toLocaleString('fr-FR')} FCFA`);
        doc.text(`- AMO salarié : ${detail.amo_salarie.toLocaleString('fr-FR')} FCFA`);
        doc.text(`- Impôt ITS : ${detail.its.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica-Bold').text(`Net à payer : ${detail.salaire_net.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica');
        doc.moveDown();

        doc.fontSize(13).fillColor('#92400e').text('Charges patronales');
        doc.fontSize(11).fillColor('#000000');
        doc.text(`INPS patronal : ${detail.inps_patronal.toLocaleString('fr-FR')} FCFA`);
        doc.text(`AMO patronal : ${detail.amo_patronal.toLocaleString('fr-FR')} FCFA`);
        doc.text(`CFE : ${detail.cfe.toLocaleString('fr-FR')} FCFA`);
        doc.text(`TFP : ${detail.tfp.toLocaleString('fr-FR')} FCFA`);
        doc.text(`TEJ : ${detail.tej.toLocaleString('fr-FR')} FCFA`);
        doc.text(`TL : ${detail.tl.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica-Bold').text(`Total charges : ${detail.total_charges_patronales.toLocaleString('fr-FR')} FCFA`);
        doc.font('Helvetica');

        doc.end();
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// ============================================
// ÉTAT DES IMPÔTS (ITS + taxes patronales) POUR LA DGI
// ============================================

app.get('/api/impots/its/:paieId', requireAuth, (req, res) => {
    try {
        const paie = db.prepare('SELECT * FROM paies WHERE id = ? AND entreprise_id = ?')
            .get(req.params.paieId, req.session.entrepriseId);
        if (!paie) return res.status(404).json({ error: 'Paie introuvable' });

        const entreprise = db.prepare('SELECT nom, nif, adresse, telephone FROM entreprises WHERE id = ?')
            .get(req.session.entrepriseId);

        const details = db.prepare(`
            SELECT d.*, e.nom, e.prenom
            FROM details_paie d
            JOIN employes e ON d.employe_id = e.id
            WHERE d.paie_id = ?
        `).all(req.params.paieId);
        
        // Totaux INPS / AMO
        let totalInpsSalarie = 0;
        let totalInpsPatronal = 0;
        let totalAmoSalarie = 0;
        let totalAmoPatronal = 0;

        // Totaux
        let totalITS = 0;
        let totalCFE = 0;
        let totalTFP = 0;
        let totalTEJ = 0;
        let totalTL = 0;

        for (const d of details) {
            totalITS += d.its || 0;
            totalCFE += d.cfe || 0;
            totalTFP += d.tfp || 0;
            totalTEJ += d.tej || 0;
            totalTL += d.tl || 0;

            totalInpsSalarie += d.inps_salarie || 0;
            totalInpsPatronal += d.inps_patronal || 0;
            totalAmoSalarie += d.amo_salarie || 0;
            totalAmoPatronal += d.amo_patronal || 0;
        }

        const totalPatronalDGI = totalCFE + totalTFP + totalTEJ + totalTL;
        const totalDGI = totalITS + totalPatronalDGI;

        // Date limite : le 15 du mois suivant
        const moisSuivant = new Date(paie.annee, new Date(Date.parse(paie.mois + ' 1, ' + paie.annee)).getMonth() + 1, 15);
        const dateLimite = moisSuivant.toLocaleDateString('fr-FR');

        res.json({
            entreprise,
            paie: { mois: paie.mois, annee: paie.annee },
            details: details.map(d => ({
                employe: `${d.prenom} ${d.nom}`,
                its: d.its,
                cfe: d.cfe,
                tfp: d.tfp,
                tej: d.tej,
                tl: d.tl,
                inps_salarie: d.inps_salarie,
                amo_salarie: d.amo_salarie
            })),
            totalITS,
            totalCFE,
            totalTFP,
            totalTEJ,
            totalTL,
            totalPatronalDGI,
            totalDGI,

            totalInpsSalarie,
            totalInpsPatronal,
            totalAmoSalarie,
            totalAmoPatronal,
            totalINPS: totalInpsSalarie + totalInpsPatronal,
            totalAMO: totalAmoSalarie + totalAmoPatronal,
            totalCotisationsSociales: totalInpsSalarie + totalInpsPatronal + totalAmoSalarie + totalAmoPatronal,

            totalInpsAmo: totalInpsSalarie + totalInpsPatronal + totalAmoSalarie + totalAmoPatronal,
            totalChargesPat: details.reduce((s, d) => s + (d.total_charges_patronales || 0), 0),

            dateLimite,
            compteDGI: {
                banque: 'BMS SA (Banque Malienne de Solidarité)',
                codeBanque: 'ML102',
                codeGuichet: '01001',
                numeroCompte: '061291003001',
                rib: '14',
                iban: 'ML102 01001 061291003001-14',
                intitule: 'COMPTE TELEPAIEMENT IMPOTS DROITS ET TAXES PAR VOIE ELECTRONIQUE'
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


// Mettre à jour les infos de l'entreprise (NIF, adresse, téléphone)
app.patch('/api/entreprises/moi', requireAuth, (req, res) => {
    try {
        const { nif, adresse, telephone } = req.body;

        // Validation du NIF (13 caractères alphanumériques)
        if (nif) {
            const nifRegex = /^[A-Za-z0-9]{13}$/;
            if (!nifRegex.test(nif)) {
                return res.status(400).json({ error: 'Le NIF doit contenir exactement 13 caractères alphanumériques' });
            }
        }

        // Validation du téléphone (8 chiffres ou +223...)
        if (telephone) {
            const telRegex = /^(\+223)?[0-9\s]{8,12}$/;
            if (!telRegex.test(telephone)) {
                return res.status(400).json({ error: 'Numéro de téléphone invalide (8 chiffres ou +223...)' });
            }
        }

        db.prepare(`
            UPDATE entreprises 
            SET nif = COALESCE(?, nif), adresse = COALESCE(?, adresse), telephone = COALESCE(?, telephone)
            WHERE id = ?
        `).run(nif, adresse, telephone, req.session.entrepriseId);

        res.json({ message: 'Informations mises à jour' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================
// DÉCLARATION INPS (RÉCAPITULATIF JSON)
// ============================================

app.get('/api/export/inps/:paieId', requireAuth, (req, res) => {
    try {
        const paie = db.prepare('SELECT * FROM paies WHERE id = ? AND entreprise_id = ?')
            .get(req.params.paieId, req.session.entrepriseId);
        if (!paie) return res.status(404).json({ error: 'Paie introuvable' });

        const entreprise = db.prepare('SELECT nom, nif FROM entreprises WHERE id = ?')
            .get(req.session.entrepriseId);

        const details = db.prepare(`
            SELECT d.*, e.nom, e.prenom
            FROM details_paie d
            JOIN employes e ON d.employe_id = e.id
            WHERE d.paie_id = ?
        `).all(req.params.paieId);

        let totalBrut = 0, totalInpsSal = 0, totalInpsPat = 0;
        for (const d of details) {
            totalBrut += d.salaire_brut;
            totalInpsSal += d.inps_salarie + d.amo_salarie;
            totalInpsPat += d.inps_patronal + d.amo_patronal;
        }

        res.json({
            entreprise,
            periode: { mois: paie.mois, annee: paie.annee },
            totalBrut,
            totalInpsSalarie: totalInpsSal,
            totalInpsPatronal: totalInpsPat,
            totalAPayerINPS: totalInpsSal + totalInpsPat,
            details: details.map(d => ({
                employe: `${d.prenom} ${d.nom}`,
                brut: d.salaire_brut,
                inpsSalarie: d.inps_salarie,
                amoSalarie: d.amo_salarie,
                inpsPatronal: d.inps_patronal,
                amoPatronal: d.amo_patronal
            }))
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================
// STATISTIQUES TABLEAU DE BORD
// ============================================

app.get('/api/stats', requireAuth, (req, res) => {
    try {
        const { mois, annee } = req.query;

        let paie = null;
        if (mois && annee) {
            paie = db.prepare(`
                SELECT id FROM paies WHERE entreprise_id = ? AND mois = ? AND annee = ?
            `).get(req.session.entrepriseId, mois, annee);
        } else {
            paie = db.prepare(`
                SELECT id FROM paies WHERE entreprise_id = ? ORDER BY annee DESC, id DESC LIMIT 1
            `).get(req.session.entrepriseId);
        }

        let nbEmployes = 0;
        let totalBrut = 0, totalCharges = 0, coutTotal = 0;

        if (paie) {
            nbEmployes = db.prepare(
                'SELECT COUNT(*) as total FROM details_paie WHERE paie_id = ?'
            ).get(paie.id).total;

            const row = db.prepare(`
                SELECT SUM(salaire_brut) as brut,
                       SUM(total_charges_patronales) as charges,
                       SUM(cout_employeur) as cout
                FROM details_paie WHERE paie_id = ?
            `).get(paie.id);
            totalBrut = row.brut || 0;
            totalCharges = row.charges || 0;
            coutTotal = row.cout || 0;
        } else {
            nbEmployes = db.prepare(
                'SELECT COUNT(*) as total FROM employes WHERE entreprise_id = ? AND actif = 1'
            ).get(req.session.entrepriseId).total;
        }

        res.json({ nbEmployes, totalBrut, totalCharges, coutTotal });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================
// EXPORT COMPTABLE EXCEL (.xlsx)
// ============================================

app.get('/api/export/excel/:paieId', requireAuth, async (req, res) => {
    try {
        const paie = db.prepare('SELECT * FROM paies WHERE id = ? AND entreprise_id = ?')
            .get(req.params.paieId, req.session.entrepriseId);
        if (!paie) return res.status(404).json({ error: 'Paie introuvable' });

        const details = db.prepare(`
            SELECT d.*, e.nom, e.prenom
            FROM details_paie d
            JOIN employes e ON d.employe_id = e.id
            WHERE d.paie_id = ?
        `).all(req.params.paieId);

        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet(`Paie ${paie.mois} ${paie.annee}`);

        sheet.columns = [
            { header: 'Employé', key: 'employe', width: 25 },
            { header: 'Salaire brut', key: 'brut', width: 15 },
            { header: 'INPS salarié', key: 'inpsSal', width: 15 },
            { header: 'AMO salarié', key: 'amoSal', width: 15 },
            { header: 'ITS', key: 'its', width: 15 },
            { header: 'Net à payer', key: 'net', width: 15 },
            { header: 'INPS patronal', key: 'inpsPat', width: 15 },
            { header: 'AMO patronal', key: 'amoPat', width: 15 },
            { header: 'CFE', key: 'cfe', width: 12 },
            { header: 'TFP', key: 'tfp', width: 12 },
            { header: 'TEJ', key: 'tej', width: 12 },
            { header: 'TL', key: 'tl', width: 12 },
            { header: 'Total charges', key: 'totalCharges', width: 15 },
            { header: 'Coût employeur', key: 'cout', width: 15 }
        ];

        sheet.getRow(1).font = { bold: true };
        sheet.getRow(1).fill = {
            type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2F1' }
        };

        for (const d of details) {
            sheet.addRow({
                employe: `${d.prenom} ${d.nom}`,
                brut: d.salaire_brut,
                inpsSal: d.inps_salarie,
                amoSal: d.amo_salarie,
                its: d.its,
                net: d.salaire_net,
                inpsPat: d.inps_patronal,
                amoPat: d.amo_patronal,
                cfe: d.cfe,
                tfp: d.tfp,
                tej: d.tej,
                tl: d.tl,
                totalCharges: d.total_charges_patronales,
                cout: d.cout_employeur
            });
        }

        const totalRow = sheet.addRow({
            employe: 'TOTAL',
            brut: details.reduce((s, d) => s + d.salaire_brut, 0),
            inpsSal: details.reduce((s, d) => s + d.inps_salarie, 0),
            amoSal: details.reduce((s, d) => s + d.amo_salarie, 0),
            its: details.reduce((s, d) => s + d.its, 0),
            net: details.reduce((s, d) => s + d.salaire_net, 0),
            inpsPat: details.reduce((s, d) => s + d.inps_patronal, 0),
            amoPat: details.reduce((s, d) => s + d.amo_patronal, 0),
            cfe: details.reduce((s, d) => s + d.cfe, 0),
            tfp: details.reduce((s, d) => s + d.tfp, 0),
            tej: details.reduce((s, d) => s + d.tej, 0),
            tl: details.reduce((s, d) => s + d.tl, 0),
            totalCharges: details.reduce((s, d) => s + d.total_charges_patronales, 0),
            cout: details.reduce((s, d) => s + d.cout_employeur, 0)
        });
        totalRow.font = { bold: true };

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition',
            `attachment; filename="export_comptable_${paie.mois}_${paie.annee}.xlsx"`);

        await workbook.xlsx.write(res);
        res.end();
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/admin/backup', requireAuth, (req, res) => {
    try {
        res.download(DB_PATH, `paie_mali_backup_${Date.now()}.db`);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================
// GESTION DES CONGÉS / ABSENCES
// ============================================

// Ajouter un congé/absence
app.post('/api/conges', requireAuth, (req, res) => {
    try {
        const { employe_id, date_debut, date_fin, type, motif } = req.body;
        if (!employe_id || !date_debut || !date_fin) {
            return res.status(400).json({ error: 'Champs obligatoires manquants' });
        }

        // Vérifier que l'employé appartient à l'entreprise
        const emp = db.prepare('SELECT id FROM employes WHERE id = ? AND entreprise_id = ?')
            .get(employe_id, req.session.entrepriseId);
        if (!emp) return res.status(404).json({ error: 'Employé introuvable' });

        const result = db.prepare(`
            INSERT INTO conges (employe_id, date_debut, date_fin, type, motif)
            VALUES (?, ?, ?, ?, ?)
        `).run(employe_id, date_debut, date_fin, type || 'congé', motif || '');

        res.status(201).json({ id: result.lastInsertRowid, message: 'Congé enregistré' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Lister les congés d'un employé
app.get('/api/conges/:employeId', requireAuth, (req, res) => {
    try {
        const rows = db.prepare(`
            SELECT c.* FROM conges c
            JOIN employes e ON c.employe_id = e.id
            WHERE c.employe_id = ? AND e.entreprise_id = ?
            ORDER BY c.date_debut DESC
        `).all(req.params.employeId, req.session.entrepriseId);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Supprimer un congé
app.delete('/api/conges/:id', requireAuth, (req, res) => {
    try {
        const row = db.prepare(`
            SELECT c.id FROM conges c
            JOIN employes e ON c.employe_id = e.id
            WHERE c.id = ? AND e.entreprise_id = ?
        `).get(req.params.id, req.session.entrepriseId);
        if (!row) return res.status(404).json({ error: 'Congé introuvable' });

        db.prepare('DELETE FROM conges WHERE id = ?').run(req.params.id);
        res.json({ message: 'Congé supprimé' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Sauvegarde locale datée dans /data/backups/
app.post('/api/admin/backup-local', requireAuth, (req, res) => {
    try {
        const dbDir = path.dirname(DB_PATH);
        const backupDir = path.join(dbDir, 'backups');
        if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

        const now = new Date();
        const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}`;
        const backupFile = path.join(backupDir, `paie_mali_${stamp}.db`);

        fs.copyFileSync(DB_PATH, backupFile);

        // Optionnel : ne garder que les 10 dernières sauvegardes
        const files = fs.readdirSync(backupDir).filter(f => f.startsWith('paie_mali_')).sort();
        while (files.length > 10) {
            fs.unlinkSync(path.join(backupDir, files.shift()));
        }

        res.json({ message: 'Sauvegarde créée', file: backupFile });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// ============================================
// 5. DÉMARRAGE
// ============================================

app.listen(PORT, () => {
    console.log(`🚀 Serveur démarré sur http://localhost:${PORT}`);
    console.log(`🔐 Auth : http://localhost:${PORT}/auth.html`);
    console.log(`📊 App : http://localhost:${PORT}/app.html`);
});