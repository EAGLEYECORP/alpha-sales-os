-- ─────────────────────────────────────────────────────────────────────
-- 021 — COMPTER LES VISITES (13/12/2026). Voir `lib/visites.ts`.
--
-- Un compteur par (jour, étape, source). Aucune colonne pour une IP, un
-- navigateur, un identifiant ou une adresse de page : la table ne PEUT pas
-- les recevoir. Les valeurs admises sont fermées par des contraintes — la
-- base refuse ce que l'application refuse déjà, deux portes pour une règle
-- qui doit tenir même si l'une est modifiée.
--
-- Seul `service_role` écrit et lit (la route `/api/visite`, l'écran
-- `/adoption` par `/api/adoption`). `anon` et `authenticated` n'ont rien.
-- Rejouable.
-- ─────────────────────────────────────────────────────────────────────

create table if not exists public.visites (
  jour   date   not null,
  etape  text   not null check (etape in ('vitrine', 'essai', 'site-lu', 'trouver', 'import')),
  source text   not null check (source in ('linkedin', 'google', 'autre', 'direct')),
  n      bigint not null default 0 check (n >= 0),
  primary key (jour, etape, source)
);

alter table public.visites enable row level security;
revoke all on public.visites from anon, authenticated;

-- Incrémente le compteur du jour (heure de Paris). Une seule instruction :
-- deux visites simultanées ne se perdent pas.
create or replace function public.compter_visite(e text, s text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.visites (jour, etape, source, n)
  values ((now() at time zone 'Europe/Paris')::date, e, s, 1)
  on conflict (jour, etape, source) do update set n = public.visites.n + 1;
$$;

-- Les lignes des `jours` derniers jours, pour l'entonnoir.
create or replace function public.visites_recentes(jours int)
returns table (jour text, etape text, source text, n bigint)
language sql
stable
security definer
set search_path = public
as $$
  select to_char(v.jour, 'YYYY-MM-DD'), v.etape, v.source, v.n
  from public.visites v
  where v.jour > (now() at time zone 'Europe/Paris')::date - greatest(1, least(jours, 366))
  order by v.jour;
$$;

revoke all on function public.compter_visite(text, text) from public, anon, authenticated;
revoke all on function public.visites_recentes(int) from public, anon, authenticated;
grant execute on function public.compter_visite(text, text) to service_role;
grant execute on function public.visites_recentes(int) to service_role;
