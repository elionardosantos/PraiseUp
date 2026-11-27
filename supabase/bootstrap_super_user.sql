-- Execute manually in the Supabase SQL Editor AFTER the initial migration.
-- Replace the email below with the verified account that will own the system.
-- This file is intentionally outside migrations and cannot be called by the app.
do $$
declare
  bootstrap_email text := 'SEU_EMAIL_AQUI';
  target uuid;
begin
  lock table private.super_users in exclusive mode;
  if exists(select 1 from private.super_users) then
    raise exception 'Já existe um Super Usuário. Use a Gestão global do aplicativo para adicionar outros.';
  end if;
  select id into target from auth.users
    where lower(email) = lower(trim(bootstrap_email)) and email_confirmed_at is not null;
  if target is null then
    raise exception 'Conta não encontrada ou e-mail não confirmado. Entre no aplicativo primeiro e confira o e-mail informado neste script.';
  end if;
  insert into private.super_users(user_id) values(target);
end;
$$;
