const { calculerPaieComplete } = require('./calculs');

function afficher(salaireBrut, situation, enfants) {
    const r = calculerPaieComplete(salaireBrut, situation, enfants);

    console.log('\n' + '='.repeat(65));
    console.log(`💰 ${salaireBrut.toLocaleString('fr-FR')} FCFA — ${situation}, ${enfants} enfant(s)`);
    console.log('='.repeat(65));

    console.log('\n👤 CÔTÉ SALARIÉ :');
    console.log(`   INPS (3,6 %)        : ${r.inpsSalarie.toLocaleString('fr-FR')} FCFA`);
    console.log(`   AMO (3,06 %)        : ${r.amoSalarie.toLocaleString('fr-FR')} FCFA`);
    console.log(`   ITS                 : ${r.its.toLocaleString('fr-FR')} FCFA`);
    console.log(`   ➡️  SALAIRE NET     : ${r.salaireNet.toLocaleString('fr-FR')} FCFA`);

    console.log('\n🏢 CÔTÉ PATRONAL :');
    console.log(`   INPS patronal       : ${r.inpsPatronal.toLocaleString('fr-FR')} FCFA`);
    console.log(`   AMO patronal        : ${r.amoPatronal.toLocaleString('fr-FR')} FCFA`);
    console.log(`   CFE                 : ${r.cfe.toLocaleString('fr-FR')} FCFA`);
    console.log(`   TFP                 : ${r.tfp.toLocaleString('fr-FR')} FCFA`);
    console.log(`   TEJ                 : ${r.tej.toLocaleString('fr-FR')} FCFA`);
    console.log(`   TL                  : ${r.tl.toLocaleString('fr-FR')} FCFA`);
    console.log(`   Total charges       : ${r.totalChargesPatronales.toLocaleString('fr-FR')} FCFA`);

    console.log('\n💼 COÛT TOTAL EMPLOYEUR :');
    console.log(`   ➡️  ${r.coutEmployeur.toLocaleString('fr-FR')} FCFA`);
}

afficher(40000, 'célibataire', 0);
afficher(70000, 'célibataire', 0);
afficher(300000, 'célibataire', 0);
afficher(300000, 'marié', 3);