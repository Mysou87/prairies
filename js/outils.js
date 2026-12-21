// Dates « locales » au format AAAA-MM-JJ (jamais d'UTC, pour éviter le décalage de minuit).
const Dates = {
  versTexte(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  versDate(t) { const [a, m, j] = t.split('-').map(Number); return new Date(a, m - 1, j); },
  aujourdhui() { return Dates.versTexte(new Date()); },
  ajouter(t, jours) { const d = Dates.versDate(t); d.setDate(d.getDate() + jours); return Dates.versTexte(d); },
  ecart(a, b) { return Math.round((Dates.versDate(b) - Dates.versDate(a)) / 86400000); }, // b - a en jours
  court(t) {
    if (!t) return '';
    const d = Dates.versDate(t);
    return d.toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
  },
  long(t) { return t ? Dates.versDate(t).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''; },
  relatif(t) {
    const e = Dates.ecart(Dates.aujourdhui(), t);
    if (e === 0) return "aujourd'hui";
    if (e === 1) return 'demain';
    if (e === -1) return 'hier';
    return e > 0 ? `dans ${e} jours` : `il y a ${-e} jours`;
  },
  horodatage(iso) {
    return new Date(iso).toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  },
};

// Délais : stockés en jours, affichés en mois / semaines quand c'est rond.
const Delais = {
  texte(j) {
    if (j === 0) return 'au cas par cas';
    if (j % 365 === 0) return j === 365 ? '1 an' : `${j / 365} ans`;
    const mois = j * 12 / 365;
    if (Math.abs(mois - Math.round(mois)) < 0.05 && j >= 28 && j % 7 !== 0) return `${Math.round(mois)} mois`;
    if (j % 7 === 0) return `${j / 7} sem.`;
    if (Math.abs(mois - Math.round(mois)) < 0.05) return `${Math.round(mois)} mois`;
    return `${j} jours`;
  },
};

// Calcul de l'échéance d'un soin pour un cheval.
// statut : rdv | rdv-passe | retard | bientot | ok | inconnu | non-suivi
const Soins = {
  delai(cheval, type) {
    const d = cheval.delais ? cheval.delais[type.id] : undefined;
    return d === undefined || d === null || d === '' ? type.delai_jours : Number(d);
  },
  echeance(etat, cheval, type) {
    const auj = Dates.aujourdhui();
    const delai = Soins.delai(cheval, type);
    const faits = etat.soins.filter((s) => s.cheval_id === cheval.id && s.type_id === type.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const dernier = faits[0] ? faits[0].date : null;
    const suivants = etat.rdv.filter((r) => r.cheval_id === cheval.id && r.type_id === type.id && (!dernier || r.date > dernier))
      .sort((a, b) => a.date.localeCompare(b.date));
    const rdv = suivants.find((r) => (r.genre || 'rdv') === 'rdv');
    if (rdv) return { statut: rdv.date >= auj ? 'rdv' : 'rdv-passe', date: rdv.date, dernier, rdv, delai };
    // rappel choisi par la proprio (« penser à reprendre rendez-vous »)
    const rappel = suivants.find((r) => r.genre === 'rappel');
    if (rappel) {
      return { statut: rappel.date <= Dates.ajouter(auj, type.rappel_jours) ? 'bientot' : 'ok', date: rappel.date, limite: rappel.date, dernier, rappel, delai };
    }
    if (delai === 0) return { statut: 'non-suivi', dernier, delai };
    if (!dernier) return { statut: 'inconnu', dernier, delai };
    const date = Dates.ajouter(dernier, delai);
    const limite = Dates.ajouter(date, type.marge_jours || 0); // tolérance (vaccins : 2 semaines)
    if (limite < auj) return { statut: 'retard', date, limite, dernier, delai };
    if (date < auj) return { statut: 'bientot', date, limite, dernier, delai };
    if (date <= Dates.ajouter(auj, type.rappel_jours)) return { statut: 'bientot', date, dernier, delai };
    return { statut: 'ok', date, dernier, delai };
  },
};

function echapper(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function nouvelId() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
  });
}
