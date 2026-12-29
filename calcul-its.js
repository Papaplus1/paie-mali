// ============================================
// CALCUL DE L'ITS - VERSION COMPLÈTE
// Barème + réductions (famille + 2 points)
// ============================================

const TRANCHES = [
    { min: 0,        max: 330000,    taux: 0.00 },
    { min: 330000,   max: 578400,    taux: 0.05 },
    { min: 578400,   max: 1176400,   taux: 0.12 },
    { min: 1176400,  max: 1789733,   taux: 0.18 },
    { min: 1789733,  max: 2384195,   taux: 0.26 },
    { min: 2384195,  max: 3494130,   taux: 0.31 },
    { min: 3494130,  max: Infinity,  taux: 0.37 }
];

const TAUX_INPS_VIEILLESSE = 0.036;

/**
 * ITS brut annuel selon le barème progressif
 */
function calculITSBrutAnnuel(revenuImposableAnnuel) {
    let impotTotal = 0;
    for (const tranche of TRANCHES) {
        if (revenuImposableAnnuel <= tranche.min) break;
        const montant = Math.min(revenuImposableAnnuel, tranche.max) - tranche.min;
        if (montant > 0) impotTotal += montant * tranche.taux;
    }
    return impotTotal;
}

/**
 * Réduction pour charges de famille
 * @param {string} situationFamiliale - 'célibataire' ou 'marié'
 * @param {number} nombreEnfants
 * @returns {number} Taux de réduction (0 à 0.35)
 */
function tauxReductionFamille(situationFamiliale, nombreEnfants) {
    let taux = 0;
    if (situationFamiliale === 'marié' || situationFamiliale === 'marie') {
        taux += 0.10; // 10 % pour les personnes mariées
    }
    const enfants = Math.min(nombreEnfants || 0, 10); // max 10 enfants
    taux += enfants * 0.025; // 2,5 % par enfant
    return Math.min(taux, 0.35); // plafond raisonnable
}

/**
 * Calcul complet de l'ITS mensuel avec réductions
 * @param {number} salaireBrutMensuel
 * @param {string} situationFamiliale - 'célibataire' ou 'marié'
 * @param {number} nombreEnfants
 * @returns {object} Détail complet
 */
function calculITSMensuel(salaireBrutMensuel, situationFamiliale = 'célibataire', nombreEnfants = 0) {
    // 1. Annualiser
    const salaireAnnuel = salaireBrutMensuel * 12;

    // 2. Déduire INPS vieillesse (3,6 %)
    const deductionINPS = salaireAnnuel * TAUX_INPS_VIEILLESSE;
    const revenuImposable = salaireAnnuel - deductionINPS;

    // 3. ITS brut annuel (barème)
    const itsBrutAnnuel = calculITSBrutAnnuel(revenuImposable);

    // 4. Réduction charges de famille
    const tauxFamille = tauxReductionFamille(situationFamiliale, nombreEnfants);
    const itsApresFamille = itsBrutAnnuel * (1 - tauxFamille);

    // 5. Réduction de 2 points du taux effectif
    let itsFinalAnnuel;
    if (revenuImposable > 0) {
        const tauxEffectif = itsApresFamille / revenuImposable;
        const tauxApres2Points = Math.max(0, tauxEffectif - 0.02);
        itsFinalAnnuel = revenuImposable * tauxApres2Points;
    } else {
        itsFinalAnnuel = 0;
    }

    // 6. Mensualiser
    const itsMensuel = itsFinalAnnuel / 12;

    return {
        salaireBrutMensuel,
        salaireAnnuel,
        deductionINPS,
        revenuImposable,
        situationFamiliale,
        nombreEnfants,
        tauxReductionFamille: tauxFamille,
        itsBrutAnnuel,
        itsApresFamille,
        itsFinalAnnuel,
        itsMensuel
    };
}

module.exports = {
    TRANCHES,
    TAUX_INPS_VIEILLESSE,
    calculITSBrutAnnuel,
    tauxReductionFamille,
    calculITSMensuel
};