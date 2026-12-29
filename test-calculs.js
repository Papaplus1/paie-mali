const calculs = require('./calculs');

// Fonction pour afficher un résultat formaté
function afficherTest(salaireBrut) {
    const resultat = calculs.calculerPaieComplete(salaireBrut);

    console.log('\n' + '='.repeat(60));
    console.log(`💰 SALAIRE BRUT : ${salaireBrut.toLocaleString('fr-FR')} FCFA`);
    console.log('='.repeat(60));

    console.log('\n👤 CÔTÉ SALARIÉ :');
    console.log(`   INPS (3,6 %)        : ${resultat.inpsSalarie.toLocaleString('fr-FR')} FCFA`);
    console.log(`   AMO (3,06 %)        : ${resultat.amoSalarie.toLocaleString('fr-FR')} FCFA`);
    console.log(`   Total cotisations   : ${resultat.totalCotisationsSalariales.toLocaleString('fr-FR')} FCFA`);
    console.log(`   ➡️  SALAIRE NET (sans ITS) : ${resultat.salaireNet.toLocaleString('fr-FR')} FCFA`);

    console.log('\n🏢 CÔTÉ PATRONAL :');
    console.log(`   INPS patronal       : ${resultat.inpsPatronal.toLocaleString('fr-FR')} FCFA`);
    console.log(`   AMO patronal        : ${resultat.amoPatronal.toLocaleString('fr-FR')} FCFA`);
    console.log(`   CFE (3,5 %)         : ${resultat.cfe.toLocaleString('fr-FR')} FCFA`);
    console.log(`   TFP (2 %)           : ${resultat.tfp.toLocaleString('fr-FR')} FCFA`);
    console.log(`   TEJ (2 %)           : ${resultat.tej.toLocaleString('fr-FR')} FCFA`);
    console.log(`   TL (1 %)            : ${resultat.tl.toLocaleString('fr-FR')} FCFA`);
    console.log(`   Total charges       : ${resultat.totalChargesPatronales.toLocaleString('fr-FR')} FCFA`);

    console.log('\n💼 COÛT TOTAL EMPLOYEUR :');
    console.log(`   ➡️  ${resultat.coutEmployeur.toLocaleString('fr-FR')} FCFA`);
    console.log('='.repeat(60));
}

// Tester avec 3 salaires
afficherTest(40000);
afficherTest(70000);
afficherTest(300000);