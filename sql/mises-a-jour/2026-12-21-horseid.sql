-- Mise à jour du 21/12/2026 : statut HorseID sur la fiche des chevaux
alter table pr_chevaux add column if not exists horseid text check (horseid in ('ok','non'));
alter table pr_chevaux add column if not exists horseid_le date;