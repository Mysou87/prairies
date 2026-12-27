// Appli « Prairies » : interface.
const S = {
  code: localStorage.getItem('prairies_code') || '',
  moi: localStorage.getItem('prairies_moi') || '',
  vue: sessionStorage.getItem('prairies_vue') || 'accueil',
  chevalId: sessionStorage.getItem('prairies_cheval') || '',
  voirTous: false,
  mois: Dates.aujourdhui().slice(0, 7),
};
const COULEURS = ['#c2410c', '#0369a1', '#7c3aed', '#be185d', '#15803d', '#a16207', '#0f766e', '#b91c1c', '#4338ca', '#57534e'];
const ETATS = { ouverte: 'Ouverte', fermee: 'Fermée' };
const STATUTS = {
  retard: 'En retard', 'rdv-passe': 'RDV passé', bientot: 'À prévoir', rdv: 'RDV fixé',
  ok: 'À jour', inconnu: 'Pas de date', 'non-suivi': 'Au cas par cas',
};
const $ = (s) => document.querySelector(s);
const E = () => Donnees.etat;
const h = echapper;

// ------------------------------------------------------------------ personnes et droits
const moi = () => E().personnes.find((p) => p.id === S.moi);
const estGerante = () => moi() && moi().role === 'gerante';
const estAdmin = () => moi() && moi().admin;
const peutGerer = () => estAdmin() || estGerante(); // ajouter chevaux, personnes, types de soin
// une parcelle : la gérante, les personnes autorisées, et les proprios qui ont un cheval dans cette prairie
const peutModifierParcelle = (p) => estGerante() || (moi() && moi().peut_parcelles)
  || E().chevaux.some((c) => c.actif !== false && c.prairie_id === p.prairie_id && estAMoi(c));
// journal d'une prairie : mêmes personnes que pour ses parcelles
const peutJournal = (prairieId) => peutModifierParcelle({ prairie_id: prairieId });
// foin du râtelier : tout le monde peut encoder (on remplit pour dépanner)
const peutFoin = () => !!moi();
// panier : périodes (fin vide = encore mis)
const periodesPanier = (cid) => E().paniers.filter((x) => x.cheval_id === cid).sort((a, b) => b.debut.localeCompare(a.debut));
const panierActuel = (cid) => {
  const auj = Dates.aujourdhui();
  return E().paniers.find((x) => x.cheval_id === cid && x.debut <= auj && (!x.fin || x.fin >= auj));
};
const textePanier = (cid) => { const p = panierActuel(cid); return p ? `🧺 Panier depuis le ${Dates.court(p.debut)}` : '🧺 Sans panier'; };
const personne = (id) => E().personnes.find((p) => p.id === id);
const proprios = (chevalId) => E().liens.filter((l) => l.cheval_id === chevalId).map((l) => personne(l.personne_id)).filter(Boolean);
const estAMoi = (c) => E().liens.some((l) => l.cheval_id === c.id && l.personne_id === S.moi);
const peutModifierCheval = (c) => estGerante() || estAMoi(c);
const chevauxActifs = () => E().chevaux.filter((c) => c.actif !== false).sort((a, b) => a.nom.localeCompare(b.nom));
const mesChevaux = () => chevauxActifs().filter((c) => estGerante() || estAMoi(c));
const typesActifs = () => E().types.filter((t) => t.actif !== false).sort((a, b) => a.ordre - b.ordre);
const prairiesTriees = () => E().prairies.slice().sort((a, b) => a.ordre - b.ordre);
const prairie = (id) => E().prairies.find((p) => p.id === id);
function couleur(p) {
  if (p.couleur) return p.couleur;
  const i = E().personnes.slice().sort((a, b) => a.cree_le.localeCompare(b.cree_le) || a.prenom.localeCompare(b.prenom)).findIndex((x) => x.id === p.id);
  return COULEURS[i % COULEURS.length];
}
const absentsLe = (date) => E().absences.filter((a) => a.debut <= date && a.fin >= date).map((a) => personne(a.personne_id)).filter(Boolean);

// ------------------------------------------------------------------ cures (CMV, bardane, drainage…)
// Une cure = un produit pour un cheval, du… au… ; « à refaire » chaque année ou tous les 6 mois (printemps + automne).
// espacement : « tous les N mois » (vide = pas de répétition)
const texteEspacement = (n) => (Number(n) === 12 ? 'chaque année' : Number(n) === 1 ? 'tous les mois' : `tous les ${Number(n)} mois`);
const ajouterMois = (t, n) => {
  const d = Dates.versDate(t), j = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(j, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return Dates.versTexte(d);
};
const cures = () => E().cures || [];
const memeProduit = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
// date de la prochaine cure, si elle se répète et qu'aucune cure plus récente du même produit n'est prévue pour ce cheval
function cureAReplanifier(cu) {
  if (!Number(cu.tous_les_mois)) return null;
  if (cures().some((x) => x.id !== cu.id && x.cheval_id === cu.cheval_id && memeProduit(x.produit, cu.produit) && x.debut > cu.debut)) return null;
  return ajouterMois(cu.debut, Number(cu.tous_les_mois));
}
function etatCures(chevaux) {
  const ids = new Set(chevaux.map((c) => c.id));
  const auj = Dates.aujourdhui();
  const l = cures().filter((x) => ids.has(x.cheval_id));
  return {
    enCours: l.filter((x) => x.debut <= auj && x.fin >= auj),
    aVenir: l.filter((x) => x.debut > auj && x.debut <= Dates.ajouter(auj, 30)),
    // rappel 2 semaines avant la date où il faudrait la refaire
    aReplanifier: l.map((x) => ({ ...x, quand: cureAReplanifier(x) })).filter((x) => x.quand && Dates.ajouter(x.quand, -14) <= auj),
  };
}
// regroupe les cures du même produit à la même date (une ligne pour plusieurs chevaux)
function grouperCures(liste, dateDe) {
  const m = new Map();
  liste.forEach((x) => {
    const d = dateDe(x);
    const k = `${x.produit.trim().toLowerCase()}|${d}`;
    const g = m.get(k) || { produit: x.produit.trim(), date: d, debut: x.debut, fin: x.fin, tous_les_mois: Number(x.tous_les_mois) || '', remarque: x.remarque || '', chevaux: [] };
    const c = E().chevaux.find((y) => y.id === x.cheval_id);
    if (c) g.chevaux.push(c);
    m.set(k, g);
  });
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// ------------------------------------------------------------------ électrificateurs (rappel tous les N jours)
const electrificateurs = () => (E().electrificateurs || []).slice().sort((a, b) => a.nom.localeCompare(b.nom));
const prochainElec = (x) => (x.dernier && Number(x.tous_les_jours) ? Dates.ajouter(x.dernier, Number(x.tous_les_jours)) : null);
const peutElec = (x) => peutGerer() || (!!x.prairie_id && peutJournal(x.prairie_id));
// à changer dans les 2 jours (ou en retard)
const elecAFaire = () => electrificateurs().filter((x) => { const p = prochainElec(x); return p && Dates.ajouter(p, -2) <= Dates.aujourdhui(); });

// ------------------------------------------------------------------ réparations (épingle 🔧 sur le plan)
const reparationsOuvertes = () => (E().reparations || []).filter((r) => !r.repare_le).sort((a, b) => a.date.localeCompare(b.date));
function dansPolygone(x, y, forme) {
  const pts = forme.trim().split(/\s+/).map((p) => p.split(',').map(Number));
  let dedans = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}
const prairieAuPoint = (x, y) => { const pa = E().parcelles.find((p) => dansPolygone(x, y, p.forme)); return pa ? pa.prairie_id : null; };

// ------------------------------------------------------------------ travail du cheval (proprios seulement)
// Étape 0 = pas commencé ; chaque bouton = une étape (cumulatif). max = étape « acquis » (comptée dans le bilan).
// grille = [[titre du groupe, [[n°, texte du bouton, couleur]]]] ; les groupes se partagent la ligne selon leur nombre de boutons.
const ETAPES_TRAVAIL = {
  pied: { lib: 'Découverte → acquis', max: 3,
    grille: [['', [[1, 'découverte', 'decouv'], [2, 'répété', 'repet'], [3, 'acquis', 'mait']]]],
    noms: ['Pas commencé', 'En découverte', 'En apprentissage répété', 'Acquis'] },
  cheval: { lib: 'À cheval (avec rênes / sans rênes)', max: 4,
    grille: [['Avec rênes', [[1, 'découverte', 'decouv'], [2, 'maitrisé', 'mait']]], ['Sans rênes', [[3, 'découverte', 'decouv'], [4, 'maitrisé', 'mait']]]],
    noms: ['Pas commencé', 'En découverte avec rênes', 'Maitrisé avec rênes', 'En découverte sans rênes', 'Maitrisé sans rênes'] },
  cheval_renes: { lib: 'Avec rênes seulement (découverte → acquis)', max: 3,
    grille: [['Avec rênes', [[1, 'découverte', 'decouv'], [2, 'répétition', 'repet'], [3, 'acquis', 'mait']]]],
    noms: ['Pas commencé', 'En découverte avec rênes', 'En répétition avec rênes', 'Acquis avec rênes'] },
  balade: { lib: 'Balade (de stressé à calme)', max: 3,
    grille: [['Fait, cheval…', [[1, 'stressé', 'stress'], [2, 'parfois calme', 'decouv'], [3, 'toujours calme', 'mait']]]],
    noms: ['Pas encore fait', 'Fait, cheval stressé', 'Fait, cheval parfois calme', 'Fait, cheval (presque) toujours calme'] },
  vocal: { lib: 'Code vocal (codage → seul)', max: 3,
    grille: [['', [[1, 'codage', 'decouv'], [2, 'avec geste', 'repet'], [3, 'seul', 'mait']]]],
    noms: ['Pas utilisé', 'En codage', 'En apprentissage, avec un code gestuel', 'Fonctionne seul'] },
  duo_pied: { lib: 'Duo à pied (longes → liberté)', max: 4,
    grille: [['', [[1, '2 longes', 'decouv'], [2, '1 longe', 'repet'], [3, 'liberté', 'mait'], [4, 'liberté à distance', 'mait']]]],
    noms: ['Pas commencé', 'Avec 2 longes', 'Avec 1 longe', '2 chevaux en liberté', 'Liberté à distance'] },
  duo_cheval: { lib: 'Duo à cheval (rênes, longe → liberté)', max: 5,
    grille: [['Avec rênes', [[1, 'longe', 'decouv'], [2, 'sans longe', 'repet']]], ['Sans rênes', [[3, 'longe', 'repet'], [4, 'sans longe', 'mait']]], ['Liberté', [[5, 'sans stick', 'mait']]]],
    noms: ['Pas commencé', 'Avec rênes et longe', 'Avec rênes, sans longe', 'Sans rênes, avec longe', 'Sans rênes ni longe', 'En liberté sans stick'] },
  tricks: { lib: 'Tricks (au sol puis à cheval)', max: 5,
    grille: [['', [[1, 'découverte', 'decouv']]], ['Au sol', [[2, 'répété', 'repet'], [3, 'acquis', 'mait']]], ['À cheval', [[4, 'répété', 'repet'], [5, 'acquis', 'mait']]]],
    noms: ['Pas commencé', 'En découverte', 'En apprentissage répété au sol', 'Acquis au sol', 'En apprentissage répété à cheval', 'Acquis à cheval'] },
};
const TYPES_SEANCE = ['Travail à pied', 'Liberté', 'Freestyle', 'Dressage', 'Balade', 'Undemanding time'];
// étapes d'un exercice : les siennes, sinon celles de sa catégorie
const modeObjectif = (o) => o.mode || ((E().travail_categories || []).find((x) => x.id === o.categorie_id) || {}).mode || 'pied';
const voitTravail = (c) => !!c && !!c.travail && estAMoi(c);
const parOrdre = (a, b) => (a.ordre || 0) - (b.ordre || 0) || a.nom.localeCompare(b.nom);
const categoriesTravail = (c) => (E().travail_categories || []).filter((x) => !x.cheval_id || x.cheval_id === c.id).sort(parOrdre);
const objectifsTravail = (c, catId) => (E().travail_objectifs || []).filter((o) => o.categorie_id === catId && (!o.cheval_id || o.cheval_id === c.id)).sort(parOrdre);
const historiqueEtapes = (cid, oid) => (E().travail_etapes || []).filter((x) => x.cheval_id === cid && x.objectif_id === oid)
  .sort((a, b) => a.date.localeCompare(b.date) || String(a.cree_le).localeCompare(String(b.cree_le)));
const etapeActuelle = (cid, oid) => historiqueEtapes(cid, oid).slice(-1)[0] || null;
const seancesTravail = (cid) => (E().travail_seances || []).filter((x) => x.cheval_id === cid).sort((a, b) => b.date.localeCompare(a.date) || String(b.cree_le).localeCompare(String(a.cree_le)));
// commun = géré par l'admin ; perso (pour un seul cheval) = par ses proprios
const peutModifTravail = (x) => (x.cheval_id ? true : estAdmin());
// toucher une étape : on y passe ; retoucher l'étape actuelle : on revient à la précédente. Plusieurs changements le même jour = une seule ligne.
async function changerEtape(c, oid, n) {
  const cur = etapeActuelle(c.id, oid);
  const nouvelle = cur && cur.etape === n ? n - 1 : n;
  const auj = Dates.aujourdhui();
  if (cur && cur.date === auj) await ecrire('pr_travail_etapes', { id: cur.id, etape: nouvelle }, '');
  else await ecrire('pr_travail_etapes', { cheval_id: c.id, objectif_id: oid, etape: nouvelle, date: auj }, '');
}

// ------------------------------------------------------------------ échéances
// rendez-vous pas encore confirmés (aucun soin du même type noté à cette date ou après)
const rdvEnAttente = () => E().rdv.filter((r) => r.genre === 'rappel'
  || !E().soins.some((s) => s.cheval_id === r.cheval_id && s.type_id === r.type_id && s.date >= r.date));
// un nouveau soin remplace les rappels « penser à reprendre RDV » en attente
async function nettoyerRappels(chevalId, typeId) {
  for (const r of E().rdv.filter((x) => x.genre === 'rappel' && x.cheval_id === chevalId && x.type_id === typeId)) {
    await effacer('pr_rdv', r.id, '');
  }
}
async function confirmerRdv(r) {
  await nettoyerRappels(r.cheval_id, r.type_id);
  const c = E().chevaux.find((x) => x.id === r.cheval_id);
  // suite vide : si ce soin n'a pas de rappel automatique, la proprio recevra la question « quand veux-tu un rappel ? »
  await ecrire('pr_soins', { cheval_id: r.cheval_id, type_id: r.type_id, date: r.date, intervenant: '', remarque: r.remarque || '', suite: null, auteur_id: S.moi },
    `a confirmé : ${nomT(r.type_id)} de ${c ? c.nom : '?'} (RDV du ${Dates.court(r.date)})`);
}

// Soins sans rappel automatique, pour lesquels la proprio n'a pas encore choisi de rappel.
function questionsPourMoi() {
  const res = [];
  chevauxActifs().filter(estAMoi).forEach((c) => typesActifs().forEach((t) => {
    if (Soins.delai(c, t) !== 0) return;
    const dernier = E().soins.filter((s) => s.cheval_id === c.id && s.type_id === t.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!dernier || dernier.suite) return;
    if (E().rdv.some((r) => r.cheval_id === c.id && r.type_id === t.id && r.date > dernier.date)) return;
    res.push({ cheval: c, type: t, soin: dernier });
  }));
  return res;
}
const CHOIX_RAPPEL = [['42', '6 sem.'], ['61', '2 mois'], ['91', '3 mois'], ['183', '6 mois'], ['365', '1 an']];
async function choisirSuite(soinId, valeur) {
  const s = E().soins.find((x) => x.id === soinId);
  const c = E().chevaux.find((x) => x.id === s.cheval_id);
  if (valeur === 'aucun') {
    await ecrire('pr_soins', { id: s.id, suite: 'aucun' }, `ne veut pas de rappel pour : ${nomT(s.type_id)} de ${c.nom}`);
    return;
  }
  const date = /^\d{4}-/.test(valeur) ? valeur : Dates.ajouter(s.date, Number(valeur));
  await ecrire('pr_rdv', { cheval_id: s.cheval_id, type_id: s.type_id, date, genre: 'rappel', remarque: '', auteur_id: S.moi },
    `a demandé un rappel ${nomT(s.type_id)} pour ${c.nom} vers le ${Dates.court(date)}`);
  await ecrire('pr_soins', { id: s.id, suite: 'rappel' }, '');
}

function alertes(chevaux) {
  const auj = Dates.aujourdhui();
  const res = [];
  chevaux.forEach((c) => typesActifs().forEach((t) => {
    const e = Soins.echeance(E(), c, t);
    const garder = ['retard', 'rdv-passe', 'bientot'].includes(e.statut) || (e.statut === 'rdv' && Dates.ecart(auj, e.date) <= 30);
    if (!garder) return;
    const absents = e.date ? proprios(c.id).filter((p) => absentsLe(e.date < auj ? auj : e.date).includes(p)) : [];
    res.push({ cheval: c, type: t, e, absents });
  }));
  return res.sort((a, b) => (a.e.date || '').localeCompare(b.e.date || ''));
}
const nbCloche = () => alertes(mesChevaux()).filter((a) => a.e.statut !== 'rdv' || Dates.ecart(Dates.aujourdhui(), a.e.date) <= 7).length
  + questionsPourMoi().length
  + etatCures(mesChevaux()).aReplanifier.length
  + elecAFaire().filter(peutElec).length;

// RDV à venir de l'accueil : une ligne par jour et par pro (comme dans le calendrier), avec tous les chevaux concernés
function carteRdvGroupes(liste) {
  const groupes = new Map();
  liste.forEach((a) => {
    const cle = `${a.e.date}|${proDuType(a.type.id)}`;
    const g = groupes.get(cle) || { date: a.e.date, pro: proDuType(a.type.id), chevaux: new Map(), types: new Set(), absents: new Set() };
    g.chevaux.set(a.cheval.id, a.cheval.nom); g.types.add(a.type.nom); a.absents.forEach((p) => g.absents.add(p.prenom));
    groupes.set(cle, g);
  });
  return [...groupes.values()].map((g) => {
    const ids = [...g.chevaux.keys()];
    return `<div class="alerte s-rdv"${ids.length === 1 ? ` data-cheval="${ids[0]}"` : ''}>
      <strong>${h(g.pro)}</strong> · ${Dates.court(g.date)} <span class="gris">(${Dates.relatif(g.date)})</span><br>
      <span>${[...g.chevaux.values()].sort().map(h).join(', ')} : ${[...g.types].map(h).join(', ')}</span>
      ${g.absents.size ? `<div class="attention">⚠️ ${[...g.absents].map(h).join(', ')} absente à cette date</div>` : ''}
    </div>`;
  }).join('');
}

function phraseAlerte(a) {
  const e = a.e;
  if (e.statut === 'retard') return `en retard (échéance le ${Dates.court(e.date)}${e.limite !== e.date ? `, marge jusqu'au ${Dates.court(e.limite)}` : ''})`;
  if (e.rappel) return `rappel : penser à prendre rendez-vous (prévu vers le ${Dates.court(e.date)})`;
  if (e.statut === 'bientot' && e.date < Dates.aujourdhui()) return `à faire : échéance le ${Dates.court(e.date)}, marge jusqu'au ${Dates.court(e.limite)}`;
  if (e.statut === 'bientot') return `à prévoir vers le ${Dates.court(e.date)} (${Dates.relatif(e.date)})`;
  if (e.statut === 'rdv') return `RDV le ${Dates.court(e.date)} (${Dates.relatif(e.date)})`;
  if (e.statut === 'rdv-passe') return `RDV du ${Dates.court(e.date)} (coche « Fait ? » pour le noter dans le carnet)`;
  return '';
}

// ------------------------------------------------------------------ écriture
async function ecrire(table, ligne, action) {
  try { return await Donnees.enregistrer(S.code, S.moi, table, ligne, action); }
  catch (err) { alert('Enregistrement impossible : ' + err.message); throw err; }
}
async function effacer(table, id, action) {
  try { await Donnees.supprimer(S.code, S.moi, table, id, action); }
  catch (err) { alert('Suppression impossible : ' + err.message); throw err; }
}

// ------------------------------------------------------------------ fenêtre modale
let validerModal = null;
function ouvrirModal(titre, corps, valider, options = {}) {
  validerModal = valider;
  $('#modal-titre').textContent = titre;
  $('#modal-corps').innerHTML = corps;
  $('#modal-valider').textContent = options.texteValider || 'Enregistrer';
  $('#modal-valider').hidden = !valider;
  $('#modal-supprimer').hidden = !options.supprimer;
  $('#modal-supprimer').onclick = options.supprimer ? async () => {
    if (!confirm(options.confirmation || 'Supprimer ?')) return;
    try { await options.supprimer(); fermerModal(); rendre(); } catch (e) { /* message déjà affiché */ }
  } : null;
  $('#modal').hidden = false;
  if (options.apres) options.apres($('#modal-corps'));
  const premier = $('#modal-corps').querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select');
  if (premier && !options.pasDeFocus) premier.focus();
}
function fermerModal() { $('#modal').hidden = true; validerModal = null; }

// ------------------------------------------------------------------ navigation
// « Plus » regroupe Absences, Pros et Réglages (moins consultés) ; on revient au dernier sous-onglet ouvert.
const SOUS_PLUS = [['absences', '📅 Calendrier'], ['pros', '📞 Pros'], ['plus', '⚙️ Réglages']];
const estSousPlus = (v) => SOUS_PLUS.some(([k]) => k === v);
function ongletsPlus() {
  return `<div class="onglets">${SOUS_PLUS.map(([k, lib]) => `<button class="${S.vue === k ? 'on' : ''}" data-vue="${k}">${lib}</button>`).join('')}</div>`;
}
function aller(vue, chevalId) {
  if (vue === 'menu-plus') vue = sessionStorage.getItem('prairies_plus') || 'absences';
  if (estSousPlus(vue)) sessionStorage.setItem('prairies_plus', vue);
  S.vue = vue;
  if (chevalId !== undefined) S.chevalId = chevalId;
  sessionStorage.setItem('prairies_vue', S.vue);
  sessionStorage.setItem('prairies_cheval', S.chevalId);
  rendre();
  window.scrollTo(0, 0);
}

function rendre() {
  if (!moi()) return ecranChoixNom();
  $('#ecran-connexion').hidden = true;
  $('#appli').hidden = false;
  $('#bandeau-demo').hidden = !Donnees.DEMO;
  $('#qui').textContent = moi().prenom;
  const n = nbCloche();
  $('#cloche-nb').textContent = n;
  $('#cloche-nb').hidden = n === 0;
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('actif', b.dataset.vue === (S.vue === 'fiche' ? 'chevaux' : estSousPlus(S.vue) ? 'menu-plus' : S.vue)));
  const vues = { accueil: vueAccueil, chevaux: vueChevaux, fiche: vueFiche, prairies: vuePrairies, foin: vueFoin, absences: vueAbsences, pros: vuePros, plus: vuePlus };
  $('#contenu').innerHTML = (estSousPlus(S.vue) ? ongletsPlus() : '') + (vues[S.vue] || vueAccueil)();
  brancher();
}

// ------------------------------------------------------------------ ACCUEIL
function vueAccueil() {
  const liste = alertes(S.voirTous ? chevauxActifs() : mesChevaux());
  const groupes = [
    ['retard', 'En retard'], ['rdv-passe', 'Rendez-vous passés'], ['bientot', 'À prévoir bientôt'], ['rdv', 'Rendez-vous à venir (30 jours)'],
  ];
  const questions = questionsPourMoi();
  let html = questions.length ? `<section class="carte question"><h2>❓ Quand veux-tu un rappel ?</h2>
    ${questions.map((q) => `<div class="q-ligne"><div><strong>${h(q.cheval.nom)}</strong> · ${h(q.type.nom)} fait le ${Dates.court(q.soin.date)}</div>
      <div class="q-choix">${CHOIX_RAPPEL.map(([j, lib]) => `<button class="btn secondaire petit-btn" data-action="suite" data-id="${q.soin.id}" data-valeur="${j}">${lib}</button>`).join('')}
      <button class="btn secondaire petit-btn" data-action="suite" data-id="${q.soin.id}" data-valeur="date">Autre date</button>
      <button class="btn secondaire petit-btn" data-action="suite" data-id="${q.soin.id}" data-valeur="aucun">Pas de rappel</button></div></div>`).join('')}
  </section>` : '';
  html += `<section class="carte">
    <div class="titre-ligne"><h2>Échéances</h2>
      <div class="bascule"><button data-action="voir-mes" class="${S.voirTous ? '' : 'on'}">${estGerante() ? 'Tous' : 'Mes chevaux'}</button>${estGerante() ? '' : `<button data-action="voir-tous" class="${S.voirTous ? 'on' : ''}">Tous</button>`}</div>
    </div>
    <div class="boutons"><button class="btn" data-action="passage">+ Soins faits (plusieurs chevaux)</button>
    <button class="btn secondaire" data-action="rdv">+ Fixer un rendez-vous</button>
    <button class="btn secondaire" data-action="cure">+ Planifier une cure</button></div>`;
  if (!liste.length) html += '<p class="vide">Rien à signaler. 🎉</p>';
  const auj = Dates.aujourdhui();
  groupes.forEach(([st, titre]) => {
    const g = liste.filter((a) => a.e.statut === st);
    if (!g.length) return;
    if (st === 'rdv') { html += `<h3>${titre}</h3>` + carteRdvGroupes(g); return; }
    html += `<div class="titre-ligne"><h3>${titre}</h3>${st === 'rdv-passe' && g.length > 1 ? '<button class="lien" data-action="confirmer-tout">✓ Tout confirmer</button>' : ''}</div>` + g.map((a) => `
      <div class="alerte s-${st}" data-cheval="${a.cheval.id}">
        ${a.e.rdv && a.e.date <= auj ? `<label class="case-fait" data-action="confirmer" data-id="${a.e.rdv.id}"><input type="checkbox"> Fait ?</label>` : ''}
        <strong>${h(a.cheval.nom)}</strong> · ${h(a.type.nom)}<br>
        <span>${phraseAlerte(a)}</span>
        ${a.absents.length ? `<div class="attention">⚠️ ${a.absents.map((p) => h(p.prenom)).join(', ')} absente à cette date</div>` : ''}
      </div>`).join('');
  });
  html += '</section>';
  html += carteCures() + carteEntretien();

  const infos = E().infos.slice().sort((a, b) => b.cree_le.localeCompare(a.cree_le));
  html += `<section class="carte"><h2>Fil d'infos</h2>
    <form id="form-info"><textarea name="texte" rows="2" placeholder="Une info pour tout le monde (clôture, foin, vétérinaire…)" required></textarea>
    <button class="btn">Publier</button></form>
    ${infos.length ? infos.map((i) => {
      const p = personne(i.auteur_id);
      const supp = estGerante() || i.auteur_id === S.moi;
      return `<div class="info"><div class="info-tete"><span class="pastille" style="background:${p ? couleur(p) : '#999'}"></span>
        <strong>${h(p ? p.prenom : '?')}</strong> <span class="gris">${Dates.horodatage(i.cree_le)}</span>
        ${supp ? `<button class="lien-x" data-action="suppr-info" data-id="${i.id}" title="Supprimer">✕</button>` : ''}</div>
        <div class="info-texte">${h(i.texte).replace(/\n/g, '<br>')}</div></div>`;
    }).join('') : '<p class="vide">Pas encore de message.</p>'}
  </section>`;
  return html;
}

// Cures de l'accueil : en cours, qui commencent bientôt, à replanifier (cures répétées)
let REPLANIFS = []; // groupes « à replanifier » de l'affichage en cours (bouton « Planifier »)
function carteCures() {
  const { enCours, aVenir, aReplanifier } = etatCures(S.voirTous ? chevauxActifs() : mesChevaux());
  if (!enCours.length && !aVenir.length && !aReplanifier.length) return '';
  const noms = (g) => g.chevaux.map((c) => c.nom).sort().map(h).join(', ');
  const ligne = (g, texte, fin = '') => `<div class="journal"><span>💊 <strong>${h(g.produit)}</strong> · ${noms(g)}<br><span class="gris">${texte}${g.remarque ? ` · ${h(g.remarque)}` : ''}</span></span>${fin}</div>`;
  REPLANIFS = grouperCures(aReplanifier, (x) => x.quand);
  let html = '<section class="carte"><h2>💊 Cures</h2>';
  const enC = grouperCures(enCours, (x) => x.fin);
  if (enC.length) html += '<h3>En cours</h3>' + enC.map((g) => ligne(g, `jusqu'au ${Dates.court(g.fin)} (${Dates.relatif(g.fin)})`)).join('');
  const av = grouperCures(aVenir, (x) => x.debut);
  if (av.length) html += '<h3>Bientôt</h3>' + av.map((g) => ligne(g, `du ${Dates.court(g.debut)} au ${Dates.court(g.fin)} (${Dates.relatif(g.debut)})`)).join('');
  if (REPLANIFS.length) {
    html += '<h3>À replanifier</h3>' + REPLANIFS.map((g, i) => ligne(g, `à refaire vers le ${Dates.court(g.date)} (${texteEspacement(g.tous_les_mois)})`,
      `<button class="btn secondaire petit-btn" data-action="replanifier-cure" data-i="${i}">Planifier</button>`)).join('');
  }
  return html + '</section>';
}

// Électrificateur : une ligne (accueil et onglet Prairies), avec la case « Changé ? »
function ligneElec(x, avecModif) {
  const auj = Dates.aujourdhui();
  const p = prochainElec(x);
  const pr = prairie(x.prairie_id);
  const texte = !x.dernier ? 'date du dernier changement pas encore notée'
    : `changé le ${Dates.court(x.dernier)} · prochain le ${Dates.court(p)} (${Dates.relatif(p)})`;
  return `<div class="journal"><span>🔋 <strong>${h(x.nom)}</strong>${pr ? ` <span class="gris petit">${h(pr.nom)}</span>` : ''}<br>
    <span class="${p && p <= auj ? 'en-retard' : 'gris'}">${texte}</span>${x.remarque ? `<br><span class="gris petit">${h(x.remarque)}</span>` : ''}</span>
    ${peutElec(x) ? `<label class="case-fait" data-action="elec-change" data-id="${x.id}"><input type="checkbox"> Changé${' '}?</label>` : ''}
    ${avecModif && peutGerer() ? `<button class="lien-x" data-action="electrif" data-id="${x.id}" title="Modifier">✏️</button>` : ''}</div>`;
}
function ligneReparation(r) {
  const pr = prairie(r.prairie_id);
  const p = personne(r.auteur_id);
  return `<div class="journal"><span>🔧 <strong>${h(r.texte)}</strong><br>
    <span class="gris">${pr ? h(pr.nom) + ' · ' : ''}signalé le ${Dates.court(r.date)}${p ? ' par ' + h(p.prenom) : ''}</span></span>
    <label class="case-fait" data-action="repare" data-id="${r.id}"><input type="checkbox"> Réparé${' '}?</label>
    <button class="lien-x" data-action="reparation" data-id="${r.id}" title="Modifier">✏️</button></div>`;
}
// Accueil : électrificateurs à changer + choses à réparer
function carteEntretien() {
  const el = elecAFaire().filter(peutElec);
  const rep = reparationsOuvertes();
  if (!el.length && !rep.length) return '';
  const resume = [el.length ? `${el.length} électrificateur${el.length > 1 ? 's' : ''} à changer` : '', rep.length ? `${rep.length} à réparer` : ''].filter(Boolean).join(' · ');
  return `<details class="carte pliable" data-pli="entretien" ${prairiesOuvertes().includes('entretien') ? 'open' : ''}>
    <summary><h2>🛠️ Entretien des prairies</h2><span class="gris petit">${resume}</span></summary>
    ${el.length ? '<h3>Électrificateurs à changer</h3>' + el.map((x) => ligneElec(x, false)).join('') : ''}
    ${rep.length ? '<h3>À réparer</h3>' + rep.map(ligneReparation).join('') : ''}
  </details>`;
}

// ------------------------------------------------------------------ CHEVAUX
function pireStatut(c) {
  const ordre = ['retard', 'rdv-passe', 'bientot', 'rdv'];
  const st = typesActifs().map((t) => Soins.echeance(E(), c, t).statut);
  return ordre.find((o) => st.includes(o)) || 'ok';
}
function vueChevaux() {
  let html = '';
  prairiesTriees().forEach((pr) => {
    const ch = chevauxActifs().filter((c) => c.prairie_id === pr.id);
    html += `<section class="carte"><h2>${h(pr.nom)}</h2>${ch.length ? '' : '<p class="vide">Aucun cheval.</p>'}<div class="grille-chevaux">` +
      ch.map((c) => {
        const st = pireStatut(c);
        return `<button class="cheval ${estAMoi(c) ? 'a-moi' : ''}" data-cheval="${c.id}">
          <span class="point s-${st}" title="${STATUTS[st]}"></span>
          <strong>${h(c.nom)}</strong>${panierActuel(c.id) ? ' <span title="Panier">🧺</span>' : ''}${c.horseid === 'non' ? ' <span title="HorseID pas en ordre">⚠️</span>' : ''}
          <span class="gris">${proprios(c.id).map((p) => h(p.prenom)).join(', ')}</span></button>`;
      }).join('') + '</div></section>';
  });
  const sans = chevauxActifs().filter((c) => !prairie(c.prairie_id));
  if (sans.length) html += `<section class="carte"><h2>Sans prairie</h2><div class="grille-chevaux">${sans.map((c) => `<button class="cheval" data-cheval="${c.id}"><strong>${h(c.nom)}</strong></button>`).join('')}</div></section>`;
  if (peutGerer()) html += '<button class="btn secondaire" data-action="nouveau-cheval">+ Ajouter un cheval</button>';
  return html;
}

function vueFiche() {
  const c = E().chevaux.find((x) => x.id === S.chevalId);
  if (!c) { S.vue = 'chevaux'; return vueChevaux(); }
  const modif = peutModifierCheval(c);
  const pr = prairie(c.prairie_id);
  const champ = (lib, v) => v ? `<div class="champ"><span class="gris">${lib}</span><div>${h(v).replace(/\n/g, '<br>')}</div></div>` : '';
  const identite = [['Arrivée à l\'écurie', c.arrivee ? Dates.long(c.arrivee) : ''], ['Race', c.race], ['Robe', c.robe], ['Sexe', c.sexe], ['Naissance', c.naissance], ['N° de puce', c.puce], ['Passeport', c.passeport]]
    .map(([l, v]) => champ(l, v)).join('');

  const lignesSoins = typesActifs().map((t) => {
    const e = Soins.echeance(E(), c, t);
    const prochaine = e.statut === 'non-suivi' ? '—' : e.date ? Dates.court(e.date) : '?';
    return `<tr><td>${h(t.nom)}<div class="gris petit">${e.delai === 0 ? (e.rappel ? 'rappel choisi' : 'rappel au cas par cas') : 'tous les ' + Delais.texte(e.delai)}</div></td>
      <td class="date">${e.dernier ? Dates.court(e.dernier) : '—'}</td><td class="date">${prochaine}</td>
      <td><span class="etiquette s-${e.statut}">${STATUTS[e.statut]}</span></td></tr>`;
  }).join('');

  const auj = Dates.aujourdhui();
  const journal = [
    ...E().soins.filter((s) => s.cheval_id === c.id).map((s) => ({ ...s, genre: 'soin' })),
    ...rdvEnAttente().filter((r) => r.cheval_id === c.id).map((r) => ({ ...r, estRappel: r.genre === 'rappel', genre: 'rdv' })),
    ...(E().notes_chevaux || []).filter((n) => n.cheval_id === c.id).map((n) => ({ ...n, genre: 'note' })),
    ...cures().filter((x) => x.cheval_id === c.id).map((x) => ({ ...x, date: x.debut, genre: 'cure' })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const texteJournal = (j) => {
    if (j.genre === 'note') return `<span>📝 <span class="note-texte">${h(j.texte).replace(/\n/g, '<br>')}</span></span>`;
    if (j.genre === 'cure') {
      return `<span>💊 <strong>Cure ${h(j.produit)}</strong> jusqu'au ${Dates.court(j.fin)}${Number(j.tous_les_mois) ? ` · à refaire ${texteEspacement(j.tous_les_mois)}` : ''}${j.remarque ? `<br><span class="gris">${h(j.remarque)}</span>` : ''}</span>`;
    }
    return `<span><strong>${j.genre === 'rdv' ? (j.estRappel ? '⏰ Rappel ' : '📅 RDV ') : ''}${h(nomType(j.type_id))}</strong>${j.intervenant ? ' · ' + h(j.intervenant) : ''}${j.remarque ? `<br><span class="gris">${h(j.remarque)}</span>` : ''}</span>`;
  };
  const nomType = (id) => { const t = E().types.find((x) => x.id === id); return t ? t.nom : '?'; };
  const pan = panierActuel(c.id);
  const periodes = periodesPanier(c.id);
  const onglet = voitTravail(c) && sessionStorage.getItem('prairies_onglet_cheval') === 'travail' ? 'travail' : 'fiche';
  const onglets = voitTravail(c) ? `<div class="onglets">${[['fiche', '📋 Fiche'], ['travail', '🏇 Travail']].map(([k, lib]) => `<button class="${onglet === k ? 'on' : ''}" data-action="onglet-cheval" data-onglet="${k}">${lib}</button>`).join('')}</div>` : '';
  if (onglet === 'travail') return `<button class="retour" data-vue="chevaux">← Tous les chevaux</button>
    <h2 class="nom-cheval titre-travail">${h(c.nom)}</h2>${onglets}${vueTravail(c)}`;

  return `<button class="retour" data-vue="chevaux">← Tous les chevaux</button>
  ${onglets}
  <section class="carte">
    <h2 class="nom-cheval">${h(c.nom)} ${pan ? '<span class="etiquette s-rdv">🧺 Panier</span>' : ''}</h2>
    <p class="gris">${pr ? h(pr.nom) + texteSejour(c) : 'Sans prairie'} · ${proprios(c.id).map((p) => h(p.prenom)).join(', ') || 'pas de proprio'}</p>
    ${pan ? `<p>🧺 Panier depuis le ${Dates.court(pan.debut)}${pan.fin ? `, à enlever le ${Dates.court(pan.fin)}` : ''}</p>` : ''}
    ${texteHorseid(c)}
    ${foinCheval(c)}
    ${modif ? `<div class="boutons">
      <button class="btn" data-action="soin" data-id="${c.id}">+ Soin fait</button>
      <button class="btn" data-action="rdv" data-id="${c.id}">+ Rendez-vous</button>
      <button class="btn secondaire" data-action="note-cheval" data-cheval-id="${c.id}">📝 Note</button>
      <button class="btn secondaire" data-action="cure-cheval" data-cheval-id="${c.id}">💊 Cure</button>
      <button class="btn secondaire" data-action="panier" data-id="${c.id}">🧺 Panier</button>
      <button class="btn secondaire" data-action="modifier-cheval" data-id="${c.id}">✏️ Fiche</button>
      ${estAMoi(c) && !c.travail ? `<button class="btn secondaire" data-action="activer-travail" data-id="${c.id}">🏇 Suivi du travail</button>` : ''}
    </div>` : '<p class="gris petit">Lecture seule : seules ses proprios et la gérante peuvent modifier cette fiche.</p>'}
  </section>
  <section class="carte"><div class="titre-ligne"><h2>Soins</h2>${modif ? `<button class="lien" data-action="delais" data-id="${c.id}">Régler les délais</button>` : ''}</div>
    <table class="soins"><colgroup><col style="width:33%"><col style="width:22%"><col style="width:21%"><col style="width:24%"></colgroup><thead><tr><th>Soin</th><th>Dernier</th><th>Prochain</th><th></th></tr></thead><tbody>${lignesSoins}</tbody></table>
  </section>
  <section class="carte"><h2>Informations</h2>
    ${identite || ''}${champ('Santé (allergies, traitements, antécédents)', c.sante)}${champ('Ration et compléments', c.ration)}
    ${champ('Contacts (véto, maréchal, dentiste, ostéo…)', c.contacts)}${champ('Remarques', c.remarques)}
    ${!identite && !c.sante && !c.ration && !c.contacts && !c.remarques ? '<p class="vide">Fiche encore vide.</p>' : ''}
  </section>
  <section class="carte"><h2>Carnet</h2>
    ${journal.length ? journal.map((j) => `<div class="journal ${j.genre}">
      <span class="date">${Dates.court(j.date)}</span>
      ${texteJournal(j)}
      ${j.genre === 'rdv' && !j.estRappel && j.date <= auj ? `<label class="case-fait" data-action="confirmer" data-id="${j.id}"><input type="checkbox"> Fait ?</label>` : ''}
      ${modif ? `<button class="lien-x" data-action="modifier-${j.genre}" data-id="${j.id}" title="Modifier ou supprimer">✏️</button>` : ''}
    </div>`).join('') : '<p class="vide">Rien dans le carnet.</p>'}
  </section>
  <section class="carte"><div class="titre-ligne"><h2>Panier</h2>${modif ? `<button class="lien" data-action="panier" data-id="${c.id}">${pan && !pan.fin ? 'Enlever le panier' : 'Mettre le panier'}</button>` : ''}</div>
    ${periodes.length ? periodes.map((p) => `<div class="journal"><span>🧺 du <strong>${Dates.court(p.debut)}</strong> ${p.fin ? `au <strong>${Dates.court(p.fin)}</strong> <span class="gris">(${Dates.ecart(p.debut, p.fin) + 1} jours)</span>` : '<span class="gris">… encore mis</span>'}
      ${p.remarque ? `<br><span class="gris">${h(p.remarque)}</span>` : ''}</span>
      ${modif ? `<button class="lien" data-action="periode-panier" data-id="${p.id}">✏️</button>` : ''}</div>`).join('') : '<p class="vide">Jamais de panier noté.</p>'}
  </section>
  <section class="carte"><div class="titre-ligne"><h2>Absences</h2>${modif ? `<button class="lien" data-action="absence-cheval" data-cheval-id="${c.id}">+ Ajouter</button>` : ''}</div>
    <p class="gris petit">Stage, clinique… : le cheval n'est dans aucune prairie ces jours-là (compte pour le calcul du foin).</p>
    ${absencesCheval(c.id).map((a) => `<div class="journal"><span>🚚 ${a.debut === a.fin ? `le <strong>${Dates.court(a.debut)}</strong>` : `du <strong>${Dates.court(a.debut)}</strong> au <strong>${Dates.court(a.fin)}</strong>`} <span class="gris">(${Dates.ecart(a.debut, a.fin) + 1} jour${a.debut === a.fin ? '' : 's'})</span>${a.motif ? ` · ${h(a.motif)}` : ''}</span>
      ${modif ? `<button class="lien-x" data-action="absence-cheval" data-cheval-id="${c.id}" data-id="${a.id}">✏️</button>` : ''}</div>`).join('') || '<p class="vide">Aucune absence notée.</p>'}
  </section>
  ${peutGerer() ? `<button class="btn danger" data-action="suppr-cheval" data-id="${c.id}">Retirer ce cheval de l'appli</button>` : ''}`;
}

// Onglet « Travail » de la fiche : séances + catégories d'objectifs (visible par les proprios du cheval seulement)
function vueTravail(c) {
  const seances = seancesTravail(c.id);
  const mois = Dates.aujourdhui().slice(0, 7);
  const duMois = seances.filter((s) => s.date.startsWith(mois));
  const montrees = S.toutesSeances ? seances : seances.slice(0, 5);
  let html = `<p class="gris petit">🔒 Visible seulement par ${proprios(c.id).length > 1 ? 'les proprios' : 'la proprio'} de ${h(c.nom)}.</p>
  <!--CARTES-->
  <section class="carte"><div class="titre-ligne"><h2>Séances</h2><button class="lien" data-action="seance" data-cheval-id="${c.id}">+ Noter une séance</button></div>
    <p class="gris petit">Ce mois-ci : ${duMois.length} séance${duMois.length > 1 ? 's' : ''}</p>
    ${montrees.map((s) => `<div class="journal"><span class="date">${Dates.court(s.date)}</span>
      <span><strong>${h(s.type || 'Séance')}</strong>${s.remarque ? `<br><span class="gris">${h(s.remarque).replace(/\n/g, '<br>')}</span>` : ''}</span>
      <button class="lien-x" data-action="seance" data-cheval-id="${c.id}" data-id="${s.id}" title="Modifier">✏️</button></div>`).join('') || '<p class="vide">Aucune séance notée.</p>'}
    ${seances.length > 5 ? `<button class="lien" data-action="toutes-seances">${S.toutesSeances ? 'Voir moins' : `Voir les ${seances.length} séances`}</button>` : ''}
  </section>`;
  const cats = categoriesTravail(c);
  const bilan = (objs) => {
    const et = objs.map((o) => [(etapeActuelle(c.id, o.id) || {}).etape || 0, (ETAPES_TRAVAIL[modeObjectif(o)] || ETAPES_TRAVAIL.pied).max]);
    const m = et.filter(([e, max]) => e >= max).length, enc = et.filter(([e, max]) => e > 0 && e < max).length;
    return objs.length ? `${m} acquis${enc ? `, ${enc} en cours` : ''} sur ${objs.length}` : 'vide';
  };
  const ouvert = (k) => (prairiesOuvertes().includes(k) ? 'open' : '');
  // un tableau par série d'exercices ayant les mêmes étapes : une ligne par exercice, une case par étape (cumulatif)
  // origine : rappeler sous le nom d'où vient l'exercice (cartes d'objectifs)
  const tableau = (objs, sansJeu, origine) => {
    const series = [];
    objs.forEach((o) => { const m = modeObjectif(o); if (!series.length || series[series.length - 1].m !== m) series.push({ m, l: [] }); series[series.length - 1].l.push(o); });
    return series.map(({ m, l }) => {
      const def = ETAPES_TRAVAIL[m] || ETAPES_TRAVAIL.pied;
      const nb = def.grille.reduce((s, [, bs]) => s + bs.length, 0);
      const deuxEtages = def.grille.some(([g]) => g);
      const tete = deuxEtages
        ? `<tr><th class="nom" rowspan="2"></th>${def.grille.map(([g, bs]) => (g ? `<th class="groupe" colspan="${bs.length}">${h(g)}</th>` : bs.map(([, lib]) => `<th rowspan="2">${h(lib)}</th>`).join(''))).join('')}</tr>
           <tr>${def.grille.filter(([g]) => g).map(([, bs]) => bs.map(([, lib]) => `<th>${h(lib)}</th>`).join('')).join('')}</tr>`
        : `<tr><th class="nom"></th>${def.grille.map(([, bs]) => bs.map(([, lib]) => `<th>${h(lib)}</th>`).join('')).join('')}</tr>`;
      let jeuPrec = null;
      const lignes = l.map((o) => {
        const cur = etapeActuelle(c.id, o.id), e = cur ? cur.etape : 0;
        const inter = !sansJeu && !origine && o.jeu && o.jeu !== jeuPrec ? `<tr class="jeu"><td colspan="${nb + 1}"><span class="jeu">${h(o.jeu)}</span></td></tr>` : '';
        jeuPrec = o.jeu;
        const cases = def.grille.map(([, bs]) => bs.map(([n]) => `<td class="case"><button class="case-etape ${e >= n ? 'on' : ''}" data-action="etape" data-cheval-id="${c.id}" data-id="${o.id}" data-n="${n}" title="${h(def.noms[n])}" aria-label="${h(def.noms[n])}" aria-pressed="${e >= n}"></button></td>`).join('')).join('');
        const d = origine ? origineExo(o) : '';
        return `${inter}<tr${e >= def.max ? ' class="acquis"' : ''}><td class="nom"><button class="obj-nom" data-action="objectif" data-cheval-id="${c.id}" data-id="${o.id}">${codeVocal(c, o) ? `<span class="code-vocal">« ${h(codeVocal(c, o))} »</span> ` : ''}${h(o.nom)}${o.cheval_id ? ' <span class="etiquette perso">perso</span>' : ''}${cur && e > 0 || d ? `<span class="date">${d ? `<span class="jeu">${h(d)}</span> ` : ''}${cur && e > 0 ? `${e >= def.max ? 'acquis ' : ''}le ${Dates.court(cur.date)}` : ''}</span>` : ''}</button></td>${cases}</tr>`;
      }).join('');
      return `<table class="etapes">${tete}${lignes}</table>`;
    }).join('');
  };
  // cartes « objectifs du moment » (en haut de l'onglet)
  const cartes = cartesTravail(c.id);
  html = html.replace('<!--CARTES-->', () => `<div class="titre-ligne"><h2>🎯 Objectifs du moment</h2><button class="lien" data-action="carte-travail" data-cheval-id="${c.id}">+ Nouvelle carte</button></div>
    ${cartes.map((k) => { const l = exosCarte(c, k); return `<section class="carte focus">
      <div class="titre-ligne"><h3>${h(k.nom)}</h3><span><span class="gris petit">${bilan(l)}</span> <button class="lien-x" data-action="carte-travail" data-cheval-id="${c.id}" data-id="${k.id}" title="Modifier la carte">✏️</button></span></div>
      ${l.length ? tableau(l, true, true) : '<p class="vide">Aucun exercice : touche ✏️ pour en choisir.</p>'}
    </section>`; }).join('') || '<p class="gris petit">Choisis quelques exercices à travailler ces prochaines séances : ils s\'afficheront ici.</p>'}`);
  html += cats.map((cat) => {
    const objs = objectifsTravail(c, cat.id);
    // sous-menus Level 1 à 4 (+ « Sans level ») ; sans aucun level : sous-menus par groupe (badge) s'il y en a plusieurs, sinon liste directe
    const niveaux = [1, 2, 3, 4, null].map((n) => ({ n, l: objs.filter((o) => (Number(o.niveau) || null) === n) })).filter((x) => x.l.length);
    const groupes = [...new Set(objs.map((o) => o.jeu || ''))];
    const contenu = !objs.length ? '<p class="vide">Aucun exercice dans cette catégorie.</p>'
      : niveaux.length === 1 && niveaux[0].n === null && groupes.length > 1 ? groupes.map((g, i) => { const l = objs.filter((o) => (o.jeu || '') === g), k = `tgrp-${cat.id}-${i}`; return `<details class="pliable sous" data-pli="${k}" ${ouvert(k)}>
          <summary><h3>${h(g || 'Autres')}</h3><span class="gris petit">${bilan(l)}</span></summary>${tableau(l, true)}</details>`; }).join('')
      : niveaux.length === 1 && niveaux[0].n === null ? tableau(niveaux[0].l)
        : niveaux.map(({ n, l }) => { const k = `tniv-${cat.id}-${n || 0}`; return `<details class="pliable sous" data-pli="${k}" ${ouvert(k)}>
          <summary><h3>${n ? 'Level ' + n : 'Sans level'}</h3><span class="gris petit">${bilan(l)}</span></summary>${tableau(l)}</details>`; }).join('');
    return `<details class="carte pliable" data-pli="tcat-${cat.id}" ${ouvert('tcat-' + cat.id)}>
      <summary><h2>${h(cat.nom)}</h2><span class="gris petit">${cat.cheval_id ? 'perso · ' : ''}${bilan(objs)}</span></summary>
      ${contenu}
      <div class="titre-ligne"><button class="lien" data-action="objectif" data-cheval-id="${c.id}" data-cat="${cat.id}">+ Ajouter un exercice</button>
        ${peutModifTravail(cat) ? `<button class="lien" data-action="categorie" data-cheval-id="${c.id}" data-id="${cat.id}">✏️ Catégorie</button>` : ''}</div>
    </details>`;
  }).join('') || '<section class="carte"><p class="vide">Aucune catégorie pour l\'instant.</p></section>';
  html += `<button class="btn secondaire" data-action="categorie" data-cheval-id="${c.id}">+ Nouvelle catégorie</button>
    <p class="gris petit">Coche une étape (celles d'avant se cochent aussi) ; décoche-la pour revenir en arrière. Touche le nom d'un exercice pour voir son historique.</p>`;
  return html;
}

// ------------------------------------------------------------------ PRAIRIES
function centre(forme) {
  const pts = forme.trim().split(/\s+/).map((p) => p.split(',').map(Number));
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}
// Durée dans l'état actuel : repos (fermée) ou pâturage (ouverte), pour préparer les rotations
function dureeEtat(p) {
  if (!p.depuis) return '';
  const j = Dates.ecart(p.depuis, Dates.aujourdhui());
  if (j < 0) return '';
  return `<strong class="duree-etat"> · ${j} j ${p.etat === 'fermee' ? 'de repos' : 'de pâturage'}</strong>`;
}
function carteRepos(parcelles) {
  const auj = Dates.aujourdhui();
  const fermees = parcelles.filter((p) => p.etat === 'fermee' && p.depuis && p.depuis <= auj)
    .sort((a, b) => a.depuis.localeCompare(b.depuis));
  const ouvertes = parcelles.filter((p) => p.etat === 'ouverte' && p.depuis && p.depuis <= auj)
    .sort((a, b) => a.depuis.localeCompare(b.depuis));
  const ouvre = prairiesOuvertes().includes('rotation') ? 'open' : '';
  const resume = [fermees.length ? `${fermees.length} au repos` : '', ouvertes.length ? `${ouvertes.length} pâturée${ouvertes.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
  if (!fermees.length && !ouvertes.length) return `<details class="carte pliable" data-pli="rotation" ${ouvre}><summary><h2>Rotation des parcelles</h2></summary>
    <p class="vide">Aucune parcelle n'a encore de date. Touche une parcelle sur le plan et indique « Depuis le » pour commencer le suivi.</p>
  </details>`;
  const ligne = (p, quoi) => `<div class="journal"><span>${h(p.nom)} <span class="gris petit">${h((prairie(p.prairie_id) || {}).nom || '')}</span></span><span class="droite"><strong>${Dates.ecart(p.depuis, auj)} j</strong> <span class="gris petit">${quoi}</span></span></div>`;
  return `<details class="carte pliable" data-pli="rotation" ${ouvre}><summary><h2>Rotation des parcelles</h2><span class="gris petit">${resume}</span></summary>
    ${fermees.length ? `<h3>Au repos, les plus reposées d'abord</h3>${fermees.map((p) => ligne(p, 'de repos')).join('')}` : ''}
    ${ouvertes.length ? `<h3>Pâturées, depuis le plus longtemps d'abord</h3>${ouvertes.map((p) => ligne(p, 'de pâturage')).join('')}` : ''}
    <p class="gris petit">Compté à partir de la date du dernier changement d'état. Les parcelles sans date (fermées avant l'appli) n'apparaissent pas.</p>
  </details>`;
}
// prairies dépliées dans l'onglet Prairies (gardé pendant la session)
const prairiesOuvertes = () => { try { return JSON.parse(sessionStorage.getItem('prairies_plis') || '[]'); } catch (e) { return []; } };
function vuePrairies() {
  const parcelles = E().parcelles.slice().sort((a, b) => a.ordre - b.ordre);
  const svg = `<svg class="plan${S.placer ? ' placer' : ''}" viewBox="${PLAN.viewBox}" role="img" aria-label="Plan des prairies">
    ${PLAN.zones.map((z) => `<polygon class="zone ${z.classe || ''}" points="${z.forme}"/>`).join('')}
    ${parcelles.map((p) => `<polygon class="parcelle e-${p.etat}" points="${p.forme}" data-parcelle="${p.id}"><title>${h(p.nom)} : ${ETATS[p.etat]}</title></polygon>`).join('')}
    ${PLAN.chemins.map((c) => `<polyline class="chemin" points="${c}"/>`).join('')}
    ${(PLAN.decors || []).map((d) => (d.cercle ? `<circle class="deco ${d.classe || ''}" cx="${d.cercle[0]}" cy="${d.cercle[1]}" r="${d.cercle[2]}"/>`
      : `<polygon class="deco ${d.classe || ''}" points="${d.forme}"/>`)).join('')}
    ${[...PLAN.zones, ...(PLAN.decors || [])].filter((z) => z.nom && !z.sansNom).map((z) => {
      const [x, y, angle, taille] = z.etiq || [...centre(z.forme), 0, 0];
      return `<text x="${x}" y="${y}" class="etiq-zone ${z.classe || ''}" ${taille ? `style="font-size:${taille}px"` : ''} ${angle ? `transform="rotate(${angle} ${x} ${y})"` : ''}>${h(z.nom)}</text>`;
    }).join('')}
    ${parcelles.map((p) => {
      const modele = PLAN.prairies.flatMap((pr) => pr.parcelles).find((m) => m.forme === p.forme);
      const [x, y, angle, taille] = (modele && modele.etiq) || [...centre(p.forme), 0, 13];
      return `<text x="${x}" y="${y}" class="etiq-parcelle" style="font-size:${taille}px" ${angle ? `transform="rotate(${angle} ${x} ${y})"` : ''}>${h(p.nom)}</text>`;
    }).join('')}
    ${PLAN.reperes.map((r) => `<circle cx="${r.x}" cy="${r.y}" r="6" class="repere"/><text x="${r.tx || r.x + 9}" y="${r.ty || r.y + 4}" class="etiq-repere">${h(r.texte)}</text>`).join('')}
    ${reparationsOuvertes().filter((r) => r.x !== null && r.x !== undefined).map((r) => `<g class="epingle" data-action="reparation" data-id="${r.id}">
      <circle cx="${Number(r.x)}" cy="${Number(r.y)}" r="16"/><text x="${Number(r.x)}" y="${Number(r.y) + 7}">🔧</text><title>${h(r.texte)}</title></g>`).join('')}
  </svg>`;
  const rep = reparationsOuvertes();
  let html = `<section class="carte"><h2>Plan</h2><div class="cadre-plan">${svg}</div>
    <div class="legende"><span><i class="e-ouverte"></i>Ouverte</span><span><i class="e-fermee"></i>Fermée</span><span><i class="i-chemin"></i>Équipistes (toujours ouvertes)</span><span><i class="zone-ratelier"></i>Râtelier (toujours ouvert)</span><span><i class="zone-interdite"></i>Pas d'accès chevaux</span></div>
    <p class="gris petit">Touche une parcelle pour voir son historique ou changer son état (proprios des chevaux de cette prairie et gérante). Sur téléphone, fais glisser le plan sur le côté.</p>
    ${S.placer ? `<p class="consigne-placer">👆 Touche l'endroit à réparer sur le plan. <button class="lien" data-action="annuler-placer">Annuler</button></p>`
      : '<button class="btn secondaire" data-action="placer-reparation">🔧 Signaler un truc à réparer</button>'}
    ${rep.length ? `<details class="pliable sous" data-pli="reparer" ${prairiesOuvertes().includes('reparer') ? 'open' : ''}>
      <summary><h3>🔧 À réparer</h3><span class="gris petit">${rep.length} signalement${rep.length > 1 ? 's' : ''}</span></summary>
      ${rep.map(ligneReparation).join('')}</details>` : ''}</section>`;
  const pls = plantations();
  html += `<details class="carte pliable" data-pli="plantations" ${prairiesOuvertes().includes('plantations') ? 'open' : ''}>
    <summary><h2>🌱 Plantations</h2><span class="gris petit">${pls.length ? `${pls.length} notée${pls.length > 1 ? 's' : ''}` : 'aucune notée'}</span></summary>
    ${peutPlanter() ? '<p><button class="lien" data-action="plantation">+ Noter une plantation</button></p>' : ''}
    ${pls.map((pl) => lignePlantation(pl)).join('') || '<p class="vide">Aucune plantation notée.</p>'}
  </details>`;
  html += carteRepos(parcelles);
  const nbElec = electrificateurs().length, nbElecAF = elecAFaire().length;
  html += `<details class="carte pliable" data-pli="elec" ${prairiesOuvertes().includes('elec') ? 'open' : ''}>
    <summary><h2>🔋 Électrificateurs</h2><span class="gris petit">${nbElec ? `${nbElec} noté${nbElec > 1 ? 's' : ''}` : 'aucun noté'}${nbElecAF ? ` · <strong class="en-retard">${nbElecAF} à changer</strong>` : ''}</span></summary>
    ${peutGerer() ? '<p><button class="lien" data-action="electrif">+ Ajouter un électrificateur</button></p>' : ''}
    ${electrificateurs().map((x) => ligneElec(x, true)).join('') || '<p class="vide">Aucun électrificateur noté.</p>'}
    <p class="gris petit">Coche « Changé ? » le jour où tu le changes : l'appli prévient sur l'accueil quand le prochain approche.</p></details>`;
  prairiesTriees().forEach((pr) => {
    const pa = parcelles.filter((p) => p.prairie_id === pr.id);
    const ch = chevauxActifs().filter((c) => c.prairie_id === pr.id);
    const nbOuv = pa.filter((p) => p.etat === 'ouverte').length;
    // carte repliable : fermée par défaut, on garde en mémoire celles qu'on a ouvertes
    html += `<details class="carte pliable" data-pli="${pr.id}" ${prairiesOuvertes().includes(pr.id) ? 'open' : ''}>
      <summary><h2>${h(pr.nom)}</h2><span class="gris petit">${ch.length} cheva${ch.length > 1 ? 'ux' : 'l'} · ${nbOuv ? `${nbOuv} parcelle${nbOuv > 1 ? 's' : ''} ouverte${nbOuv > 1 ? 's' : ''} sur ${pa.length}` : `${pa.length > 1 ? 'toutes fermées' : 'fermée'}`}</span></summary>
      ${pa.map((p) => `<button class="ligne-parcelle" data-parcelle="${p.id}"><i class="e-${p.etat}"></i><strong>${h(p.nom)}</strong>
        <span>${ETATS[p.etat]}${p.depuis ? ' depuis le ' + Dates.court(p.depuis) + dureeEtat(p) : ''}${p.prevue ? ` · changement prévu le ${Dates.court(p.prevue)}` : ''}${p.motif ? ` · ${h(p.motif)}` : ''}</span></button>`).join('')}
      <div class="titre-ligne"><h3>Journal</h3><span><button class="lien" data-action="gel" data-prairie="${pr.id}">🧊 Abreuvoir gelé</button>${peutJournal(pr.id) ? ` · <button class="lien" data-action="journal" data-prairie="${pr.id}">+ Noter</button>` : ''}</span></div>
      ${E().journal_prairies.filter((j) => j.prairie_id === pr.id).sort((a, b) => b.date.localeCompare(a.date)).map((j) => `<div class="journal">
        <span class="date">${Dates.court(j.date)}</span><span>${h(j.texte)}</span>
        ${peutJournal(pr.id) ? `<button class="lien-x" data-action="journal" data-prairie="${pr.id}" data-id="${j.id}">✏️</button>` : ''}</div>`).join('') || '<p class="vide">Rien de noté.</p>'}
      <h3>Chevaux</h3>
      ${ch.map((c) => `<div class="ligne-panier"><span>${h(c.nom)}</span>
        ${peutModifierCheval(c) ? `<button class="panier-btn ${panierActuel(c.id) ? 'on' : ''}" data-action="panier" data-id="${c.id}">${textePanier(c.id)}</button>`
          : `<span class="panier-btn ${panierActuel(c.id) ? 'on' : ''}">${textePanier(c.id)}</span>`}</div>`).join('') || '<p class="vide">Aucun cheval.</p>'}
    </details>`;
  });
  return html;
}

// ------------------------------------------------------------------ CALENDRIER (absences des personnes + RDV des pros)
// Métier du pro d'après le type de soin (« Véto » pour les vaccins et visites, « Pareur » pour le parage…)
function proDuType(typeId) {
  const n = nomT(typeId);
  if (/vaccin|visite|v[ée]t[ée]rinaire/i.test(n)) return 'Véto';
  if (/parage/i.test(n)) return 'Pareur';
  if (/dentiste/i.test(n)) return 'Dentiste';
  if (/ost[ée]o/i.test(n)) return 'Ostéo';
  if (/nutri/i.test(n)) return 'Nutritionniste';
  return n;
}
// RDV (pas les simples rappels) regroupés par jour puis par pro : { date: { pro: { types, chevaux, intervenants } } }
function rdvParJour() {
  const res = {};
  E().rdv.filter((r) => r.genre !== 'rappel').forEach((r) => {
    const pro = proDuType(r.type_id);
    const j = (res[r.date] = res[r.date] || {});
    const g = (j[pro] = j[pro] || { types: new Set(), chevaux: new Set(), intervenants: new Set() });
    g.types.add(nomT(r.type_id));
    const c = E().chevaux.find((x) => x.id === r.cheval_id); if (c) g.chevaux.add(c.nom);
    if (r.intervenant) g.intervenants.add(r.intervenant);
  });
  return res;
}
function vueAbsences() {
  const rdvJ = rdvParJour();
  const [a, m] = S.mois.split('-').map(Number);
  const premier = new Date(a, m - 1, 1);
  const decalage = (premier.getDay() + 6) % 7; // lundi = 0
  const nbJours = new Date(a, m, 0).getDate();
  const auj = Dates.aujourdhui();
  let cases = '';
  for (let i = 0; i < decalage; i++) cases += '<div class="jour vide-j"></div>';
  for (let j = 1; j <= nbJours; j++) {
    const d = `${S.mois}-${String(j).padStart(2, '0')}`;
    const abs = absentsLe(d);
    cases += `<div class="jour ${d === auj ? 'auj' : ''} ${abs.length > 1 ? 'plusieurs' : ''}"><span class="num">${j}</span>
      ${abs.map((p) => `<span class="puce" style="background:${couleur(p)}" title="${h(p.prenom)}">${h(p.prenom.slice(0, 2))}</span>`).join('')}
      ${Object.keys(rdvJ[d] || {}).sort().map((pro) => `<span class="rdv-cal" title="${h(pro)}">${h(pro)}</span>`).join('')}</div>`;
  }
  const titreMois = premier.toLocaleDateString('fr-BE', { month: 'long', year: 'numeric' });
  const avenir = E().absences.filter((x) => x.fin >= auj && x.debut <= Dates.ajouter(auj, 30)).sort((x, y) => x.debut.localeCompare(y.debut));
  return `<section class="carte">
    <div class="titre-ligne"><button class="lien" data-action="mois" data-sens="-1">◀</button><h2 class="mois">${titreMois}</h2><button class="lien" data-action="mois" data-sens="1">▶</button></div>
    <div class="calendrier"><div class="jsem">lu</div><div class="jsem">ma</div><div class="jsem">me</div><div class="jsem">je</div><div class="jsem">ve</div><div class="jsem">sa</div><div class="jsem">di</div>${cases}</div>
    <p class="gris petit">Pastilles de couleur : personnes absentes (fond orangé = au moins deux le même jour). Étiquettes blanches bordées de bleu : rendez-vous des pros.</p>
    <button class="btn" data-action="absence">+ Ajouter une absence</button>
  </section>
  <section class="carte"><h2>Rendez-vous à venir</h2>
    ${(() => {
      const dates = Object.keys(rdvJ).filter((d) => d >= auj).sort();
      return dates.length ? dates.map((d) => Object.entries(rdvJ[d]).sort(([x], [y]) => x.localeCompare(y)).map(([pro, g]) => `<div class="journal">
        <span class="date">${Dates.court(d)}</span>
        <span><strong>${h(pro)}</strong>${g.intervenants.size ? ` (${[...g.intervenants].map(h).join(', ')})` : ''} · ${[...g.types].map(h).join(', ')}<br><span class="gris">${[...g.chevaux].sort().map(h).join(', ')}</span></span></div>`).join('')).join('')
        : '<p class="vide">Aucun rendez-vous prévu.</p>';
    })()}
  </section>
  <section class="carte"><h2>Absences à venir <span class="gris petit">(30 prochains jours)</span></h2>
    ${avenir.length ? avenir.map((x) => {
      const p = personne(x.personne_id);
      const modif = estGerante() || x.personne_id === S.moi;
      return `<div class="journal"><span class="pastille" style="background:${p ? couleur(p) : '#999'}"></span>
        <span><strong>${h(p ? p.prenom : '?')}</strong> ${x.debut === x.fin ? `le ${Dates.court(x.debut)}` : `du ${Dates.court(x.debut)} au ${Dates.court(x.fin)}`}${x.remarque ? `<br><span class="gris">${h(x.remarque)}</span>` : ''}</span>
        ${modif ? `<button class="lien" data-action="absence" data-id="${x.id}">Modifier</button>` : ''}</div>`;
    }).join('') : '<p class="vide">Aucune absence prévue.</p>'}
  </section>`;
}

// ------------------------------------------------------------------ PROS (carnet d'adresses commun)
const ORDRE_CATEGORIES = ['Vétérinaires', 'Pareurs', 'Dentistes', 'Ostéopathes', 'Nutritionnistes', 'Shiatsu', 'Transporteurs', 'Profs'];
function categoriesPros() {
  const cats = [...new Set(E().pros.map((p) => p.categorie))];
  return cats.sort((a, b) => {
    const ia = ORDRE_CATEGORIES.indexOf(a), ib = ORDRE_CATEGORIES.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
}
function vuePros() {
  const cats = categoriesPros();
  return `<button class="btn" data-action="pro" style="margin-bottom:.8rem">+ Ajouter un contact</button>` + cats.map((cat) => `<section class="carte"><h2>${h(cat)}</h2>
    ${E().pros.filter((p) => p.categorie === cat).sort((a, b) => a.nom.localeCompare(b.nom)).map((p) => `<div class="ligne-pro">
      <span><strong>${h(p.nom)}</strong></span>
      ${p.telephone ? `<a class="tel" href="tel:${h(p.telephone.replace(/[^+\d]/g, ''))}">📞 ${h(p.telephone)}</a>` : '<span class="gris">pas de numéro</span>'}
      <button class="lien" data-action="pro" data-id="${p.id}">✏️</button></div>`).join('')}</section>`).join('')
    + (cats.length ? '' : '<p class="vide">Aucun contact.</p>');
}

function formPro(id) {
  const p = id ? E().pros.find((x) => x.id === id) : {};
  ouvrirModal(id ? p.nom : 'Nouveau contact', `
    <label>Catégorie<input name="categorie" list="liste-cats" value="${h(p.categorie || '')}" required placeholder="Vétérinaires, Pareurs…"></label>
    <datalist id="liste-cats">${[...new Set([...ORDRE_CATEGORIES, ...categoriesPros()])].map((c) => `<option value="${h(c)}">`).join('')}</datalist>
    ${champTexte('nom', 'Nom', p.nom)}
    <label>Téléphone<input name="telephone" type="tel" value="${h(p.telephone || '')}" placeholder="+32 …"></label>`,
  async (fd) => {
    const nom = (fd.get('nom') || '').trim();
    if (!nom) { alert('Il faut un nom.'); return false; }
    const ligne = { categorie: fd.get('categorie').trim(), nom, telephone: fd.get('telephone') };
    if (id) ligne.id = id;
    await ecrire('pr_pros', ligne, id ? `a modifié le contact ${nom}` : `a ajouté le contact ${nom} (${ligne.categorie})`);
  }, id ? { supprimer: () => effacer('pr_pros', id, `a supprimé le contact ${p.nom}`), confirmation: `Supprimer ${p.nom} des contacts ?` } : {});
}

// ------------------------------------------------------------------ EXPORT (sauvegarde)
function chargerScript(src) {
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Chargement impossible : ' + src)); document.head.appendChild(s); });
}
function telecharger(nom, contenu, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenu], { type }));
  a.download = nom; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Excel lisible : une feuille par sujet, avec les noms (pas les identifiants)
async function exporterExcel() {
  if (!window.XLSX) await chargerScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
  const e = E();
  const ch = (id) => (e.chevaux.find((x) => x.id === id) || {}).nom || '';
  const pe = (id) => (e.personnes.find((x) => x.id === id) || {}).prenom || '';
  const pr = (id) => (e.prairies.find((x) => x.id === id) || {}).nom || '';
  const pa = (id) => (e.parcelles.find((x) => x.id === id) || {}).nom || '';
  const ty = (id) => (e.types.find((x) => x.id === id) || {}).nom || '';
  const tri = (l, k) => (l || []).slice().sort((a, b) => String(a[k] || '').localeCompare(String(b[k] || '')));
  const feuilles = {
    'Chevaux': tri(e.chevaux, 'nom').map((c) => ({ Nom: c.nom, Prairie: pr(c.prairie_id), Proprios: proprios(c.id).map((p) => p.prenom).join(', '),
      'Arrivée': c.arrivee || '', Race: c.race || '', Robe: c.robe || '', Sexe: c.sexe || '', Naissance: c.naissance || '', 'N° de puce': c.puce || '', Passeport: c.passeport || '',
      HorseID: c.horseid === 'ok' ? 'En ordre' : c.horseid === 'non' ? 'Pas en ordre' : '', 'HorseID vérifié le': c.horseid_le || '', 'Hors calcul foin': c.hors_foin ? 'oui' : '',
      'Santé': c.sante || '', Ration: c.ration || '', Contacts: c.contacts || '', Remarques: c.remarques || '', Actif: c.actif === false ? 'non' : 'oui' })),
    'Soins': tri(e.soins, 'date').map((s) => ({ Date: s.date, Cheval: ch(s.cheval_id), Soin: ty(s.type_id), Intervenant: s.intervenant || '', Remarque: s.remarque || '' })),
    'Rendez-vous et rappels': tri(e.rdv, 'date').map((r) => ({ Date: r.date, Genre: r.genre === 'rappel' ? 'Rappel' : 'RDV', Cheval: ch(r.cheval_id), Soin: ty(r.type_id), Intervenant: r.intervenant || '', Remarque: r.remarque || '' })),
    'Notes': tri(e.notes_chevaux, 'date').map((n) => ({ Date: n.date, Cheval: ch(n.cheval_id), Note: n.texte })),
    'Cures': tri(e.cures, 'debut').map((x) => ({ Cheval: ch(x.cheval_id), Produit: x.produit, Du: x.debut, Au: x.fin, 'À refaire': Number(x.tous_les_mois) ? texteEspacement(x.tous_les_mois) : '', Remarque: x.remarque || '' })),
    'Électrificateurs': tri(e.electrificateurs, 'nom').map((x) => ({ Nom: x.nom, Prairie: pr(x.prairie_id), 'Tous les (jours)': x.tous_les_jours, 'Dernier changement': x.dernier || '', Remarque: x.remarque || '' })),
    'Réparations': tri(e.reparations, 'date').map((r) => ({ 'Signalé le': r.date, Prairie: pr(r.prairie_id), Quoi: r.texte, 'Signalé par': pe(r.auteur_id), 'Réparé le': r.repare_le || '' })),
    'Absences chevaux': tri(e.absences_chevaux, 'debut').map((a) => ({ Cheval: ch(a.cheval_id), Du: a.debut, Au: a.fin, Motif: a.motif || '' })),
    'Changements de prairie': tri(e.sejours, 'depuis').map((s) => ({ Cheval: ch(s.cheval_id), Prairie: pr(s.prairie_id), Depuis: s.depuis || '(depuis toujours)' })),
    'Paniers': tri(e.paniers, 'debut').map((p) => ({ Cheval: ch(p.cheval_id), 'Mis le': p.debut, 'Enlevé le': p.fin || '', Remarque: p.remarque || '' })),
    'Foin': tri(e.foin, 'date').map((f) => ({ Date: f.date, Prairie: pr(f.prairie_id), 'Grandes balles carrées': Number(f.carrees) || 0, 'Balles rondes': Number(f.rondes) || 0,
      'Petits ballots': Number(f.ballots) || 0, 'Poids d\'un ballot (kg)': Number(f.poids_ballot) || 0, 'Total (kg)': Math.round(kgFoin(f)), 'Fond donné ailleurs': f.fond_donne ? 'oui' : '', Remarque: f.remarque || '' })),
    'Parcelles': e.parcelles.slice().sort((a, b) => a.ordre - b.ordre).map((p) => ({ Prairie: pr(p.prairie_id), Parcelle: p.nom, 'État': ETATS[p.etat] || p.etat, Depuis: p.depuis || '', 'Changement prévu': p.prevue || '', Motif: p.motif || '' })),
    'Historique parcelles': tri(e.etats_parcelles, 'date').map((x) => ({ Date: x.date, Parcelle: pa(x.parcelle_id), 'État': x.etat ? (ETATS[x.etat] || x.etat) : '(note)', Note: x.motif || '' })),
    'Journal prairies': tri(e.journal_prairies, 'date').map((j) => ({ Date: j.date, Prairie: pr(j.prairie_id), Texte: j.texte })),
    'Absences personnes': tri(e.absences, 'debut').map((a) => ({ Personne: pe(a.personne_id), Du: a.debut, Au: a.fin, Remarque: a.remarque || '' })),
    'Personnes': tri(e.personnes, 'prenom').map((p) => ({ 'Prénom': p.prenom, 'Rôle': p.role === 'gerante' ? 'Gérante' : 'Proprio', Admin: p.admin ? 'oui' : '' })),
    'Types de soin': e.types.slice().sort((a, b) => a.ordre - b.ordre).map((t) => ({ Soin: t.nom, 'Délai (jours, 0 = au cas par cas)': t.delai_jours, 'Rappel (jours avant)': t.rappel_jours, 'Marge (jours)': t.marge_jours || 0, Actif: t.actif === false ? 'non' : 'oui' })),
    'Pros': tri(e.pros, 'categorie').map((p) => ({ 'Catégorie': p.categorie, Nom: p.nom, 'Téléphone': p.telephone || '' })),
    'Infos': tri(e.infos, 'cree_le').reverse().map((i) => ({ Date: Dates.horodatage(i.cree_le), Auteur: pe(i.auteur_id), Texte: i.texte })),
    'Historique': (e.historique || []).map((x) => ({ Date: Dates.horodatage(x.cree_le), Qui: x.auteur || '', Action: x.action })),
  };
  const wb = XLSX.utils.book_new();
  Object.entries(feuilles).forEach(([nom, lignes]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lignes.length ? lignes : [{ '(vide)': '' }]), nom.slice(0, 31)));
  XLSX.writeFile(wb, `prairies-export-${Dates.aujourdhui()}.xlsx`);
}
// Copie technique complète (pour pouvoir tout restaurer si besoin)
function exporterJson() {
  telecharger(`prairies-sauvegarde-${Dates.aujourdhui()}.json`, JSON.stringify(E(), null, 1), 'application/json');
}

// ------------------------------------------------------------------ AGENDA (abonnement iCal)
function adresseAgenda(tous) {
  const j = E().agenda_jeton;
  if (!j || !CONFIG.SUPABASE_URL) return '';
  return `${CONFIG.SUPABASE_URL}/functions/v1/agenda?t=${j}&p=${S.moi}${tous ? '&tous=1' : ''}`;
}
function carteAgenda() {
  const adr = adresseAgenda(false);
  if (!adr) return `<section class="carte"><h2>📅 Mon agenda</h2><p class="gris petit">${Donnees.DEMO ? 'Pas disponible en mode démo.' : 'Agenda pas encore activé (voir LISEZMOI).'}</p></section>`;
  const webcal = adr.replace(/^https:/, 'webcal:');
  return `<section class="carte"><h2>📅 Mon agenda</h2>
    <p class="gris petit">Abonne ton agenda (téléphone ou ordinateur) : les rendez-vous des pros, les rappels et les vaccins à prévoir ${estGerante() ? 'de tous les chevaux' : 'de tes chevaux'} y apparaissent tout seuls, avec une alerte la veille. Une seule fois à faire.</p>
    <a class="btn" href="${h(webcal)}">📱 iPhone, iPad, Mac : s'abonner</a>
    <button class="btn secondaire" data-action="copier-agenda" data-adresse="${h(adr)}">📋 Copier l'adresse (Google, Outlook…)</button>
    <details class="details-foin"><summary>Comment faire avec Google Agenda ou Outlook ?</summary>
      <p class="petit"><strong>Google Agenda</strong> : sur un ordinateur, calendar.google.com → à gauche, « Autres agendas » → <strong>+</strong> → « À partir de l'URL » → coller l'adresse. Il apparaît ensuite aussi sur le téléphone. Google met parfois plusieurs heures à se mettre à jour.</p>
      <p class="petit"><strong>Outlook</strong> : « Ajouter un calendrier » → « S'abonner à partir du web » → coller l'adresse.</p>
      ${!estGerante() ? `<p class="petit">Pour suivre <strong>tous</strong> les chevaux de l'écurie : <button class="lien" data-action="copier-agenda" data-adresse="${h(adresseAgenda(true))}">copier l'adresse « tous les chevaux »</button></p>` : ''}
      <p class="gris petit">Cette adresse est personnelle : ne la diffuse pas en dehors de l'écurie.</p>
    </details></section>`;
}

// ------------------------------------------------------------------ PLUS
function vuePlus() {
  let html = `<section class="carte"><h2>${h(moi().prenom)}</h2>
    <p class="gris">${estGerante() ? 'Gérante' : 'Propriétaire'}${estAdmin() ? ' · administratrice' : ''}</p>
    <button class="btn secondaire" data-action="changer">Changer de personne</button>
    ${Donnees.DEMO ? '<button class="btn secondaire" data-action="reinit-demo">Remettre la démo à zéro</button>' : ''}</section>`;
  if (peutGerer()) {
    html += `<section class="carte"><div class="titre-ligne"><h2>Personnes</h2><button class="lien" data-action="personne">+ Ajouter</button></div>
      ${E().personnes.slice().sort((a, b) => a.prenom.localeCompare(b.prenom)).map((p) => `<div class="journal"><span class="pastille" style="background:${couleur(p)}"></span>
        <span><strong>${h(p.prenom)}</strong> <span class="gris">${p.role === 'gerante' ? 'gérante' : 'proprio'}${p.admin ? ' · admin' : ''}${p.peut_parcelles && p.role !== 'gerante' ? ' · parcelles' : ''}</span></span>
        <button class="lien" data-action="personne" data-id="${p.id}">Modifier</button></div>`).join('')}</section>
    <section class="carte"><div class="titre-ligne"><h2>Types de soin</h2><button class="lien" data-action="type">+ Ajouter</button></div>
      ${E().types.slice().sort((a, b) => a.ordre - b.ordre).map((t) => `<div class="journal"><span><strong>${h(t.nom)}</strong>
        <span class="gris">${t.delai_jours ? 'tous les ' + Delais.texte(t.delai_jours) : 'rappel au cas par cas'} · rappel ${t.rappel_jours} j avant${t.marge_jours ? ` · marge ${t.marge_jours} j` : ''}${t.actif === false ? ' · désactivé' : ''}</span></span>
        <button class="lien" data-action="type" data-id="${t.id}">Modifier</button></div>`).join('')}</section>`;
  }
  html += carteAgenda();
  if (peutGerer()) html += `<section class="carte"><h2>Sauvegarde</h2>
    <p class="gris petit">Le plan gratuit de Supabase ne garde pas de sauvegarde récupérable. Exporte de temps en temps (par ex. une fois par mois) et range le fichier en lieu sûr.</p>
    <button class="btn" data-action="exporter">⬇️ Exporter tout (Excel)</button>
    <button class="lien" data-action="exporter-json">Copie technique complète (JSON)</button></section>`;
  html += `<section class="carte"><h2>Historique des modifications</h2>
    ${E().historique.length ? E().historique.slice(0, 150).map((x) => `<div class="hist"><span class="gris">${Dates.horodatage(x.cree_le)}</span> <strong>${h(x.auteur || '?')}</strong> ${h(x.action)}</div>`).join('') : '<p class="vide">Rien pour l\'instant.</p>'}
  </section>`;
  return html;
}

// ------------------------------------------------------------------ formulaires
const optionsTypes = (sel) => typesActifs().map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${h(t.nom)}</option>`).join('');
const champDate = (nom, lib, val, requis) => `<label>${lib}<input type="date" name="${nom}" value="${val || ''}" ${requis ? 'required' : ''}></label>`;
const champTexte = (nom, lib, val, plh) => `<label>${lib}<input name="${nom}" value="${h(val || '')}" placeholder="${h(plh || '')}"></label>`;
const champZone = (nom, lib, val, plh) => `<label>${lib}<textarea name="${nom}" rows="3" placeholder="${h(plh || '')}">${h(val || '')}</textarea></label>`;
const nomT = (id) => (E().types.find((t) => t.id === id) || {}).nom || '?';

// cases à cocher : soins (plusieurs à la fois) et chevaux (TOUS les chevaux : on dépanne les proprios absentes)
const cochesTypes = () => `<div class="groupe-coches"><strong>Soin(s)</strong><br>${typesActifs().map((t) =>
  `<label class="coche"><input type="checkbox" name="types" value="${t.id}"> ${h(t.nom)}</label>`).join('')}</div>`;
const cochesChevaux = () => prairiesTriees().map((pr) => {
  const ch = chevauxActifs().filter((c) => c.prairie_id === pr.id);
  if (!ch.length) return '';
  return `<div class="groupe-coches"><div class="titre-ligne"><strong>${h(pr.nom)}</strong><button type="button" class="lien" data-tous="${pr.id}">tous</button></div>
    ${ch.map((c) => `<label class="coche"><input type="checkbox" name="chevaux" value="${c.id}" data-prairie="${pr.id}"> ${h(c.nom)}</label>`).join('')}</div>`;
}).join('');
const brancherTous = (corps) => corps.querySelectorAll('[data-tous]').forEach((b) => b.addEventListener('click', () => {
  const cases = corps.querySelectorAll(`input[data-prairie="${b.dataset.tous}"]`);
  const tout = [...cases].every((x) => x.checked);
  cases.forEach((x) => { x.checked = !tout; });
}));
function lireChoix(fd, chevalId) {
  const ids = chevalId ? [chevalId] : fd.getAll('chevaux');
  const types = fd.getAll('types');
  if (!types.length) { alert('Coche au moins un soin.'); return null; }
  if (!ids.length) { alert('Coche au moins un cheval.'); return null; }
  return { ids, types };
}

function formSoin(chevalId) {
  const multi = !chevalId;
  ouvrirModal(multi ? 'Soins faits' : `Soin fait : ${E().chevaux.find((c) => c.id === chevalId).nom}`, `
    ${cochesTypes()}
    ${champDate('date', 'Date', Dates.aujourdhui(), true)}
    ${champTexte('intervenant', 'Intervenant', '', 'Ex. : Dr Martin, Lionel…')}
    ${champTexte('remarque', 'Remarque', '', 'Facultatif')}
    ${champDate('rdv', 'Prochain rendez-vous déjà fixé le… (facultatif)', '')}
    <label>Sinon, rappel pour reprendre rendez-vous <span class="gris">(soins sans rappel automatique : parage, dentiste, ostéo…)</span>
      <select name="suite"><option value="">Demander à la proprio dans l'appli</option>
      ${CHOIX_RAPPEL.map(([j, lib]) => `<option value="${j}">Dans ${lib}</option>`).join('')}<option value="aucun">Pas de rappel</option></select></label>
    ${multi ? `<p class="gris petit">Chevaux concernés :</p>${cochesChevaux()}` : ''}`,
  async (fd) => {
    const choix = lireChoix(fd, chevalId);
    if (!choix) return false;
    const date = fd.get('date');
    if (fd.get('rdv') && fd.get('rdv') <= date) { alert('Le prochain rendez-vous doit être après la date du soin.'); return false; }
    for (const id of choix.ids) {
      const c = E().chevaux.find((x) => x.id === id);
      for (const type_id of choix.types) {
        await nettoyerRappels(id, type_id);
        const t = E().types.find((x) => x.id === type_id);
        const sansAuto = Soins.delai(c, t) === 0;
        const suite = fd.get('rdv') ? 'rdv' : (sansAuto && fd.get('suite') ? (fd.get('suite') === 'aucun' ? 'aucun' : 'rappel') : null);
        const soin = await ecrire('pr_soins', { cheval_id: id, type_id, date, intervenant: fd.get('intervenant'), remarque: fd.get('remarque'), suite, auteur_id: S.moi },
          `a encodé : ${nomT(type_id)} de ${c.nom} le ${Dates.court(date)}`);
        if (suite === 'rappel') {
          const quand = Dates.ajouter(date, Number(fd.get('suite')));
          await ecrire('pr_rdv', { cheval_id: id, type_id, date: quand, genre: 'rappel', remarque: '', auteur_id: S.moi },
            `a demandé un rappel ${nomT(type_id)} pour ${c.nom} vers le ${Dates.court(quand)}`);
        }
        if (soin && fd.get('rdv')) {
          await ecrire('pr_rdv', { cheval_id: id, type_id, date: fd.get('rdv'), remarque: '', auteur_id: S.moi },
            `a fixé un RDV ${nomT(type_id)} pour ${c.nom} le ${Dates.court(fd.get('rdv'))}`);
        }
      }
    }
  }, { pasDeFocus: true, apres: brancherTous });
}

function formRdv(chevalId) {
  const c = chevalId ? E().chevaux.find((x) => x.id === chevalId) : null;
  ouvrirModal(c ? `Rendez-vous : ${c.nom}` : 'Fixer un rendez-vous', `
    ${cochesTypes()}
    ${champDate('date', 'Date du rendez-vous', '', true)}
    ${champTexte('remarque', 'Remarque', '', 'Ex. : Dr Martin, le matin')}
    ${c ? '' : `<p class="gris petit">Chevaux concernés :</p>${cochesChevaux()}`}`,
  async (fd) => {
    const choix = lireChoix(fd, chevalId);
    if (!choix) return false;
    for (const id of choix.ids) {
      const cv = E().chevaux.find((x) => x.id === id);
      for (const type_id of choix.types) {
        await ecrire('pr_rdv', { cheval_id: id, type_id, date: fd.get('date'), remarque: fd.get('remarque'), auteur_id: S.moi },
          `a fixé un RDV ${nomT(type_id)} pour ${cv.nom} le ${Dates.court(fd.get('date'))}`);
      }
    }
  }, { pasDeFocus: true, apres: brancherTous });
}

// Corriger un soin du carnet, un rendez-vous ou un rappel (date, intervenant, remarque), ou le supprimer.
function formEvenement(table, id) {
  const liste = table === 'pr_soins' ? E().soins : E().rdv;
  const ev = liste.find((x) => x.id === id);
  const c = E().chevaux.find((x) => x.id === ev.cheval_id);
  const quoi = table === 'pr_soins' ? 'soin' : (ev.genre === 'rappel' ? 'rappel' : 'rendez-vous');
  ouvrirModal(`${nomT(ev.type_id)} de ${c.nom}`, `
    <p class="gris petit">Modifier ce ${quoi}.</p>
    ${champDate('date', 'Date', ev.date, true)}
    ${table === 'pr_soins' ? champTexte('intervenant', 'Intervenant', ev.intervenant) : ''}
    ${champTexte('remarque', 'Remarque', ev.remarque, 'Facultatif')}`,
  async (fd) => {
    const ligne = { id, date: fd.get('date'), remarque: fd.get('remarque') };
    if (table === 'pr_soins') ligne.intervenant = fd.get('intervenant');
    const action = ligne.date !== ev.date
      ? `a déplacé ${quoi === 'soin' ? 'le soin' : 'le ' + quoi} ${nomT(ev.type_id)} de ${c.nom} du ${Dates.court(ev.date)} au ${Dates.court(ligne.date)}`
      : `a modifié ${quoi === 'soin' ? 'le soin' : 'le ' + quoi} ${nomT(ev.type_id)} de ${c.nom} du ${Dates.court(ev.date)}`;
    await ecrire(table, ligne, action);
  }, {
    pasDeFocus: true,
    supprimer: () => effacer(table, id, `a supprimé ${quoi === 'soin' ? 'le soin' : 'le ' + quoi} ${nomT(ev.type_id)} de ${c.nom} du ${Dates.court(ev.date)}`),
    confirmation: `Supprimer ce ${quoi} ?`,
  });
}

// Journal d'une prairie (premier jour de foin, fauche, travaux…)
function formJournal(prairieId, id, texteDefaut) {
  const pr = prairie(prairieId);
  const j = id ? E().journal_prairies.find((x) => x.id === id) : { date: Dates.aujourdhui(), texte: texteDefaut || '' };
  ouvrirModal(`Journal : ${pr.nom}`, `
    ${champDate('date', 'Date', j.date, true)}
    ${champTexte('texte', 'Quoi ?', j.texte, 'Ex. : premier jour de foin, fauche, clôture réparée…')}`,
  async (fd) => {
    const texte = (fd.get('texte') || '').trim();
    if (!texte) { alert('Écris ce qui s\'est passé.'); return false; }
    const ligne = { prairie_id: prairieId, date: fd.get('date'), texte, auteur_id: S.moi };
    if (id) ligne.id = id;
    await ecrire('pr_prairies_journal', ligne, `a noté dans le journal de ${pr.nom} (${Dates.court(ligne.date)}) : ${texte}`);
  }, id ? { supprimer: () => effacer('pr_prairies_journal', id, `a supprimé une note du journal de ${pr.nom}`), confirmation: 'Supprimer cette note ?' } : {});
}

// Cure : un ou plusieurs chevaux (une ligne par cheval). pre = valeurs proposées (bouton « Planifier » d'une cure répétée)
function formCure(id, pre = {}) {
  const cu = id ? cures().find((x) => x.id === id)
    : { produit: pre.produit || '', debut: pre.debut || Dates.aujourdhui(), fin: pre.fin || '', tous_les_mois: pre.tous_les_mois || '', remarque: pre.remarque || '' };
  const c = E().chevaux.find((x) => x.id === (id ? cu.cheval_id : pre.chevalId));
  const produits = [...new Set(['CMV', 'Bardane', 'Drainage', ...cures().map((x) => x.produit.trim())])];
  ouvrirModal(id ? `Cure de ${c.nom}` : c ? `Cure pour ${c.nom}` : 'Planifier une cure', `
    <label>Produit<input name="produit" list="liste-produits" value="${h(cu.produit)}" required placeholder="CMV, bardane, drainage…" autocomplete="off"></label>
    <datalist id="liste-produits">${produits.map((p) => `<option value="${h(p)}">`).join('')}</datalist>
    ${champDate('debut', 'Du', cu.debut, true)}
    ${champDate('fin', 'Au', cu.fin, true)}
    <label>À refaire tous les combien de mois ? <span class="gris">(vide = pas de répétition ; 12 = chaque année)</span><input type="number" name="tous_les_mois" min="1" max="60" inputmode="numeric" value="${Number(cu.tous_les_mois) || ''}" placeholder="Ex. : 6"></label>
    <p class="gris petit">Si elle est à refaire, l'appli le rappelle sur l'accueil 2 semaines avant.</p>
    ${champTexte('remarque', 'Dose, remarque', cu.remarque, 'Ex. : 1 mesure matin et soir')}
    ${!id && !c ? `<p class="gris petit">Chevaux concernés :</p>${cochesChevaux()}` : ''}`,
  async (fd) => {
    const produit = (fd.get('produit') || '').trim();
    if (!produit) { alert('Indique le produit.'); return false; }
    const debut = fd.get('debut'), fin = fd.get('fin');
    if (fin < debut) { alert('La fin de la cure est avant le début.'); return false; }
    const base = { produit, debut, fin, tous_les_mois: Number(fd.get('tous_les_mois')) || null, remarque: (fd.get('remarque') || '').trim() };
    if (id) {
      await ecrire('pr_cures', { id, ...base }, `a modifié la cure ${produit} de ${c.nom} (du ${Dates.court(debut)} au ${Dates.court(fin)})`);
      return;
    }
    const ids = c ? [c.id] : fd.getAll('chevaux');
    if (!ids.length) { alert('Coche au moins un cheval.'); return false; }
    for (const cid of ids) {
      const cv = E().chevaux.find((x) => x.id === cid);
      await ecrire('pr_cures', { cheval_id: cid, ...base, auteur_id: S.moi }, `a planifié une cure ${produit} pour ${cv.nom} du ${Dates.court(debut)} au ${Dates.court(fin)}`);
    }
  }, {
    pasDeFocus: true,
    apres: (corps) => {
      brancherTous(corps);
      (pre.chevaux || []).forEach((cid) => { const i = corps.querySelector(`input[name=chevaux][value="${cid}"]`); if (i) i.checked = true; });
    },
    ...(id ? { supprimer: () => effacer('pr_cures', id, `a supprimé la cure ${cu.produit} de ${c.nom}`), confirmation: 'Supprimer cette cure ?' } : {}),
  });
}

// Électrificateur (gérante / admin) : rappel tous les N jours
function formElectrif(id) {
  const x = id ? E().electrificateurs.find((e) => e.id === id) : { tous_les_jours: 21, dernier: Dates.aujourdhui() };
  ouvrirModal(id ? x.nom : 'Nouvel électrificateur', `
    ${champTexte('nom', 'Nom', x.nom, 'Ex. : électrificateur prairie 2, batterie du fond…')}
    <label>Prairie<select name="prairie_id"><option value="">(plusieurs prairies ou autre)</option>
      ${prairiesTriees().map((p) => `<option value="${p.id}" ${p.id === x.prairie_id ? 'selected' : ''}>${h(p.nom)}</option>`).join('')}</select></label>
    <label>À changer tous les combien de jours ?<input type="number" name="tous_les_jours" min="1" value="${Number(x.tous_les_jours) || ''}" required></label>
    ${champDate('dernier', 'Dernier changement le', x.dernier)}
    ${champTexte('remarque', 'Remarque', x.remarque, 'Facultatif')}`,
  async (fd) => {
    const nom = (fd.get('nom') || '').trim();
    if (!nom) { alert('Il faut un nom.'); return false; }
    const ligne = { nom, prairie_id: fd.get('prairie_id') || null, tous_les_jours: Number(fd.get('tous_les_jours')) || 0, dernier: fd.get('dernier') || null, remarque: (fd.get('remarque') || '').trim() };
    if (!ligne.tous_les_jours) { alert('Indique tous les combien de jours.'); return false; }
    if (id) ligne.id = id;
    await ecrire('pr_electrificateurs', ligne, id ? `a modifié l'électrificateur ${nom}` : `a ajouté l'électrificateur ${nom}`);
  }, id ? { supprimer: () => effacer('pr_electrificateurs', id, `a supprimé l'électrificateur ${x.nom}`), confirmation: `Supprimer ${x.nom} ?` } : {});
}
// ---- travail : séance, objectif (+ historique de ses étapes), catégorie. Rien dans le fil d'infos (privé).
// ------------------------------------------------------------------ cartes « objectifs du moment »
const cartesTravail = (cid) => (E().travail_cartes || []).filter((k) => k.cheval_id === cid).sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || String(a.cree_le).localeCompare(String(b.cree_le)));
const idsCarte = (k) => (Array.isArray(k.exos) ? k.exos : []);
// exercices d'une carte, regroupés par type d'étapes (pour garder un seul en-tête de tableau par groupe), sans ceux supprimés entre-temps
function exosCarte(c, k) {
  const objs = idsCarte(k).map((id) => E().travail_objectifs.find((o) => o.id === id)).filter((o) => o && (!o.cheval_id || o.cheval_id === c.id));
  const modes = [...new Set(objs.map(modeObjectif))];
  return modes.flatMap((m) => objs.filter((o) => modeObjectif(o) === m));
}
// « Liberté · L2 », « Balade · À pied · seul »
function origineExo(o) {
  const cat = (E().travail_categories || []).find((x) => x.id === o.categorie_id);
  return [cat ? cat.nom : '', o.niveau ? 'L' + o.niveau : o.jeu || ''].filter(Boolean).join(' · ');
}
const estAcquis = (c, o) => ((etapeActuelle(c.id, o.id) || {}).etape || 0) >= (ETAPES_TRAVAIL[modeObjectif(o)] || ETAPES_TRAVAIL.pied).max;
function formCarte(chevalId, id) {
  const c = E().chevaux.find((x) => x.id === chevalId);
  const k = id ? E().travail_cartes.find((x) => x.id === id) : { nom: '', exos: [] };
  const choisis = idsCarte(k);
  // tous les exercices pas encore acquis (+ ceux déjà dans la carte, pour pouvoir les retirer), par catégorie puis level
  const blocs = categoriesTravail(c).map((cat) => {
    const objs = objectifsTravail(c, cat.id).filter((o) => choisis.includes(o.id) || !estAcquis(c, o));
    const niv = [...new Set(objs.map((o) => Number(o.niveau) || 0))];
    return niv.map((n) => {
      const l = objs.filter((o) => (Number(o.niveau) || 0) === n);
      const titre = cat.nom + (n ? ' · Level ' + n : '');
      return `<div class="bloc-choix" data-cat="${cat.id}"><h4>${h(titre)}</h4>${l.map((o) => {
        const def = ETAPES_TRAVAIL[modeObjectif(o)] || ETAPES_TRAVAIL.pied;
        const e = (etapeActuelle(c.id, o.id) || {}).etape || 0;
        return `<label data-texte="${h((o.nom + ' ' + (o.jeu || '') + ' ' + (codeVocal(c, o) || '')).toLowerCase())}"><input type="checkbox" name="exos" value="${o.id}" ${choisis.includes(o.id) ? 'checked' : ''}>
          <span>${codeVocal(c, o) ? `<span class="code-vocal">« ${h(codeVocal(c, o))} »</span> ` : ''}${h(o.nom)}<span class="etape">${o.jeu ? `<span class="jeu">${h(o.jeu)}</span> ` : ''}${h(def.noms[e])}</span></span></label>`;
      }).join('')}</div>`;
    }).join('');
  }).join('');
  ouvrirModal(id ? 'Carte d\'objectifs' : 'Nouvelle carte d\'objectifs', `
    ${champTexte('nom', 'Nom de la carte', k.nom, 'Ex. : Liberté, Balade, Préparer le stage…')}
    <label>Ajouter des exercices <span class="gris">(pas encore acquis)</span>
      <input type="search" id="choix-cherche" placeholder="🔍 Chercher un exercice…" autocomplete="off"></label>
    <select id="choix-cat"><option value="">Toutes les catégories</option>${categoriesTravail(c).map((x) => `<option value="${x.id}">${h(x.nom)}</option>`).join('')}</select>
    <div class="liste-choix">${blocs || '<p class="vide">Aucun exercice à choisir.</p>'}</div>
    <p class="gris petit" id="choix-nb"></p>`,
  async (fd) => {
    const nom = (fd.get('nom') || '').trim();
    if (!nom) { alert('Donne un nom à la carte.'); return false; }
    // on garde l'ordre d'avant pour les exercices déjà choisis ; les nouveaux s'ajoutent à la fin
    const coches = fd.getAll('exos');
    const exos = [...choisis.filter((x) => coches.includes(x)), ...coches.filter((x) => !choisis.includes(x))];
    const ligne = { cheval_id: c.id, nom, exos };
    if (id) ligne.id = id; else ligne.ordre = cartesTravail(c.id).length + 1;
    await ecrire('pr_travail_cartes', ligne, '');
  }, {
    pasDeFocus: !!id,
    ...(id ? { supprimer: () => effacer('pr_travail_cartes', id, ''), confirmation: `Supprimer la carte « ${k.nom} » ? (les étapes cochées restent dans les catégories)` } : {}),
    apres: (corps) => {
      const filtrer = () => {
        const q = corps.querySelector('#choix-cherche').value.trim().toLowerCase();
        const cat = corps.querySelector('#choix-cat').value;
        corps.querySelectorAll('.bloc-choix').forEach((b) => {
          let vus = 0;
          b.querySelectorAll('label').forEach((l) => { const ok = (!cat || b.dataset.cat === cat) && (!q || l.dataset.texte.includes(q)); l.hidden = !ok; if (ok) vus++; });
          b.hidden = !vus;
        });
      };
      const compter = () => { const n = corps.querySelectorAll('input[name=exos]:checked').length; corps.querySelector('#choix-nb').textContent = `${n} exercice${n > 1 ? 's' : ''} choisi${n > 1 ? 's' : ''}`; };
      corps.querySelector('#choix-cherche').addEventListener('input', filtrer);
      corps.querySelector('#choix-cat').addEventListener('change', filtrer);
      corps.querySelector('.liste-choix').addEventListener('change', compter);
      compter();
    },
  });
}
function formSeance(chevalId, id) {
  const c = E().chevaux.find((x) => x.id === chevalId);
  const s = id ? E().travail_seances.find((x) => x.id === id) : { date: Dates.aujourdhui() };
  // plusieurs types possibles, enregistrés « Liberté, Freestyle » ; un type hors liste va dans « Autre »
  const choisis = String(s.type || '').split(',').map((x) => x.trim()).filter(Boolean);
  const autres = choisis.filter((x) => !TYPES_SEANCE.includes(x)).join(', ');
  ouvrirModal(id ? `Séance de ${c.nom}` : `Nouvelle séance pour ${c.nom}`, `
    ${champDate('date', 'Date', s.date, true)}
    <div class="groupe-coches"><strong>Ce qu'on a fait <span class="gris">(plusieurs choix possibles)</span></strong>
      ${TYPES_SEANCE.map((t) => `<label class="coche"><input type="checkbox" name="types" value="${h(t)}" ${choisis.includes(t) ? 'checked' : ''}> ${h(t)}</label>`).join('')}</div>
    ${champTexte('autre', 'Autre', autres, 'Facultatif')}
    ${champZone('remarque', 'Comment ça s\'est passé ?', s.remarque, 'Exercices travaillés, réactions, progrès…')}`,
  async (fd) => {
    const types = [...fd.getAll('types'), ...String(fd.get('autre') || '').split(',').map((x) => x.trim()).filter(Boolean)];
    const ligne = { cheval_id: c.id, date: fd.get('date'), type: types.join(', '), remarque: (fd.get('remarque') || '').trim() };
    if (id) ligne.id = id; else ligne.auteur_id = S.moi;
    await ecrire('pr_travail_seances', ligne, '');
  }, { pasDeFocus: true, ...(id ? { supprimer: () => effacer('pr_travail_seances', id, ''), confirmation: 'Supprimer cette séance ?' } : {}) });
}
// code vocal : celui que la proprio a choisi pour ce cheval, sinon le code par défaut de l'exercice
const codePerso = (cid, oid) => (E().travail_codes || []).find((x) => x.cheval_id === cid && x.objectif_id === oid);
const codeVocal = (c, o) => { const p = codePerso(c.id, o.id); return p ? p.code : o.code || ''; };
const estCodeVocal = (catId) => /vocal/i.test(((E().travail_categories || []).find((x) => x.id === catId) || {}).nom || '');
async function enregistrerCodeCheval(c, o, valeur) {
  const v = String(valeur || '').trim(), p = codePerso(c.id, o.id);
  if (!v || v === (o.code || '')) { if (p) await effacer('pr_travail_codes', p.id, ''); return; }
  await ecrire('pr_travail_codes', p ? { id: p.id, code: v } : { cheval_id: c.id, objectif_id: o.id, code: v }, '');
}
function formObjectif(chevalId, id, catId) {
  const c = E().chevaux.find((x) => x.id === chevalId);
  const o = id ? E().travail_objectifs.find((x) => x.id === id) : { categorie_id: catId, cheval_id: c.id };
  const def = ETAPES_TRAVAIL[modeObjectif(o)] || ETAPES_TRAVAIL.pied;
  const modif = peutModifTravail(o);
  const hist = id ? historiqueEtapes(c.id, id).slice().reverse() : [];
  const histo = id ? `<h3>Historique de ${h(c.nom)}</h3>${hist.map((x) => `<div class="journal"><span class="date">${Dates.court(x.date)}</span><span>${def.noms[x.etape]}</span></div>`).join('') || '<p class="vide">Pas encore commencé.</p>'}` : '';
  const sousTitre = [o.jeu, o.niveau ? 'Level ' + o.niveau : ''].filter(Boolean).map(h).join(' · ');
  // code vocal : exercice perso → un seul code (o.code) ; exercice commun → code de CE cheval (+ code par défaut pour l'admin)
  const avecCode = estCodeVocal(o.categorie_id) || !!o.code || (id && !!codePerso(c.id, id));
  const perso = !!o.cheval_id;
  const champCodeCheval = avecCode && id && !perso ? `<label>Code vocal pour ${h(c.nom)} <span class="gris">(vide = ${o.code ? `« ${h(o.code)} »` : 'pas de code'})</span>
    <input name="code_cheval" value="${h((codePerso(c.id, id) || {}).code || '')}" placeholder="${h(o.code || 'Ex. : Back')}" autocomplete="off"></label>` : '';
  if (!modif) {
    ouvrirModal(o.nom, `<p class="gris petit">${sousTitre ? sousTitre + ' · ' : ''}exercice commun à tous les chevaux.</p>${champCodeCheval}${histo}`,
      champCodeCheval ? async (fd) => { await enregistrerCodeCheval(c, o, fd.get('code_cheval')); } : null, { pasDeFocus: true });
    return;
  }
  const jeux = [...new Set(E().travail_objectifs.map((x) => x.jeu).filter(Boolean))].sort();
  ouvrirModal(id ? o.nom : 'Nouvel exercice', `
    ${champTexte('nom', estCodeVocal(o.categorie_id) ? 'Ce que ça veut dire' : 'Exercice ou objectif', o.nom, estCodeVocal(o.categorie_id) ? 'Ex. : recule' : 'Ex. : reculer à la voix')}
    ${avecCode || !id ? `<label>${perso ? 'Code vocal' : 'Code vocal par défaut <span class="gris">(tous les chevaux)</span>'}<input name="code" value="${h(o.code || '')}" placeholder="Ex. : Back" autocomplete="off"></label>` : ''}
    ${champCodeCheval}
    <label>Catégorie<select name="categorie_id">${categoriesTravail(c).map((x) => `<option value="${x.id}" ${x.id === o.categorie_id ? 'selected' : ''}>${h(x.nom)}</option>`).join('')}</select></label>
    <div class="deux-col"><label>Level<select name="niveau"><option value="">—</option>${[1, 2, 3, 4].map((n) => `<option value="${n}" ${Number(o.niveau) === n ? 'selected' : ''}>Level ${n}</option>`).join('')}</select></label>
    <label>Jeu <span class="gris">(facultatif)</span><input name="jeu" list="liste-jeux" value="${h(o.jeu || '')}" autocomplete="off" placeholder="Amitié…"></label></div>
    <datalist id="liste-jeux">${jeux.map((j) => `<option value="${h(j)}">`).join('')}</datalist>
    <label>Étapes<select name="mode"><option value="">Comme la catégorie</option>${Object.entries(ETAPES_TRAVAIL).map(([k, d]) => `<option value="${k}" ${k === o.mode ? 'selected' : ''}>${d.lib}</option>`).join('')}</select></label>
    ${!id && estAdmin() ? `<label class="coche"><input type="checkbox" name="commun"> Pour tous les chevaux <span class="gris">(sinon : seulement ${h(c.nom)})</span></label>` : ''}
    ${histo}`,
  async (fd) => {
    const nom = (fd.get('nom') || '').trim();
    if (!nom) { alert('Il faut un nom.'); return false; }
    const ligne = { nom, categorie_id: fd.get('categorie_id'), niveau: Number(fd.get('niveau')) || null, jeu: (fd.get('jeu') || '').trim() || null, mode: fd.get('mode') || null };
    if (fd.has('code')) ligne.code = (fd.get('code') || '').trim() || null;
    if (id) ligne.id = id;
    else {
      ligne.cheval_id = fd.get('commun') === 'on' ? null : c.id;
      ligne.ordre = Math.max(0, ...E().travail_objectifs.filter((x) => x.categorie_id === ligne.categorie_id).map((x) => x.ordre || 0)) + 1;
    }
    const res = await ecrire('pr_travail_objectifs', ligne, '');
    if (fd.has('code_cheval')) await enregistrerCodeCheval(c, res, fd.get('code_cheval'));
  }, id ? { supprimer: () => effacer('pr_travail_objectifs', id, ''), confirmation: o.cheval_id ? `Supprimer « ${o.nom} » et son historique ?` : `Supprimer « ${o.nom} » pour TOUS les chevaux, avec leur historique ?` } : {});
}
function formCategorie(chevalId, id) {
  const c = E().chevaux.find((x) => x.id === chevalId);
  const cat = id ? E().travail_categories.find((x) => x.id === id) : { mode: 'pied' };
  ouvrirModal(id ? cat.nom : 'Nouvelle catégorie', `
    ${champTexte('nom', 'Nom de la catégorie', cat.nom, 'Ex. : Tricks, Code vocal…')}
    <label>Étapes par défaut <span class="gris">(modifiable exercice par exercice)</span><select name="mode">${Object.entries(ETAPES_TRAVAIL).map(([k, d]) => `<option value="${k}" ${k === cat.mode ? 'selected' : ''}>${d.lib}</option>`).join('')}</select></label>
    ${!id && estAdmin() ? `<label class="coche"><input type="checkbox" name="commun"> Pour tous les chevaux <span class="gris">(sinon : seulement ${h(c.nom)})</span></label>` : ''}`,
  async (fd) => {
    const nom = (fd.get('nom') || '').trim();
    if (!nom) { alert('Il faut un nom.'); return false; }
    const ligne = { nom, mode: fd.get('mode') };
    if (id) ligne.id = id;
    else {
      ligne.cheval_id = fd.get('commun') === 'on' ? null : c.id;
      ligne.ordre = Math.max(0, ...E().travail_categories.map((x) => x.ordre || 0)) + 1;
    }
    await ecrire('pr_travail_categories', ligne, '');
  }, id ? { supprimer: () => effacer('pr_travail_categories', id, ''), confirmation: cat.cheval_id ? `Supprimer « ${cat.nom} », ses exercices et leur historique ?` : `Supprimer « ${cat.nom} » pour TOUS les chevaux, avec ses exercices et leur historique ?` } : {});
}

async function electrifChange(x) {
  const auj = Dates.aujourdhui();
  await ecrire('pr_electrificateurs', { id: x.id, dernier: auj }, `a changé : ${x.nom}`);
  if (x.prairie_id) await ecrire('pr_prairies_journal', { prairie_id: x.prairie_id, date: auj, texte: `🔋 ${x.nom} changé`, auteur_id: S.moi }, '');
}

// Réparation : pos = { x, y } sur le plan (nouvelle), ou id (existante)
function formReparation(id, pos) {
  const r = id ? E().reparations.find((x) => x.id === id) : { date: Dates.aujourdhui(), x: pos.x, y: pos.y, prairie_id: prairieAuPoint(pos.x, pos.y) };
  const peutSuppr = !id || peutGerer() || r.auteur_id === S.moi;
  ouvrirModal(id ? 'À réparer' : 'Signaler un truc à réparer', `
    ${champTexte('texte', 'Quoi ?', r.texte, 'Ex. : fil cassé, piquet couché, abreuvoir qui fuit…')}
    <label>Prairie<select name="prairie_id"><option value="">(autre endroit)</option>
      ${prairiesTriees().map((p) => `<option value="${p.id}" ${p.id === r.prairie_id ? 'selected' : ''}>${h(p.nom)}</option>`).join('')}</select></label>
    ${champDate('date', 'Signalé le', r.date, true)}
    ${id ? `<label class="coche"><input type="checkbox" name="repare" ${r.repare_le ? 'checked' : ''}> Réparé</label>` : ''}`,
  async (fd) => {
    const texte = (fd.get('texte') || '').trim();
    if (!texte) { alert('Dis ce qui est cassé.'); return false; }
    const ligne = { texte, prairie_id: fd.get('prairie_id') || null, date: fd.get('date') };
    if (id) {
      ligne.id = id;
      const repare = fd.get('repare') === 'on';
      if (repare && !r.repare_le) { await reparer({ ...r, ...ligne }); ligne.repare_le = Dates.aujourdhui(); }
      if (!repare) ligne.repare_le = null;
    } else Object.assign(ligne, { x: r.x, y: r.y, auteur_id: S.moi });
    await ecrire('pr_reparations', ligne, id ? `a modifié : à réparer « ${texte} »` : `a signalé un truc à réparer : ${texte}`);
  }, id && peutSuppr ? { supprimer: () => effacer('pr_reparations', id, `a supprimé : à réparer « ${r.texte} »`), confirmation: 'Supprimer ce signalement ?' } : {});
}
async function reparer(r) {
  const auj = Dates.aujourdhui();
  await ecrire('pr_reparations', { id: r.id, repare_le: auj }, `a réparé : ${r.texte}`);
  if (r.prairie_id) await ecrire('pr_prairies_journal', { prairie_id: r.prairie_id, date: auj, texte: `🔧 Réparé : ${r.texte}`, auteur_id: S.moi }, '');
}

// ------------------------------------------------------------------ FOIN (râtelier des prairies 2 et 3)
// Un remplissage = des grandes balles carrées, des balles rondes (350 kg) et/ou des petits ballots (11 à 15 kg).
// On suppose que le râtelier est vide quand on le remplit : le foin d'un remplissage est mangé jusqu'au suivant.
const POIDS_BALLE = 350, POIDS_BALLOT = 13;
const kgFoin = (f) => ((Number(f.carrees) || 0) + (Number(f.rondes) || 0)) * (Number(f.poids_balle) || POIDS_BALLE)
  + (Number(f.ballots) || 0) * (Number(f.poids_ballot) || POIDS_BALLOT);
const kg = (x) => `${Math.round(x).toLocaleString('fr-BE')} kg`;
const kgJ = (x) => `${(Math.round(x * 10) / 10).toLocaleString('fr-BE')} kg`;
function texteFoin(f) {
  const n = (v) => String(Number(v)).replace('.', ',');
  const pl = (v, un, plusieurs) => `${n(v)} ${Number(v) > 1 ? plusieurs : un}`.replace(/ /g, ' '); // jamais coupé
  return [
    Number(f.carrees) ? pl(f.carrees, 'grande balle carrée', 'grandes balles carrées') : '',
    Number(f.rondes) ? pl(f.rondes, 'balle ronde', 'balles rondes') : '',
    Number(f.ballots) ? pl(f.ballots, 'petit ballot', 'petits ballots') : '',
  ].filter(Boolean).join(', ') || 'rien';
}
// HorseID (base belge d'identification des équidés) : en ordre / pas en ordre / pas indiqué
function texteHorseid(c) {
  const le = c.horseid_le ? ` <span class="gris petit">(vérifié le ${Dates.court(c.horseid_le)})</span>` : '';
  if (c.horseid === 'ok') return `<p>🪪 HorseID : <span class="etiquette s-ok">En ordre</span>${le}</p>`;
  if (c.horseid === 'non') return `<p>🪪 HorseID : <span class="etiquette s-retard">Pas en ordre</span>${le}</p>`;
  return '<p class="gris">🪪 HorseID : pas encore indiqué</p>';
}
function foinCheval(c) {
  const pr = c.prairie_id && prairie(c.prairie_id);
  if (!pr || !pr.foin) return '';
  if (c.hors_foin) return '<p class="gris">🌾 Ne compte pas dans le calcul du foin du râtelier.</p>';
  const { nb, recent } = consoFoin(pr.id);
  if (!recent || !nb || !recent.parCheval) return '';
  if (c.arrivee && c.arrivee >= recent.au) return '<p class="gris">🌾 Arrivé récemment : sa part de foin se calculera aux prochains remplissages.</p>';
  return `<p>🌾 Foin du râtelier : ≈ <strong>${kgJ(recent.parCheval)}</strong> par jour <span class="gris petit">(moyenne de la prairie partagée entre ${nb} chevaux, ${Dates.court(recent.du)} – ${Dates.court(recent.au)})</span></p>`;
}
// Séjours : dans quelle prairie était un cheval un jour donné (historique des changements de prairie).
// Pas de séjour noté = toujours dans sa prairie actuelle ; avant son arrivée à l'écurie = absent.
const sejours = (chevalId) => (E().sejours || []).filter((s) => s.cheval_id === chevalId).sort((a, b) => (a.depuis || '').localeCompare(b.depuis || ''));
const absencesCheval = (chevalId) => (E().absences_chevaux || []).filter((a) => a.cheval_id === chevalId).sort((a, b) => b.debut.localeCompare(a.debut));
function prairieLe(c, d) {
  if (c.arrivee && d < c.arrivee) return null;
  if (absencesCheval(c.id).some((a) => a.debut <= d && d <= a.fin)) return null; // stage, clinique… : dans aucune prairie
  const l = sejours(c.id);
  if (!l.length) return c.prairie_id;
  let p = l[0].prairie_id;
  l.forEach((s) => { if (!s.depuis || s.depuis <= d) p = s.prairie_id; });
  return p;
}
function texteSejour(c) {
  const l = sejours(c.id);
  const der = l[l.length - 1];
  if (!der || !der.depuis || der.prairie_id !== c.prairie_id) return '';
  const avant = l.length > 1 ? prairie(l[l.length - 2].prairie_id) : null;
  return ` depuis le ${Dates.court(der.depuis)}${avant ? ` (avant : ${h(avant.nom)})` : ''}`;
}
const remplissages = (prairieId) => (E().foin || []).filter((f) => f.prairie_id === prairieId).sort((a, b) => a.date.localeCompare(b.date));

// Consommation : périodes entre deux remplissages, et moyenne de la saison (du 1er août au 31 juillet).
function consoFoin(prairieId) {
  const liste = remplissages(prairieId);
  // les chevaux marqués « hors foin » (ex. : un shetland) ne comptent pas dans la division
  const nb = chevauxActifs().filter((c) => c.prairie_id === prairieId && !c.hors_foin).length;
  const horsFoin = chevauxActifs().filter((c) => c.prairie_id === prairieId && c.hors_foin).map((c) => c.nom);
  // « jours-chevaux » d'une période : chaque jour, on compte les chevaux qui étaient dans CETTE prairie
  // (arrivée à l'écurie et changements de prairie compris)
  const comptes = chevauxActifs().filter((c) => !c.hors_foin);
  const ici = (c, d) => prairieLe(c, d) === prairieId;
  const joursChevaux = (du, au) => { let s = 0; for (let d = du; d < au; d = Dates.ajouter(d, 1)) comptes.forEach((c) => { if (ici(c, d)) s++; }); return s; };
  const arrivesPendant = (du, au) => comptes.filter((c) => { let vu = false, pas = false; for (let d = du; d < au; d = Dates.ajouter(d, 1)) { if (ici(c, d)) vu = true; else pas = true; } return vu && pas; }).map((c) => c.nom);
  const periodes = [];
  for (let i = 0; i < liste.length - 1; i++) {
    const jours = Dates.ecart(liste[i].date, liste[i + 1].date);
    // fond_donne sur le remplissage SUIVANT = le reste de celui-ci a été donné à d'autres chevaux (non pesé)
    const jc = joursChevaux(liste[i].date, liste[i + 1].date);
    if (jours > 0) periodes.push({ f: liste[i], jours, kg: kgFoin(liste[i]), parJour: kgFoin(liste[i]) / jours, parCheval: jc ? kgFoin(liste[i]) / jc : null, fond: !!liste[i + 1].fond_donne });
  }
  let recent = null;
  if (liste.length >= 2) {
    const dernier = liste[liste.length - 1];
    // moyenne sur TOUTE la saison de foin (du 1er août au 31 juillet), du premier au dernier remplissage
    const [an, mo] = dernier.date.split('-').map(Number);
    const debutSaison = `${mo >= 8 ? an : an - 1}-08-01`;
    const k = liste.findIndex((f) => f.date >= debutSaison);
    const jours = Dates.ecart(liste[k].date, dernier.date);
    const total = liste.slice(k, liste.length - 1).reduce((s, f) => s + kgFoin(f), 0);
    const fond = liste.slice(k + 1).filter((f) => f.fond_donne).length;
    const jc = joursChevaux(liste[k].date, dernier.date);
    if (jours > 0) recent = { du: liste[k].date, au: dernier.date, jours, total, parJour: total / jours, fond,
      parCheval: jc ? total / jc : null, nbMoyen: jc / jours, arrives: arrivesPendant(liste[k].date, dernier.date) };
  }
  // par mois (foin mis dans le râtelier)
  const mois = {};
  liste.forEach((f) => { const m = f.date.slice(0, 7); mois[m] = (mois[m] || 0) + kgFoin(f); });
  return { liste, nb, horsFoin, periodes, recent, mois };
}

function carteFoin(pr) {
  const { liste, nb, horsFoin, periodes, recent, mois } = consoFoin(pr.id);
  const peut = peutFoin();
  const auj = Dates.aujourdhui();
  const dernier = liste[liste.length - 1];
  const parPeriode = new Map(periodes.map((p) => [p.f.id, p]));
  const nomMois = (m) => { const [a, mo] = m.split('-').map(Number); return new Date(a, mo - 1, 1).toLocaleDateString('fr-BE', { month: 'long', year: 'numeric' }); };
  return `<div class="titre-ligne"><h3>Râtelier</h3>${peut ? `<button class="lien" data-action="foin" data-prairie="${pr.id}">+ Râtelier rempli</button>` : ''}</div>
    ${dernier ? `<p>Dernier remplissage : <strong>${Dates.court(dernier.date)}</strong> <span class="gris">(${Dates.relatif(dernier.date)})</span> · ${texteFoin(dernier)} · ${kg(kgFoin(dernier))}</p>` : '<p class="vide">Aucun remplissage noté.</p>'}
    ${recent ? `<div class="conso">
      <div><span class="gris petit">Prairie</span><strong>≈ ${kgJ(recent.parJour)}</strong><span class="gris petit">par jour</span></div>
      <div><span class="gris petit">Par cheval</span><strong>${recent.parCheval ? '≈ ' + kgJ(recent.parCheval) : '—'}</strong><span class="gris petit">par jour${nb ? `<br>(${recent.arrives.length ? (Math.round(recent.nbMoyen * 10) / 10).toLocaleString('fr-BE') + ' chevaux en moyenne' : nb + ' chevaux'})` : ''}</span></div>
      <div><span class="gris petit">Sur 30 jours</span>${recent.parCheval && nb
        ? `<strong>≈ ${kg(recent.parCheval * nb * 30)}</strong><span class="gris petit">pour ${nb}&nbsp;cheva${nb > 1 ? 'ux' : 'l'} (présent${nb > 1 ? 's' : ''} aujourd'hui)</span>`
        : `<strong>≈ ${kg(recent.parJour * 30)}</strong><span class="gris petit">pour la prairie</span>`}</div>
    </div>
    <p class="gris petit">Moyenne de la saison, du ${Dates.court(recent.du)} au ${Dates.court(recent.au)} (${recent.jours} jours, ${kg(recent.total)}). Calcul approximatif : on suppose que le râtelier est vide à chaque remplissage, en comptant jour par jour les chevaux présents dans la prairie (arrivées, changements de prairie, stages et cliniques compris).${recent.arrives.length ? ` Présent${recent.arrives.length > 1 ? 's' : ''} seulement une partie de la période (arrivée, changement de prairie, stage ou clinique) : ${recent.arrives.map(h).join(', ')}.` : ''} Petits ballots comptés à ${POIDS_BALLOT} kg, sauf autre poids encodé.${horsFoin.length ? ` Pas compté${horsFoin.length > 1 ? 's' : ''} : ${horsFoin.map(h).join(', ')} (mange très peu au râtelier).` : ''}${recent.fond ? ` <strong>Sur cette période, le fond du râtelier a été donné ${recent.fond} fois à d'autres chevaux (non pesé) : la consommation réelle de la prairie est un peu plus basse.</strong>` : ''}</p>`
    : liste.length === 1 ? '<p class="gris petit">La consommation se calculera dès le prochain remplissage.</p>' : ''}
    ${liste.length ? `<details class="details-foin"><summary>Tous les remplissages (${liste.length})</summary>
      ${liste.slice().reverse().map((f) => { const p = parPeriode.get(f.id); return `<div class="journal">
        <span class="date">${Dates.court(f.date)}</span>
        <span>${texteFoin(f)} · <strong>${kg(kgFoin(f))}</strong>${p ? `<br><span class="gris">a duré ${p.jours} jour${p.jours > 1 ? 's' : ''} · ≈ ${kgJ(p.parJour)}/jour${p.parCheval ? ` · ${kgJ(p.parCheval)}/cheval` : ''}${p.fond ? '<br>🔁 fond donné à d\'autres chevaux' : ''}</span>` : f.date <= auj ? '<br><span class="gris">en cours</span>' : ''}${f.remarque ? `<br><span class="gris">${h(f.remarque)}</span>` : ''}</span>
        ${peut ? `<button class="lien-x" data-action="foin" data-prairie="${pr.id}" data-id="${f.id}">✏️</button>` : ''}</div>`; }).join('')}
      <h4>Par mois</h4>
      ${Object.keys(mois).sort().reverse().map((m) => `<div class="journal"><span class="date">${nomMois(m)}</span><span>${kg(mois[m])} mis au râtelier</span></div>`).join('')}
    </details>` : ''}`;
}

// Onglet Foin : une carte par prairie à râtelier, avec un résumé commun en tête.
function vueFoin() {
  const prs = prairiesTriees().filter((p) => p.foin);
  if (!prs.length) return '<p class="vide">Aucune prairie avec râtelier.</p>';
  const consos = prs.map((p) => ({ p, c: consoFoin(p.id) }));
  const avecMoyenne = consos.filter((x) => x.c.recent);
  const totalJour = avecMoyenne.reduce((s, x) => s + x.c.recent.parJour, 0);
  const resume = avecMoyenne.length ? `<section class="carte"><h2>En résumé</h2>
    ${avecMoyenne.map((x) => `<div class="journal"><span>${h(x.p.nom)}</span><span class="droite">≈ ${kgJ(x.c.recent.parJour)}/jour${x.c.recent.parCheval ? `<br><span class="gris petit">≈ ${kgJ(x.c.recent.parCheval)} par cheval</span>` : ''}</span></div>`).join('')}
    ${avecMoyenne.length > 1 ? `<div class="journal"><strong>Ensemble</strong><span class="droite"><strong>≈ ${kgJ(totalJour)}/jour</strong><br><span class="gris petit">≈ ${kg(totalJour * 30)} par mois</span></span></div>` : ''}
  </section>` : '';
  return resume + consos.map(({ p }) => `<section class="carte"><h2>${h(p.nom)}</h2>${carteFoin(p)}</section>`).join('');
}

// Note libre dans le carnet d'un cheval (prise de sang, résultats d'examen, observation…)
function formNoteCheval(chevalId, id) {
  const c = E().chevaux.find((x) => x.id === chevalId);
  const n = id ? E().notes_chevaux.find((x) => x.id === id) : { date: Dates.aujourdhui() };
  ouvrirModal(`Note pour ${c.nom}`, `
    ${champDate('date', 'Date', n.date, true)}
    <label>Note<textarea name="texte" rows="6" placeholder="Ex. : prise de sang, résultats : …">${h(n.texte || '')}</textarea></label>
    <p class="gris petit">Visible par toutes, comme le reste de la fiche.</p>`,
  async (fd) => {
    const texte = (fd.get('texte') || '').trim();
    if (!texte) { alert('Écris la note.'); return false; }
    const ligne = { cheval_id: chevalId, date: fd.get('date'), texte, auteur_id: S.moi };
    if (id) ligne.id = id;
    await ecrire('pr_notes_chevaux', ligne, `a ${id ? 'modifié une' : 'ajouté une'} note pour ${c.nom} (${Dates.court(ligne.date)}) : ${texte.slice(0, 60)}${texte.length > 60 ? '…' : ''}`);
  }, id ? { supprimer: () => effacer('pr_notes_chevaux', id, `a supprimé une note de ${c.nom}`), confirmation: 'Supprimer cette note ?' } : {});
}

// Absence d'un cheval (stage, clinique…) : jours COMPLETS d'absence (départ à midi et retour l'après-midi = jours entre les deux)
function formAbsenceCheval(chevalId, id) {
  const c = E().chevaux.find((x) => x.id === chevalId);
  const a = id ? E().absences_chevaux.find((x) => x.id === id) : { debut: Dates.aujourdhui(), fin: Dates.aujourdhui() };
  ouvrirModal(`Absence de ${c.nom}`, `
    <p class="gris petit">Ne compter que les jours complets d'absence. Ex. : départ le 19 à midi, retour le 23 l'après-midi = du 19 au 22 (4 jours).</p>
    ${champDate('debut', "Premier jour d'absence", a.debut, true)}
    ${champDate('fin', "Dernier jour d'absence", a.fin, true)}
    <p class="gris petit" id="nb-jours"></p>
    ${champTexte('motif', 'Motif', a.motif, 'Stage, clinique…')}`,
  async (fd) => {
    const ligne = { cheval_id: chevalId, debut: fd.get('debut'), fin: fd.get('fin'), motif: (fd.get('motif') || '').trim() || null };
    if (ligne.fin < ligne.debut) { alert('Le dernier jour est avant le premier.'); return false; }
    if (id) ligne.id = id;
    await ecrire('pr_absences_chevaux', ligne, `a noté une absence de ${c.nom} du ${Dates.court(ligne.debut)} au ${Dates.court(ligne.fin)}${ligne.motif ? ' (' + ligne.motif + ')' : ''}`);
  }, {
    pasDeFocus: true,
    apres: (corps) => {
      const maj = () => { const d = corps.querySelector('[name=debut]').value, f = corps.querySelector('[name=fin]').value; corps.querySelector('#nb-jours').textContent = d && f && f >= d ? `= ${Dates.ecart(d, f) + 1} jour(s) d'absence` : ''; };
      corps.querySelectorAll('input[type=date]').forEach((i) => i.addEventListener('input', maj)); maj();
    },
    ...(id ? { supprimer: () => effacer('pr_absences_chevaux', id, `a supprimé une absence de ${c.nom}`), confirmation: 'Supprimer cette absence ?' } : {}),
  });
}

function formFoin(prairieId, id) {
  const pr = prairie(prairieId);
  const f = id ? E().foin.find((x) => x.id === id) : { date: Dates.aujourdhui(), carrees: 0, rondes: 0, ballots: 0, poids_ballot: POIDS_BALLOT };
  const nb = (nom, lib, val, aide) => `<label>${lib} ${aide ? `<span class="gris">${aide}</span>` : ''}<input type="number" name="${nom}" min="0" step="0.5" inputmode="decimal" value="${Number(val) || 0}"></label>`;
  ouvrirModal(`Râtelier : ${pr.nom}`, `
    ${champDate('date', 'Rempli le', f.date, true)}
    ${nb('carrees', 'Grandes balles carrées', f.carrees, '(350 kg)')}
    ${nb('rondes', 'Balles rondes', f.rondes, '(350 kg)')}
    ${nb('ballots', 'Petits ballots', f.ballots, '(11 à 15 kg)')}
    <label>Poids d'un petit ballot (kg)<input type="number" name="poids_ballot" min="5" max="40" step="0.5" inputmode="decimal" value="${Number(f.poids_ballot) || POIDS_BALLOT}"></label>
    <label class="coche"><input type="checkbox" name="fond_donne" ${f.fond_donne ? 'checked' : ''}> Avant ce remplissage, le fond du râtelier a été donné à d'autres chevaux (ex. : prairie 3)</label>
    ${champTexte('remarque', 'Remarque', f.remarque, 'Ex. : foin de 2e coupe, balle entamée…')}
    <p class="gris petit" id="total-foin"></p>`,
  async (fd) => {
    const ligne = {
      prairie_id: prairieId, date: fd.get('date'),
      carrees: Number(fd.get('carrees')) || 0, rondes: Number(fd.get('rondes')) || 0, ballots: Number(fd.get('ballots')) || 0,
      poids_balle: POIDS_BALLE, poids_ballot: Number(fd.get('poids_ballot')) || POIDS_BALLOT,
      fond_donne: fd.get('fond_donne') === 'on',
      remarque: (fd.get('remarque') || '').trim() || null, auteur_id: S.moi,
    };
    if (!kgFoin(ligne)) { alert('Indique au moins une balle ou un ballot.'); return false; }
    if (id) ligne.id = id;
    await ecrire('pr_foin', ligne, `${id ? 'a modifié un remplissage' : 'a rempli le râtelier'} de ${pr.nom} (${Dates.court(ligne.date)}) : ${texteFoin(ligne)}, ${kg(kgFoin(ligne))}`);
  }, {
    pasDeFocus: true,
    apres: (corps) => {
      const val = (n) => corps.querySelector(`[name=${n}]`).value;
      const maj = () => { corps.querySelector('#total-foin').textContent = `Total : ${kg(kgFoin({ carrees: val('carrees'), rondes: val('rondes'), ballots: val('ballots'), poids_ballot: val('poids_ballot') }))}`; };
      corps.querySelectorAll('input').forEach((i) => i.addEventListener('input', maj)); maj();
    },
    ...(id ? { supprimer: () => effacer('pr_foin', id, `a supprimé un remplissage du râtelier de ${pr.nom} (${Dates.court(f.date)})`), confirmation: 'Supprimer ce remplissage ?' } : {}),
  });
}

// Panier : mettre (date de début) ou enlever (date de fin) ; chaque période est gardée d'année en année.
function formPanier(chevalId) {
  const c = E().chevaux.find((x) => x.id === chevalId);
  const ouverte = E().paniers.find((x) => x.cheval_id === c.id && !x.fin);
  if (ouverte) {
    ouvrirModal(`Enlever le panier : ${c.nom}`, `<p>Panier mis le ${Dates.court(ouverte.debut)}.</p>
      ${champDate('fin', 'Panier enlevé le', Dates.aujourdhui(), true)}`,
    async (fd) => {
      if (fd.get('fin') < ouverte.debut) { alert('La date est avant la mise du panier.'); return false; }
      await ecrire('pr_paniers', { id: ouverte.id, fin: fd.get('fin') }, `a enlevé le panier de ${c.nom} le ${Dates.court(fd.get('fin'))}`);
    }, { pasDeFocus: true, texteValider: 'Enlever le panier' });
  } else {
    ouvrirModal(`Mettre le panier : ${c.nom}`, `
      ${champDate('debut', 'Panier mis le', Dates.aujourdhui(), true)}
      ${champTexte('remarque', 'Remarque', '', 'Facultatif')}`,
    async (fd) => {
      await ecrire('pr_paniers', { cheval_id: c.id, debut: fd.get('debut'), fin: null, remarque: fd.get('remarque') },
        `a mis le panier à ${c.nom} le ${Dates.court(fd.get('debut'))}`);
    }, { pasDeFocus: true, texteValider: 'Mettre le panier' });
  }
}

function formPeriodePanier(id) {
  const p = E().paniers.find((x) => x.id === id);
  const c = E().chevaux.find((x) => x.id === p.cheval_id);
  ouvrirModal(`Panier de ${c.nom}`, `<div class="deux-col">
    ${champDate('debut', 'Mis le', p.debut, true)}${champDate('fin', 'Enlevé le (vide = encore mis)', p.fin)}</div>
    ${champTexte('remarque', 'Remarque', p.remarque, 'Facultatif')}`,
  async (fd) => {
    if (fd.get('fin') && fd.get('fin') < fd.get('debut')) { alert('La date de fin est avant la date de début.'); return false; }
    await ecrire('pr_paniers', { id, debut: fd.get('debut'), fin: fd.get('fin') || null, remarque: fd.get('remarque') },
      `a modifié une période de panier de ${c.nom}`);
  }, { pasDeFocus: true, supprimer: () => effacer('pr_paniers', id, `a supprimé une période de panier de ${c.nom}`), confirmation: 'Supprimer cette période de panier ?' });
}

function champDelai(nom, jours, defaut) {
  let val = '', unite = 'mois';
  if (jours !== '' && jours !== undefined && jours !== null) {
    const j = Number(jours);
    if (j === 0) { val = 0; unite = 'jours'; }
    else if (j % 7 === 0 && j < 140) { val = j / 7; unite = 'semaines'; }
    else if (Math.abs(j * 12 / 365 - Math.round(j * 12 / 365)) < 0.05) { val = Math.round(j * 12 / 365); unite = 'mois'; }
    else { val = j; unite = 'jours'; }
  }
  return `<span class="delai"><input type="number" min="0" name="${nom}" value="${val}" placeholder="${defaut || ''}">
    <select name="${nom}_u">${['jours', 'semaines', 'mois'].map((u) => `<option ${u === unite ? 'selected' : ''}>${u}</option>`).join('')}</select></span>`;
}
function lireDelai(fd, nom) {
  const v = fd.get(nom);
  if (v === '' || v === null) return null;
  const n = Number(v), u = fd.get(nom + '_u');
  return u === 'semaines' ? n * 7 : u === 'mois' ? Math.round(n * 365 / 12) : n;
}

function formDelais(chevalId) {
  const c = E().chevaux.find((x) => x.id === chevalId);
  ouvrirModal(`Délais pour ${c.nom}`, `<p class="gris petit">Laisser vide = réglage habituel (indiqué en gris). Mettre 0 = pas de rappel automatique pour ${h(c.nom)} : on te demande après chaque soin. Un délai (ex. 7 semaines pour le parage) = rappel automatique.</p>
    ${typesActifs().map((t) => `<label>${h(t.nom)} <span class="gris">(habituel : ${Delais.texte(t.delai_jours)})</span>${champDelai('d_' + t.id, (c.delais || {})[t.id], '')}</label>`).join('')}`,
  async (fd) => {
    const delais = {};
    typesActifs().forEach((t) => { const d = lireDelai(fd, 'd_' + t.id); if (d !== null) delais[t.id] = d; });
    await ecrire('pr_chevaux', { id: c.id, delais }, `a modifié les délais de soins de ${c.nom}`);
  }, { pasDeFocus: true });
}

function formCheval(chevalId) {
  const c = chevalId ? E().chevaux.find((x) => x.id === chevalId) : { delais: {} };
  const props = chevalId ? proprios(c.id).map((p) => p.id) : [];
  ouvrirModal(chevalId ? `Fiche de ${c.nom}` : 'Nouveau cheval', `
    ${champTexte('nom', 'Nom', c.nom)}
    <label>Prairie<select name="prairie_id"><option value="">—</option>${prairiesTriees().map((p) => `<option value="${p.id}" ${p.id === c.prairie_id ? 'selected' : ''}>${h(p.nom)}</option>`).join('')}</select></label>
    ${champDate('depuis_prairie', 'Dans cette prairie depuis le <span class="gris">(sert au calcul du foin)</span>', chevalId ? ((sejours(c.id).slice(-1)[0] || {}).depuis || '') : '')}
    <div class="groupe-coches"><strong>Proprio(s)</strong>${E().personnes.filter((p) => p.role !== 'gerante' || props.includes(p.id) || true).sort((a, b) => a.prenom.localeCompare(b.prenom))
      .map((p) => `<label class="coche"><input type="checkbox" name="proprios" value="${p.id}" ${props.includes(p.id) ? 'checked' : ''}> ${h(p.prenom)}</label>`).join('')}</div>
    <div class="deux-col">${champTexte('race', 'Race', c.race)}${champTexte('robe', 'Robe', c.robe)}
    ${champTexte('sexe', 'Sexe', c.sexe, 'Hongre, jument…')}${champTexte('naissance', 'Naissance', c.naissance, 'Année ou date')}
    ${champTexte('puce', 'N° de puce', c.puce)}${champTexte('passeport', 'Passeport', c.passeport)}</div>
    ${champDate('arrivee', 'Arrivée à l\'écurie', c.arrivee)}
    <label>HorseID<select name="horseid">${[['', 'Pas encore indiqué'], ['ok', 'En ordre'], ['non', 'Pas en ordre']].map(([v, lib]) => `<option value="${v}" ${(c.horseid || '') === v ? 'selected' : ''}>${lib}</option>`).join('')}</select></label>
    ${champDate('horseid_le', 'HorseID vérifié le', c.horseid_le)}
    ${peutGerer() ? `<label class="coche"><input type="checkbox" name="hors_foin" ${c.hors_foin ? 'checked' : ''}> Ne compte pas dans le calcul du foin <span class="gris">(ex. : shetland qui mange à peine au râtelier ; choix de la gérante)</span></label>` : ''}
    ${chevalId && estAMoi(c) ? `<label class="coche"><input type="checkbox" name="travail" ${c.travail ? 'checked' : ''}> 🏇 Suivi du travail <span class="gris">(onglet visible seulement par les proprios)</span></label>` : ''}
    ${champZone('sante', 'Santé', c.sante, 'Allergies, traitements en cours, antécédents…')}
    ${champZone('ration', 'Ration et compléments', c.ration, 'Ex. : CMV 60 g/jour…')}
    ${champZone('contacts', 'Contacts', c.contacts, 'Véto, maréchal, dentiste, ostéo…')}
    ${champZone('remarques', 'Remarques', c.remarques)}`,
  async (fd) => {
    const nom = (fd.get('nom') || '').trim();
    if (!nom) { alert('Il faut un nom.'); return false; }
    const ligne = { nom, prairie_id: fd.get('prairie_id') || null, arrivee: fd.get('arrivee') || null,
      horseid: fd.get('horseid') || null, horseid_le: fd.get('horseid_le') || null };
    if (peutGerer()) ligne.hors_foin = fd.get('hors_foin') === 'on'; // la proprio ne voit pas la case : on garde la valeur
    if (chevalId && estAMoi(c)) ligne.travail = fd.get('travail') === 'on';
    ['race', 'robe', 'sexe', 'naissance', 'puce', 'passeport', 'sante', 'ration', 'contacts', 'remarques'].forEach((k) => { ligne[k] = fd.get(k); });
    if (chevalId) ligne.id = chevalId;
    const ancienne = chevalId ? prairie(c.prairie_id) : null;
    const nouvelle = prairie(ligne.prairie_id);
    let action = chevalId ? `a modifié la fiche de ${nom}` : `a ajouté le cheval ${nom}`;
    const HID = { ok: 'en ordre', non: 'pas en ordre' };
    if (chevalId && (c.horseid || null) !== ligne.horseid) action += ` (HorseID : ${HID[ligne.horseid] || 'pas indiqué'})`;
    if (chevalId && c.prairie_id !== ligne.prairie_id) action += ` (prairie : ${ancienne ? ancienne.nom : '—'} → ${nouvelle ? nouvelle.nom : '—'})`;
    const dep = fd.get('depuis_prairie') || null;
    if (chevalId && c.prairie_id !== ligne.prairie_id && dep) action += ` le ${Dates.court(dep)}`;
    const res = await ecrire('pr_chevaux', ligne, action);
    // historique des prairies (pour le foin)
    const l = sejours(res.id), der = l[l.length - 1];
    if (!chevalId) {
      if (ligne.prairie_id) await ecrire('pr_sejours', { cheval_id: res.id, prairie_id: ligne.prairie_id, depuis: dep || ligne.arrivee || null }, '');
    } else if (c.prairie_id !== ligne.prairie_id) {
      if (!l.length && c.prairie_id) await ecrire('pr_sejours', { cheval_id: res.id, prairie_id: c.prairie_id, depuis: null }, '');
      if (ligne.prairie_id) await ecrire('pr_sejours', { cheval_id: res.id, prairie_id: ligne.prairie_id, depuis: dep || Dates.aujourdhui() }, '');
    } else if (ligne.prairie_id && dep && (!der || der.depuis !== dep)) {
      if (der && der.prairie_id === ligne.prairie_id) await ecrire('pr_sejours', { id: der.id, depuis: dep }, '');
      else await ecrire('pr_sejours', { cheval_id: res.id, prairie_id: ligne.prairie_id, depuis: dep }, '');
    }
    const voulus = fd.getAll('proprios');
    for (const l of E().liens.filter((x) => x.cheval_id === res.id && !voulus.includes(x.personne_id))) await effacer('pr_chevaux_personnes', l.id, '');
    for (const pid of voulus.filter((p) => !props.includes(p))) await ecrire('pr_chevaux_personnes', { cheval_id: res.id, personne_id: pid }, '');
    if (!chevalId) { S.chevalId = res.id; S.vue = 'fiche'; }
  }, {
    apres: (corps) => {
      const sel = corps.querySelector('[name=prairie_id]'), dep = corps.querySelector('[name=depuis_prairie]');
      sel.addEventListener('change', () => { if (chevalId) dep.value = sel.value === c.prairie_id ? ((sejours(c.id).slice(-1)[0] || {}).depuis || '') : Dates.aujourdhui(); });
    },
  });
}

// ------------------------------------------------------------------ plantations (semis)
const plantations = () => (E().plantations || []).slice().sort((a, b) => b.date.localeCompare(a.date) || String(b.cree_le).localeCompare(String(a.cree_le)));
const parcellesPlantation = (pl) => (Array.isArray(pl.parcelles) ? pl.parcelles : []).map((id) => E().parcelles.find((x) => x.id === id)).filter(Boolean);
const peutPlanter = () => estGerante() || !!(moi() && moi().peut_parcelles) || E().parcelles.some(peutModifierParcelle);
const peutModifPlantation = (pl) => estGerante() || !!(moi() && moi().peut_parcelles) || parcellesPlantation(pl).some(peutModifierParcelle);
// une plantation ; sauf = id de la parcelle d'où on regarde (on n'affiche alors que les « autres » parcelles)
function lignePlantation(pl, sauf) {
  const ps = parcellesPlantation(pl);
  const autres = ps.filter((x) => x.id !== sauf);
  const qte = Number(pl.quantite) ? ` <span class="nowrap">· ${String(Number(pl.quantite)).replace('.', ',')}&nbsp;kg</span>` : '';
  const parc = sauf ? (autres.length ? `<br><span class="gris petit">aussi : ${autres.map((x) => h(x.nom)).join(', ')}</span>` : '')
    : `<br>${ps.map((x) => `<span class="badge-parcelle">${h(x.nom)}</span>`).join('')}`;
  return `<div class="plant"><span class="date">${Dates.court(pl.date)}</span><span class="quoi"><strong>${h(pl.semis)}</strong>${qte}${parc}${pl.remarque && !sauf ? `<br><span class="gris petit">${h(pl.remarque)}</span>` : ''}</span>
    ${peutModifPlantation(pl) ? `<button type="button" class="lien-x" data-action="plantation" data-plantation="${pl.id}" title="Modifier">✏️</button>` : ''}</div>`;
}
// retour = id d'une parcelle : après l'enregistrement, on revient à sa fenêtre
function formPlantation(id, retour) {
  const pl = id ? E().plantations.find((x) => x.id === id) : { date: Dates.aujourdhui(), parcelles: retour ? [retour] : [] };
  const choisies = Array.isArray(pl.parcelles) ? pl.parcelles : [];
  const parPrairie = prairiesTriees().map((pr) => {
    const ps = E().parcelles.filter((x) => x.prairie_id === pr.id).sort((a, b) => (a.ordre || 0) - (b.ordre || 0));
    return ps.length ? `<h4>${h(pr.nom)}</h4><div class="coches">${ps.map((x) => `<label class="coche"><input type="checkbox" name="parcelles" value="${x.id}" ${choisies.includes(x.id) ? 'checked' : ''}> ${h(x.nom)}</label>`).join('')}</div>` : '';
  }).join('');
  const revenir = () => { if (retour) { rendre(); formParcelle(retour); return false; } return true; };
  ouvrirModal(id ? 'Plantation' : 'Noter une plantation', `
    <div class="deux-col">${champDate('date', 'Date', pl.date, true)}
      <label>Quantité (kg) <span class="gris">facultatif</span><input type="number" name="quantite" min="0" step="0.1" inputmode="decimal" value="${pl.quantite ?? ''}"></label></div>
    ${champTexte('semis', 'Ce qui a été semé', pl.semis, 'Ex. : mélange prairie chevaux, trèfle blanc…')}
    <div class="label-bloc"><strong>Parcelles</strong><div class="choix-parcelles">${parPrairie}</div></div>
    ${champZone('remarque', 'Remarque <span class="gris">(facultatif)</span>', pl.remarque, 'Météo, travail du sol, engrais…')}`,
  async (fd) => {
    const semis = (fd.get('semis') || '').trim();
    const parcelles = fd.getAll('parcelles');
    if (!semis) { alert('Indique ce qui a été semé.'); return false; }
    if (!parcelles.length) { alert('Coche au moins une parcelle.'); return false; }
    const ligne = { date: fd.get('date'), semis, quantite: fd.get('quantite') === '' ? null : Number(String(fd.get('quantite')).replace(',', '.')), parcelles, remarque: (fd.get('remarque') || '').trim() };
    if (id) ligne.id = id; else ligne.auteur_id = S.moi;
    const noms = parcelles.map((x) => (E().parcelles.find((y) => y.id === x) || {}).nom).filter(Boolean).join(', ');
    await ecrire('pr_plantations', ligne, id ? `a modifié une plantation (${semis})` : `a noté une plantation : ${semis} (${noms})`);
    return revenir();
  }, { pasDeFocus: !!id, ...(id ? { supprimer: async () => { await effacer('pr_plantations', id, `a supprimé une plantation (${pl.semis})`); if (retour) setTimeout(() => formParcelle(retour), 0); }, confirmation: 'Supprimer cette plantation ?' } : {}) });
}
// corriger une ligne de l'historique d'une parcelle (date, état ou note, motif) ; l'état actuel de la parcelle ne change pas
function formLigneHistorique(p, hid) {
  const x = E().etats_parcelles.find((y) => y.id === hid);
  if (!x) return;
  ouvrirModal(`Corriger : ${p.nom}`, `
    ${champDate('date', 'Date', x.date, true)}
    <label>Type<select name="etat"><option value="">📝 Note (sans changement d'état)</option>${Object.entries(ETATS).map(([k, v]) => `<option value="${k}" ${x.etat === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${champTexte('motif', 'Motif ou note', x.motif, 'Ex. : pâturage tournant 2 chevaux')}
    <p class="gris petit">L'état actuel de la parcelle ne change pas ici : il se règle dans la fenêtre de la parcelle.</p>`,
  async (fd) => {
    const etat = fd.get('etat') || null, motif = (fd.get('motif') || '').trim();
    if (!etat && !motif) { alert('Une note doit avoir un texte.'); return false; }
    await ecrire('pr_parcelles_etats', { id: x.id, date: fd.get('date'), etat, motif }, `a corrigé l'historique de la parcelle ${p.nom}`);
    rendre(); formParcelle(p.id);
    return false; // on revient à la fenêtre de la parcelle
  }, { pasDeFocus: true });
}
function formParcelle(id) {
  const p = E().parcelles.find((x) => x.id === id);
  const pr = prairie(p.prairie_id);
  const historique = E().etats_parcelles.filter((x) => x.parcelle_id === p.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.cree_le.localeCompare(a.cree_le));
  const blocHistorique = `<h3>Historique</h3>${historique.length ? historique.map((x) => {
    const qui = personne(x.auteur_id);
    const debut = x.etat ? `<i class="carre e-${x.etat}"></i> <strong>${Dates.court(x.date)}</strong> : ${ETATS[x.etat] || x.etat}${x.motif ? ` · ${h(x.motif)}` : ''}`
      : `📝 <strong>${Dates.court(x.date)}</strong> : ${h(x.motif)}`;
    const effacable = peutModifierParcelle(p) ? `<span class="hist-boutons"><button type="button" class="lien-x" data-modif-hist="${x.id}" title="Corriger cette ligne" aria-label="Corriger cette ligne">✏️</button><button type="button" class="lien-x" data-suppr-hist="${x.id}" title="Effacer cette ligne" aria-label="Effacer cette ligne">🗑️</button></span>` : '';
    return `<div class="hist"><span>${debut}${qui ? ` <span class="gris">(${h(qui.prenom)})</span>` : ''}</span>${effacable}</div>`;
  }).join('') : '<p class="vide">Pas encore d\'historique.</p>'}`;
  const pls = plantations().filter((pl) => (pl.parcelles || []).includes(p.id));
  const blocPlantations = `<div class="titre-ligne"><h3>🌱 Plantations</h3>${peutModifierParcelle(p) ? '<button type="button" class="lien" data-noter-plantation>+ Noter</button>' : ''}</div>
    ${pls.map((pl) => lignePlantation(pl, p.id)).join('') || '<p class="vide">Aucune plantation notée.</p>'}`;
  const ecouterPlantations = (corps) => {
    corps.querySelectorAll('[data-noter-plantation]').forEach((b) => b.addEventListener('click', () => formPlantation(null, p.id)));
    corps.querySelectorAll('[data-plantation]').forEach((b) => b.addEventListener('click', () => formPlantation(b.dataset.plantation, p.id)));
  };
  if (!peutModifierParcelle(p)) {
    ouvrirModal(p.nom, `<p>${pr ? h(pr.nom) : ''}</p><p><strong>${ETATS[p.etat]}</strong>${p.depuis ? ' depuis le ' + Dates.court(p.depuis) : ''}</p>
      ${p.prevue ? `<p>Changement prévu le ${Dates.court(p.prevue)}</p>` : ''}${p.motif ? `<p>${h(p.motif)}</p>` : ''}
      <p class="gris petit">Seules la gérante et les proprios qui ont un cheval dans cette prairie peuvent changer son état.</p>${blocHistorique}${blocPlantations}`, null, { apres: ecouterPlantations });
    return;
  }
  ouvrirModal(`${p.nom}`, `
    <div class="radios">${Object.entries(ETATS).map(([k, v]) => `<label class="radio e-${k}"><input type="radio" name="etat" value="${k}" ${p.etat === k ? 'checked' : ''}> ${v}</label>`).join('')}</div>
    ${champDate('depuis', 'Depuis le', p.depuis)}
    ${champDate('prevue', 'Prochain changement prévu le (facultatif)', p.prevue)}
    ${champTexte('motif', 'Motif', p.motif, 'Ex. : hiver, trop mouillé, fauche…')}
    ${champZone('note', 'Ajouter une note (sans changer l\'état)', '', 'Nature du sol, mauvaises herbes, herbe haute, trous…')}
    ${peutGerer() ? `<hr>${champTexte('nom', 'Nom de la parcelle', p.nom)}
      <label>Prairie<select name="prairie_id">${prairiesTriees().map((x) => `<option value="${x.id}" ${x.id === p.prairie_id ? 'selected' : ''}>${h(x.nom)}</option>`).join('')}</select></label>` : ''}
    ${blocHistorique}${blocPlantations}`,
  async (fd) => {
    const etat = fd.get('etat');
    const ligne = { id: p.id, etat, depuis: fd.get('depuis') || (etat !== p.etat ? Dates.aujourdhui() : null), prevue: fd.get('prevue') || null, motif: fd.get('motif') };
    if (peutGerer()) { ligne.nom = fd.get('nom') || p.nom; ligne.prairie_id = fd.get('prairie_id'); }
    const change = etat !== p.etat;
    // état encodé à une date ANTÉRIEURE à l'état actuel (on rattrape le passé) : il va dans l'historique, l'état actuel ne bouge pas
    const passe = change && p.depuis && ligne.depuis && ligne.depuis < p.depuis;
    const histo = { parcelle_id: p.id, etat, date: ligne.depuis || Dates.aujourdhui(), motif: ligne.motif, auteur_id: S.moi };
    if (passe) { ligne.etat = p.etat; ligne.depuis = p.depuis; ligne.motif = p.motif; }
    const action = change && !passe ? `a passé la parcelle ${ligne.nom || p.nom} en « ${ETATS[etat]} »` : `a modifié la parcelle ${ligne.nom || p.nom}`;
    // ne réécrire la parcelle que si quelque chose a changé (une simple note ne la touche pas)
    const modifie = Object.keys(ligne).some((k) => (ligne[k] || null) !== (p[k] || null));
    if (modifie) await ecrire('pr_parcelles', ligne, action);
    if (change || (ligne.depuis && ligne.depuis !== p.depuis)) await ecrire('pr_parcelles_etats', histo, '');
    const note = (fd.get('note') || '').trim();
    if (note) {
      await ecrire('pr_parcelles_etats', { parcelle_id: p.id, etat: null, date: Dates.aujourdhui(), motif: note, auteur_id: S.moi },
        `a noté sur la parcelle ${ligne.nom || p.nom} : ${note}`);
    }
  }, {
    pasDeFocus: true,
    apres: (corps) => {
      const dep = corps.querySelector('input[name=depuis]'), mot = corps.querySelector('input[name=motif]');
      let dateTapee = false;
      dep.addEventListener('input', () => { dateTapee = true; });
      corps.querySelectorAll('input[name=etat]').forEach((r) => r.addEventListener('change', () => {
        if (!dateTapee) dep.value = r.value === p.etat ? (p.depuis || '') : Dates.aujourdhui();
        if (mot) mot.value = r.value === p.etat ? (p.motif || '') : '';
      }));
      corps.querySelectorAll('[data-modif-hist]').forEach((b) => b.addEventListener('click', () => formLigneHistorique(p, b.dataset.modifHist)));
      ecouterPlantations(corps);
      // effacer une ligne de l'historique (erreur d'encodage) : l'état actuel de la parcelle ne change pas
      corps.querySelectorAll('[data-suppr-hist]').forEach((b) => b.addEventListener('click', async () => {
        const x = E().etats_parcelles.find((y) => y.id === b.dataset.supprHist);
        if (!x) return;
        const quoi = x.etat ? `« ${ETATS[x.etat] || x.etat} » du ${Dates.court(x.date)}` : `la note du ${Dates.court(x.date)}`;
        if (!confirm(`Effacer ${quoi} de l'historique de ${p.nom} ?\n(L'état actuel de la parcelle ne change pas : il se règle en haut de cette fenêtre.)`)) return;
        try { await effacer('pr_parcelles_etats', x.id, `a effacé une ligne de l'historique de la parcelle ${p.nom}`); } catch (e) { return; }
        rendre(); formParcelle(p.id);
      }));
    },
  });
}

function formAbsence(id) {
  const a = id ? E().absences.find((x) => x.id === id) : { personne_id: S.moi };
  const choix = estGerante()
    ? `<label>Qui ?<select name="personne_id">${E().personnes.slice().sort((x, y) => x.prenom.localeCompare(y.prenom)).map((p) => `<option value="${p.id}" ${p.id === a.personne_id ? 'selected' : ''}>${h(p.prenom)}</option>`).join('')}</select></label>`
    : '';
  ouvrirModal(id ? 'Modifier l\'absence' : 'Nouvelle absence', `${choix}
    <div class="deux-col">${champDate('debut', 'Du', a.debut, true)}${champDate('fin', 'Au (inclus)', a.fin, true)}</div>
    ${champTexte('remarque', 'Remarque', a.remarque, 'Facultatif')}`,
  async (fd) => {
    if (fd.get('fin') < fd.get('debut')) { alert('La date de fin est avant la date de début.'); return false; }
    const pid = fd.get('personne_id') || a.personne_id;
    const ligne = { personne_id: pid, debut: fd.get('debut'), fin: fd.get('fin'), remarque: fd.get('remarque') };
    if (id) ligne.id = id;
    await ecrire('pr_absences', ligne, `a ${id ? 'modifié' : 'ajouté'} une absence de ${personne(pid).prenom} du ${Dates.court(ligne.debut)} au ${Dates.court(ligne.fin)}`);
  }, id ? { supprimer: () => effacer('pr_absences', id, `a supprimé une absence de ${personne(a.personne_id).prenom}`), confirmation: 'Supprimer cette absence ?' } : {});
}

function formPersonne(id) {
  const p = id ? personne(id) : { role: 'proprio' };
  ouvrirModal(id ? p.prenom : 'Nouvelle personne', `
    ${champTexte('prenom', 'Prénom', p.prenom)}
    <label>Rôle<select name="role"><option value="proprio" ${p.role === 'proprio' ? 'selected' : ''}>Propriétaire</option><option value="gerante" ${p.role === 'gerante' ? 'selected' : ''}>Gérante</option></select></label>
    <label class="coche"><input type="checkbox" name="peut_parcelles" ${p.peut_parcelles ? 'checked' : ''}> Peut ouvrir et fermer les parcelles</label>
    <label class="coche"><input type="checkbox" name="admin" ${p.admin ? 'checked' : ''}> Administratrice (gère les personnes, les chevaux et les soins)</label>`,
  async (fd) => {
    const prenom = (fd.get('prenom') || '').trim();
    if (!prenom) { alert('Il faut un prénom.'); return false; }
    const ligne = { prenom, role: fd.get('role'), peut_parcelles: fd.get('peut_parcelles') === 'on', admin: fd.get('admin') === 'on' };
    if (id) ligne.id = id;
    if (id === S.moi && !ligne.admin) { alert('Tu ne peux pas retirer tes propres droits d\'administratrice.'); return false; }
    await ecrire('pr_personnes', ligne, id ? `a modifié la personne ${prenom}` : `a ajouté ${prenom}`);
  }, id && id !== S.moi ? { supprimer: () => effacer('pr_personnes', id, `a retiré ${p.prenom}`), confirmation: `Retirer ${p.prenom} de l'appli ? Ses absences seront supprimées.` } : {});
}

function formType(id) {
  const t = id ? E().types.find((x) => x.id === id) : { delai_jours: 365, rappel_jours: 30, actif: true };
  ouvrirModal(id ? t.nom : 'Nouveau type de soin', `
    ${champTexte('nom', 'Nom', t.nom)}
    <label>Rappel automatique tous les <span class="gris">(0 = au cas par cas : la proprio choisit après chaque soin)</span>${champDelai('delai', t.delai_jours)}</label>
    <label>Rappel combien de jours avant ?<input type="number" min="0" name="rappel_jours" value="${t.rappel_jours}"></label>
    <label>Marge avant « en retard » (jours)<input type="number" min="0" name="marge_jours" value="${t.marge_jours || 0}"></label>
    <label class="coche"><input type="checkbox" name="actif" ${t.actif !== false ? 'checked' : ''}> Actif</label>`,
  async (fd) => {
    const nom = (fd.get('nom') || '').trim();
    if (!nom) { alert('Il faut un nom.'); return false; }
    const delai = lireDelai(fd, 'delai');
    const ligne = { nom, delai_jours: delai === null ? 0 : delai, rappel_jours: Number(fd.get('rappel_jours')) || 0, marge_jours: Number(fd.get('marge_jours')) || 0, actif: fd.get('actif') === 'on' };
    if (id) ligne.id = id; else ligne.ordre = E().types.length;
    await ecrire('pr_types_soin', ligne, id ? `a modifié le type de soin ${nom}` : `a ajouté le type de soin ${nom}`);
  });
}

// ------------------------------------------------------------------ événements
function brancher() {
  const c = $('#contenu');
  c.querySelectorAll('[data-cheval]').forEach((el) => el.addEventListener('click', () => aller('fiche', el.dataset.cheval)));
  c.querySelectorAll('[data-vue]').forEach((el) => el.addEventListener('click', () => aller(el.dataset.vue)));
  c.querySelectorAll('[data-parcelle]').forEach((el) => el.addEventListener('click', () => formParcelle(el.dataset.parcelle)));
  c.querySelectorAll('details[data-pli]').forEach((d) => d.addEventListener('toggle', () => {
    const l = prairiesOuvertes().filter((x) => x !== d.dataset.pli);
    if (d.open) l.push(d.dataset.pli);
    sessionStorage.setItem('prairies_plis', JSON.stringify(l));
  }));
  // mode « signaler un truc à réparer » : le prochain toucher sur le plan place l'épingle (capture : avant les parcelles)
  const plan = c.querySelector('svg.plan.placer');
  if (plan) plan.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const pt = plan.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const p = pt.matrixTransform(plan.getScreenCTM().inverse());
    S.placer = false; rendre();
    formReparation(null, { x: Math.round(p.x), y: Math.round(p.y) });
  }, true);
  const fi = c.querySelector('#form-info');
  if (fi) fi.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const texte = new FormData(fi).get('texte').trim();
    if (!texte) return;
    await ecrire('pr_infos', { auteur_id: S.moi, texte }, `a publié : « ${texte.slice(0, 60)}${texte.length > 60 ? '…' : ''} »`);
    rendre();
  });
  c.querySelectorAll('[data-action]').forEach((el) => el.addEventListener('click', async (ev) => {
    ev.stopPropagation(); // un bouton dans une alerte ne doit pas ouvrir la fiche
    const id = el.dataset.id;
    const act = el.dataset.action;
    const ch = id ? E().chevaux.find((x) => x.id === id) : null;
    try {
      switch (act) {
        case 'voir-mes': S.voirTous = false; rendre(); break;
        case 'voir-tous': S.voirTous = true; rendre(); break;
        case 'passage': formSoin(null); break;
        case 'soin': formSoin(id); break;
        case 'rdv': formRdv(id); break;
        case 'periode-panier': formPeriodePanier(id); break;
        case 'journal': formJournal(el.dataset.prairie, id); break;
        case 'foin': formFoin(el.dataset.prairie, id); break;
        case 'absence-cheval': formAbsenceCheval(el.dataset.chevalId, id); break;
        case 'modifier-soin': formEvenement('pr_soins', id); break;
        case 'modifier-rdv': formEvenement('pr_rdv', id); break;
        case 'exporter': el.disabled = true; el.textContent = 'Préparation…'; try { await exporterExcel(); } catch (err) { alert(err.message); } rendre(); break;
        case 'exporter-json': exporterJson(); break;
        case 'copier-agenda': {
          const adr = el.dataset.adresse;
          try { await navigator.clipboard.writeText(adr); alert('Adresse copiée. Colle-la dans ton agenda.'); }
          catch (err) { prompt('Copie cette adresse :', adr); }
          break;
        }
        case 'cure': formCure(null); break;
        case 'cure-cheval': formCure(null, { chevalId: el.dataset.chevalId }); break;
        case 'modifier-cure': formCure(id); break;
        case 'replanifier-cure': {
          const g = REPLANIFS[Number(el.dataset.i)];
          if (!g) break;
          const duree = Math.max(0, Dates.ecart(g.debut, g.fin));
          formCure(null, { produit: g.produit, debut: g.date, fin: Dates.ajouter(g.date, duree), tous_les_mois: g.tous_les_mois, remarque: g.remarque, chevaux: g.chevaux.map((x) => x.id) });
          break;
        }
        case 'onglet-cheval': sessionStorage.setItem('prairies_onglet_cheval', el.dataset.onglet); rendre(); window.scrollTo(0, 0); break;
        case 'activer-travail':
          await ecrire('pr_chevaux', { id, travail: true }, '');
          sessionStorage.setItem('prairies_onglet_cheval', 'travail'); rendre(); break;
        case 'seance': formSeance(el.dataset.chevalId, id); break;
        case 'carte-travail': formCarte(el.dataset.chevalId, id); break;
        case 'plantation': formPlantation(el.dataset.plantation || null); break;
        case 'toutes-seances': S.toutesSeances = !S.toutesSeances; rendre(); break;
        case 'objectif': formObjectif(el.dataset.chevalId, id, el.dataset.cat); break;
        case 'categorie': formCategorie(el.dataset.chevalId, id); break;
        case 'etape': {
          const cv = E().chevaux.find((x) => x.id === el.dataset.chevalId);
          await changerEtape(cv, id, Number(el.dataset.n)); rendre(); break;
        }
        case 'electrif': formElectrif(id); break;
        case 'elec-change': {
          ev.preventDefault();
          const x = E().electrificateurs.find((e) => e.id === id);
          if (x) { await electrifChange(x); rendre(); }
          break;
        }
        case 'gel': formJournal(el.dataset.prairie, null, '🧊 Abreuvoir gelé'); break;
        case 'placer-reparation': S.placer = true; rendre(); break;
        case 'annuler-placer': S.placer = false; rendre(); break;
        case 'reparation': formReparation(id); break;
        case 'repare': {
          ev.preventDefault();
          const r = E().reparations.find((x) => x.id === id);
          if (r) { await reparer(r); rendre(); }
          break;
        }
        case 'note-cheval': formNoteCheval(el.dataset.chevalId); break;
        case 'modifier-note': formNoteCheval((E().notes_chevaux.find((n) => n.id === id) || {}).cheval_id, id); break;
        case 'suite': {
          const v = el.dataset.valeur;
          if (v === 'date') {
            ouvrirModal('Rappel à une date précise', champDate('date', 'Me rappeler le', '', true),
              async (fd) => { await choisirSuite(id, fd.get('date')); });
          } else { await choisirSuite(id, v); rendre(); }
          break;
        }
        case 'confirmer': {
          ev.preventDefault(); // case « Fait ? » : un seul déclenchement, la vue est redessinée juste après
          const r = E().rdv.find((x) => x.id === id);
          if (r) { await confirmerRdv(r); rendre(); }
          break;
        }
        case 'confirmer-tout': {
          const passes = alertes(S.voirTous ? chevauxActifs() : mesChevaux()).filter((a) => a.e.statut === 'rdv-passe');
          if (!confirm(`Noter comme faits les ${passes.length} rendez-vous passés ?`)) break;
          for (const a of passes) await confirmerRdv(a.e.rdv);
          rendre();
          break;
        }
        case 'panier': formPanier(id); break;
        case 'delais': formDelais(id); break;
        case 'modifier-cheval': formCheval(id); break;
        case 'nouveau-cheval': formCheval(null); break;
        case 'absence': formAbsence(id); break;
        case 'personne': formPersonne(id); break;
        case 'type': formType(id); break;
        case 'pro': formPro(id); break;
        case 'mois': {
          const [a, m] = S.mois.split('-').map(Number);
          const d = new Date(a, m - 1 + Number(el.dataset.sens), 1);
          S.mois = Dates.versTexte(d).slice(0, 7); rendre(); break;
        }
        case 'suppr-info':
          if (confirm('Supprimer ce message ?')) { await effacer('pr_infos', id, 'a supprimé un message'); rendre(); }
          break;
        case 'suppr-soin': {
          const s = E().soins.find((x) => x.id === id);
          const cv = E().chevaux.find((x) => x.id === s.cheval_id);
          if (confirm('Supprimer ce soin du carnet ?')) { await effacer('pr_soins', id, `a supprimé : ${nomT(s.type_id)} de ${cv.nom} du ${Dates.court(s.date)}`); rendre(); }
          break;
        }
        case 'suppr-rdv': {
          const r = E().rdv.find((x) => x.id === id);
          const cv = E().chevaux.find((x) => x.id === r.cheval_id);
          if (confirm('Supprimer ce rendez-vous ?')) { await effacer('pr_rdv', id, `a annulé le RDV ${nomT(r.type_id)} de ${cv.nom} du ${Dates.court(r.date)}`); rendre(); }
          break;
        }
        case 'suppr-cheval':
          if (confirm(`Retirer ${ch.nom} de l'appli ? Tout son carnet de soins sera effacé.`)) {
            await effacer('pr_chevaux', id, `a retiré le cheval ${ch.nom}`); aller('chevaux');
          }
          break;
        case 'changer': S.moi = ''; localStorage.removeItem('prairies_moi'); rendre(); break;
        case 'reinit-demo':
          if (confirm('Effacer tout ce que tu as encodé dans la démo ?')) { Donnees.reinitialiserDemo(); await Donnees.charger(S.code); rendre(); }
          break;
        default: break;
      }
    } catch (e) { /* message déjà affiché */ }
  }));
}

// ------------------------------------------------------------------ connexion
function ecranCode(message) {
  $('#appli').hidden = true;
  $('#ecran-connexion').hidden = false;
  $('#connexion-corps').innerHTML = `
    <p>Entre le code commun de l'écurie.</p>
    <form id="form-code"><input name="code" type="password" autocomplete="current-password" placeholder="Code" required>
    <button class="btn">Entrer</button></form>
    ${message ? `<p class="erreur">${h(message)}</p>` : ''}
    ${Donnees.DEMO ? '<p class="gris petit">Mode démonstration : le code est « demo ».</p>' : ''}`;
  $('#form-code').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = new FormData(ev.target).get('code');
    try {
      if (!(await Donnees.verifierCode(code))) return ecranCode('Code incorrect.');
      S.code = code; localStorage.setItem('prairies_code', code);
      await demarrer();
    } catch (e) { ecranCode('Connexion impossible : ' + e.message); }
  });
}

function ecranChoixNom() {
  $('#appli').hidden = true;
  $('#ecran-connexion').hidden = false;
  $('#connexion-corps').innerHTML = `<p>Qui es-tu ?</p><div class="choix-noms">${E().personnes.filter((p) => p.actif !== false)
    .sort((a, b) => a.prenom.localeCompare(b.prenom)).map((p) => `<button class="btn nom" data-p="${p.id}" style="border-color:${couleur(p)}">${h(p.prenom)}</button>`).join('')}</div>`;
  $('#connexion-corps').querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
    S.moi = b.dataset.p; localStorage.setItem('prairies_moi', S.moi);
    S.vue = 'accueil'; rendre();
  }));
}

async function demarrer() {
  try { await Donnees.charger(S.code); }
  catch (e) {
    if (/code/i.test(e.message)) { localStorage.removeItem('prairies_code'); return ecranCode('Le code a changé : entre le nouveau code.'); }
    return ecranCode('Connexion impossible : ' + e.message);
  }
  rendre();
}

document.addEventListener('DOMContentLoaded', () => {
  $('#nav').addEventListener('click', (ev) => { const b = ev.target.closest('button[data-vue]'); if (b) aller(b.dataset.vue); });
  $('#cloche').addEventListener('click', () => { S.voirTous = false; aller('accueil'); });
  $('#modal-annuler').addEventListener('click', fermerModal);
  $('#modal').addEventListener('click', (ev) => { if (ev.target.id === 'modal') fermerModal(); });
  $('#modal-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!validerModal) return fermerModal();
    const bouton = $('#modal-valider');
    bouton.disabled = true;
    try {
      const ok = await validerModal(new FormData(ev.target));
      if (ok !== false) { fermerModal(); rendre(); }
    } catch (e) { /* message déjà affiché */ }
    bouton.disabled = false;
  });
  // relire les données quand on revient sur l'appli (modifs des autres)
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !S.code || !$('#modal').hidden || Donnees.DEMO) return;
    try { await Donnees.charger(S.code); rendre(); } catch (e) { /* on garde l'affichage */ }
  });
  if (S.code) demarrer(); else ecranCode();
});
