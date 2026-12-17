-- DOKUYUCU - Supabase PostgreSQL Veritabani Semasi ve RLS Guvenlik Politikalari
-- Bu scripti Supabase Dashboard > SQL Editor icinde tek seferde calistirin.

create table if not exists public.dokuyucu_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  store text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, store, id)
);

-- Hizli sorgulama ve artimli senkronizasyon icin indeksler
create index if not exists idx_dokuyucu_items_user_store
  on public.dokuyucu_items (user_id, store)
  where deleted = false;

create index if not exists idx_dokuyucu_items_updated
  on public.dokuyucu_items (user_id, updated_at desc);

-- Satir Duzeyinde Guvenlik (Row Level Security)
alter table public.dokuyucu_items enable row level security;

-- Kullanici yalnizca kendi verilerini gorebilir
drop policy if exists "Kullanici kendi verisini okur" on public.dokuyucu_items;
create policy "Kullanici kendi verisini okur"
  on public.dokuyucu_items
  for select
  using (auth.uid() = user_id);

-- Kullanici yalnizca kendi adina kayit ekleyebilir
drop policy if exists "Kullanici kendi verisini ekler" on public.dokuyucu_items;
create policy "Kullanici kendi verisini ekler"
  on public.dokuyucu_items
  for insert
  with check (auth.uid() = user_id);

-- Kullanici yalnizca kendi verisini guncelleyebilir
drop policy if exists "Kullanici kendi verisini gunceller" on public.dokuyucu_items;
create policy "Kullanici kendi verisini gunceller"
  on public.dokuyucu_items
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Kullanici yalnizca kendi verisini silebilir
drop policy if exists "Kullanici kendi verisini siler" on public.dokuyucu_items;
create policy "Kullanici kendi verisini siler"
  on public.dokuyucu_items
  for delete
  using (auth.uid() = user_id);
