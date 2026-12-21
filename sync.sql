begin;
create table public.recipe_vault_sync (
  owner uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0,
  entries jsonb not null default '{}' check (jsonb_typeof(entries)='object')
);
alter table public.recipe_vault_sync enable row level security;
revoke all on public.recipe_vault_sync from public, anon, authenticated;
grant select,insert,update on public.recipe_vault_sync to authenticated;
create policy own_vault on public.recipe_vault_sync for all to authenticated
using (auth.uid() = owner) with check (auth.uid() = owner);

-- Compare the version under a row lock. An outdated device must rebase before writing.
create function public.rv_exchange(account uuid, known bigint, patch jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v public.recipe_vault_sync%rowtype;
begin
  if auth.uid() is null or auth.uid() is distinct from account then
    raise exception 'Wrong account';
  end if;
  if jsonb_typeof(patch) is distinct from 'object' then raise exception 'Invalid changes'; end if;
  insert into public.recipe_vault_sync(owner) values(account) on conflict do nothing;
  select * into strict v from public.recipe_vault_sync where owner=account for update;
  if known is distinct from v.revision then
    return jsonb_build_object('revision',v.revision,'entries',v.entries);
  end if;
  if patch <> '{}'::jsonb then
    update public.recipe_vault_sync set entries=coalesce((
      select jsonb_object_agg(key,value) from jsonb_each(v.entries || patch) where value <> 'null'::jsonb
    ),'{}'::jsonb), revision=v.revision+1 where owner=account returning * into v;
  end if;
  return jsonb_build_object('revision',v.revision,'accepted',true);
end $$;
revoke execute on function public.rv_exchange(uuid,bigint,jsonb) from public,anon;
grant execute on function public.rv_exchange(uuid,bigint,jsonb) to authenticated;
commit;