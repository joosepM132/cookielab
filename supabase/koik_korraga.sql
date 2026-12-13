-- KÕIK MIGRATSIOONID ÜHES FAILIS (001 + 002 + 003). Kleebi Supabase'i SQL Editorisse ja vajuta Run.

-- ===== migrations/001_schema.sql =====
-- CookieLab andmebaasi skeem (PostgreSQL / Supabase)
-- Käivita Supabase'i SQL Editoris järjekorras: 001_schema.sql, 002_security.sql, 003_functions.sql

-- gen_random_uuid() on PostgreSQL 13+ sisseehitatud, laiendusi pole vaja

-- Kasutajaprofiil (auth.users on Supabase'i sisemine tabel)
create table public.users (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text,
  created_at  timestamptz not null default now()
);

create table public.companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 2 and 100),
  description text,
  -- seaded: Bayesi kaal, elektritariifid jm (vt frontend/src/lib/settings.ts)
  settings    jsonb not null default '{}'::jsonb,
  created_by  uuid references public.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.company_members (
  company_id  uuid not null references public.companies(id) on delete cascade,
  user_id     uuid not null references public.users(id) on delete cascade,
  role        text not null default 'member' check (role in ('owner', 'member')),
  joined_at   timestamptz not null default now(),
  primary key (company_id, user_id)
);

create table public.products (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies(id) on delete cascade,
  name            text not null check (length(trim(name)) between 1 and 100),
  description     text,
  sale_price      numeric(10,2) not null check (sale_price >= 0),
  archived        boolean not null default false,
  feedback_token  text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  is_demo         boolean not null default false,
  created_at      timestamptz not null default now(),
  unique (id, company_id)
);

create table public.recipe_versions (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null,
  product_id            uuid not null,
  version_no            int  not null check (version_no > 0),
  notes                 text,
  batch_yield           int  not null check (batch_yield > 0),          -- tootmiskogus partii kohta (tk)
  packaging_cost_unit   numeric(10,4) not null default 0 check (packaging_cost_unit >= 0),
  energy_cost_batch     numeric(10,4) not null default 0 check (energy_cost_batch >= 0),
  other_cost_batch      numeric(10,4) not null default 0 check (other_cost_batch >= 0),
  is_current            boolean not null default true,
  created_at            timestamptz not null default now(),
  unique (product_id, version_no),
  unique (id, company_id),
  foreign key (product_id, company_id) references public.products(id, company_id) on delete cascade
);

create table public.ingredients (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null,
  recipe_version_id  uuid not null,
  name               text not null,
  quantity           numeric(10,3) not null check (quantity >= 0),
  unit               text not null default 'g',
  cost               numeric(10,4) not null check (cost >= 0),          -- kulu partii kohta (€)
  foreign key (recipe_version_id, company_id) references public.recipe_versions(id, company_id) on delete cascade
);

create table public.events (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies(id) on delete cascade,
  name               text not null check (length(trim(name)) between 2 and 120),
  event_date         date not null,
  location           text,
  participation_fee  numeric(10,2) not null default 0 check (participation_fee >= 0),
  transport_cost     numeric(10,2) not null default 0 check (transport_cost >= 0),
  other_fixed_costs  numeric(10,2) not null default 0 check (other_fixed_costs >= 0),
  status             text not null default 'planned' check (status in ('planned', 'done', 'cancelled')),
  notes              text,
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  unique (id, company_id)
);

create table public.production_batches (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null,
  product_id         uuid not null,
  recipe_version_id  uuid,
  event_id           uuid,
  batch_code         text not null,
  produced_on        date not null default current_date,
  quantity           int  not null check (quantity >= 0),
  energy_kwh         numeric(10,3) check (energy_kwh >= 0),
  energy_cost        numeric(10,4) check (energy_cost >= 0),
  notes              text,
  feedback_token     text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  unique (company_id, batch_code),
  foreign key (product_id, company_id) references public.products(id, company_id) on delete cascade,
  foreign key (recipe_version_id, company_id) references public.recipe_versions(id, company_id),
  foreign key (event_id, company_id) references public.events(id, company_id) on delete set null (event_id)
);

create table public.feedback (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies(id) on delete cascade,
  product_id         uuid not null,
  recipe_version_id  uuid,
  batch_id           uuid references public.production_batches(id) on delete set null,
  event_id           uuid references public.events(id) on delete set null,
  taste              smallint not null check (taste between 1 and 10),
  texture            smallint not null check (texture between 1 and 10),
  appearance         smallint not null check (appearance between 1 and 10),
  size               smallint not null check (size between 1 and 10),
  value_for_money    smallint not null check (value_for_money between 1 and 10),
  overall            smallint not null check (overall between 1 and 10),
  would_buy_again    boolean,
  comment            text check (length(comment) <= 1000),
  is_demo            boolean not null default false,
  created_at         timestamptz not null default now(),
  foreign key (product_id, company_id) references public.products(id, company_id) on delete cascade
);

create table public.event_products (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null,
  event_id           uuid not null,
  product_id         uuid not null,
  planned_quantity   int not null default 0 check (planned_quantity >= 0),
  sale_price         numeric(10,2) not null check (sale_price >= 0),
  unit_cost          numeric(10,4) not null check (unit_cost >= 0),
  salvage_value      numeric(10,4) not null default 0 check (salvage_value >= 0),
  -- kasutaja hinnang nõudlusele (EI OLE prognoos)
  demand_low         int not null default 0 check (demand_low >= 0),
  demand_mode        int not null default 0,
  demand_high        int not null default 0,
  check (demand_low <= demand_mode and demand_mode <= demand_high),
  unique (event_id, product_id),
  foreign key (event_id, company_id) references public.events(id, company_id) on delete cascade,
  foreign key (product_id, company_id) references public.products(id, company_id) on delete cascade
);

create table public.sales (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null,
  event_id        uuid not null,
  product_id      uuid not null,
  produced_qty    int not null check (produced_qty >= 0),
  sold_qty        int not null check (sold_qty >= 0),
  unsold_qty      int generated always as (produced_qty - sold_qty) stored,
  revenue         numeric(10,2) not null check (revenue >= 0),
  sold_out        boolean not null default false,   -- kas kõik müüdi ära (nõudlus võis olla suurem)
  is_demo         boolean not null default false,
  recorded_at     timestamptz not null default now(),
  check (sold_qty <= produced_qty),
  unique (event_id, product_id),
  foreign key (event_id, company_id) references public.events(id, company_id) on delete cascade,
  foreign key (product_id, company_id) references public.products(id, company_id) on delete cascade
);

create table public.expenses (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  event_id     uuid,
  category     text not null check (category in ('osalustasu', 'transport', 'tooraine', 'pakend', 'energia', 'muu')),
  amount       numeric(10,2) not null check (amount >= 0),
  description  text,
  spent_on     date not null default current_date,
  is_demo      boolean not null default false,
  created_at   timestamptz not null default now(),
  foreign key (event_id, company_id) references public.events(id, company_id) on delete cascade
);

create table public.simulations (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies(id) on delete cascade,
  event_id        uuid,
  product_id      uuid,
  name            text not null,
  inputs          jsonb not null,
  results         jsonb not null,   -- kokkuvõte (graafikute andmeid ei salvestata)
  seed            bigint not null,
  n_simulations   int not null check (n_simulations between 100 and 100000),
  strategy        text check (strategy in ('conservative', 'balanced', 'aggressive')),
  recommended_q   int,
  created_by      uuid references public.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  foreign key (event_id, company_id) references public.events(id, company_id) on delete set null (event_id),
  foreign key (product_id, company_id) references public.products(id, company_id) on delete set null (product_id)
);

-- Eleringi API-st saadud börsihinnad (avalik info, ühine kõigile ettevõtetele)
create table public.electricity_prices (
  area           text not null default 'ee',
  ts             timestamptz not null,
  price_eur_mwh  numeric(10,4) not null,
  fetched_at     timestamptz not null default now(),
  primary key (area, ts)
);

create index on public.products (company_id);
create index on public.feedback (company_id, product_id);
create index on public.feedback (recipe_version_id);
create index on public.events (company_id, event_date);
create index on public.sales (company_id);
create index on public.expenses (company_id, event_id);
create index on public.simulations (company_id, created_at desc);
create index on public.production_batches (company_id, product_id);

-- ===== migrations/002_security.sql =====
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

-- ===== migrations/003_functions.sql =====
-- Andmebaasi funktsioonid (RPC)

-- Ettevõtte loomine: looja saab omanikuks
create or replace function public.create_company(p_name text, p_description text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'Pole sisse logitud'; end if;
  insert into users (id, email) select id, email from auth.users where id = auth.uid()
    on conflict (id) do nothing;
  insert into companies (name, description, created_by) values (trim(p_name), p_description, auth.uid())
    returning id into cid;
  insert into company_members (company_id, user_id, role) values (cid, auth.uid(), 'owner');
  return cid;
end;
$$;

-- Liikme lisamine e-posti järgi (kasutaja peab olema juba registreerunud)
create or replace function public.add_member_by_email(p_company uuid, p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not is_owner(p_company) then raise exception 'Liikmeid saab lisada ainult omanik'; end if;
  select id into uid from users where lower(email) = lower(trim(p_email));
  if uid is null then return 'not_found'; end if;
  insert into company_members (company_id, user_id) values (p_company, uid) on conflict do nothing;
  return 'ok';
end;
$$;

-- Uus retseptiversioon: kopeerib eelmise koostisosad, eelmine versioon ei ole enam aktiivne
create or replace function public.new_recipe_version(p_product uuid, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare prev recipe_versions; nid uuid; cid uuid;
begin
  select company_id into cid from products where id = p_product;
  if cid is null or not is_member(cid) then raise exception 'Ligipääs puudub'; end if;
  select * into prev from recipe_versions where product_id = p_product order by version_no desc limit 1;
  if prev.id is null then
    insert into recipe_versions (company_id, product_id, version_no, notes, batch_yield)
      values (cid, p_product, 1, p_notes, 1) returning id into nid;
    return nid;
  end if;
  update recipe_versions set is_current = false where product_id = p_product;
  insert into recipe_versions (company_id, product_id, version_no, notes, batch_yield,
                               packaging_cost_unit, energy_cost_batch, other_cost_batch, is_current)
    values (cid, p_product, prev.version_no + 1, p_notes, prev.batch_yield,
            prev.packaging_cost_unit, prev.energy_cost_batch, prev.other_cost_batch, true)
    returning id into nid;
  insert into ingredients (company_id, recipe_version_id, name, quantity, unit, cost)
    select cid, nid, name, quantity, unit, cost from ingredients where recipe_version_id = prev.id;
  return nid;
end;
$$;

-- ---------- Avalik tagasiside (anonüümne ligipääs) ----------
-- Tagastab AINULT toote nime/kirjelduse ja ettevõtte nime – mitte hindu ega kulusid.
create or replace function public.get_feedback_target(p_token text)
returns table (product_name text, product_description text, company_name text, batch_code text)
language sql stable security definer set search_path = public as $$
  select p.name, p.description, c.name, null::text
    from products p join companies c on c.id = p.company_id
   where p.feedback_token = p_token and not p.archived
  union all
  select p.name, p.description, c.name, b.batch_code
    from production_batches b join products p on p.id = b.product_id join companies c on c.id = p.company_id
   where b.feedback_token = p_token
  limit 1;
$$;

create or replace function public.submit_feedback(
  p_token text, p_taste int, p_texture int, p_appearance int, p_size int,
  p_value int, p_overall int, p_would_buy boolean default null, p_comment text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_company uuid; v_product uuid; v_recipe uuid; v_batch uuid; v_event uuid;
begin
  select p.company_id, p.id, rv.id into v_company, v_product, v_recipe
    from products p left join recipe_versions rv on rv.product_id = p.id and rv.is_current
   where p.feedback_token = p_token and not p.archived;
  if v_product is null then
    select b.company_id, b.product_id, b.recipe_version_id, b.id, b.event_id
      into v_company, v_product, v_recipe, v_batch, v_event
      from production_batches b where b.feedback_token = p_token;
  end if;
  if v_product is null then raise exception 'Vigane tagasisidelink'; end if;
  -- lihtne kaitse rämpsu vastu: sama toote kohta max 30 vastust minutis
  if (select count(*) from feedback where product_id = v_product and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Liiga palju vastuseid, proovi hiljem uuesti';
  end if;
  insert into feedback (company_id, product_id, recipe_version_id, batch_id, event_id,
                        taste, texture, appearance, size, value_for_money, overall, would_buy_again, comment)
  values (v_company, v_product, v_recipe, v_batch, v_event,
          p_taste, p_texture, p_appearance, p_size, p_value, p_overall, p_would_buy,
          nullif(left(trim(p_comment), 1000), ''));
  return true;
end;
$$;

revoke all on function public.get_feedback_target(text) from public;
revoke all on function public.submit_feedback(text, int, int, int, int, int, int, boolean, text) from public;
grant execute on function public.get_feedback_target(text) to anon, authenticated;
grant execute on function public.submit_feedback(text, int, int, int, int, int, int, boolean, text) to anon, authenticated;

-- ---------- Näidisandmed ----------
-- Kõik read märgitakse is_demo = true ja kasutajaliides näitab neid sildiga "Näidis".
create or replace function public.seed_demo_data(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  p1 uuid; p2 uuid; p3 uuid; r1 uuid; r1b uuid; r2 uuid; r3 uuid;
  e_past uuid; e_past2 uuid; e_next uuid; e_next2 uuid; b1 uuid; b2 uuid;
  i int;
begin
  if not is_member(p_company) then raise exception 'Ligipääs puudub'; end if;
  perform setseed(0.42);

  insert into products (company_id, name, description, sale_price, is_demo) values
    (p_company, 'Kaerahelbeküpsis', 'Rosinatega kaerahelbeküpsis, 1 tk', 1.50, true) returning id into p1;
  insert into products (company_id, name, description, sale_price, is_demo) values
    (p_company, 'Šokolaaditükiküpsis', 'Suur küpsis tumeda šokolaadiga', 2.00, true) returning id into p2;
  insert into products (company_id, name, description, sale_price, is_demo) values
    (p_company, 'Piparkook', 'Glasuuriga piparkook, 2 tk pakis', 1.20, true) returning id into p3;

  insert into recipe_versions (company_id, product_id, version_no, notes, batch_yield, packaging_cost_unit, energy_cost_batch, other_cost_batch, is_current)
    values (p_company, p1, 1, 'Esimene versioon', 30, 0.05, 0.40, 0.20, false) returning id into r1;
  insert into recipe_versions (company_id, product_id, version_no, notes, batch_yield, packaging_cost_unit, energy_cost_batch, other_cost_batch, is_current)
    values (p_company, p1, 2, 'Vähem suhkrut, rohkem rosinaid', 30, 0.05, 0.40, 0.20, true) returning id into r1b;
  insert into recipe_versions (company_id, product_id, version_no, notes, batch_yield, packaging_cost_unit, energy_cost_batch, other_cost_batch)
    values (p_company, p2, 1, null, 24, 0.06, 0.45, 0.20) returning id into r2;
  insert into recipe_versions (company_id, product_id, version_no, notes, batch_yield, packaging_cost_unit, energy_cost_batch, other_cost_batch)
    values (p_company, p3, 1, null, 40, 0.08, 0.50, 0.30) returning id into r3;

  insert into ingredients (company_id, recipe_version_id, name, quantity, unit, cost) values
    (p_company, r1,  'Kaerahelbed', 300, 'g', 0.75), (p_company, r1,  'Või', 200, 'g', 2.20),
    (p_company, r1,  'Suhkur', 200, 'g', 0.30),      (p_company, r1,  'Muna', 2, 'tk', 0.60),
    (p_company, r1,  'Nisujahu', 150, 'g', 0.15),    (p_company, r1,  'Rosinad', 100, 'g', 0.70),
    (p_company, r1b, 'Kaerahelbed', 300, 'g', 0.75), (p_company, r1b, 'Või', 200, 'g', 2.20),
    (p_company, r1b, 'Suhkur', 140, 'g', 0.21),      (p_company, r1b, 'Muna', 2, 'tk', 0.60),
    (p_company, r1b, 'Nisujahu', 150, 'g', 0.15),    (p_company, r1b, 'Rosinad', 160, 'g', 1.12),
    (p_company, r2,  'Või', 230, 'g', 2.55),          (p_company, r2,  'Pruun suhkur', 200, 'g', 0.45),
    (p_company, r2,  'Nisujahu', 350, 'g', 0.35),    (p_company, r2,  'Tume šokolaad', 300, 'g', 4.20),
    (p_company, r2,  'Muna', 2, 'tk', 0.60),
    (p_company, r3,  'Piparkoogitainas', 1000, 'g', 3.50), (p_company, r3, 'Tuhksuhkur', 200, 'g', 0.40),
    (p_company, r3,  'Munavalge', 1, 'tk', 0.30);

  insert into events (company_id, name, event_date, location, participation_fee, transport_cost, other_fixed_costs, status, is_demo) values
    (p_company, 'Kooli mihklilaat', current_date - 75, 'Kooli aula', 10, 0, 5, 'done', true) returning id into e_past;
  insert into events (company_id, name, event_date, location, participation_fee, transport_cost, other_fixed_costs, status, is_demo) values
    (p_company, 'Kooli jõululaat', current_date - 10, 'Kooli aula', 15, 0, 8, 'done', true) returning id into e_past2;
  insert into events (company_id, name, event_date, location, participation_fee, transport_cost, other_fixed_costs, status, is_demo) values
    (p_company, 'Linna talvelaat', current_date + 20, 'Raekoja plats', 120, 25, 15, 'planned', true) returning id into e_next;
  insert into events (company_id, name, event_date, location, participation_fee, transport_cost, other_fixed_costs, status, is_demo) values
    (p_company, 'Sõbrapäeva laat', current_date + 60, 'Kooli aula', 10, 0, 5, 'planned', true) returning id into e_next2;

  insert into event_products (company_id, event_id, product_id, planned_quantity, sale_price, unit_cost, demand_low, demand_mode, demand_high) values
    (p_company, e_past,  p1, 60, 1.50, 0.23, 30, 50, 80), (p_company, e_past,  p2, 48, 2.00, 0.43, 20, 40, 60),
    (p_company, e_past2, p1, 90, 1.50, 0.24, 40, 70, 110), (p_company, e_past2, p2, 72, 2.00, 0.43, 30, 55, 90),
    (p_company, e_past2, p3, 80, 1.20, 0.21, 30, 60, 100),
    (p_company, e_next,  p1, 150, 1.80, 0.24, 20, 60, 170), (p_company, e_next, p2, 120, 2.50, 0.43, 15, 45, 140),
    (p_company, e_next,  p3, 150, 1.50, 0.21, 20, 50, 160),
    (p_company, e_next2, p1, 60, 1.50, 0.24, 25, 45, 75), (p_company, e_next2, p2, 48, 2.00, 0.43, 20, 40, 65);

  insert into sales (company_id, event_id, product_id, produced_qty, sold_qty, revenue, sold_out, is_demo) values
    (p_company, e_past,  p1, 60, 52, 78.00, false, true), (p_company, e_past, p2, 48, 48, 96.00, true, true),
    (p_company, e_past2, p1, 90, 81, 121.50, false, true), (p_company, e_past2, p2, 72, 66, 132.00, false, true),
    (p_company, e_past2, p3, 80, 59, 70.80, false, true);

  insert into expenses (company_id, event_id, category, amount, description, spent_on, is_demo) values
    (p_company, e_past,  'osalustasu', 10, 'Laua rent', current_date - 80, true),
    (p_company, e_past,  'tooraine', 28.40, 'Toorained (Rimi)', current_date - 77, true),
    (p_company, e_past,  'pakend', 5.40, 'Paberkotid', current_date - 77, true),
    (p_company, e_past,  'muu', 5, 'Hinnasildid', current_date - 77, true),
    (p_company, e_past2, 'osalustasu', 15, 'Laua rent', current_date - 20, true),
    (p_company, e_past2, 'tooraine', 52.80, 'Toorained', current_date - 12, true),
    (p_company, e_past2, 'pakend', 13.80, 'Kotid ja paelad', current_date - 12, true),
    (p_company, e_past2, 'energia', 2.10, 'Ahju elekter', current_date - 11, true),
    (p_company, e_past2, 'muu', 8, 'Laudlina, sildid', current_date - 12, true);

  insert into production_batches (company_id, product_id, recipe_version_id, event_id, batch_code, produced_on, quantity, is_demo)
    values (p_company, p1, r1, e_past, 'KAER-01', current_date - 76, 60, true) returning id into b1;
  insert into production_batches (company_id, product_id, recipe_version_id, event_id, batch_code, produced_on, quantity, is_demo)
    values (p_company, p1, r1b, e_past2, 'KAER-02', current_date - 11, 90, true) returning id into b2;

  -- Tagasiside: v1 vs v2 retsept (v2 on veidi parem), šokolaadiküpsis kõrgelt hinnatud, piparkook vähe hinnanguid
  for i in 1..14 loop
    insert into feedback (company_id, product_id, recipe_version_id, batch_id, event_id, taste, texture, appearance, size, value_for_money, overall, would_buy_again, is_demo, created_at)
    values (p_company, p1, r1, b1, e_past,
      least(10, greatest(1, round(6.3 + random() * 3 - 1.2))), least(10, greatest(1, round(6 + random() * 3 - 1))),
      least(10, greatest(1, round(7 + random() * 2 - 1))), least(10, greatest(1, round(7 + random() * 2 - 1))),
      least(10, greatest(1, round(7 + random() * 3 - 1.5))), least(10, greatest(1, round(6.5 + random() * 3 - 1.5))),
      random() > 0.4, true, now() - interval '74 days' + (i || ' minutes')::interval);
  end loop;
  for i in 1..22 loop
    insert into feedback (company_id, product_id, recipe_version_id, batch_id, event_id, taste, texture, appearance, size, value_for_money, overall, would_buy_again, is_demo, created_at)
    values (p_company, p1, r1b, b2, e_past2,
      least(10, greatest(1, round(7.8 + random() * 3 - 1.5))), least(10, greatest(1, round(7.3 + random() * 3 - 1.5))),
      least(10, greatest(1, round(7.5 + random() * 2 - 1))), least(10, greatest(1, round(7 + random() * 2 - 1))),
      least(10, greatest(1, round(7.5 + random() * 3 - 1.5))), least(10, greatest(1, round(7.9 + random() * 3 - 1.5))),
      random() > 0.2, true, now() - interval '9 days' + (i || ' minutes')::interval);
  end loop;
  for i in 1..25 loop
    insert into feedback (company_id, product_id, recipe_version_id, event_id, taste, texture, appearance, size, value_for_money, overall, would_buy_again, is_demo, created_at)
    values (p_company, p2, r2, case when i <= 10 then e_past else e_past2 end,
      least(10, greatest(1, round(8.5 + random() * 2.5 - 1.2))), least(10, greatest(1, round(8 + random() * 3 - 1.5))),
      least(10, greatest(1, round(8 + random() * 2 - 1))), least(10, greatest(1, round(8.5 + random() * 2 - 1))),
      least(10, greatest(1, round(6.5 + random() * 3 - 1.5))), least(10, greatest(1, round(8.4 + random() * 2.5 - 1.2))),
      random() > 0.15, true, now() - interval '30 days' + (i || ' hours')::interval);
  end loop;
  insert into feedback (company_id, product_id, recipe_version_id, event_id, taste, texture, appearance, size, value_for_money, overall, would_buy_again, comment, is_demo)
  values (p_company, p3, r3, e_past2, 10, 10, 10, 9, 10, 10, true, 'Väga hea!', true),
         (p_company, p3, r3, e_past2, 8, 7, 9, 7, 8, 8, true, null, true);
  update feedback set comment = 'Natuke liiga magus' where id = (select id from feedback where product_id = p1 and recipe_version_id = r1 and company_id = p_company limit 1);
  update feedback set comment = 'Parim küpsis laadal' where id = (select id from feedback where product_id = p2 and company_id = p_company limit 1);
end;
$$;

create or replace function public.delete_demo_data(p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_company) then raise exception 'Ligipääs puudub'; end if;
  delete from feedback where company_id = p_company and is_demo;
  delete from expenses where company_id = p_company and is_demo;
  delete from events   where company_id = p_company and is_demo;   -- kaskaad: event_products, sales
  delete from products where company_id = p_company and is_demo;   -- kaskaad: retseptid, partiid
end;
$$;

grant execute on function public.create_company(text, text) to authenticated;
grant execute on function public.add_member_by_email(uuid, text) to authenticated;
grant execute on function public.new_recipe_version(uuid, text) to authenticated;
grant execute on function public.seed_demo_data(uuid) to authenticated;
grant execute on function public.delete_demo_data(uuid) to authenticated;

-- ===== migrations/004_grants.sql =====
-- Tabeliõigused. Uutes Supabase'i projektides ei anta neid enam automaatselt.
-- Ligipääsu ridade tasemel piirab endiselt RLS (002_security.sql): kasutaja näeb ainult oma ettevõtte andmeid.
-- Anonüümsele rollile (anon) tabeliõigusi EI anta – avalik tagasisideleht kasutab ainult RPC-funktsioone.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;

grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_owner(uuid) to authenticated;

-- Tulevikus lisatavad tabelid saavad samad õigused
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
