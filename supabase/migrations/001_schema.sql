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
