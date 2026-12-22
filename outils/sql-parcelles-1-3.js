// Hiver : tout fermé, sauf la zone des râteliers (ouverte pour accéder au foin).
// Génère le SQL qui remplace les parcelles « entières » des prairies 1 et 3 par leur vraie découpe (js/plan.js).
// Usage : node outils/sql-parcelles-1-3.js   (affiche le SQL)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'plan.js'), 'utf8') + '\nthis.PLAN = PLAN;', ctx);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const lignes = ctx.PLAN.prairies.filter((p) => p.ordre === 1 || p.ordre === 3).flatMap((p) => p.parcelles.map((pa, i) =>
  `      (${q(pa.nom)}, (select id from pr_prairies where ordre = ${p.ordre}), ${q(pa.forme)}, ${p.ordre * 100 + i}, ${pa.nom === 'Zone des râteliers' ? "'ouverte'" : "'fermee'"})`));
console.log(`-- Prairies 1 et 3 : découpe en parcelles (remplace « Est (entière) » et « Sud (entière) »).
-- Ne fait rien si c'est déjà fait (on peut relancer sans danger).
do $$ begin
  if exists (select 1 from pr_parcelles where nom in ('Est (entière)', 'Sud (entière)')) then
    delete from pr_parcelles where nom in ('Est (entière)', 'Sud (entière)');
    insert into pr_parcelles (nom, prairie_id, forme, ordre, etat) values
${lignes.join(',\n')};
  end if;
end $$;`);
