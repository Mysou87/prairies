// Encodage vocal : comprendre une phrase dictée (sans IA, sans connexion) et dire quel formulaire préremplir.
// analyserPhrase(texte, ctx) → { genre, chevaux, types, date, fin, personne, parcelle, etat, prairie, panier, intervenant, remarque, texte }
// genre : rdv | soin | absence | panier | parcelle | journal | info | inconnu
// ctx : { aujourdhui, moi, chevaux:[{id,nom,prairie_id,aMoi}], personnes:[{id,prenom}], types:[{id,nom}],
//         parcelles:[{id,nom,prairie_id}], prairies:[{id,ordre}], pros:[{nom}] }

const Voix = (() => {
  const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']; // ordre de getDay()
  const NOMBRES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
    onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30 };
  const RE_MOIS = `(${MOIS.join('|')})`;
  const RE_JOURS = `(${JOURS.join('|')})`;
  const RE_NB = '(\\d{1,2}|1er|premier)';
  const RE_MOTNB = `(\\d+|${Object.keys(NOMBRES).join('|')})`;

  // ---------- outils
  const normaliser = (t) => ` ${String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'").replace(/[-–]/g, ' ').replace(/[.,;:!?«»"()]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  const nombre = (s) => (/^\d+$/.test(s) ? Number(s) : s === '1er' || s === 'premier' ? 1 : NOMBRES[s]);
  const texteDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const versDate = (t) => { const [a, m, j] = t.split('-').map(Number); return new Date(a, m - 1, j); };
  const ajouter = (t, n) => { const d = versDate(t); d.setDate(d.getDate() + n); return texteDate(d); };
  const ajouterMois = (t, n) => { const d = versDate(t); d.setMonth(d.getMonth() + n); return texteDate(d); };
  const valide = (a, m, j) => { const d = new Date(a, m - 1, j); return d.getMonth() === m - 1 && d.getDate() === j; };
  const contient = (n, mot) => new RegExp(`\\b${mot}\\b`).test(n);

  // année manquante : selon le sens (futur = rendez-vous, absence ; passe = soin fait)
  function choisirAnnee(m, j, auj, sens) {
    const a = Number(auj.slice(0, 4));
    const cands = [a - 1, a, a + 1].filter((x) => valide(x, m, j)).map((x) => texteDate(new Date(x, m - 1, j)));
    if (sens === 'futur') return cands.find((c) => c >= auj) || cands[cands.length - 1];
    if (sens === 'passe') return cands.filter((c) => c <= auj).pop() || cands[0];
    return cands.sort((x, y) => Math.abs(versDate(x) - versDate(auj)) - Math.abs(versDate(y) - versDate(auj)))[0];
  }
  function jourDeSemaine(nom, auj, qualif, sens) {
    const cible = JOURS.indexOf(nom);
    const d = versDate(auj).getDay();
    let avant = (cible - d + 7) % 7; if (avant === 0) avant = 7;   // prochain, strictement après aujourd'hui
    let apres = (d - cible + 7) % 7; if (apres === 0) apres = 7;   // dernier, strictement avant
    if (qualif === 'dernier' || (!qualif && sens === 'passe')) return ajouter(auj, -apres);
    return ajouter(auj, avant);
  }

  // ---------- dates : toutes les mentions, dans l'ordre de la phrase
  function trouverDates(n, auj, sens) {
    const motifs = [
      ['slash', new RegExp('\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b', 'g')],
      ['jsj', new RegExp(`\\b${RE_JOURS}\\s+${RE_NB}(?:\\s+${RE_MOIS})?(?:\\s+(\\d{4}))?\\b`, 'g')],
      ['jm', new RegExp(`\\b${RE_NB}\\s+${RE_MOIS}(?:\\s+(\\d{4}))?\\b`, 'g')],
      ['j', new RegExp(`\\b(?:le|du|au|jusqu'au|jusqu'a|a|des|depuis le)\\s+${RE_NB}\\b(?!\\s*(?:h\\b|heures?|jours?|semaines?|mois|ans?|chevaux|/))`, 'g')],
      ['rel', /\b(aujourd'hui|apres demain|avant hier|demain|hier|ce matin|ce soir|cet apres midi|maintenant)\b/g],
      ['dans', new RegExp(`\\bdans\\s+${RE_MOTNB}\\s+(jours?|semaines?|mois|ans?)\\b`, 'g')],
      ['ilya', new RegExp(`\\bil y a\\s+${RE_MOTNB}\\s+(jours?|semaines?|mois|ans?)\\b`, 'g')],
      ['js', new RegExp(`\\b${RE_JOURS}(?:\\s+(prochain|dernier))?\\b`, 'g')],
    ];
    const brutes = [];
    motifs.forEach(([genre, re], priorite) => {
      let m; re.lastIndex = 0;
      while ((m = re.exec(n))) brutes.push({ genre, m, debut: m.index, fin: m.index + m[0].length, priorite });
    });
    brutes.sort((a, b) => a.priorite - b.priorite || a.debut - b.debut);
    const gardees = [];
    brutes.forEach((b) => { if (!gardees.some((g) => b.debut < g.fin && g.debut < b.fin)) gardees.push(b); });
    gardees.sort((a, b) => a.debut - b.debut);

    // mois des jours « nus » : celui de la mention suivante qui a un mois
    const moisDe = (g) => {
      if (g.genre === 'slash') return Number(g.m[2]);
      if (g.genre === 'jm') return MOIS.indexOf(g.m[2]) + 1;
      if (g.genre === 'jsj' && g.m[3]) return MOIS.indexOf(g.m[3]) + 1;
      return null;
    };
    return gardees.map((g, i) => {
      const m = g.m;
      const unite = (u, k) => (u.startsWith('jour') ? ajouter(auj, k) : u.startsWith('semaine') ? ajouter(auj, 7 * k) : u.startsWith('mois') ? ajouterMois(auj, k) : ajouterMois(auj, 12 * k));
      switch (g.genre) {
        case 'slash': {
          const j = Number(m[1]), mo = Number(m[2]);
          if (m[3]) { const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); return valide(a, mo, j) ? texteDate(new Date(a, mo - 1, j)) : null; }
          return valide(2000, mo, j) ? choisirAnnee(mo, j, auj, sens) : null;
        }
        case 'jm': {
          const j = nombre(m[1]), mo = MOIS.indexOf(m[2]) + 1;
          if (m[3]) return valide(Number(m[3]), mo, j) ? texteDate(new Date(Number(m[3]), mo - 1, j)) : null;
          return choisirAnnee(mo, j, auj, sens);
        }
        case 'jsj': case 'j': {
          const j = nombre(g.genre === 'jsj' ? m[2] : m[1]);
          let mo = g.genre === 'jsj' && m[3] ? MOIS.indexOf(m[3]) + 1 : null;
          if (mo && m[4]) return texteDate(new Date(Number(m[4]), mo - 1, j));
          if (!mo) { const suiv = gardees.slice(i + 1).map(moisDe).find(Boolean); mo = suiv || null; }
          if (mo) return choisirAnnee(mo, j, auj, sens);
          // ni mois ni suite : ce mois-ci, ou le suivant si le jour est passé (rendez-vous, absence)
          const a = Number(auj.slice(0, 4)), moi = Number(auj.slice(5, 7));
          let d = texteDate(new Date(a, moi - 1, j));
          if (sens === 'futur' && d < auj) d = texteDate(new Date(a, moi, j));
          if (sens === 'passe' && d > auj) d = texteDate(new Date(a, moi - 2, j));
          return d;
        }
        case 'rel': return { "aujourd'hui": auj, maintenant: auj, 'ce matin': auj, 'ce soir': auj, 'cet apres midi': auj,
          demain: ajouter(auj, 1), 'apres demain': ajouter(auj, 2), hier: ajouter(auj, -1), 'avant hier': ajouter(auj, -2) }[m[1]];
        case 'dans': return unite(m[2], nombre(m[1]));
        case 'ilya': return unite(m[2], -nombre(m[1]));
        case 'js': return jourDeSemaine(m[1], auj, m[2], sens);
        default: return null;
      }
    }).filter(Boolean);
  }

  // ---------- chevaux, types, personnes, parcelles
  function trouverChevaux(n, ctx) {
    const res = new Set();
    ctx.chevaux.forEach((c) => { if (contient(n, normaliser(c.nom).trim())) res.add(c.id); });
    if (/\b(mes|nos) (2 |deux |trois |3 )?chevaux\b|\bles miens\b|\bmes 2\b|\bmes deux\b/.test(n)) ctx.chevaux.filter((c) => c.aMoi).forEach((c) => res.add(c.id));
    if (/\btous les chevaux\b|\btout le monde\b|\btous les 1[0-9]\b/.test(n)) ctx.chevaux.forEach((c) => res.add(c.id));
    const pr = n.match(/\b(?:chevaux|ceux|tous) de la prairie (\d)\b/);
    if (pr) {
      const p = ctx.prairies.find((x) => String(x.ordre) === pr[1]);
      if (p) ctx.chevaux.filter((c) => c.prairie_id === p.id).forEach((c) => res.add(c.id));
    }
    return [...res];
  }

  const MOTS_TYPES = [
    [/\bwest nile\b|\bwestnile\b|\bnil occidental\b/, 'west nile'],
    [/\brhino\b|\brhinopneumonie\b/, 'rhino'],
    [/\bgrippe\b|\btetanos\b/, 'grippe'],
    [/\bdentiste\b|\bdents\b|\bdentaire\b/, 'dentiste'],
    [/\bparage\b|\bpareur\b|\bpareuse\b|\bparer\b|\bpare\b|\bpieds\b|\bmarechal\b|\bferrage\b/, 'parage'],
    [/\bosteo\b|\bosteopathe\b|\bosteopathie\b/, 'osteo'],
    [/\bshiatsu\b/, 'shiatsu'],
    [/\bvermifug\w*\b|\bpanacur\b|\beqvalan\b|\bequest\b|\bvermifugation\b/, 'vermifuge'],
  ];
  function trouverTypes(n, ctx) {
    const res = new Set();
    const parNom = (cle) => ctx.types.find((t) => normaliser(t.nom).includes(cle));
    MOTS_TYPES.forEach(([re, cle]) => { if (re.test(n)) { const t = parNom(cle); if (t) res.add(t.id); } });
    // « les vaccins » sans précision = grippe/tétanos + rhino
    if (!res.size && /\bvaccins?\b|\bvaccination\b|\bvacciner\b|\bvaccine\b/.test(n)) ['grippe', 'rhino'].forEach((k) => { const t = parNom(k); if (t) res.add(t.id); });
    // tout autre type par son nom exact (types ajoutés plus tard)
    ctx.types.forEach((t) => { if (n.includes(normaliser(t.nom))) res.add(t.id); });
    // visite véto seulement si rien d'autre
    if (!res.size && /\bveto\b|\bveterinaire\b|\bvisite\b/.test(n)) { const t = parNom('visite'); if (t) res.add(t.id); }
    return [...res];
  }
  function trouverParcelle(n, ctx) {
    // le nom le plus long d'abord (« bande est 1 » avant « est »)
    const avecNoms = ctx.parcelles.map((p) => ({ p, nn: normaliser(p.nom).replace(/\bentiere\b/, '').trim() }))
      .sort((a, b) => b.nn.length - a.nn.length);
    const n2 = n.replace(/\b(nord|est|ouest|sud ouest|sud) (un|une|deux|trois|quatre|cinq)\b/g, (_, a, b) => `${a} ${NOMBRES[b]}`);
    const t = avecNoms.find(({ nn }) => nn.length > 2 && contient(n2, nn));
    return t ? t.p : null;
  }

  // ---------- analyse
  function analyserPhrase(texte, ctx) {
    const n = normaliser(texte);
    const brut = String(texte).trim();
    const r = { genre: 'inconnu', chevaux: [], types: [], date: null, fin: null, texte: brut };
    const chevaux = trouverChevaux(n, ctx);
    const types = trouverTypes(n, ctx);
    const parcelle = trouverParcelle(n, ctx);
    const prairieMot = n.match(/\bprairie (\d|un|deux|trois)\b/);
    const motsRdv = /\b(rdv|rendez vous|rendez|pris|prise|prevu|prevue|viendra|viendront|vient|passera|reserve|fixe|fixee|programme)\b/.test(n);
    const motsFait = /\b(fait|faite|faits|faites|passe|passee|venu|venue|venus|eu|donne|donnee|termine|effectue|recu|vaccine|vermifuge|pare|vus?|vue)\b/.test(n);

    if (/^ (info|message|annonce)\b|\bpour tout le monde\b|\bpour toutes\b/.test(n)) {
      r.genre = 'info';
      r.texte = brut.replace(/^\s*(info|message|annonce)\s*(pour tout le monde|pour toutes)?\s*[:,-]?\s*/i, '');
      return r;
    }
    if (/\b(absente?s?|pas la|serai pas|sera pas|serons pas|en vacances|vacances|en conge|partie?s?|pars|m'absente)\b/.test(n) && !types.length) {
      r.genre = 'absence';
      const pers = ctx.personnes.find((p) => contient(n, normaliser(p.prenom).trim()));
      r.personne = pers && !/\b(je|j'|moi)\b/.test(n) ? pers.id : ctx.moi;
      const dates = trouverDates(n, ctx.aujourdhui, 'futur');
      if (dates.length >= 2) { r.date = dates[0]; r.fin = dates[dates.length - 1]; }
      else if (dates.length === 1 && /\bjusqu'(au|a)\b/.test(n)) { r.date = ctx.aujourdhui; r.fin = dates[0]; }
      else if (dates.length === 1) { r.date = dates[0]; r.fin = dates[0]; }
      if (r.date && r.fin && r.fin < r.date) [r.date, r.fin] = [r.fin, r.date];
      return r;
    }
    if (/\bpanier\b/.test(n)) {
      r.genre = 'panier';
      r.panier = /\b(enleve|enlevee|enlever|retire|retiree|retirer|ote|otee|oter|sans panier|plus de panier)\b/.test(n) ? 'enlever' : 'mettre';
      r.chevaux = chevaux;
      r.date = trouverDates(n, ctx.aujourdhui, 'neutre')[0] || ctx.aujourdhui;
      return r;
    }
    if (parcelle && !types.length) {
      r.genre = 'parcelle';
      r.parcelle = parcelle.id;
      r.etat = /\bouv(re|res|rent|ert|erte|erts|ertes|rir|rira|rons)\b|\brouvert/.test(n) ? 'ouverte' : /\bferm\w*\b/.test(n) ? 'fermee' : null;
      r.date = trouverDates(n, ctx.aujourdhui, 'neutre')[0] || ctx.aujourdhui;
      return r;
    }
    if (types.length || ((motsRdv || motsFait) && chevaux.length)) {
      let sens = motsRdv && !motsFait ? 'futur' : motsFait && !motsRdv ? 'passe' : 'neutre';
      const dates = trouverDates(n, ctx.aujourdhui, sens);
      r.date = dates[0] || null;
      if (sens === 'neutre') sens = r.date && r.date > ctx.aujourdhui ? 'futur' : 'passe';
      r.genre = sens === 'futur' ? 'rdv' : 'soin';
      if (r.genre === 'soin' && !r.date) r.date = ctx.aujourdhui;
      r.chevaux = chevaux;
      r.types = types;
      const pro = ctx.pros.find((p) => normaliser(p.nom).trim().split(' ').some((m) => m.length >= 4 && contient(n, m)));
      if (pro) r.intervenant = pro.nom;
      const produit = brut.match(/panacur|eqvalan duo|eqvalan|equest pramox|equest|strongid|dectomax/i);
      if (produit) r.remarque = produit[0].replace(/\b\w/g, (c) => c.toUpperCase());
      return r;
    }
    if (prairieMot) {
      r.genre = 'journal';
      const ordre = nombre(prairieMot[1]);
      const p = ctx.prairies.find((x) => x.ordre === ordre);
      r.prairie = p ? p.id : null;
      r.date = trouverDates(n, ctx.aujourdhui, 'passe')[0] || ctx.aujourdhui;
      return r;
    }
    r.chevaux = chevaux;
    r.date = trouverDates(n, ctx.aujourdhui, 'neutre')[0] || null;
    return r;
  }

  return { analyserPhrase, trouverDates, normaliser };
})();

if (typeof module !== 'undefined') module.exports = Voix;
