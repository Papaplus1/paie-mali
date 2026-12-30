-- ============================================
-- BASE DE DONNÉES : PAIE MALI
-- ============================================

-- Table 1 : Les plans d'abonnement
CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL,
    max_employes INTEGER NOT NULL,
    prix_mensuel REAL NOT NULL,
    description TEXT
);

-- Table 2 : Les entreprises (multi-tenant)
CREATE TABLE IF NOT EXISTS entreprises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL,
    nif TEXT,
    adresse TEXT,
    telephone TEXT,
    email TEXT UNIQUE,
    mot_de_passe TEXT,
    plan_id INTEGER DEFAULT 1,
    date_inscription TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (plan_id) REFERENCES plans(id)
);

-- Table 3 : Les employés
CREATE TABLE IF NOT EXISTS employes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entreprise_id INTEGER NOT NULL,
    nom TEXT NOT NULL,
    prenom TEXT NOT NULL,
    date_embauche TEXT,
    salaire_base REAL NOT NULL,
    situation_familiale TEXT DEFAULT 'célibataire',
    nombre_enfants INTEGER DEFAULT 0,
    numero_orange_money TEXT,
    numero_wave TEXT,
    actif INTEGER DEFAULT 1,
    FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

-- Table 4 : Les mois de paie
CREATE TABLE IF NOT EXISTS paies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entreprise_id INTEGER NOT NULL,
    mois TEXT NOT NULL,
    annee INTEGER NOT NULL,
    statut TEXT DEFAULT 'brouillon',
    date_creation TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

-- Table 5 : Le détail de chaque paie (par employé)
CREATE TABLE IF NOT EXISTS details_paie (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    paie_id INTEGER NOT NULL,
    employe_id INTEGER NOT NULL,
    salaire_brut REAL NOT NULL,
    -- Cotisations salariales
    inps_salarie REAL DEFAULT 0,
    amo_salarie REAL DEFAULT 0,
    its REAL DEFAULT 0,
    salaire_net REAL DEFAULT 0,
    -- Charges patronales
    inps_patronal REAL DEFAULT 0,
    amo_patronal REAL DEFAULT 0,
    cfe REAL DEFAULT 0,
    tfp REAL DEFAULT 0,
    tej REAL DEFAULT 0,
    tl REAL DEFAULT 0,
    total_charges_patronales REAL DEFAULT 0,
    cout_employeur REAL DEFAULT 0,
    -- Paiement
    mode_paiement TEXT DEFAULT 'non_paye',
    paiement_confirme INTEGER DEFAULT 0,
    date_paiement TEXT,
    FOREIGN KEY (paie_id) REFERENCES paies(id),
    FOREIGN KEY (employe_id) REFERENCES employes(id)
);

-- Table 6 : Les taux officiels (INPS, ITS, etc.)
CREATE TABLE IF NOT EXISTS taux (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    annee INTEGER NOT NULL,
    type TEXT NOT NULL,
    taux REAL NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS utilisateurs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entreprise_id INTEGER NOT NULL,
    email TEXT UNIQUE NOT NULL,
    mot_de_passe TEXT NOT NULL,
    nom TEXT,
    role TEXT DEFAULT 'comptable',
    date_creation TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

CREATE TABLE IF NOT EXISTS reinitialisations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    code TEXT NOT NULL,
    expire_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    employe_id INTEGER NOT NULL,
    date_debut TEXT NOT NULL,
    date_fin TEXT NOT NULL,
    type TEXT DEFAULT 'congé',
    statut TEXT DEFAULT 'valide',
    motif TEXT,
    date_creation TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (employe_id) REFERENCES employes(id)
);

-- ============================================
-- DONNÉES INITIALES
-- ============================================

-- Plans d'abonnement
INSERT INTO plans (nom, max_employes, prix_mensuel, description) VALUES
('Gratuit', 3, 0, 'Pour découvrir le logiciel'),
('Starter', 20, 40000, 'Pour les petites PME'),
('Pro', 50, 100000, 'Pour les PME en croissance'),
('Entreprise', 200, 300000, 'Pour les grandes entreprises');

-- Taux INPS et taxes (année 2026)
INSERT INTO taux (annee, type, taux, description) VALUES
(2026, 'inps_salarie_vieillesse', 0.036, 'Cotisation vieillesse salarié (3,6%)'),
(2026, 'inps_salarie_amo', 0.0306, 'Cotisation AMO salarié (3,06%)'),
(2026, 'inps_patronal_vieillesse', 0.054, 'Cotisation vieillesse patronale (5,4%)'),
(2026, 'inps_patronal_amo', 0.035, 'Cotisation AMO patronale (3,5%)'),
(2026, 'inps_patronal_famille', 0.08, 'Prestations familiales (8%)'),
(2026, 'inps_patronal_accident', 0.01, 'Accidents du travail (1% minimum)'),
(2026, 'cfe', 0.035, 'Contribution Forfaitaire Employeurs (3,5%)'),
(2026, 'tfp', 0.02, 'Taxe Formation Professionnelle (2%)'),
(2026, 'tej', 0.02, 'Taxe Emploi Jeunes (2%)'),
(2026, 'tl', 0.01, 'Taxe Logement (1%)');

CREATE UNIQUE INDEX IF NOT EXISTS idx_entreprises_nif ON entreprises(nif);