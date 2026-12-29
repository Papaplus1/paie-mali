const { detailCalculITS } = require('./calcul-its');

function tester(salaireBrut) {
    const detail = detailCalculITS(salaireBrut);
    console.log('\n' + '='.repeat(60));
    console.log(`💰 SALAIRE BRUT MENSUEL : ${salaireBrut.toLocaleString('fr-FR')} FCFA`);
    console.log('='.repeat(60));
    console.log(`   Salaire annuel brut       : ${detail.salaireAnnuel.toLocaleString('fr-FR')} FCFA`);
    console.log(`   Déduction INPS (3,6 %)    : ${detail.deductionINPS.toLocaleString('fr-FR')} FCFA`);
    console.log(`   Revenu imposable annuel   : ${detail.revenuImposable.toLocaleString('fr-FR')} FCFA`);
    console.log('\n   Détail par tranche :');
    detail.detailTranches.forEach(t => {
        console.log(`   ${t.min.toLocaleString('fr-FR')} – ${t.max.toLocaleString('fr-FR')} (${(t.taux * 100).toFixed(0)} %) : ${t.montant.toLocaleString('fr-FR')} × ${t.taux} = ${t.impot.toLocaleString('fr-FR')}`);
    });
    console.log(`\n   ITS brut annuel           : ${detail.itsBrutAnnuel.toLocaleString('fr-FR')} FCFA`);
    console.log(`   ➡️  ITS mensuel brut      : ${detail.itsMensuelBrut.toLocaleString('fr-FR')} FCFA`);
}

tester(40000);
tester(70000);
tester(300000);