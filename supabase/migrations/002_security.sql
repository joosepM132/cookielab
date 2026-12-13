-- Ligipääsupiirangud (Row Level Security)
-- Põhimõte: kasutaja näeb ja muudab ainult nende ettevõtete andmeid, mille liige ta on.
-- Avalik tagasisideleht EI loe tabeleid otse, vaid kasutab funktsioone failis 003_functions.sql.

create or replace function public.is_member(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_members where company_id = cid and user_id = auth.uid());
$$;

create or replace function public.is_owner(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_members where company_id = cid and user_id = auth.uid() and role = 'owner');
$$;

-- Profiil luuakse automaatselt registreerumisel
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.users              enable row level security;
alter table public.companies          enable row level security;
alter table public.company_members    enable row level security;
alter table public.products           enable row level security;
alter table public.recipe_versions    enable row level security;
alter table public.ingredients        enable row level security;
alter table public.production_batches enable row level security;
alter table public.feedback           enable row level security;
alter table public.events             enable row level security;
alter table public.event_products     enable row level security;
alter table public.sales              enable row level security;
alter table public.expenses           enable row level security;
alter table public.simulations        enable row level security;
alter table public.electricity_prices enable row level security;

-- users: oma profiil + kaasliikmete profiilid
create policy users_select on public.users for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from company_members a join company_members b on a.company_id = b.company_id
    where a.user_id = auth.uid() and b.user_id = users.id));
create policy users_update on public.users for update to authenticated using (id = auth.uid());

-- companies: luuakse funktsiooniga create_company()
create policy companies_select on public.companies for select to authenticated using (is_member(id));
create policy companies_update on public.companies for update to authenticated using (is_owner(id));
create policy companies_delete on public.companies for delete to authenticated using (is_owner(id));

create policy members_select on public.company_members for select to authenticated using (is_member(company_id));
create policy members_delete on public.company_members for delete to authenticated
  using (is_owner(company_id) or user_id = auth.uid());

-- Ettevõtte andmetabelid: täielik ligipääs liikmetele
do $$
declare t text;
begin
  foreach t in array array['products', 'recipe_versions', 'ingredients', 'production_batches',
                           'events', 'event_products', 'sales', 'expenses', 'simulations']
  loop
    execute format('create policy %1$s_member_all on public.%1$s for all to authenticated
                    using (is_member(company_id)) with check (is_member(company_id))', t);
  end loop;
end $$;

-- feedback: liikmed loevad ja kustutavad; lisamine käib ainult submit_feedback() kaudu
create policy feedback_select on public.feedback for select to authenticated using (is_member(company_id));
create policy feedback_delete on public.feedback for delete to authenticated using (is_member(company_id));

-- Elektrihinnad on avalik info: lugeda võivad kõik sisseloginud, kirjutab backend (service_role)
create policy prices_select on public.electricity_prices for select to authenticated using (true);
