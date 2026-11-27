alter table public.events add column role_ids uuid[] not null default '{}';
grant update(role_ids) on public.events to authenticated;

create function private.validate_event_roles() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from unnest(new.role_ids) as chosen(id)
    where not exists(select 1 from public.roles r where r.id = chosen.id and r.ministry_id = new.ministry_id)) then
    raise exception 'Uma função selecionada não pertence ao ministério.';
  end if;
  if cardinality(new.role_ids) <> (select count(distinct id) from unnest(new.role_ids) as chosen(id)) then
    raise exception 'O evento não pode conter funções repetidas.';
  end if;
  return new;
end;
$$;
create trigger validate_event_roles before insert or update on public.events
for each row execute function private.validate_event_roles();

create or replace function public.create_events(p_events jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare item jsonb; ministry uuid;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) not between 1 and 52 then
    raise exception 'Crie entre 1 e 52 eventos por vez.';
  end if;
  for item in select * from jsonb_array_elements(p_events) loop
    ministry := (item->>'ministry_id')::uuid;
    if not private.is_admin(ministry) then raise exception 'Somente administradores podem criar eventos.'; end if;
    insert into public.events(id, ministry_id, title, starts_at, ends_at, notes, song_ids, role_ids, series_id)
      values((item->>'id')::uuid, ministry, item->>'title', (item->>'starts_at')::timestamptz, (item->>'ends_at')::timestamptz,
        coalesce(item->>'notes', ''), array(select jsonb_array_elements_text(item->'song_ids')::uuid),
        array(select jsonb_array_elements_text(item->'role_ids')::uuid), (item->>'series_id')::uuid);
  end loop;
end;
$$;
