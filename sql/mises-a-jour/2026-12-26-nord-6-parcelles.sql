-- Mise à jour du 26/12/2026 : la bande « Nord » de la prairie 2 compte 6 parcelles (et pas 5).
-- Nord 1 à Nord 5 gardent leur identifiant, leur état et tout leur historique : seul leur contour change.
-- Nord 6 est ajoutée à l'est, avec l'état actuel de Nord 5. Rien d'autre n'est touché (réparations, électrificateurs, journal…).
-- Sans danger à relancer. Si les noms « Nord 1 » à « Nord 5 » ne sont pas trouvés, rien n'est modifié.
do $$
declare p uuid; n int; ref record;
begin
  select id into p from pr_prairies where ordre = 2;
  select count(*) into n from pr_parcelles where prairie_id = p and nom in ('Nord 1','Nord 2','Nord 3','Nord 4','Nord 5');
  if n <> 5 then raise exception 'Parcelles Nord 1 à Nord 5 introuvables dans la prairie 2 (% trouvées) : rien n''a été modifié.', n; end if;

  update pr_parcelles set forme = '392,42 452,71 442,110 378,85' where prairie_id = p and nom = 'Nord 1';
  update pr_parcelles set forme = '452,71 470,80 514,97 503,140 455,115 442,110' where prairie_id = p and nom = 'Nord 2';
  update pr_parcelles set forme = '514,97 530,103 579,114 570,150 522,150 503,140' where prairie_id = p and nom = 'Nord 3';
  update pr_parcelles set forme = '579,114 598,118 646,113 638,146 597,150 570,150' where prairie_id = p and nom = 'Nord 4';
  update pr_parcelles set forme = '646,113 680,110 712,103 707,139 680,142 638,146' where prairie_id = p and nom = 'Nord 5';

  if not exists (select 1 from pr_parcelles where prairie_id = p and nom = 'Nord 6') then
    select etat, depuis, prevue, motif, ordre into ref from pr_parcelles where prairie_id = p and nom = 'Nord 5';
    -- place Nord 6 juste après Nord 5 dans l'ordre d'affichage
    update pr_parcelles set ordre = ordre + 1 where prairie_id = p and ordre > ref.ordre;
    insert into pr_parcelles (nom, prairie_id, forme, etat, depuis, prevue, motif, ordre)
      values ('Nord 6', p, '712,103 778,90 775,133 707,139', ref.etat, ref.depuis, ref.prevue, ref.motif, ref.ordre + 1);
  end if;
end $$;
