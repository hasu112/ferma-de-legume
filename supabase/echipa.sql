-- Ferma de legume — mai mulți oameni pe aceeași fermă (admin + lucrători).
-- Lipește tot fișierul în Supabase → SQL Editor → New query → Run. Se poate rula de mai multe ori.
-- Datele existente ale fiecărui cont devin ferma lui, iar el devine admin.

-- 1. Ferme, membri, invitații
create table if not exists public.ferme (
  id    uuid primary key default gen_random_uuid(),
  nume  text not null default 'Ferma de legume',
  creat timestamptz not null default now()
);
create table if not exists public.membri (
  ferma_id uuid not null references public.ferme on delete cascade,
  user_id  uuid not null references auth.users on delete cascade,
  email    text,
  rol      text not null default 'lucrator' check (rol in ('admin', 'lucrator')),
  creat    timestamptz not null default now(),
  primary key (ferma_id, user_id)
);
create table if not exists public.invitatii (
  ferma_id uuid not null references public.ferme on delete cascade,
  email    text not null,
  rol      text not null default 'lucrator' check (rol in ('admin', 'lucrator')),
  creat    timestamptz not null default now(),
  primary key (ferma_id, email)
);
alter table public.ferme enable row level security;
alter table public.membri enable row level security;
alter table public.invitatii enable row level security;

-- Funcții ajutătoare (security definer, ca regulile să nu se citească pe ele însele)
create or replace function public.fermele_mele() returns setof uuid language sql stable security definer set search_path = public as $$
  select ferma_id from public.membri where user_id = auth.uid()
$$;
create or replace function public.e_admin(f uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membri where ferma_id = f and user_id = auth.uid() and rol = 'admin')
$$;
create or replace function public.colegii() returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct m2.user_id from public.membri m1 join public.membri m2 on m2.ferma_id = m1.ferma_id where m1.user_id = auth.uid()
$$;

drop policy if exists "fermele mele" on public.ferme;
create policy "fermele mele" on public.ferme for select to authenticated using (id in (select public.fermele_mele()));
drop policy if exists "colegii mei" on public.membri;
create policy "colegii mei" on public.membri for select to authenticated using (ferma_id in (select public.fermele_mele()));
drop policy if exists "invitatii admin" on public.invitatii;
create policy "invitatii admin" on public.invitatii for select to authenticated using (public.e_admin(ferma_id));
grant select on public.ferme, public.membri, public.invitatii to authenticated;

-- 2. Datele aplicației trec de la „contul meu” la „ferma mea”
alter table public.inregistrari add column if not exists ferma_id uuid references public.ferme on delete cascade;
do $$
declare u uuid; f uuid;
begin
  for u in select distinct user_id from public.inregistrari where ferma_id is null and user_id is not null loop
    select m.ferma_id into f from public.membri m where m.user_id = u and m.rol = 'admin' order by m.creat limit 1;
    if f is null then
      insert into public.ferme default values returning id into f;
      insert into public.membri (ferma_id, user_id, email, rol) values (f, u, (select email from auth.users where id = u), 'admin');
    end if;
    update public.inregistrari set ferma_id = f where user_id = u and ferma_id is null;
  end loop;
end $$;
delete from public.inregistrari where ferma_id is null;
alter table public.inregistrari alter column ferma_id set not null;
-- user_id = cine a făcut ultima schimbare; dacă un cont e șters, datele fermei rămân
alter table public.inregistrari drop constraint if exists inregistrari_user_id_fkey;
alter table public.inregistrari add constraint inregistrari_user_id_fkey foreign key (user_id) references auth.users on delete set null;
alter table public.inregistrari drop constraint if exists inregistrari_pkey;
alter table public.inregistrari add constraint inregistrari_pkey primary key (ferma_id, colectie, id);
alter table public.inregistrari alter column user_id drop not null;
create index if not exists inregistrari_ferma_sync on public.inregistrari (ferma_id, actualizat);

drop policy if exists "doar datele mele" on public.inregistrari;
drop policy if exists "citesc ferma" on public.inregistrari;
drop policy if exists "adaug in ferma" on public.inregistrari;
drop policy if exists "modific in ferma" on public.inregistrari;
drop policy if exists "sterge adminul" on public.inregistrari;
create policy "citesc ferma" on public.inregistrari for select to authenticated
  using (ferma_id in (select public.fermele_mele()));
-- anii agricoli (deschidere / închidere) îi schimbă doar adminul
create policy "adaug in ferma" on public.inregistrari for insert to authenticated
  with check (ferma_id in (select public.fermele_mele()) and (colectie <> 'ani' or public.e_admin(ferma_id)));
create policy "modific in ferma" on public.inregistrari for update to authenticated
  using (ferma_id in (select public.fermele_mele()) and (colectie <> 'ani' or public.e_admin(ferma_id)))
  with check (ferma_id in (select public.fermele_mele()) and (colectie <> 'ani' or public.e_admin(ferma_id)));
create policy "sterge adminul" on public.inregistrari for delete to authenticated using (public.e_admin(ferma_id));

-- 3. Citirile senzorilor și pozele se văd de toată ferma
drop policy if exists "citesc citirile mele" on public.citiri;
create policy "citesc citirile mele" on public.citiri for select to authenticated using (user_id in (select public.colegii()));
drop policy if exists "pozele fermei" on storage.objects;
create policy "pozele fermei" on storage.objects for select to authenticated
  using (bucket_id = 'poze' and (storage.foldername(name))[1] in (select c::text from public.colegii() c));

-- Raportul de tranzacții (Table Editor / SQL) pe fermă
drop view if exists public.v_tranzactii;
create view public.v_tranzactii with (security_invoker = true) as
select ferma_id, id,
       nullif(data->>'data', '')::date            as data,
       coalesce(data->>'anAgricol', left(data->>'data', 4)) as an_agricol,
       data->>'tip'                                as tip,
       data->>'categorie'                          as categorie,
       nullif(data->>'suma', '')::numeric          as suma,
       (select p.data->>'nume' from public.inregistrari p
         where p.ferma_id = t.ferma_id and p.colectie = 'parcele' and p.id = t.data->>'parcelaId') as parcela,
       data->>'produs'                             as produs,
       nullif(data->>'cantitateKg', '')::numeric   as cantitate_kg,
       data->>'descriere'                          as descriere
from public.inregistrari t
where colectie = 'tranzactii' and not sters;
grant select on public.v_tranzactii to authenticated;

-- 4. Funcții folosite de aplicație
-- La intrare: acceptă invitațiile pentru emailul meu și întoarce fermele mele (admin întâi).
create or replace function public.ferma_mea() returns table (ferma_id uuid, rol text, nume text)
language plpgsql security definer set search_path = public as $$
declare e text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then return; end if;
  insert into public.membri (ferma_id, user_id, email, rol)
    select i.ferma_id, auth.uid(), e, i.rol from public.invitatii i where lower(i.email) = e
    on conflict on constraint membri_pkey do nothing;
  delete from public.invitatii i where lower(i.email) = e;
  return query select m.ferma_id, m.rol, f.nume from public.membri m join public.ferme f on f.id = m.ferma_id
    where m.user_id = auth.uid() order by (m.rol = 'admin') desc, m.creat;
end $$;

create or replace function public.creeaza_ferma(p_nume text default 'Ferma de legume') returns uuid
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception 'neautentificat'; end if;
  insert into public.ferme (nume) values (coalesce(nullif(p_nume, ''), 'Ferma de legume')) returning id into f;
  insert into public.membri (ferma_id, user_id, email, rol) values (f, auth.uid(), lower(auth.jwt() ->> 'email'), 'admin');
  return f;
end $$;

-- Adminul adaugă un om după email. Dacă are deja cont intră direct, altfel la prima intrare în aplicație.
create or replace function public.invita(p_ferma uuid, p_email text, p_rol text default 'lucrator') returns text
language plpgsql security definer set search_path = public as $$
declare u uuid; e text := lower(trim(p_email));
begin
  if not public.e_admin(p_ferma) then raise exception 'Doar adminul poate adăuga oameni.'; end if;
  if p_rol not in ('admin', 'lucrator') then raise exception 'rol necunoscut'; end if;
  select id into u from auth.users where lower(email) = e;
  if u is not null then
    insert into public.membri (ferma_id, user_id, email, rol) values (p_ferma, u, e, p_rol)
      on conflict on constraint membri_pkey do update set rol = excluded.rol;
    return 'adaugat';
  end if;
  insert into public.invitatii (ferma_id, email, rol) values (p_ferma, e, p_rol)
    on conflict on constraint invitatii_pkey do update set rol = excluded.rol;
  return 'invitat';
end $$;

create or replace function public.schimba_rol(p_ferma uuid, p_user uuid, p_rol text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin(p_ferma) then raise exception 'Doar adminul poate schimba rolurile.'; end if;
  if p_rol not in ('admin', 'lucrator') then raise exception 'rol necunoscut'; end if;
  if p_rol = 'lucrator' and (select count(*) from public.membri where ferma_id = p_ferma and rol = 'admin' and user_id <> p_user) = 0
    then raise exception 'Ferma trebuie să aibă cel puțin un admin.'; end if;
  update public.membri set rol = p_rol where ferma_id = p_ferma and user_id = p_user;
end $$;

create or replace function public.scoate_membru(p_ferma uuid, p_user uuid default null, p_email text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin(p_ferma) then raise exception 'Doar adminul poate scoate oameni.'; end if;
  if p_user is not null then
    if (select count(*) from public.membri where ferma_id = p_ferma and rol = 'admin' and user_id <> p_user) = 0
      then raise exception 'Ferma trebuie să aibă cel puțin un admin.'; end if;
    delete from public.membri where ferma_id = p_ferma and user_id = p_user;
  end if;
  if p_email is not null then delete from public.invitatii where ferma_id = p_ferma and lower(email) = lower(p_email); end if;
end $$;

revoke all on function public.ferma_mea(), public.creeaza_ferma(text), public.invita(uuid, text, text),
  public.schimba_rol(uuid, uuid, text), public.scoate_membru(uuid, uuid, text) from public, anon;
grant execute on function public.ferma_mea(), public.creeaza_ferma(text), public.invita(uuid, text, text),
  public.schimba_rol(uuid, uuid, text), public.scoate_membru(uuid, uuid, text),
  public.fermele_mele(), public.e_admin(uuid), public.colegii() to authenticated;

notify pgrst, 'reload schema';
