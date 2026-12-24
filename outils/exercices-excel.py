"""Aller-retour Excel de la liste des exercices du suivi du travail (fichiers PRIVÉS, exclus du dépôt).

  python outils/exercices-excel.py exporter   → outils/exercices.xlsx (une ligne par exercice, dans l'ordre de l'appli)
  python outils/exercices-excel.py importer   → relit outils/exercices.xlsx et remplace outils/exercices.json,
                                               puis lancer python outils/sql-travail-parelli.py
Dans Excel : supprimer une ligne = supprimer l'exercice ; modifier une cellule = le reformuler ;
colonne « Ordre » = place dans son groupe (catégorie + level + jeu) ; 2,5 = entre le 2 et le 3.
"""
import importlib.util
import os
import shutil
import sys

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill

ICI = os.path.dirname(os.path.abspath(__file__))
XLSX = os.path.join(ICI, 'exercices.xlsx')
spec = importlib.util.spec_from_file_location('gen', os.path.join(ICI, 'sql-travail-parelli.py'))
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)
CATS = [c[0] for c in gen.CATEGORIES]
MODES = {'pied': 'Découverte → acquis', 'cheval': 'Avec / sans rênes', 'cheval_renes': 'Avec rênes seulement', 'balade': 'Balade', 'vocal': 'Code vocal',
         'duo_pied': 'Duo à pied', 'duo_cheval': 'Duo à cheval', 'tricks': 'Tricks', None: ''}
VERS_MODE = {v: k for k, v in MODES.items()}
VERS_MODE.update({'À pied': 'pied', 'À cheval': 'cheval', None: None})
TETES = ['Catégorie', 'Level', 'Jeu / badge', 'Ordre', 'Exercice', 'Code vocal', 'Étapes', 'Source', 'Remarque']


def exporter():
    exos = gen.lire()
    if os.path.exists(XLSX):  # garder la version précédente (remarques comprises)
        shutil.copy2(XLSX, XLSX.replace('.xlsx', '.bak.xlsx'))
    wb = Workbook()
    ws = wb.active
    ws.title = 'Exercices'
    ws.append(TETES)
    compte = {}
    for cat, jeu, niv, nom, mode, code, src in exos:
        k = (cat, niv, jeu)
        compte[k] = compte.get(k, 0) + 1
        ws.append([cat, niv, jeu or '', compte[k], nom.replace(' ', ' '), (code or '').replace(' ', ' '), MODES[mode], src, ''])
    for c in ws[1]:
        c.font = Font(bold=True, color='FFFFFF')
        c.fill = PatternFill('solid', fgColor='3F6B3A')
    for col, w in zip('ABCDEFGHI', [12, 7, 18, 7, 75, 18, 10, 9, 30]):
        ws.column_dimensions[col].width = w
    for row in ws.iter_rows(min_row=2):
        row[4].alignment = Alignment(wrap_text=True, vertical='top')
    ws.freeze_panes = 'A2'
    ws.auto_filter.ref = ws.dimensions
    wb.save(XLSX)
    print(len(exos), 'exercices ->', XLSX)


def importer():
    ws = load_workbook(XLSX, read_only=True).active
    lignes = list(ws.iter_rows(min_row=1, values_only=True))
    assert list(lignes[0][:len(TETES)]) == TETES, 'en-têtes modifiés'
    exos, groupes, inconnues = [], {}, []
    for i, l in enumerate(lignes[1:]):
        cat, niv, jeu, ordre, nom, code, mode, src = (list(l) + [None] * 9)[:8]
        if not nom or not str(nom).strip():
            continue
        if cat not in CATS:
            inconnues.append(cat)
            continue
        jeu = str(jeu).strip() if jeu else None
        niv = int(niv) if niv not in (None, '') else None
        g = groupes.setdefault((cat, niv, jeu), len(groupes))  # les jeux restent dans l'ordre où ils apparaissent
        o = float(str(ordre).replace(',', '.')) if ordre not in (None, '') else 1e9
        exos.append(((CATS.index(cat), niv or 99, g, o, i),
                     (cat, jeu, niv, gen.nettoyer(nom), VERS_MODE[mode], gen.nettoyer(code) if code else None, src or 'Ajout')))
    if inconnues:
        sys.exit(f'Catégories inconnues : {set(inconnues)}')
    exos.sort(key=lambda x: x[0])
    gen.ecrire([e for _, e in exos])
    print(len(exos), 'exercices relus')


if __name__ == '__main__':
    {'exporter': exporter, 'importer': importer}[sys.argv[1]]()
