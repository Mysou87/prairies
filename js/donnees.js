// Accès aux données : mode démo (localStorage) ou Supabase (fonctions protégées par le code commun).
const Donnees = (() => {
  const DEMO = !CONFIG.SUPABASE_URL;
  const CLE_DEMO = 'prairies_demo_v18';
  const CLES = {
    pr_personnes: 'personnes', pr_prairies: 'prairies', pr_chevaux: 'chevaux', pr_chevaux_personnes: 'liens',
    pr_types_soin: 'types', pr_soins: 'soins', pr_rdv: 'rdv', pr_parcelles: 'parcelles',
    pr_absences: 'absences', pr_infos: 'infos', pr_pros: 'pros',
    pr_paniers: 'paniers', pr_parcelles_etats: 'etats_parcelles', pr_plantations: 'plantations', pr_prairies_journal: 'journal_prairies',
    pr_foin: 'foin', pr_sejours: 'sejours', pr_absences_chevaux: 'absences_chevaux', pr_notes_chevaux: 'notes_chevaux',
    pr_cures: 'cures', pr_electrificateurs: 'electrificateurs', pr_reparations: 'reparations',
    pr_travail_categories: 'travail_categories', pr_travail_objectifs: 'travail_objectifs', pr_travail_etapes: 'travail_etapes', pr_travail_seances: 'travail_seances', pr_travail_codes: 'travail_codes', pr_travail_cartes: 'travail_cartes',
  };
  let etat = null;

  async function rpc(nom, args) {
    const r = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/${nom}`, {
      method: 'POST',
      // ancienne clé « anon » (JWT, commence par eyJ) : aussi en Authorization ; nouvelle clé sb_publishable_ : apikey seulement
      headers: Object.assign({ apikey: CONFIG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        CONFIG.SUPABASE_ANON_KEY.startsWith('eyJ') ? { Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY } : {}),
      body: JSON.stringify(args),
    });
    if (!r.ok) {
      let m = ''; try { m = (await r.json()).message; } catch (e) { /* rien */ }
      throw new Error(m || `Erreur ${r.status}`);
    }
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }

  function sauverDemo() { localStorage.setItem(CLE_DEMO, JSON.stringify(etat)); }
  function prenomDe(id) { const p = etat.personnes.find((x) => x.id === id); return p ? p.prenom : ''; }
  function noterLocal(auteur, action) {
    if (!action) return;
    etat.historique.unshift({ id: nouvelId(), auteur_id: auteur, auteur: prenomDe(auteur), action, cree_le: new Date().toISOString() });
    etat.historique = etat.historique.slice(0, 300);
  }

  return {
    DEMO,
    get etat() { return etat; },

    async verifierCode(code) {
      if (DEMO) return code === CONFIG.CODE_DEMO;
      return rpc('pr_verifier_code', { p_code: code });
    },

    async charger(code) {
      if (DEMO) {
        const brut = localStorage.getItem(CLE_DEMO);
        etat = brut ? JSON.parse(brut) : donneesDemo();
        ['pros', 'paniers', 'etats_parcelles', 'plantations', 'journal_prairies', 'foin', 'sejours', 'absences_chevaux', 'notes_chevaux', 'cures', 'electrificateurs', 'reparations', 'travail_categories', 'travail_objectifs', 'travail_etapes', 'travail_seances', 'travail_codes', 'travail_cartes'].forEach((k) => { if (!etat[k]) etat[k] = []; });
        sauverDemo();
      } else {
        etat = await rpc('pr_lire_tout', { p_code: code });
        // tables ajoutées après coup : liste vide si le script SQL n'a pas encore été lancé
        ['travail_categories', 'travail_objectifs', 'travail_etapes', 'travail_seances', 'travail_codes', 'travail_cartes', 'plantations'].forEach((k) => { if (!etat[k]) etat[k] = []; });
      }
      return etat;
    },

    async enregistrer(code, auteur, table, ligne, action) {
      const cle = CLES[table];
      let res;
      if (DEMO) {
        const liste = etat[cle];
        const i = ligne.id ? liste.findIndex((x) => x.id === ligne.id) : -1;
        if (i >= 0) { res = Object.assign({}, liste[i], ligne); liste[i] = res; }
        else { res = Object.assign({ id: nouvelId(), cree_le: new Date().toISOString() }, ligne); liste.push(res); }
        noterLocal(auteur, action);
        sauverDemo();
        return res;
      }
      res = await rpc('pr_enregistrer', { p_code: code, p_auteur: auteur, p_table: table, p_ligne: ligne, p_action: action || null });
      const liste = etat[cle];
      const i = liste.findIndex((x) => x.id === res.id);
      if (i >= 0) liste[i] = res; else liste.push(res);
      noterLocal(auteur, action); // affichage immédiat ; la vraie trace est en base
      return res;
    },

    async supprimer(code, auteur, table, id, action) {
      const cle = CLES[table];
      if (!DEMO) await rpc('pr_supprimer', { p_code: code, p_auteur: auteur, p_table: table, p_id: id, p_action: action || null });
      etat[cle] = etat[cle].filter((x) => x.id !== id);
      // cascades (comme en base)
      if (table === 'pr_parcelles') etat.etats_parcelles = etat.etats_parcelles.filter((x) => x.parcelle_id !== id);
      if (table === 'pr_chevaux') ['liens', 'soins', 'rdv', 'paniers', 'sejours', 'absences_chevaux', 'notes_chevaux', 'cures', 'travail_etapes', 'travail_seances', 'travail_codes', 'travail_cartes', 'travail_objectifs', 'travail_categories'].forEach((k) => { etat[k] = (etat[k] || []).filter((x) => x.cheval_id !== id); });
      if (table === 'pr_travail_categories') { const obj = etat.travail_objectifs.filter((x) => x.categorie_id === id).map((x) => x.id); etat.travail_objectifs = etat.travail_objectifs.filter((x) => x.categorie_id !== id); etat.travail_etapes = etat.travail_etapes.filter((x) => !obj.includes(x.objectif_id)); etat.travail_codes = etat.travail_codes.filter((x) => !obj.includes(x.objectif_id)); }
      if (table === 'pr_travail_objectifs') { etat.travail_etapes = etat.travail_etapes.filter((x) => x.objectif_id !== id); etat.travail_codes = etat.travail_codes.filter((x) => x.objectif_id !== id); }
      if (table === 'pr_personnes') {
        etat.liens = etat.liens.filter((x) => x.personne_id !== id);
        etat.absences = etat.absences.filter((x) => x.personne_id !== id);
      }
      if (table === 'pr_types_soin') ['soins', 'rdv'].forEach((k) => { etat[k] = etat[k].filter((x) => x.type_id !== id); });
      noterLocal(auteur, action);
      if (DEMO) sauverDemo();
    },

    reinitialiserDemo() { localStorage.removeItem(CLE_DEMO); },
  };
})();
