# Appli Prairies

Gestion des chevaux et des prairies de l'écurie : fiches, soins et rappels, parcelles, paniers, absences, contacts des pros, fil d'infos.

## Essayer en local (mode démo)

Ouvrir `index.html` dans le navigateur, code **demo**. Les données restent dans ce navigateur (bouton « Remettre la démo à zéro » dans ☰ Plus).

## Mettre en ligne

1. **Supabase** (compte perso) : *New project* → nom « prairies », région Europe.
2. *SQL Editor* → coller `sql/schema.sql`, **remplacer `CHANGER-MOI` par le code commun**, *Run*.
3. Toujours dans *SQL Editor* : coller `sql/donnees-initiales.sql`, *Run* (une seule fois).
4. Page **Overview** du projet : copier l'URL (sous le nom du projet) et la **Publishable key** dans `js/config.js`.
5. **GitHub Desktop** : publier le dossier en dépôt `mysou87/prairies` → sur github.com, *Settings → Pages* → branche `main`, dossier racine.

Les fichiers avec les vraies données (`js/donnees-reelles.js`, `js/demo.js`, `sql/donnees-initiales.sql`) sont exclus du dépôt public par `.gitignore`.

## Modifier la base en ligne

Les scripts datés sont dans `sql/mises-a-jour/` : les coller dans *SQL Editor* → *Run*, **avant** de pousser le code qui en a besoin. `sql/schema.sql` peut être relancé sans danger (rien n'est supprimé, le code commun est gardé).

## Agenda (abonnement iCal)

- Fonction Supabase `supabase/functions/agenda/index.ts` : *Edge Functions* → *Deploy a new function* → *Via Editor* → nom **agenda** → coller le fichier → *Deploy*. Puis dans ses réglages : **désactiver « Verify JWT »** (les agendas n'envoient pas de clé).
- Chacune trouve son adresse personnelle dans ☰ Plus → Réglages → Mon agenda.
- Jeton : `pr_config` (cle = `agenda`), différent du code commun. Pour couper tous les abonnements : `update pr_config set valeur = replace(gen_random_uuid()::text, '-', '') where cle = 'agenda';`

## Ping et sauvegarde

- `.github/workflows/ping-supabase.yml` appelle la base le lundi et le jeudi pour éviter la mise en pause du projet gratuit (7 jours sans activité). Test à la main : GitHub → *Actions* → *Ping Supabase* → *Run workflow*.
- ☰ Plus → Réglages → Sauvegarde : **Exporter tout (Excel)**, à faire de temps en temps (le plan gratuit n'a pas de sauvegarde récupérable).

## Changer le code commun

Dans *SQL Editor* : `update pr_config set valeur = 'nouveau-code' where cle = 'code';`
Tout le monde devra retaper le nouveau code à la prochaine ouverture.

## Régénérer les données de départ

`node outils/generer-sql.js` (à partir de `js/plan.js` et `js/donnees-reelles.js`).
