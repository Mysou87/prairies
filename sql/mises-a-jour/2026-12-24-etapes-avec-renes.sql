-- Mise à jour du 24/12/2026 : nouvelles étapes « avec rênes seulement » (Freestyle Levels 1 et 2).
-- Sans danger à relancer. À lancer dans Supabase > SQL Editor, puis sql/donnees-travail.sql (privé).
alter table pr_travail_categories drop constraint if exists pr_travail_categories_mode_check;
alter table pr_travail_categories add constraint pr_travail_categories_mode_check check (mode in ('pied','cheval','cheval_renes','balade','vocal','duo_pied','duo_cheval','tricks'));
alter table pr_travail_objectifs drop constraint if exists pr_travail_objectifs_mode_check;
alter table pr_travail_objectifs add constraint pr_travail_objectifs_mode_check check (mode in ('pied','cheval','cheval_renes','balade','vocal','duo_pied','duo_cheval','tricks'));
