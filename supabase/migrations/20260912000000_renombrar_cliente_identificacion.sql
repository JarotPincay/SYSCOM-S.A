-- Unifica el nombre de la identificación del cliente en borradores y facturas.
-- Es idempotente para instalaciones donde el borrador ya fue renombrado manualmente.

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'borradores_analisis'
      and column_name = 'cliente_ruc'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'borradores_analisis'
      and column_name = 'cliente_identificacion'
  ) then
    alter table public.borradores_analisis
      rename column cliente_ruc to cliente_identificacion;
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'facturas_sri'
      and column_name = 'cliente_ruc'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'facturas_sri'
      and column_name = 'cliente_identificacion'
  ) then
    alter table public.facturas_sri
      rename column cliente_ruc to cliente_identificacion;
  elsif not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'facturas_sri'
      and column_name = 'cliente_identificacion'
  ) then
    alter table public.facturas_sri
      add column cliente_identificacion text;
  end if;
end $$;
