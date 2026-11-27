create function public.rename_super_user(p_user uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare normalized_name text := trim(p_name);
begin
  lock table private.super_users in exclusive mode;
  if not private.is_super_user() then
    raise exception 'Somente Super Usuários podem realizar esta ação.';
  end if;
  if not exists(select 1 from private.super_users where user_id = p_user) then
    raise exception 'Super Usuário não encontrado.';
  end if;
  if normalized_name is null or char_length(normalized_name) < 2 or char_length(normalized_name) > 200 then
    raise exception 'Use nomes com pelo menos 2 e no máximo 200 caracteres.';
  end if;
  update auth.users
    set raw_user_meta_data = jsonb_set(coalesce(raw_user_meta_data, '{}'::jsonb), '{full_name}', to_jsonb(normalized_name))
    where id = p_user;
end;
$$;

revoke all on function public.rename_super_user(uuid, text) from public, anon;
grant execute on function public.rename_super_user(uuid, text) to authenticated;
