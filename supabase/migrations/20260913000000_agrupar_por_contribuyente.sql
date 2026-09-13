-- Agrupa facturas y retenciones por el contribuyente consultado en el portal.
-- cliente_identificacion conserva la identificación original del XML.

alter table public.borradores_analisis
  add column if not exists contribuyente_ruc text;

alter table public.borradores_analisis
  add column if not exists contribuyente_nombre text;

update public.borradores_analisis
set contribuyente_ruc = nullif(trim(cliente_identificacion), '')
where contribuyente_ruc is null
  and trim(cliente_identificacion) ~ '^[0-9]{13}$';

alter table public.facturas_sri
  add column if not exists contribuyente_ruc text;

alter table public.facturas_sri
  add column if not exists contribuyente_nombre text;

update public.facturas_sri
set contribuyente_ruc = nullif(trim(cliente_identificacion), '')
where contribuyente_ruc is null
  and trim(cliente_identificacion) ~ '^[0-9]{13}$';

-- La clave de acceso identifica una factura dentro de la cuenta del usuario.
-- Así, si llega desde otra sección o se reintenta la descarga, no se duplica.
create unique index if not exists facturas_sri_usuario_clave_acceso_uidx
  on public.facturas_sri (usuario_id, clave_acceso);

-- Un usuario puede consultar varios contribuyentes, pero cada contribuyente
-- tiene un único borrador lógico que puede acumular facturas y retenciones.
create unique index if not exists borradores_usuario_contribuyente_uidx
  on public.borradores_analisis (usuario_id, contribuyente_ruc);

create index if not exists facturas_sri_contribuyente_idx
  on public.facturas_sri (usuario_id, contribuyente_ruc);
