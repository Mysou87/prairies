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

## Changer le code commun

Dans *SQL Editor* : `update pr_config set valeur = 'nouveau-code' where cle = 'code';`
Tout le monde devra retaper le nouveau code à la prochaine ouverture.

## Régénérer les données de départ

`node outils/generer-sql.js` (à partir de `js/plan.js` et `js/donnees-reelles.js`).
