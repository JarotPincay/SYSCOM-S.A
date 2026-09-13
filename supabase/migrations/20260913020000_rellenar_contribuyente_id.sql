-- Completa la relación interna para datos existentes sin modificar
-- cliente_identificacion, contribuyente_ruc ni cliente_id.

insert into public.contribuyentes (
  usuario_id,
  ruc,
  razon_social
)
select distinct
  usuario_id,
  trim(contribuyente_ruc),
  nullif(trim(contribuyente_nombre), '')
from public.borradores_analisis
where contribuyente_id is null
  and trim(coalesce(contribuyente_ruc, '')) ~ '^[0-9]{13}$'
on conflict (usuario_id, ruc) do update
set razon_social = coalesce(
  public.contribuyentes.razon_social,
  excluded.razon_social
);

insert into public.contribuyentes (
  usuario_id,
  ruc,
  razon_social
)
select distinct
  usuario_id,
  trim(contribuyente_ruc),
  nullif(trim(contribuyente_nombre), '')
from public.facturas_sri
where contribuyente_id is null
  and trim(coalesce(contribuyente_ruc, '')) ~ '^[0-9]{13}$'
on conflict (usuario_id, ruc) do update
set razon_social = coalesce(
  public.contribuyentes.razon_social,
  excluded.razon_social
);

update public.borradores_analisis b
set contribuyente_id = c.id
from public.contribuyentes c
where b.contribuyente_id is null
  and c.usuario_id = b.usuario_id
  and c.ruc = trim(b.contribuyente_ruc);

update public.facturas_sri f
set contribuyente_id = c.id
from public.contribuyentes c
where f.contribuyente_id is null
  and c.usuario_id = f.usuario_id
  and c.ruc = trim(f.contribuyente_ruc);
