// Fonction Supabase « agenda » : flux iCal (abonnement d'agenda) pour l'appli Prairies.
// Adresse : https://<projet>.supabase.co/functions/v1/agenda?t=<jeton agenda>&p=<id de la personne>
// Le jeton est dans pr_config (cle = 'agenda'), DIFFÉRENT du code commun ; l'appli l'affiche dans Plus → Réglages.
// À déployer avec « Verify JWT » DÉSACTIVÉ (les agendas ne savent pas envoyer de clé).
//
// Contenu, pour les chevaux de la personne (la gérante : tous les chevaux) :
//   - les rendez-vous des pros (regroupés par jour et par métier) ;
//   - les rappels « reprendre rendez-vous » choisis par la proprio ;
//   - les vaccins à prévoir (échéance − délai de rappel), s'il n'y a pas encore de rendez-vous.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

// ---------- dates (texte AAAA-MM-JJ, sans fuseau)
const ajouter = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
const ics = (d: string) => d.replaceAll('-', '');

// ---------- iCal
const echap = (s: string) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function plier(ligne: string) {
  // lignes de 75 octets max (norme iCal) : on coupe par caractères, en gardant une marge
  const res: string[] = [];
  let reste = ligne;
  while (new TextEncoder().encode(reste).length > 73) {
    let n = 70;
    while (new TextEncoder().encode(reste.slice(0, n)).length > 73) n--;
    res.push(reste.slice(0, n));
    reste = ' ' + reste.slice(n);
  }
  res.push(reste);
  return res.join('\r\n');
}
function evenement(uid: string, date: string, titre: string, description: string) {
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@prairies`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${ics(date)}`,
    `DTEND;VALUE=DATE:${ics(ajouter(date, 1))}`,
    `SUMMARY:${echap(titre)}`,
    `DESCRIPTION:${echap(description)}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${echap(titre)}`, 'TRIGGER:-PT15H', 'END:VALARM', // la veille à 9 h
    'END:VEVENT',
  ].map(plier).join('\r\n');
}

// métier du pro d'après le type de soin (même règle que l'appli)
function pro(nomType: string) {
  if (/vaccin|visite|v[ée]t[ée]rinaire/i.test(nomType)) return 'Véto';
  if (/parage/i.test(nomType)) return 'Pareur';
  if (/dentiste/i.test(nomType)) return 'Dentiste';
  if (/ost[ée]o/i.test(nomType)) return 'Ostéo';
  return nomType;
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  const jeton = u.searchParams.get('t') ?? '';
  const personneId = u.searchParams.get('p') ?? '';

  const { data: conf } = await db.from('pr_config').select('valeur').eq('cle', 'agenda').maybeSingle();
  if (!conf || !jeton || jeton !== conf.valeur) return new Response('Accès refusé', { status: 403 });

  const lire = async (table: string) => {
    const { data, error } = await db.from(table).select('*');
    if (error) throw error;
    return data ?? [];
  };
  // tables récentes : si elles n'existent pas encore (mise à jour SQL pas lancée), on continue sans elles
  const lireSiExiste = async (table: string) => { try { return await lire(table); } catch (_e) { return []; } };
  const [chevaux, liens, rdv, types, personnes, soins] = await Promise.all(
    ['pr_chevaux', 'pr_chevaux_personnes', 'pr_rdv', 'pr_types_soin', 'pr_personnes', 'pr_soins'].map(lire),
  );
  const [cures, elecs] = await Promise.all(['pr_cures', 'pr_electrificateurs'].map(lireSiExiste));

  const moi = personnes.find((x) => x.id === personneId);
  const tous = !moi || moi.role === 'gerante' || u.searchParams.get('tous') === '1';
  const actifs = chevaux.filter((c) => c.actif !== false);
  const mesIds = new Set(tous ? actifs.map((c) => c.id) : liens.filter((l) => l.personne_id === personneId).map((l) => l.cheval_id));
  const nomC = (id: string) => (chevaux.find((c) => c.id === id) || {}).nom || '?';
  const type = (id: string) => types.find((t) => t.id === id) || { nom: '?', delai_jours: 0, rappel_jours: 0 };
  const auj = aujourdhui();
  const depuis = ajouter(auj, -60); // on garde 2 mois d'historique dans l'agenda
  const evts: string[] = [];

  // 1. rendez-vous des pros, regroupés par jour + métier
  const groupes = new Map<string, { date: string; pro: string; chevaux: Set<string>; soins: Set<string>; qui: Set<string> }>();
  rdv.filter((r) => (r.genre || 'rdv') === 'rdv' && mesIds.has(r.cheval_id) && r.date >= depuis).forEach((r) => {
    const t = type(r.type_id);
    const cle = `${r.date}|${pro(t.nom)}`;
    const g = groupes.get(cle) || { date: r.date, pro: pro(t.nom), chevaux: new Set(), soins: new Set(), qui: new Set() };
    g.chevaux.add(nomC(r.cheval_id)); g.soins.add(t.nom); if (r.intervenant) g.qui.add(r.intervenant);
    groupes.set(cle, g);
  });
  groupes.forEach((g, cle) => {
    const qui = g.qui.size ? ` (${[...g.qui].join(', ')})` : '';
    evts.push(evenement(`rdv-${cle.replace(/[^\w-]/g, '')}-${personneId || 'tous'}`, g.date,
      `🐴 ${g.pro}${qui} : ${[...g.chevaux].sort().join(', ')}`, `Soins : ${[...g.soins].join(', ')}`));
  });

  // 2. rappels « reprendre rendez-vous »
  rdv.filter((r) => r.genre === 'rappel' && mesIds.has(r.cheval_id) && r.date >= depuis).forEach((r) => {
    evts.push(evenement(`rappel-${r.id}`, r.date, `⏰ Reprendre RDV : ${type(r.type_id).nom} (${nomC(r.cheval_id)})`, 'Rappel choisi dans l\'appli Prairies.'));
  });

  // 3. vaccins (types à délai automatique) à prévoir, s'il n'y a pas encore de rendez-vous
  actifs.filter((c) => mesIds.has(c.id)).forEach((c) => {
    types.filter((t) => t.actif !== false).forEach((t) => {
      const perso = c.delais && c.delais[t.id];
      const delai = perso !== undefined && perso !== null && perso !== '' ? Number(perso) : Number(t.delai_jours);
      if (!delai) return;
      const faits = soins.filter((s) => s.cheval_id === c.id && s.type_id === t.id).map((s) => s.date).sort();
      const dernier = faits[faits.length - 1];
      if (!dernier) return;
      if (rdv.some((r) => r.cheval_id === c.id && r.type_id === t.id && r.date > dernier)) return; // RDV ou rappel déjà prévu
      const echeance = ajouter(dernier, delai);
      const quand = ajouter(echeance, -(Number(t.rappel_jours) || 0));
      evts.push(evenement(`echeance-${c.id}-${t.id}`, quand < auj ? auj : quand,
        `💉 Prendre RDV : ${t.nom} (${c.nom})`, `Échéance le ${echeance.split('-').reverse().join('/')} (dernier le ${dernier.split('-').reverse().join('/')}).`));
    });
  });

  // 4. cures : début de cure (regroupé par produit et par jour) + rappel « à replanifier » 2 semaines avant pour les cures répétées
  const meme = (a: string, b: string) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const ajouterMois = (d: string, n: number) => {
    const [a, m, j] = d.split('-').map(Number);
    const x = new Date(Date.UTC(a, m - 1 + n, 1, 12));
    const fin = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0, 12)).getUTCDate();
    x.setUTCDate(Math.min(j, fin));
    return x.toISOString().slice(0, 10);
  };
  const mesCures = cures.filter((x) => mesIds.has(x.cheval_id));
  const debuts = new Map<string, { produit: string; debut: string; fin: string; chevaux: string[]; remarque: string }>();
  mesCures.filter((x) => x.debut >= depuis).forEach((x) => {
    const cle = `${String(x.produit).trim().toLowerCase()}|${x.debut}`;
    const g = debuts.get(cle) || { produit: String(x.produit).trim(), debut: x.debut, fin: x.fin, chevaux: [], remarque: x.remarque || '' };
    g.chevaux.push(nomC(x.cheval_id));
    debuts.set(cle, g);
  });
  debuts.forEach((g, cle) => {
    evts.push(evenement(`cure-${cle.replace(/[^\w-]/g, '')}-${personneId || 'tous'}`, g.debut,
      `💊 Cure ${g.produit} : ${g.chevaux.sort().join(', ')}`, `Du ${g.debut.split('-').reverse().join('/')} au ${g.fin.split('-').reverse().join('/')}.${g.remarque ? ' ' + g.remarque : ''}`));
  });
  mesCures.filter((x) => Number(x.tous_les_mois) > 0).forEach((x) => {
    if (cures.some((y) => y.id !== x.id && y.cheval_id === x.cheval_id && meme(y.produit, x.produit) && y.debut > x.debut)) return;
    const quand = ajouterMois(x.debut, Number(x.tous_les_mois));
    const rappel = ajouter(quand, -14);
    evts.push(evenement(`recure-${x.id}`, rappel < auj ? auj : rappel,
      `💊 Replanifier la cure ${x.produit} (${nomC(x.cheval_id)})`, `À refaire vers le ${quand.split('-').reverse().join('/')}.`));
  });

  // 5. électrificateurs à changer (seulement dans l'agenda « tous les chevaux » : gérante)
  if (tous) {
    elecs.filter((x) => x.dernier && Number(x.tous_les_jours)).forEach((x) => {
      const quand = ajouter(x.dernier, Number(x.tous_les_jours));
      evts.push(evenement(`elec-${x.id}-${x.dernier}`, quand < auj ? auj : quand, `🔋 Changer : ${x.nom}`, 'Électrificateur à changer (appli Prairies).'));
    });
  }

  const nom = tous ? 'Prairies' : `Prairies – ${moi?.prenom ?? ''}`;
  const corps = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Prairies//Agenda//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${echap(nom)}`, 'X-WR-TIMEZONE:Europe/Brussels',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H',
    ...evts,
    'END:VCALENDAR',
  ].join('\r\n') + '\r\n';
  return new Response(corps, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="prairies.ics"', 'Cache-Control': 'max-age=900' },
  });
});
