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

create or replace function private.is_member(p_ministry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_super_user() or exists (
    select 1 from public.members where ministry_id = p_ministry and user_id = (select auth.uid())
  );
$$;

create or replace function private.is_admin(p_ministry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_super_user() or exists (
    select 1 from public.members where ministry_id = p_ministry
    and user_id = (select auth.uid()) and permission = 'admin'
  );
$$;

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

-- Keep the previous API signature protected as well; it is not a bypass.
create or replace function public.create_ministry(p_id uuid, p_name text, p_description text default '') returns uuid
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

create or replace function public.respond_to_assignment(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('pending', 'confirmed', 'declined') then raise exception 'Resposta inválida.'; end if;
  update public.assignments set status = p_status where id = p_id
    and (user_id = auth.uid() or private.is_super_user());
  if not found then raise exception 'Somente o membro escalado ou um Super Usuário pode responder.'; end if;
end;
$$;

revoke all on function private.is_super_user(), private.protect_last_super_user() from public, anon, authenticated;
grant execute on function private.is_super_user() to authenticated;
revoke all on function public.get_global_access(), public.grant_super_user(text), public.revoke_super_user(uuid), public.create_ministry_with_admin(uuid, text, text, text, text), public.delete_ministry(uuid, text) from public, anon;
grant execute on function public.get_global_access(), public.grant_super_user(text), public.revoke_super_user(uuid), public.create_ministry_with_admin(uuid, text, text, text, text), public.delete_ministry(uuid, text) to authenticated;
