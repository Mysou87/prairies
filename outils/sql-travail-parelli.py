"""Génère le SQL des catégories et exercices communs du suivi du travail.

Source : outils/exercices.json (PRIVÉ, exclu du dépôt), une seule liste dans l'ordre de l'appli.
On la modifie via le classeur : python outils/exercices-excel.py exporter | importer.

Usage : python outils/sql-travail-parelli.py   → écrit sql/donnees-travail.sql (privé)
Le SQL ajoute les exercices qui manquent et remet à jour l'ordre, les étapes et le code vocal
de ceux qui existent déjà (même catégorie, même nom, même jeu, même level). Sans danger à relancer.
"""
import json
import os
import re
import sys

# catégories communes : (nom, étapes par défaut)
CATEGORIES = [
    ('Éducation', 'pied'), ('Online', 'pied'), ('Liberté', 'pied'), ('Balade', 'balade'),
    ('Tricks', 'tricks'), ('Freestyle', 'cheval'), ('Dressage', 'pied'), ('Code vocal', 'vocal'), ('Duo', 'duo_pied'),
]
JEUX = ['Amitié', 'Porc-épic', 'Conduite', 'YoYo', 'Cercle', 'Latéral', 'Passage étroit']
NBSP = ' '
ICI = os.path.dirname(os.path.abspath(__file__))
MAITRE = os.path.join(ICI, 'exercices.json')


def nettoyer(t):
    t = re.sub(r'\s+', ' ', str(t)).strip()
    t = re.sub(r' ?([:;!?])', NBSP + r'\1', t)  # espace insécable avant : ; ! ?
    t = re.sub(r'«\s*', '«' + NBSP, t)
    t = re.sub(r'\s*»', NBSP + '»', t)
    return t


def lire():
    """[(catégorie, jeu, level, nom, mode, code, source)] dans l'ordre de l'appli."""
    with open(MAITRE, encoding='utf-8') as fh:
        return [tuple(e) for e in json.load(fh)['exos']]


def ecrire(exos):
    lignes = ['{', '  "_note": "Exercices communs du suivi du travail, dans l\'ordre de l\'appli. PRIVÉ : exclu du dépôt. [catégorie, jeu, level, nom, étapes, code vocal, source]",', '  "exos": [']
    lignes += ['    ' + json.dumps(list(e), ensure_ascii=False) + ',' for e in exos]
    lignes[-1] = lignes[-1].rstrip(',')
    lignes += ['  ]', '}', '']
    with open(MAITRE, 'w', encoding='utf-8', newline='\n') as fh:
        fh.write('\n'.join(lignes))


def q(t):
    return "'" + t.replace("'", "''") + "'"


def v(x):
    return 'null' if x is None else (str(x) if isinstance(x, int) else q(x))


def sql(exos):
    out = ['-- Catégories et exercices communs du suivi du travail (ajoute ce qui manque, remet l\'ordre à jour).', 'do $$', 'declare c uuid;', 'begin']
    for i, (nom, mode) in enumerate(CATEGORIES, 1):
        out.append(f"  if not exists (select 1 from pr_travail_categories where cheval_id is null and nom = {q(nom)}) then")
        out.append(f"    insert into pr_travail_categories (nom, mode, ordre) values ({q(nom)}, {q(mode)}, {i});")
        out.append('  end if;')
        out.append(f"  update pr_travail_categories set mode = {q(mode)} where cheval_id is null and nom = {q(nom)};")
    for cat in [c[0] for c in CATEGORIES]:
        liste = [e for e in exos if e[0] == cat]
        if not liste:
            continue
        out.append(f"  select id into c from pr_travail_categories where cheval_id is null and nom = {q(cat)};")
        for k, (_, jeu, niv, nom, mode, code, _src) in enumerate(liste, 1):
            meme = f"categorie_id = c and cheval_id is null and nom = {q(nom)} and jeu is not distinct from {v(jeu)} and niveau is not distinct from {v(niv)}"
            out.append(f"  update pr_travail_objectifs set ordre = {k}, mode = {v(mode)}, code = {v(code)} where {meme};")
            out.append(f"  insert into pr_travail_objectifs (categorie_id, nom, jeu, niveau, mode, code, ordre) select c, {q(nom)}, {v(jeu)}, {v(niv)}, {v(mode)}, {v(code)}, {k}"
                       f" where not exists (select 1 from pr_travail_objectifs where {meme});")
    out += ['end $$;', '']
    return '\n'.join(out)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    exos = lire()
    if '--js' in sys.argv:
        print(json.dumps({'categories': CATEGORIES, 'exos': exos}, ensure_ascii=False))
    else:
        with open(os.path.join(ICI, '..', 'sql', 'donnees-travail.sql'), 'w', encoding='utf-8') as fh:
            fh.write(sql(exos))
        print(f'{len(exos)} exercices -> sql/donnees-travail.sql')
