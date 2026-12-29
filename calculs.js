// ============================================
// MOTEUR DE CALCUL - PAIE MALI (VERSION COMPLÈTE)
// Jour 3 : INPS + AMO + ITS + Charges patronales
// ============================================

const { calculITSMensuel } = require('./calcul-its');

// Taux officiels (2026)
const TAUX = {
    // Cotisations salariales
    inps_salarie_vieillesse: 0.036,   // 3,6 %
    inps_salarie_amo: 0.0306,         // 3,06 %

    // Cotisations patronales
    inps_patronal_vieillesse: 0.054,  // 5,4 %
    inps_patronal_famille: 0.08,      // 8 %
    inps_patronal_accident: 0.01,     // 1 % (minimum)
    inps_patronal_amo: 0.035,         // 3,5 %

    // Taxes patronales
    cfe: 0.035,   // 3,5 %
    tfp: 0.02,    // 2 %
    tej: 0.02,    // 2 %
    tl: 0.01      // 1 %
};

// ============================================
// COTISATIONS SALARIALES
// ============================================

function calculINPSsalarie(salaireBrut) {
    return salaireBrut * TAUX.inps_salarie_vieillesse;
}

function calculAMOsalarie(salaireBrut) {
    return salaireBrut * TAUX.inps_salarie_amo;
}

function calculTotalCotisationsSalariales(salaireBrut) {
    return calculINPSsalarie(salaireBrut) + calculAMOsalarie(salaireBrut);
}

// ============================================
// CHARGES PATRONALES
// ============================================

function calculINPSpatronal(salaireBrut) {
    return salaireBrut * (
        TAUX.inps_patronal_vieillesse +
        TAUX.inps_patronal_famille +
        TAUX.inps_patronal_accident
    );
}

function calculAMOpatronal(salaireBrut) {
    return salaireBrut * TAUX.inps_patronal_amo;
}

function calculCFE(salaireBrut) {
    return salaireBrut * TAUX.cfe;
}

function calculTFP(salaireBrut) {
    return salaireBrut * TAUX.tfp;
}

function calculTEJ(salaireBrut) {
    return salaireBrut * TAUX.tej;
}

function calculTL(salaireBrut) {
    return salaireBrut * TAUX.tl;
}

function calculTotalChargesPatronales(salaireBrut) {
    return (
        calculINPSpatronal(salaireBrut) +
        calculAMOpatronal(salaireBrut) +
        calculCFE(salaireBrut) +
        calculTFP(salaireBrut) +
        calculTEJ(salaireBrut) +
        calculTL(salaireBrut)
    );
}

// ============================================
// CALCUL COMPLET D'UNE PAIE
// ============================================

/**
 * Calcule la paie complète d'un employé
 * @param {number} salaireBrut
 * @param {string} situationFamiliale - 'célibataire' ou 'marié'
 * @param {number} nombreEnfants
 */
function calculerPaieComplete(salaireBrut, situationFamiliale = 'célibataire', nombreEnfants = 0) {
    // --- Côté salarié ---
    const inpsSalarie = calculINPSsalarie(salaireBrut);
    const amoSalarie = calculAMOsalarie(salaireBrut);
    const totalCotisationsSalariales = inpsSalarie + amoSalarie;

    // --- ITS ---
    const itsDetail = calculITSMensuel(salaireBrut, situationFamiliale, nombreEnfants);
    const its = itsDetail.itsMensuel;

    // --- Salaire net ---
    const salaireNet = salaireBrut - totalCotisationsSalariales - its;

    // --- Côté patronal ---
    const inpsPatronal = calculINPSpatronal(salaireBrut);
    const amoPatronal = calculAMOpatronal(salaireBrut);
    const cfe = calculCFE(salaireBrut);
    const tfp = calculTFP(salaireBrut);
    const tej = calculTEJ(salaireBrut);
    const tl = calculTL(salaireBrut);
    const totalChargesPatronales =
        inpsPatronal + amoPatronal + cfe + tfp + tej + tl;

    // --- Coût employeur ---
    const coutEmployeur = salaireBrut + totalChargesPatronales;

    return {
        // Salarié
        salaireBrut,
        inpsSalarie,
        amoSalarie,
        totalCotisationsSalariales,
        its,
        salaireNet,
        // ITS détail
        itsDetail,
        // Patronal
        inpsPatronal,
        amoPatronal,
        cfe,
        tfp,
        tej,
        tl,
        totalChargesPatronales,
        // Total
        coutEmployeur
    };
}

module.exports = {
    TAUX,
    calculINPSsalarie,
    calculAMOsalarie,
    calculTotalCotisationsSalariales,
    calculINPSpatronal,
    calculAMOpatronal,
    calculCFE,
    calculTFP,
    calculTEJ,
    calculTL,
    calculTotalChargesPatronales,
    calculerPaieComplete
};