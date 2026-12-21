-- Ferma de legume — structura bazei de date în Supabase
-- Lipește tot fișierul în Supabase → SQL Editor → New query → Run.
-- Se poate rula de mai multe ori fără să strice nimic.

-- 1. Toate datele aplicației (parcele, tranzacții, răsaduri...). Fiecare utilizator își vede doar datele lui.
create table if not exists public.inregistrari (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  colectie   text not null,                 -- parcele, tranzactii, rasaduri, ...
  id         text not null,                 -- id-ul generat de aplicație
  data       jsonb,                         -- înregistrarea completă
  sters      boolean not null default false,-- ștearsă (păstrată ca să se șteargă și pe celelalte dispozitive)
  modificat  timestamptz,                   -- ora modificării pe dispozitiv
  actualizat timestamptz not null default now(), -- ora de pe server, folosită la sincronizare
  primary key (user_id, colectie, id)
);
create index if not exists inregistrari_sync on public.inregistrari (user_id, actualizat);

create or replace function public.seteaza_actualizat() returns trigger language plpgsql as $$
begin new.actualizat := now(); return new; end $$;
drop trigger if exists inregistrari_actualizat on public.inregistrari;
create trigger inregistrari_actualizat before insert or update on public.inregistrari
  for each row execute function public.seteaza_actualizat();

alter table public.inregistrari enable row level security;
drop policy if exists "doar datele mele" on public.inregistrari;
create policy "doar datele mele" on public.inregistrari for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.inregistrari to authenticated;

-- 2. Senzorii din solar (ESP32). Fiecare senzor are un cod secret (token).
create table if not exists public.dispozitive (
  token   uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nume    text not null default 'Senzor',
  creat   timestamptz not null default now()
);
alter table public.dispozitive enable row level security;
drop policy if exists "doar senzorii mei" on public.dispozitive;
create policy "doar senzorii mei" on public.dispozitive for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.dispozitive to authenticated;

-- 3. Citirile trimise de senzori.
create table if not exists public.citiri (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users on delete cascade,
  dispozitiv uuid references public.dispozitive (token) on delete cascade,
  ts         timestamptz not null default now(),
  temp       real,
  umid       real,
  sol        real
);
create index if not exists citiri_user on public.citiri (user_id, id);
alter table public.citiri enable row level security;
drop policy if exists "citesc citirile mele" on public.citiri;
create policy "citesc citirile mele" on public.citiri for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "sterg citirile mele" on public.citiri;
create policy "sterg citirile mele" on public.citiri for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete on public.citiri to authenticated;

-- ESP32 apelează această funcție cu tokenul lui. Nu are nevoie de cont.
create or replace function public.adauga_citire(p_token uuid, p_t real default null, p_h real default null, p_s real default null)
returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  select user_id into u from public.dispozitive where token = p_token;
  if u is null then raise exception 'token necunoscut'; end if;
  if p_t is not null and (p_t < -40 or p_t > 85) then raise exception 'temperatura in afara limitelor'; end if;
  if p_h is not null and (p_h < 0 or p_h > 100) then raise exception 'umiditate in afara limitelor'; end if;
  insert into public.citiri (user_id, dispozitiv, temp, umid, sol) values (u, p_token, p_t, p_h, p_s);
end $$;
revoke all on function public.adauga_citire(uuid, real, real, real) from public;
grant execute on function public.adauga_citire(uuid, real, real, real) to anon, authenticated;

-- 4. Vederi pentru rapoarte (Supabase → Table Editor sau SQL), doar citire.
create or replace view public.v_tranzactii with (security_invoker = true) as
select user_id, id,
       nullif(data->>'data', '')::date            as data,
       data->>'tip'                                as tip,
       data->>'categorie'                          as categorie,
       nullif(data->>'suma', '')::numeric          as suma,
       (select p.data->>'nume' from public.inregistrari p
         where p.user_id = t.user_id and p.colectie = 'parcele' and p.id = t.data->>'parcelaId') as parcela,
       data->>'produs'                             as produs,
       nullif(data->>'cantitateKg', '')::numeric   as cantitate_kg,
       data->>'descriere'                          as descriere
from public.inregistrari t
where colectie = 'tranzactii' and not sters;
grant select on public.v_tranzactii to authenticated;

-- 5. Anunță API-ul că au apărut tabele noi (altfel poate apărea „Could not find the table … in the schema cache”).
notify pgrst, 'reload schema';

-- 5. Pozele de la răsaduri (Supabase Storage). Fiecare utilizator are folderul lui în bucket-ul „poze”.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('poze', 'poze', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;
drop policy if exists "pozele mele" on storage.objects;
create policy "pozele mele" on storage.objects for all to authenticated
  using (bucket_id = 'poze' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'poze' and (storage.foldername(name))[1] = (select auth.uid())::text);
