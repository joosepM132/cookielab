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
