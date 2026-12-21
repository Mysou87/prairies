-- Mise à jour du 21/12/2026 : la fonction « agenda » répondait « Accès refusé » à tout le monde.
-- Cause : elle lit les tables avec la clé service_role, qui n'avait aucun droit dessus
-- (l'option « exposer automatiquement les nouvelles tables » est désactivée sur ce projet).
-- Lecture seule, côté serveur uniquement : l'appli et la clé publique ne changent pas.
grant usage on schema public to service_role;
grant select on pr_config, pr_chevaux, pr_chevaux_personnes, pr_rdv, pr_types_soin, pr_personnes, pr_soins to service_role;
