create table public.recipe_vault_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  custom_recipes jsonb not null default '[]'::jsonb check (jsonb_typeof(custom_recipes) = 'array'),
  grocery jsonb not null default '[]'::jsonb check (jsonb_typeof(grocery) = 'array'),
  titles jsonb not null default '{}'::jsonb check (jsonb_typeof(titles) = 'object'),
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);
alter table public.recipe_vault_state enable row level security;
revoke all on public.recipe_vault_state from anon, authenticated;
grant select, insert, update on public.recipe_vault_state to authenticated;
create policy "Read own vault" on public.recipe_vault_state for select to authenticated
using ((select auth.uid()) = user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false));
create policy "Create own vault" on public.recipe_vault_state for insert to authenticated
with check ((select auth.uid()) = user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false));
create policy "Update own vault" on public.recipe_vault_state for update to authenticated
using ((select auth.uid()) = user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false))
with check ((select auth.uid()) = user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false));