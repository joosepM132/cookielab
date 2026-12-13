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
