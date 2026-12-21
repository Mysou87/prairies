// Fabrique sql/donnees-initiales.sql à partir de js/plan.js et js/donnees-reelles.js.
// Usage : node outils/generer-sql.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const racine = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
for (const f of ['js/plan.js', 'js/donnees-reelles.js']) {
  vm.runInContext(fs.readFileSync(path.join(racine, f), 'utf8').replace(/^const /gm, 'var '), ctx);
}
const { PLAN, TYPES_INITIAUX, PERSONNES_INITIALES, REPARTITION_INITIALE, VACCINS_INITIAUX, PROS_INITIAUX,
  SOINS_HISTORIQUE, RDV_INITIAUX, PANIERS_INITIAUX, ARRIVEES, HORS_FOIN, SEJOURS_INITIAUX, ABSENCES_CHEVAUX, JOURNAL_PRAIRIES, FOIN_INITIAL, ABSENCES_INITIALES, GERANTE, ADMIN, suiteHistorique } = ctx;
const reels = [...VACCINS_INITIAUX.map(([c, t, d]) => [c, t, d, '']), ...SOINS_HISTORIQUE];
const suites = suiteHistorique(reels, TYPES_INITIAUX);
const chev = (nom) => `(select id from pr_chevaux where nom = '${nom.replace(/'/g, "''")}')`;
const typ = (nom) => `(select id from pr_types_soin where nom = '${nom.replace(/'/g, "''")}')`;
const q = (s) => (s === null || s === undefined || s === '' ? 'null' : `'${String(s).replace(/'/g, "''")}'`);

let sql = `-- Données de départ de l'appli Prairies (FICHIER PRIVÉ, généré par outils/generer-sql.js).
-- À lancer UNE SEULE FOIS dans Supabase > SQL Editor, APRÈS schema.sql.
begin;

insert into pr_personnes (prenom, role, admin, peut_parcelles) values
${PERSONNES_INITIALES.map((p) => `  (${q(p)}, ${p === GERANTE ? "'gerante'" : "'proprio'"}, ${p === ADMIN}, ${p === GERANTE})`).join(',\n')};

insert into pr_prairies (nom, ordre, foin) values
${PLAN.prairies.map((p) => `  (${q(p.nom)}, ${p.ordre}, ${p.foin ? 'true' : 'false'})`).join(',\n')};

-- hiver : prairie 2 toute fermée, prairies 1 et 3 ouvertes
insert into pr_parcelles (nom, prairie_id, forme, ordre, etat) values
${PLAN.prairies.flatMap((p) => p.parcelles.map((pa, i) =>
  `  (${q(pa.nom)}, (select id from pr_prairies where ordre = ${p.ordre}), ${q(pa.forme)}, ${p.ordre * 100 + i}, ${p.ordre === 2 ? "'fermee'" : "'ouverte'"})`)).join(',\n')};

insert into pr_types_soin (nom, delai_jours, rappel_jours, marge_jours, ordre) values
${TYPES_INITIAUX.map(([n, d, r, m], i) => `  (${q(n)}, ${d}, ${r}, ${m}, ${i})`).join(',\n')};

insert into pr_chevaux (nom, prairie_id) values
${REPARTITION_INITIALE.map(([pr, nom]) => `  (${q(nom)}, (select id from pr_prairies where ordre = ${pr}))`).join(',\n')};

insert into pr_chevaux_personnes (cheval_id, personne_id) values
${REPARTITION_INITIALE.flatMap(([, nom, props]) => props.map((p) =>
  `  ((select id from pr_chevaux where nom = ${q(nom)}), (select id from pr_personnes where prenom = ${q(p)}))`)).join(',\n')};

insert into pr_soins (cheval_id, type_id, date, remarque, suite) values
${reels.map(([c, t, d, r], i) => `  (${chev(c)}, ${typ(t)}, '${d}', ${q(r)}, ${q(suites[i])})`).join(',\n')};

insert into pr_rdv (cheval_id, type_id, date, genre, remarque) values
${RDV_INITIAUX.map(([c, t, d, r]) => `  (${chev(c)}, ${typ(t)}, '${d}', 'rdv', ${q(r)})`).join(',\n')};

insert into pr_paniers (cheval_id, debut, fin) values
${PANIERS_INITIAUX.map(([c, d, f]) => `  (${chev(c)}, '${d}', ${q(f)})`).join(',\n')};

${Object.entries(ARRIVEES).map(([c, d]) => `update pr_chevaux set arrivee = '${d}' where nom = ${q(c)};`).join('\n')}
${HORS_FOIN.map((c) => `update pr_chevaux set hors_foin = true where nom = ${q(c)};`).join('\n')}

-- changements de prairie (pour le calcul du foin)
insert into pr_sejours (cheval_id, prairie_id, depuis) values
${SEJOURS_INITIAUX.map(([c, pr, d]) => `  (${chev(c)}, (select id from pr_prairies where ordre = ${pr}), ${d ? `'${d}'` : 'null'})`).join(',\n')};

-- absences des chevaux (stage, clinique)
insert into pr_absences_chevaux (cheval_id, debut, fin, motif) values
${ABSENCES_CHEVAUX.map(([c, d, f, m]) => `  (${chev(c)}, '${d}', '${f}', ${q(m)})`).join(',\n')};

insert into pr_absences (personne_id, debut, fin) values
${ABSENCES_INITIALES.map(([p, d, f]) => `  ((select id from pr_personnes where prenom = ${q(p)}), '${d}', '${f}')`).join(',\n')};

insert into pr_prairies_journal (prairie_id, date, texte) values
${JOURNAL_PRAIRIES.map(([pr, d, t]) => `  ((select id from pr_prairies where ordre = ${pr}), '${d}', ${q(t)})`).join(',\n')};

-- remplissages du râtelier
insert into pr_foin (prairie_id, date, carrees, rondes, ballots) values
${FOIN_INITIAL.map(([pr, d, c, r, b]) => `  ((select id from pr_prairies where ordre = ${pr}), '${d}', ${c}, ${r}, ${b})`).join(',\n')};

insert into pr_pros (categorie, nom, telephone) values
${PROS_INITIAUX.map(([c, n, t]) => `  (${q(c)}, ${q(n)}, ${q(t)})`).join(',\n')};

insert into pr_historique (auteur, action) values (${q(ADMIN)}, 'a créé l''appli avec les données de départ');

commit;
`;
fs.writeFileSync(path.join(racine, 'sql', 'donnees-initiales.sql'), sql, 'utf8');
console.log('sql/donnees-initiales.sql écrit.');
