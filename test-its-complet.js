const { calculITSMensuel } = require('./calcul-its');

function tester(salaireBrut, situation, enfants) {
    const r = calculITSMensuel(salaireBrut, situation, enfants);
    console.log('\n' + '='.repeat(60));
    console.log(`💰 ${salaireBrut.toLocaleString('fr-FR')} FCFA — ${situation}, ${enfants} enfant(s)`);
    console.log('='.repeat(60));
    console.log(`   Revenu imposable annuel : ${r.revenuImposable.toLocaleString('fr-FR')} FCFA`);
    console.log(`   ITS brut annuel         : ${r.itsBrutAnnuel.toLocaleString('fr-FR')} FCFA`);
    console.log(`   Réduction famille       : ${(r.tauxReductionFamille * 100).toFixed(1)} %`);
    console.log(`   ITS après famille       : ${r.itsApresFamille.toLocaleString('fr-FR')} FCFA`);
    console.log(`   ITS final annuel        : ${r.itsFinalAnnuel.toLocaleString('fr-FR')} FCFA`);
    console.log(`   ➡️  ITS MENSUEL          : ${r.itsMensuel.toLocaleString('fr-FR')} FCFA`);
}

// Cas de test
tester(40000, 'célibataire', 0);  // SMIG → doit être 0
tester(70000, 'célibataire', 0);  // ~1 999 FCFA
tester(70000, 'marié', 3);        // moins que célibataire
tester(300000, 'célibataire', 0); // ~57 000 FCFA
tester(300000, 'marié', 3);       // moins