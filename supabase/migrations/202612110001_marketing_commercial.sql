-- Preparação para revisão. Não aplicada automaticamente ao Supabase remoto.
-- Requer public.is_admin() existente, vinculada à sessão autenticada.
begin;

create table public.marketing_sales (
  id uuid primary key default gen_random_uuid(),
  sale_date date not null,
  collection text not null check (collection in ('agua', 'ar', 'terra', 'fogo', 'fe', 'casa', 'sem_colecao')),
  sales_channel text not null check (length(btrim(sales_channel)) between 1 and 100),
  quantity integer not null check (quantity between 1 and 1000000),
  total_cents bigint not null check (total_cents between 0 and 9999999999),
  note text check (note is null or length(note) <= 1000),
  created_at timestamptz not null default now()
);

create table public.marketing_investments (
  id uuid primary key default gen_random_uuid(),
  investment_date date not null,
  platform text not null check (length(btrim(platform)) between 1 and 100),
  campaign text check (campaign is null or length(campaign) <= 200),
  amount_cents bigint not null check (amount_cents between 0 and 9999999999),
  note text check (note is null or length(note) <= 1000),
  created_at timestamptz not null default now()
);

create index marketing_sales_date_idx on public.marketing_sales (sale_date, id);
create index marketing_investments_date_idx on public.marketing_investments (investment_date, id);

alter table public.marketing_sales enable row level security;
alter table public.marketing_investments enable row level security;
revoke all on public.marketing_sales, public.marketing_investments from public, anon, authenticated;
grant select, insert, update, delete on public.marketing_sales, public.marketing_investments to authenticated;

create policy marketing_sales_admin on public.marketing_sales for all to authenticated
  using ((select public.is_admin()) = true)
  with check ((select public.is_admin()) = true);
create policy marketing_investments_admin on public.marketing_investments for all to authenticated
  using ((select public.is_admin()) = true)
  with check ((select public.is_admin()) = true);

commit;
