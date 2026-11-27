-- iescala: ministérios isolados, convites, disponibilidade privada e escalas.
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.ministries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 200),
  description text not null default '' check (char_length(description) <= 1000),
  self_availability boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 200)
);
create unique index roles_name_unique on public.roles(ministry_id, lower(name));

create table public.members (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries(id) on delete cascade,
  user_id uuid references auth.users(id),
  name text not null check (char_length(trim(name)) between 2 and 200),
  email text not null check (email = lower(trim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  permission text not null default 'member' check (permission in ('admin', 'member')),
  role_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (ministry_id, email),
  unique (ministry_id, user_id)
);
create index members_user_idx on public.members(user_id);

create table public.songs (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 200),
  artist text not null default '' check (char_length(artist) <= 200),
  musical_key text not null default '' check (char_length(musical_key) <= 10),
  url text not null default '' check (url = '' or url ~ '^https?://')
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  notes text not null default '' check (char_length(notes) <= 5000),
  song_ids uuid[] not null default '{}',
  series_id uuid,
  check (ends_at > starts_at)
);
create index events_ministry_date_idx on public.events(ministry_id, starts_at);
create index events_series_idx on public.events(series_id) where series_id is not null;

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  member_id uuid not null references public.members(id),
  user_id uuid references auth.users(id),
  role_id uuid not null references public.roles(id),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'declined')),
  -- Derived server-side. Clients cannot choose identities or reservation times.
  person_key text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  slot tstzrange generated always as (tstzrange(starts_at, ends_at, '[)')) stored,
  check (ends_at > starts_at),
  unique(event_id, member_id)
);
-- Includes invitations without an account and pending/declined confirmations.
-- A declined response keeps its reservation until an administrator removes it.
set search_path = public, extensions;
alter table public.assignments add constraint no_double_booking
  exclude using gist (person_key with =, slot with &&);
reset search_path;
create index assignments_member_idx on public.assignments(member_id);
create index assignments_user_idx on public.assignments(user_id);

create table public.availability (
  id uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references public.ministries(id) on delete cascade,
  member_id uuid not null references public.members(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null default '' check (char_length(reason) <= 1000),
  check (ends_at > starts_at)
);
create index availability_member_idx on public.availability(member_id, starts_at, ends_at);

-- Global permissions are stored outside the API schema and cannot be supplied
-- through user-editable auth metadata. Bootstrap the first super user via SQL.
create table private.super_users (
  user_id uuid primary key references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
revoke all on private.super_users from public, anon, authenticated;

create function private.is_super_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.super_users s join auth.users u on u.id = s.user_id
    where s.user_id = (select auth.uid()) and u.email_confirmed_at is not null
  );
$$;

create function private.is_member(p_ministry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_super_user() or exists (
    select 1 from public.members where ministry_id = p_ministry and user_id = (select auth.uid())
  );
$$;
create function private.is_admin(p_ministry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_super_user() or exists (
    select 1 from public.members where ministry_id = p_ministry
    and user_id = (select auth.uid()) and permission = 'admin'
  );
$$;
create function private.owns_member(p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.members where id = p_member and user_id = (select auth.uid()));
$$;
create function private.can_manage_availability(p_ministry uuid, p_member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m join public.ministries ministry on ministry.id = m.ministry_id
    where m.id = p_member and m.ministry_id = p_ministry
    and (private.is_admin(p_ministry) or (m.user_id = (select auth.uid()) and ministry.self_availability))
  );
$$;

-- Guards also run for writes performed by administrative API functions.
create function private.validate_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare canonical_user uuid;
begin
  if tg_op = 'UPDATE' and (new.id <> old.id or new.ministry_id <> old.ministry_id or new.email <> old.email) then
    raise exception 'A identidade e o ministério do membro não podem ser alterados.';
  end if;
  new.email := lower(trim(new.email));
  new.name := trim(new.name);
  select id into canonical_user from auth.users where lower(email) = new.email and email_confirmed_at is not null limit 1;
  new.user_id := canonical_user;
  if exists(select 1 from unnest(new.role_ids) as chosen(id)
    where not exists(select 1 from public.roles r where r.id = chosen.id and r.ministry_id = new.ministry_id)) then
    raise exception 'Uma função selecionada não pertence ao ministério.';
  end if;
  if tg_op = 'UPDATE' then
    -- Serialize administrative permission edits, preserving an administrator.
    perform 1 from public.ministries where id = new.ministry_id for update;
    if old.permission = 'admin' and new.permission <> 'admin'
      and not exists(select 1 from public.members where ministry_id = new.ministry_id and id <> new.id and permission = 'admin') then
      raise exception 'O ministério precisa manter pelo menos um administrador.';
    end if;
    if exists(select 1 from public.assignments a where a.member_id = new.id and not (a.role_id = any(new.role_ids))) then
      raise exception 'Remova as escalas desta função antes de retirar a função do membro.';
    end if;
  end if;
  return new;
end;
$$;
create trigger validate_member before insert or update on public.members for each row execute function private.validate_member();

create function private.link_assignments() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id then
    update public.assignments set user_id = new.user_id where member_id = new.id;
  end if;
  return new;
end;
$$;
create trigger link_assignments after update on public.members for each row execute function private.link_assignments();

create function private.validate_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.id <> old.id or new.ministry_id <> old.ministry_id or new.series_id is distinct from old.series_id) then
    raise exception 'A identidade, o ministério e a série do evento não podem ser alterados.';
  end if;
  if exists(select 1 from unnest(new.song_ids) as chosen(id)
    where not exists(select 1 from public.songs s where s.id = chosen.id and s.ministry_id = new.ministry_id)) then
    raise exception 'Uma música selecionada não pertence ao ministério.';
  end if;
  if cardinality(new.song_ids) <> (select count(distinct id) from unnest(new.song_ids) as chosen(id)) then
    raise exception 'O repertório não pode conter músicas repetidas.';
  end if;
  return new;
end;
$$;
create trigger validate_event before insert or update on public.events for each row execute function private.validate_event();

create function private.validate_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target public.events; person public.members;
begin
  if tg_op = 'UPDATE' and (new.id <> old.id or new.event_id <> old.event_id or new.member_id <> old.member_id or new.ministry_id <> old.ministry_id) then
    raise exception 'A identidade da escala não pode ser alterada.';
  end if;
  -- Lock the event to serialize assignments with concurrent event-time edits.
  select * into target from public.events where id = new.event_id for share;
  select * into person from public.members where id = new.member_id for share;
  if target.id is null or person.id is null or target.ministry_id <> new.ministry_id or person.ministry_id <> new.ministry_id then
    raise exception 'Membro ou evento inválido para o ministério.';
  end if;
  if not (new.role_id = any(person.role_ids)) or not exists(select 1 from public.roles where id = new.role_id and ministry_id = new.ministry_id) then
    raise exception 'Este membro não exerce a função selecionada.';
  end if;
  new.user_id := person.user_id;
  new.person_key := person.email;
  new.starts_at := target.starts_at;
  new.ends_at := target.ends_at;
  -- Reservation survives attendance responses. Skip fresh availability checks for
  -- a response or account-link operation when schedule and function are unchanged.
  if tg_op = 'UPDATE' and old.starts_at = new.starts_at and old.ends_at = new.ends_at and old.role_id = new.role_id then
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(person.email, 0));
  if exists(select 1 from public.availability a where a.member_id = person.id and a.ministry_id = target.ministry_id
    and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(new.starts_at, new.ends_at, '[)')) then
    raise exception 'O membro está indisponível neste período.';
  end if;
  if exists(select 1 from public.assignments a where a.person_key = person.email and a.id <> new.id
    and a.slot && tstzrange(new.starts_at, new.ends_at, '[)')) then
    -- Do not return the conflicting ministry, event, or its schedule.
    raise exception 'O membro já possui um compromisso neste horário.';
  end if;
  return new;
end;
$$;
create trigger validate_assignment before insert or update on public.assignments for each row execute function private.validate_assignment();

create function private.reschedule_assignments() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at then
    -- Every assigned user is revalidated. Any conflict rolls back the entire edit.
    update public.assignments set starts_at = new.starts_at, ends_at = new.ends_at, status = 'pending' where event_id = new.id;
  end if;
  return new;
exception when exclusion_violation then
  raise exception 'O membro já possui um compromisso neste horário.';
end;
$$;
create trigger reschedule_assignments after update on public.events for each row execute function private.reschedule_assignments();

create function private.validate_availability() returns trigger
language plpgsql security definer set search_path = '' as $$
declare person public.members;
begin
  select * into person from public.members where id = new.member_id;
  if person.id is null or person.ministry_id <> new.ministry_id then
    raise exception 'Membro inválido para este ministério.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(person.email, 0));
  if exists(select 1 from public.assignments a where a.member_id = person.id
    and a.slot && tstzrange(new.starts_at, new.ends_at, '[)')) then
    raise exception 'Existe uma escala neste período. Peça a remoção da escala antes de registrar a indisponibilidade.';
  end if;
  return new;
end;
$$;
create trigger validate_availability before insert on public.availability for each row execute function private.validate_availability();

create function private.remove_song_references() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.events set song_ids = array_remove(song_ids, old.id) where ministry_id = old.ministry_id and old.id = any(song_ids);
  return old;
end;
$$;
create trigger remove_song_references before delete on public.songs for each row execute function private.remove_song_references();

alter table public.ministries enable row level security;
alter table public.members enable row level security;
alter table public.roles enable row level security;
alter table public.songs enable row level security;
alter table public.events enable row level security;
alter table public.assignments enable row level security;
alter table public.availability enable row level security;

create policy ministry_read on public.ministries for select to authenticated using (private.is_member(id));
create policy ministry_update on public.ministries for update to authenticated using (private.is_admin(id)) with check (private.is_admin(id));
create policy members_read on public.members for select to authenticated using (private.is_member(ministry_id));
create policy members_update on public.members for update to authenticated using (private.is_admin(ministry_id)) with check (private.is_admin(ministry_id));
create policy roles_read on public.roles for select to authenticated using (private.is_member(ministry_id));
create policy roles_insert on public.roles for insert to authenticated with check (private.is_admin(ministry_id));
create policy songs_read on public.songs for select to authenticated using (private.is_member(ministry_id));
create policy songs_insert on public.songs for insert to authenticated with check (private.is_admin(ministry_id));
create policy songs_update on public.songs for update to authenticated using (private.is_admin(ministry_id)) with check (private.is_admin(ministry_id));
create policy events_read on public.events for select to authenticated using (private.is_member(ministry_id));
create policy events_update on public.events for update to authenticated using (private.is_admin(ministry_id)) with check (private.is_admin(ministry_id));
create policy assignments_read on public.assignments for select to authenticated using (private.is_member(ministry_id));
create policy assignments_insert on public.assignments for insert to authenticated with check (private.is_admin(ministry_id));
create policy assignments_delete on public.assignments for delete to authenticated using (private.is_admin(ministry_id));
create policy availability_read on public.availability for select to authenticated using (private.is_admin(ministry_id) or private.owns_member(member_id));
create policy availability_delete on public.availability for delete to authenticated using (private.can_manage_availability(ministry_id, member_id));

-- Explicit privileges: tenant/identity columns cannot be moved with direct APIs.
revoke all on public.ministries, public.members, public.roles, public.songs, public.events, public.assignments, public.availability from anon, authenticated;
grant select on public.ministries, public.members, public.roles, public.songs, public.events, public.assignments, public.availability to authenticated;
grant update(name, description, self_availability) on public.ministries to authenticated;
grant update(name, permission, role_ids) on public.members to authenticated;
grant insert on public.roles to authenticated;
grant insert on public.songs to authenticated;
grant update(title, artist, musical_key, url) on public.songs to authenticated;
grant update(title, starts_at, ends_at, notes, song_ids) on public.events to authenticated;
grant delete on public.assignments, public.availability to authenticated;

create function private.protect_last_super_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'A identidade do Super Usuário não pode ser alterada.';
  end if;
  if not exists(select 1 from private.super_users where user_id <> old.user_id) then
    raise exception 'O sistema precisa manter pelo menos um Super Usuário.';
  end if;
  return old;
end;
$$;
create trigger protect_last_super_user before delete or update on private.super_users
for each row execute function private.protect_last_super_user();

create function public.get_global_access() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
  if not private.is_super_user() then
    return jsonb_build_object('is_super_user', false, 'super_users', '[]'::jsonb);
  end if;
  return jsonb_build_object('is_super_user', true, 'super_users', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', u.id, 'email', u.email,
      'name', coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(u.email, '@', 1))
    ) order by lower(u.email)), '[]'::jsonb)
    from private.super_users s join auth.users u on u.id = s.user_id
  ));
end;
$$;

create function public.grant_super_user(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  -- Serialize grants/revocations and check authorization after acquiring the lock.
  lock table private.super_users in exclusive mode;
  if not private.is_super_user() then raise exception 'Somente Super Usuários podem conceder esta permissão.'; end if;
  select id into target from auth.users where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null;
  if target is null then raise exception 'A conta precisa existir e ter o e-mail confirmado. Peça à pessoa que acesse o aplicativo primeiro.'; end if;
  insert into private.super_users(user_id) values(target);
end;
$$;

create function public.revoke_super_user(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  lock table private.super_users in exclusive mode;
  if not private.is_super_user() then raise exception 'Somente Super Usuários podem remover esta permissão.'; end if;
  delete from private.super_users where user_id = p_user;
  if not found then raise exception 'Super Usuário não encontrado.'; end if;
end;
$$;

create function public.create_ministry_with_admin(
  p_id uuid, p_name text, p_description text, p_admin_name text, p_admin_email text
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_super_user() then raise exception 'Somente Super Usuários podem criar ministérios.'; end if;
  insert into public.ministries(id, name, description) values(p_id, trim(p_name), p_description);
  insert into public.members(ministry_id, name, email, permission)
    values(p_id, trim(p_admin_name), lower(trim(p_admin_email)), 'admin');
  return p_id;
end;
$$;

create function public.create_ministry(p_id uuid, p_name text, p_description text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare person auth.users;
begin
  if not private.is_super_user() then raise exception 'Somente Super Usuários podem criar ministérios.'; end if;
  select * into person from auth.users where id = auth.uid();
  return public.create_ministry_with_admin(p_id, p_name, p_description,
    coalesce(nullif(person.raw_user_meta_data->>'full_name', ''), 'Administrador'), person.email);
end;
$$;

create function public.delete_ministry(p_id uuid, p_confirmation text) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.ministries;
begin
  if not private.is_super_user() then raise exception 'Somente Super Usuários podem excluir ministérios.'; end if;
  select * into target from public.ministries where id = p_id for update;
  if target.id is null then raise exception 'Ministério não encontrado.'; end if;
  if p_confirmation is distinct from target.name then raise exception 'Digite o nome exato do ministério para confirmar.'; end if;
  -- Explicit order avoids cross-reference failures during cascading deletes.
  delete from public.assignments where ministry_id = p_id;
  delete from public.availability where ministry_id = p_id;
  delete from public.events where ministry_id = p_id;
  delete from public.songs where ministry_id = p_id;
  delete from public.members where ministry_id = p_id;
  delete from public.roles where ministry_id = p_id;
  delete from public.ministries where id = p_id;
  -- auth.users and global privileges are deliberately preserved.
end;
$$;

create function public.claim_invitations() returns void
language plpgsql security definer set search_path = '' as $$
declare verified_email text;
begin
  select lower(email) into verified_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if verified_email is null then raise exception 'Entre com um e-mail verificado.'; end if;
  update public.members set user_id = auth.uid() where email = verified_email and user_id is distinct from auth.uid();
end;
$$;

-- Called with the administrator's JWT, including from the invitation Edge Function.
create function public.add_ministry_invite(p_id uuid, p_ministry uuid, p_name text, p_email text, p_permission text, p_roles uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(p_ministry) then raise exception 'Somente administradores podem convidar membros.'; end if;
  insert into public.members(id, ministry_id, name, email, permission, role_ids)
    values(p_id, p_ministry, trim(p_name), lower(trim(p_email)), p_permission, coalesce(p_roles, '{}'));
end;
$$;

create function public.create_events(p_events jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare item jsonb; ministry uuid;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) not between 1 and 52 then
    raise exception 'Crie entre 1 e 52 eventos por vez.';
  end if;
  for item in select * from jsonb_array_elements(p_events) loop
    ministry := (item->>'ministry_id')::uuid;
    if not private.is_admin(ministry) then raise exception 'Somente administradores podem criar eventos.'; end if;
    insert into public.events(id, ministry_id, title, starts_at, ends_at, notes, song_ids, series_id)
      values((item->>'id')::uuid, ministry, item->>'title', (item->>'starts_at')::timestamptz, (item->>'ends_at')::timestamptz,
        coalesce(item->>'notes', ''), array(select jsonb_array_elements_text(item->'song_ids')::uuid), (item->>'series_id')::uuid);
  end loop;
end;
$$;

create function public.delete_event(p_id uuid, p_series boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.events;
begin
  select * into target from public.events where id = p_id;
  if target.id is null or not private.is_admin(target.ministry_id) then raise exception 'Evento não encontrado ou sem permissão.'; end if;
  delete from public.events where ministry_id = target.ministry_id and (id = p_id or (p_series and target.series_id is not null and series_id = target.series_id));
end;
$$;

create function public.delete_song(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare ministry uuid;
begin
  select ministry_id into ministry from public.songs where id = p_id;
  if ministry is null or not private.is_admin(ministry) then raise exception 'Música não encontrada ou sem permissão.'; end if;
  delete from public.songs where id = p_id;
end;
$$;

create function public.respond_to_assignment(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('pending', 'confirmed', 'declined') then raise exception 'Resposta inválida.'; end if;
  update public.assignments set status = p_status where id = p_id
    and (user_id = auth.uid() or private.is_super_user());
  if not found then raise exception 'Somente o membro escalado ou um Super Usuário pode responder.'; end if;
end;
$$;

create function public.assign_member(p_id uuid, p_event uuid, p_member uuid, p_role uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare ministry uuid;
begin
  select ministry_id into ministry from public.events where id = p_event;
  if ministry is null or not private.is_admin(ministry) then raise exception 'Evento não encontrado ou sem permissão.'; end if;
  insert into public.assignments(id, ministry_id, event_id, member_id, role_id, status)
    values(p_id, ministry, p_event, p_member, p_role, 'pending');
exception when exclusion_violation then
  raise exception 'O membro já possui um compromisso neste horário.';
end;
$$;

create function public.create_availability(p_entries jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare item jsonb; ministry uuid; member uuid;
begin
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) not between 1 and 100 then raise exception 'Selecione entre 1 e 100 ministérios.'; end if;
  for item in select * from jsonb_array_elements(p_entries) loop
    ministry := (item->>'ministry_id')::uuid;
    member := (item->>'member_id')::uuid;
    if not private.can_manage_availability(ministry, member) then raise exception 'Sem permissão para registrar neste ministério.'; end if;
    insert into public.availability(id, ministry_id, member_id, starts_at, ends_at, reason)
      values((item->>'id')::uuid, ministry, member, (item->>'starts_at')::timestamptz, (item->>'ends_at')::timestamptz, coalesce(item->>'reason', ''));
  end loop;
end;
$$;

create function public.update_own_member_name(p_member uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária.' using errcode = '42501';
  end if;
  update public.members set name = trim(p_name)
    where id = p_member and user_id = auth.uid();
  if not found then
    raise exception 'Você só pode alterar o próprio nome.' using errcode = '42501';
  end if;
end;
$$;

-- SECURITY DEFINER functions are not executable by anonymous callers.
revoke all on function public.update_own_member_name(uuid, text) from public, anon;
grant execute on function public.update_own_member_name(uuid, text) to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member(uuid), private.is_admin(uuid), private.owns_member(uuid), private.can_manage_availability(uuid, uuid) to authenticated;
grant execute on function private.is_super_user() to authenticated;
revoke all on function public.get_global_access(), public.grant_super_user(text), public.revoke_super_user(uuid), public.create_ministry_with_admin(uuid, text, text, text, text), public.delete_ministry(uuid, text) from public, anon;
grant execute on function public.get_global_access(), public.grant_super_user(text), public.revoke_super_user(uuid), public.create_ministry_with_admin(uuid, text, text, text, text), public.delete_ministry(uuid, text) to authenticated;
revoke all on function public.create_ministry(uuid, text, text), public.claim_invitations(), public.add_ministry_invite(uuid, uuid, text, text, text, uuid[]), public.create_events(jsonb), public.delete_event(uuid, boolean), public.delete_song(uuid), public.respond_to_assignment(uuid, text), public.assign_member(uuid, uuid, uuid, uuid), public.create_availability(jsonb) from public, anon;
grant execute on function public.create_ministry(uuid, text, text), public.claim_invitations(), public.add_ministry_invite(uuid, uuid, text, text, text, uuid[]), public.create_events(jsonb), public.delete_event(uuid, boolean), public.delete_song(uuid), public.respond_to_assignment(uuid, text), public.assign_member(uuid, uuid, uuid, uuid), public.create_availability(jsonb) to authenticated;
