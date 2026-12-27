-- Mise à jour du 27/12/2026 : historique des plantations (table pr_plantations).
-- = schema.sql complet (sans danger à relancer). À lancer dans Supabase > SQL Editor AVANT le push.

-- =====================================================================
-- Appli « Prairies » : schéma Supabase
-- À coller en une fois dans Supabase > SQL Editor > New query > Run.
-- AVANT de lancer : remplacer CHANGER-MOI (en bas) par le code commun.
--
-- Sécurité : la clé « anon » (publique, dans js/config.js) n'a AUCUN
-- accès direct aux tables. Tout passe par des fonctions qui vérifient
-- le code commun. Les droits fins (qui modifie quel cheval) sont gérés
-- dans l'appli : « on se fait confiance ».
-- =====================================================================

create extension if not exists pgcrypto;

create table if not exists pr_config (
  cle    text primary key,
  valeur text not null
);

create table if not exists pr_personnes (
  id            uuid primary key default gen_random_uuid(),
  prenom        text not null,
  role          text not null default 'proprio' check (role in ('proprio','gerante')),
  admin         boolean not null default false,
  peut_parcelles boolean not null default false,
  couleur       text,
  actif         boolean not null default true,
  cree_le       timestamptz not null default now()
);

create table if not exists pr_prairies (
  id      uuid primary key default gen_random_uuid(),
  nom     text not null,
  ordre   int  not null default 0,
  foin    boolean not null default false,   -- râtelier à foin (prairies 2 et 3)
  cree_le timestamptz not null default now()
);

create table if not exists pr_chevaux (
  id          uuid primary key default gen_random_uuid(),
  nom         text not null,
  prairie_id  uuid references pr_prairies(id) on delete set null,
  race        text, robe text, sexe text, naissance text,
  arrivee     date,      -- arrivée à l'écurie
  horseid     text check (horseid in ('ok','non')),  -- HorseID : en ordre / pas en ordre (vide = pas indiqué)
  horseid_le  date,      -- HorseID vérifié le
  hors_foin   boolean not null default false,  -- ne compte pas dans le calcul du foin (ex. : shetland)
  puce        text, passeport text,
  contacts    text,      -- véto, maréchal, dentiste, ostéo…
  sante       text,      -- allergies, traitements, antécédents
  ration      text,
  remarques   text,
  delais      jsonb not null default '{}'::jsonb,  -- { type_id: jours } ; 0 = non suivi
  actif       boolean not null default true,
  cree_le     timestamptz not null default now()
);

create table if not exists pr_chevaux_personnes (
  id          uuid primary key default gen_random_uuid(),
  cheval_id   uuid not null references pr_chevaux(id) on delete cascade,
  personne_id uuid not null references pr_personnes(id) on delete cascade,
  cree_le     timestamptz not null default now(),
  unique (cheval_id, personne_id)
);

create table if not exists pr_types_soin (
  id           uuid primary key default gen_random_uuid(),
  nom          text not null,
  delai_jours  int  not null default 365,
  rappel_jours int  not null default 30,
  marge_jours  int  not null default 0,   -- « en retard » seulement après échéance + marge
  ordre        int  not null default 0,
  actif        boolean not null default true,
  cree_le      timestamptz not null default now()
);

create table if not exists pr_soins (
  id          uuid primary key default gen_random_uuid(),
  cheval_id   uuid not null references pr_chevaux(id) on delete cascade,
  type_id     uuid not null references pr_types_soin(id) on delete cascade,
  date        date not null,
  intervenant text,
  remarque    text,
  suite       text,      -- soins sans rappel automatique : null = question à poser à la proprio ; 'aucun' | 'rappel' | 'rdv'
  auteur_id   uuid,
  cree_le     timestamptz not null default now()
);

create table if not exists pr_rdv (
  id        uuid primary key default gen_random_uuid(),
  cheval_id uuid not null references pr_chevaux(id) on delete cascade,
  type_id   uuid not null references pr_types_soin(id) on delete cascade,
  date      date not null,
  genre     text not null default 'rdv' check (genre in ('rdv','rappel')),  -- rappel = « penser à reprendre RDV »
  remarque  text,
  auteur_id uuid,
  cree_le   timestamptz not null default now()
);

create table if not exists pr_parcelles (
  id         uuid primary key default gen_random_uuid(),
  nom        text not null,
  prairie_id uuid references pr_prairies(id) on delete set null,
  forme      text not null,              -- points SVG « x,y x,y … »
  etat       text not null default 'fermee' check (etat in ('ouverte','fermee')),
  depuis     date,
  prevue     date,
  motif      text,
  ordre      int not null default 0,
  cree_le    timestamptz not null default now()
);

-- plantations / semis : une ligne peut couvrir plusieurs parcelles (parcelles = liste d'id)
create table if not exists pr_plantations (
  id        uuid primary key default gen_random_uuid(),
  date      date not null,
  semis     text not null,
  quantite  numeric,
  parcelles jsonb not null default '[]'::jsonb,
  remarque  text,
  auteur_id uuid,
  cree_le   timestamptz not null default now()
);

-- historique de chaque parcelle : changements d'état ET notes (etat vide = simple note : sol, mauvaises herbes…)
create table if not exists pr_parcelles_etats (
  id          uuid primary key default gen_random_uuid(),
  parcelle_id uuid not null references pr_parcelles(id) on delete cascade,
  etat        text,
  date        date not null,
  motif       text,
  auteur_id   uuid,
  cree_le     timestamptz not null default now()
);

-- journal de chaque prairie (premier jour de foin, fauche, travaux…)
create table if not exists pr_prairies_journal (
  id         uuid primary key default gen_random_uuid(),
  prairie_id uuid not null references pr_prairies(id) on delete cascade,
  date       date not null,
  texte      text not null,
  auteur_id  uuid,
  cree_le    timestamptz not null default now()
);

-- historique des prairies de chaque cheval (depuis vide = depuis toujours) : sert au calcul du foin
create table if not exists pr_sejours (
  id         uuid primary key default gen_random_uuid(),
  cheval_id  uuid not null references pr_chevaux(id) on delete cascade,
  prairie_id uuid not null references pr_prairies(id) on delete cascade,
  depuis     date,
  cree_le    timestamptz not null default now()
);

-- notes libres dans le carnet d'un cheval (prise de sang, résultats d'examen…)
create table if not exists pr_notes_chevaux (
  id         uuid primary key default gen_random_uuid(),
  cheval_id  uuid not null references pr_chevaux(id) on delete cascade,
  date       date not null,
  texte      text not null,
  auteur_id  uuid,
  cree_le    timestamptz not null default now()
);

-- absences d'un cheval (stage, clinique…) : jours complets, le cheval n'est dans aucune prairie
create table if not exists pr_absences_chevaux (
  id         uuid primary key default gen_random_uuid(),
  cheval_id  uuid not null references pr_chevaux(id) on delete cascade,
  debut      date not null,
  fin        date not null,
  motif      text,
  cree_le    timestamptz not null default now()
);

-- remplissages du râtelier : grandes balles carrées et balles rondes (350 kg), petits ballots (11 à 15 kg)
create table if not exists pr_foin (
  id           uuid primary key default gen_random_uuid(),
  prairie_id   uuid not null references pr_prairies(id) on delete cascade,
  date         date not null,
  carrees      numeric not null default 0,
  rondes       numeric not null default 0,
  ballots      numeric not null default 0,
  poids_balle  numeric not null default 350,
  poids_ballot numeric not null default 13,
  fond_donne   boolean not null default false,  -- avant ce remplissage, le reste a été donné à d'autres chevaux (non pesé)
  remarque     text,
  auteur_id    uuid,
  cree_le      timestamptz not null default now()
);

-- cures (CMV, bardane, drainage…) : un produit pour un cheval, du… au… ; à refaire tous les N mois (vide = pas de répétition)
create table if not exists pr_cures (
  id         uuid primary key default gen_random_uuid(),
  cheval_id  uuid not null references pr_chevaux(id) on delete cascade,
  produit    text not null,
  debut      date not null,
  fin        date not null,
  tous_les_mois int check (tous_les_mois > 0),
  remarque   text,
  auteur_id  uuid,
  cree_le    timestamptz not null default now()
);

-- si la table a été créée avec l'ancienne version (choix « chaque année / 6 mois ») : nouvelle colonne libre
alter table pr_cures add column if not exists tous_les_mois int;

-- électrificateurs : à changer tous les N jours
create table if not exists pr_electrificateurs (
  id             uuid primary key default gen_random_uuid(),
  nom            text not null,
  prairie_id     uuid references pr_prairies(id) on delete set null,
  tous_les_jours int  not null default 21,
  dernier        date,
  remarque       text,
  cree_le        timestamptz not null default now()
);

-- choses à réparer : épingle sur le plan (x, y en coordonnées du plan) ; repare_le vide = encore à faire
create table if not exists pr_reparations (
  id         uuid primary key default gen_random_uuid(),
  prairie_id uuid references pr_prairies(id) on delete set null,
  x          numeric,
  y          numeric,
  texte      text not null,
  date       date not null,
  repare_le  date,
  auteur_id  uuid,
  cree_le    timestamptz not null default now()
);

-- suivi du travail (réservé aux proprios du cheval, activé cheval par cheval)
alter table pr_chevaux add column if not exists travail boolean not null default false;
-- catégories d'objectifs ; mode = étapes par défaut (pied, cheval, cheval_renes, balade, vocal, duo_pied, duo_cheval, tricks : voir ETAPES_TRAVAIL dans js/app.js) ; cheval_id vide = commune à tous
create table if not exists pr_travail_categories (
  id        uuid primary key default gen_random_uuid(),
  nom       text not null,
  mode      text not null default 'pied' check (mode in ('pied','cheval','cheval_renes','balade','vocal','duo_pied','duo_cheval','tricks')),
  ordre     int  not null default 0,
  cheval_id uuid references pr_chevaux(id) on delete cascade,
  cree_le   timestamptz not null default now()
);
-- objectifs / exercices d'une catégorie ; cheval_id vide = commun à tous
create table if not exists pr_travail_objectifs (
  id           uuid primary key default gen_random_uuid(),
  categorie_id uuid not null references pr_travail_categories(id) on delete cascade,
  nom          text not null,
  ordre        int  not null default 0,
  cheval_id    uuid references pr_chevaux(id) on delete cascade,
  cree_le      timestamptz not null default now()
);
-- level (1-4, vide = sans level), jeu (Amitié, Porc-épic…), étapes à pied / à cheval (vide = celles de la catégorie)
alter table pr_travail_objectifs add column if not exists niveau int check (niveau between 1 and 4);
alter table pr_travail_objectifs add column if not exists jeu text;
alter table pr_travail_objectifs add column if not exists mode text;
-- étapes « balade » (ajoutées le 23/12/2026) : on remplace les anciennes contraintes
alter table pr_travail_categories drop constraint if exists pr_travail_categories_mode_check;
alter table pr_travail_categories add constraint pr_travail_categories_mode_check check (mode in ('pied','cheval','cheval_renes','balade','vocal','duo_pied','duo_cheval','tricks'));
alter table pr_travail_objectifs drop constraint if exists pr_travail_objectifs_mode_check;
alter table pr_travail_objectifs add constraint pr_travail_objectifs_mode_check check (mode in ('pied','cheval','cheval_renes','balade','vocal','duo_pied','duo_cheval','tricks'));
-- code vocal par défaut (ex. « Back » pour reculer) ; chaque proprio peut le remplacer pour son cheval (pr_travail_codes)
alter table pr_travail_objectifs add column if not exists code text;
create table if not exists pr_travail_codes (
  id          uuid primary key default gen_random_uuid(),
  cheval_id   uuid not null references pr_chevaux(id) on delete cascade,
  objectif_id uuid not null references pr_travail_objectifs(id) on delete cascade,
  code        text not null,
  cree_le     timestamptz not null default now(),
  unique (cheval_id, objectif_id)
);
-- historique des étapes (0 = pas commencé … 5 au plus, selon les étapes de l'exercice) : la dernière ligne = l'étape actuelle
create table if not exists pr_travail_etapes (
  id          uuid primary key default gen_random_uuid(),
  cheval_id   uuid not null references pr_chevaux(id) on delete cascade,
  objectif_id uuid not null references pr_travail_objectifs(id) on delete cascade,
  etape       int  not null check (etape between 0 and 5),
  date        date not null,
  cree_le     timestamptz not null default now()
);
alter table pr_travail_etapes drop constraint if exists pr_travail_etapes_etape_check;
alter table pr_travail_etapes add constraint pr_travail_etapes_etape_check check (etape between 0 and 5);
create table if not exists pr_travail_seances (
  id        uuid primary key default gen_random_uuid(),
  cheval_id uuid not null references pr_chevaux(id) on delete cascade,
  date      date not null,
  type      text,
  remarque  text,
  auteur_id uuid,
  cree_le   timestamptz not null default now()
);
-- cartes « objectifs du moment » d'un cheval : exos = liste des id d'exercices choisis (dans l'ordre)
create table if not exists pr_travail_cartes (
  id        uuid primary key default gen_random_uuid(),
  cheval_id uuid not null references pr_chevaux(id) on delete cascade,
  nom       text not null,
  ordre     int  not null default 0,
  exos      jsonb not null default '[]'::jsonb,
  cree_le   timestamptz not null default now()
);

-- périodes de panier (24 h/24) : fin vide = panier encore mis
create table if not exists pr_paniers (
  id        uuid primary key default gen_random_uuid(),
  cheval_id uuid not null references pr_chevaux(id) on delete cascade,
  debut     date not null,
  fin       date,
  remarque  text,
  cree_le   timestamptz not null default now()
);

create table if not exists pr_absences (
  id          uuid primary key default gen_random_uuid(),
  personne_id uuid not null references pr_personnes(id) on delete cascade,
  debut       date not null,
  fin         date not null,
  remarque    text,
  cree_le     timestamptz not null default now()
);

create table if not exists pr_infos (
  id        uuid primary key default gen_random_uuid(),
  auteur_id uuid references pr_personnes(id) on delete set null,
  texte     text not null,
  cree_le   timestamptz not null default now()
);

create table if not exists pr_pros (
  id        uuid primary key default gen_random_uuid(),
  categorie text not null,
  nom       text not null,
  telephone text,
  remarque  text,
  cree_le   timestamptz not null default now()
);

create table if not exists pr_historique (
  id        uuid primary key default gen_random_uuid(),
  auteur_id uuid,
  auteur    text,
  action    text not null,
  cree_le   timestamptz not null default now()
);

-- Aucune policy : la clé anon ne lit ni n'écrit rien directement.
do $$ declare t text; begin
  foreach t in array array['pr_config','pr_personnes','pr_prairies','pr_chevaux','pr_chevaux_personnes',
    'pr_types_soin','pr_soins','pr_rdv','pr_parcelles','pr_parcelles_etats','pr_plantations','pr_prairies_journal','pr_foin','pr_sejours','pr_absences_chevaux','pr_notes_chevaux','pr_cures','pr_electrificateurs','pr_reparations','pr_travail_categories','pr_travail_objectifs','pr_travail_etapes','pr_travail_seances','pr_travail_codes','pr_travail_cartes','pr_paniers',
    'pr_absences','pr_infos','pr_pros','pr_historique'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Fonctions
-- ---------------------------------------------------------------------
create or replace function pr_verifier(p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pr_config where cle = 'code' and valeur = p_code) then
    raise exception 'Code incorrect';
  end if;
end $$;

create or replace function pr_verifier_code(p_code text) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from pr_config where cle = 'code' and valeur = p_code);
$$;

create or replace function pr_lire_tout(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform pr_verifier(p_code);
  return jsonb_build_object(
    'personnes', (select coalesce(jsonb_agg(to_jsonb(t) order by t.prenom), '[]') from pr_personnes t),
    'prairies',  (select coalesce(jsonb_agg(to_jsonb(t) order by t.ordre), '[]') from pr_prairies t),
    'chevaux',   (select coalesce(jsonb_agg(to_jsonb(t) order by t.nom), '[]') from pr_chevaux t),
    'liens',     (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_chevaux_personnes t),
    'types',     (select coalesce(jsonb_agg(to_jsonb(t) order by t.ordre), '[]') from pr_types_soin t),
    'soins',     (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_soins t),
    'rdv',       (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_rdv t),
    'parcelles', (select coalesce(jsonb_agg(to_jsonb(t) order by t.ordre), '[]') from pr_parcelles t),
    'absences',  (select coalesce(jsonb_agg(to_jsonb(t) order by t.debut), '[]') from pr_absences t),
    'etats_parcelles', (select coalesce(jsonb_agg(to_jsonb(t) order by t.date desc), '[]') from pr_parcelles_etats t),
    'plantations', (select coalesce(jsonb_agg(to_jsonb(t) order by t.date desc), '[]') from pr_plantations t),
    'journal_prairies', (select coalesce(jsonb_agg(to_jsonb(t) order by t.date desc), '[]') from pr_prairies_journal t),
    'foin',      (select coalesce(jsonb_agg(to_jsonb(t) order by t.date desc), '[]') from pr_foin t),
    'sejours',   (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_sejours t),
    'absences_chevaux', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_absences_chevaux t),
    'notes_chevaux', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_notes_chevaux t),
    'cures',     (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_cures t),
    'electrificateurs', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_electrificateurs t),
    'reparations', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_reparations t),
    'travail_categories', (select coalesce(jsonb_agg(to_jsonb(t) order by t.ordre, t.nom), '[]') from pr_travail_categories t),
    'travail_objectifs', (select coalesce(jsonb_agg(to_jsonb(t) order by t.ordre, t.nom), '[]') from pr_travail_objectifs t),
    'travail_etapes', (select coalesce(jsonb_agg(to_jsonb(t) order by t.date, t.cree_le), '[]') from pr_travail_etapes t),
    'travail_seances', (select coalesce(jsonb_agg(to_jsonb(t) order by t.date desc), '[]') from pr_travail_seances t),
    'travail_codes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_travail_codes t),
    'travail_cartes', (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from pr_travail_cartes t),
    'agenda_jeton', (select valeur from pr_config where cle = 'agenda'),
    'paniers',   (select coalesce(jsonb_agg(to_jsonb(t) order by t.debut desc), '[]') from pr_paniers t),
    'pros',      (select coalesce(jsonb_agg(to_jsonb(t) order by t.categorie, t.nom), '[]') from pr_pros t),
    'infos',     (select coalesce(jsonb_agg(to_jsonb(t) order by t.cree_le desc), '[]')
                    from (select * from pr_infos order by cree_le desc limit 100) t),
    'historique',(select coalesce(jsonb_agg(to_jsonb(t) order by t.cree_le desc), '[]')
                    from (select * from pr_historique order by cree_le desc limit 300) t)
  );
end $$;

create or replace function pr_table_permise(p_table text) returns void
language plpgsql as $$
begin
  if p_table not in ('pr_personnes','pr_prairies','pr_chevaux','pr_chevaux_personnes','pr_types_soin',
                     'pr_soins','pr_rdv','pr_parcelles','pr_parcelles_etats','pr_plantations','pr_prairies_journal','pr_foin','pr_sejours','pr_absences_chevaux','pr_notes_chevaux','pr_cures','pr_electrificateurs','pr_reparations','pr_travail_categories','pr_travail_objectifs','pr_travail_etapes','pr_travail_seances','pr_travail_codes','pr_travail_cartes','pr_paniers','pr_absences',
                     'pr_infos','pr_pros') then
    raise exception 'Table non autorisée : %', p_table;
  end if;
end $$;

create or replace function pr_noter(p_auteur uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_action is null or p_action = '' then return; end if;
  insert into pr_historique (auteur_id, auteur, action)
  values (p_auteur, (select prenom from pr_personnes where id = p_auteur), p_action);
end $$;

-- Ajoute ou met à jour une ligne (seules les colonnes envoyées sont touchées).
create or replace function pr_enregistrer(p_code text, p_auteur uuid, p_table text, p_ligne jsonb, p_action text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cols text; upd text; res jsonb; existe boolean := false;
begin
  perform pr_verifier(p_code);
  perform pr_table_permise(p_table);
  if not (p_ligne ? 'id') or p_ligne->>'id' is null then
    p_ligne := p_ligne || jsonb_build_object('id', gen_random_uuid());
  else
    execute format('select exists (select 1 from %I where id = $1)', p_table) using (p_ligne->>'id')::uuid into existe;
  end if;
  select string_agg(quote_ident(column_name), ','),
         string_agg(format('%1$I = r.%1$I', column_name), ',')
    into cols, upd
    from information_schema.columns
   where table_schema = 'public' and table_name = p_table
     and column_name not in ('id','cree_le') and p_ligne ? column_name;
  if cols is null then raise exception 'Rien à enregistrer'; end if;
  if existe then
    -- mise à jour : seules les colonnes envoyées changent
    execute format(
      'update %1$I t set %3$s from jsonb_populate_record(null::%1$I, $1) r
        where t.id = r.id returning to_jsonb(t.*)', p_table, cols, upd)
      using p_ligne into res;
  else
    execute format(
      'insert into %1$I (id,%2$s) select id,%2$s from jsonb_populate_record(null::%1$I, $1)
         returning to_jsonb(%1$I.*)', p_table, cols)
      using p_ligne into res;
  end if;
  perform pr_noter(p_auteur, p_action);
  return res;
end $$;

create or replace function pr_supprimer(p_code text, p_auteur uuid, p_table text, p_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pr_verifier(p_code);
  perform pr_table_permise(p_table);
  execute format('delete from %I where id = $1', p_table) using p_id;
  perform pr_noter(p_auteur, p_action);
end $$;

revoke all on function pr_verifier(text), pr_noter(uuid, text), pr_table_permise(text) from public, anon;
-- l'appli n'appelle QUE ces 4 fonctions (sans dépendre de l'option « exposer automatiquement les nouvelles tables »)
grant usage on schema public to anon;
grant execute on function pr_verifier_code(text), pr_lire_tout(text),
  pr_enregistrer(text, uuid, text, jsonb, text), pr_supprimer(text, uuid, text, uuid, text) to anon;
-- la fonction « agenda » (Edge Function, clé service_role, côté serveur) lit les tables en direct :
-- sans l'option « exposer automatiquement », service_role n'a aucun droit sur les tables → il faut le donner
grant usage on schema public to service_role;
grant select on pr_config, pr_chevaux, pr_chevaux_personnes, pr_rdv, pr_types_soin, pr_personnes, pr_soins,
  pr_cures, pr_electrificateurs to service_role;

-- ---------------------------------------------------------------------
-- Données de départ
-- ---------------------------------------------------------------------
insert into pr_config (cle, valeur) values ('code', 'CHANGER-MOI')
  on conflict (cle) do nothing;
-- jeton des abonnements d'agenda (différent du code commun ; changer = tous les abonnements cessent de marcher)
insert into pr_config (cle, valeur) values ('agenda', replace(gen_random_uuid()::text, '-', ''))
  on conflict (cle) do nothing;
