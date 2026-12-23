-- Painel de alocação 2A Engenharia: configuração do banco no Supabase.
-- Cole tudo no SQL Editor do Supabase e clique em Run. Pode rodar de novo sem perder dados.

-- 1. Quem pode usar o painel e com que papel
create table if not exists public.perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('editor', 'tv')),
  criado_em timestamptz not null default now()
);

-- 2. Os dados do painel: painel/base (equipe e frentes) e semanas/AAAA-MM-DD (alocações)
create table if not exists public.documentos (
  caminho text primary key check (caminho ~ '^(painel/base|semanas/\d{4}-\d{2}-\d{2})$'),
  dados jsonb not null,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users(id) on delete set null
);

-- 3. Funções de apoio às regras
create or replace function public.papel_atual() returns text
language sql stable security definer set search_path = public as $$
  select papel from public.perfis where user_id = auth.uid()
$$;
revoke all on function public.papel_atual() from public;
grant execute on function public.papel_atual() to authenticated;

-- 4. Regras de acesso (Row Level Security): sem login, nada; TV só lê; editor lê e grava
alter table public.perfis enable row level security;
alter table public.documentos enable row level security;

drop policy if exists "ver o proprio perfil" on public.perfis;
create policy "ver o proprio perfil" on public.perfis
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "ler documentos" on public.documentos;
create policy "ler documentos" on public.documentos
  for select to authenticated using (public.papel_atual() in ('editor', 'tv'));

drop policy if exists "incluir documentos" on public.documentos;
create policy "incluir documentos" on public.documentos
  for insert to authenticated with check (public.papel_atual() = 'editor');

drop policy if exists "alterar documentos" on public.documentos;
create policy "alterar documentos" on public.documentos
  for update to authenticated using (public.papel_atual() = 'editor') with check (public.papel_atual() = 'editor');

drop policy if exists "apagar documentos" on public.documentos;
create policy "apagar documentos" on public.documentos
  for delete to authenticated using (public.papel_atual() = 'editor');

revoke all on public.documentos from anon;
revoke all on public.perfis from anon;

-- 5. Atualização em tempo real para a TV
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'documentos') then
    alter publication supabase_realtime add table public.documentos;
  end if;
end $$;

-- 6. Depois de criar os dois usuários em Authentication > Users, troque os e-mails e rode só isto:
-- insert into public.perfis (user_id, papel)
--   select id, 'editor' from auth.users where email = 'seu-email@exemplo.com'
--   on conflict (user_id) do update set papel = excluded.papel;
-- insert into public.perfis (user_id, papel)
--   select id, 'tv' from auth.users where email = 'tv-smpo@exemplo.com'
--   on conflict (user_id) do update set papel = excluded.papel;

-- 7. Papéis automáticos por e-mail (aplicado no projeto painel-2a)
create table if not exists public.papeis_por_email (
  email text primary key,
  papel text not null check (papel in ('editor', 'tv'))
);
alter table public.papeis_por_email enable row level security;
revoke all on public.papeis_por_email from anon, authenticated;
insert into public.papeis_por_email (email, papel) values
  ('kleverson.net@gmail.com', 'editor'),
  ('kleverson.net+tv@gmail.com', 'tv')
on conflict (email) do update set papel = excluded.papel;
create or replace function public.atribuir_papel() returns trigger
language plpgsql security definer set search_path = public as $$
declare p text;
begin
  select papel into p from public.papeis_por_email where lower(email) = lower(new.email);
  if p is not null then
    insert into public.perfis (user_id, papel) values (new.id, p)
    on conflict (user_id) do update set papel = excluded.papel;
  end if;
  return new;
end $$;
revoke all on function public.atribuir_papel() from public, anon, authenticated;
drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.atribuir_papel();

-- 8. Painel sem login (versão atual): o site acessa como anon e lê/grava os documentos.
grant select, insert, update, delete on public.documentos to anon;
create policy "painel ler sem login" on public.documentos for select to anon using (true);
create policy "painel incluir sem login" on public.documentos for insert to anon
  with check (caminho ~ '^(painel/base|semanas/\d{4}-\d{2}-\d{2})$' and pg_column_size(dados) < 262144);
create policy "painel alterar sem login" on public.documentos for update to anon using (true)
  with check (caminho ~ '^(painel/base|semanas/\d{4}-\d{2}-\d{2})$' and pg_column_size(dados) < 262144);
create policy "painel apagar sem login" on public.documentos for delete to anon using (caminho like 'semanas/%');

-- Fotos das atividades (aba Fotos e modo TV): pasta pública "fotos-obra" no Storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-obra', 'fotos-obra', true, 5242880, array['image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy "fotos_obra_ler" on storage.objects for select to anon, authenticated using (bucket_id = 'fotos-obra');
create policy "fotos_obra_enviar" on storage.objects for insert to anon, authenticated with check (bucket_id = 'fotos-obra');
create policy "fotos_obra_apagar" on storage.objects for delete to anon, authenticated using (bucket_id = 'fotos-obra');

-- Registros das fotos (dia, frente, legenda) numa tabela própria.
create table if not exists public.fotos (
  caminho text primary key check (caminho ~ '^fotos/\d{4}-\d{2}-\d{2}/[a-z0-9]{6,24}$'),
  dados jsonb not null check (pg_column_size(dados) < 8192),
  atualizado_em timestamptz not null default now()
);
alter table public.fotos enable row level security;
grant select, insert, update, delete on public.fotos to anon;
create policy "fotos ler" on public.fotos for select to anon using (true);
create policy "fotos incluir" on public.fotos for insert to anon with check (true);
create policy "fotos alterar" on public.fotos for update to anon using (true) with check (true);
create policy "fotos apagar" on public.fotos for delete to anon using (true);
alter publication supabase_realtime add table public.fotos;
