-- ============================================================
-- SYSCONSA · MIGRACIÓN (para pegar en el SQL Editor de Supabase)
-- Adapta la tabla facturas_sri existente y crea las tablas nuevas,
-- SIN perder los datos que ya tengas guardados.
-- ============================================================

-- ============================================
-- EXTENSIONES NECESARIAS
-- ============================================
create extension if not exists pg_cron;

-- ============================================
-- 1. AJUSTAR facturas_sri EXISTENTE (no se recrea, se altera)
-- ============================================

-- Nota: si ya tienes filas guardadas, usuario_id y nombre_guardado no pueden
-- ser NOT NULL de inmediato (romperían las filas existentes). Los agregamos
-- nullable, les asignamos un valor por defecto a lo existente, y luego
-- endurecemos la restricción.

alter table facturas_sri add column if not exists usuario_id uuid references auth.users(id);
alter table facturas_sri add column if not exists nombre_guardado text;
alter table facturas_sri add column if not exists tipo_comprobante text;
alter table facturas_sri add column if not exists estado_extraccion text default 'PENDIENTE';
alter table facturas_sri add column if not exists estado_analisis text default 'PENDIENTE_ANALISIS';
alter table facturas_sri add column if not exists xml_original text;
alter table facturas_sri add column if not exists xml_parseado jsonb;
alter table facturas_sri add column if not exists motivo_fallo text;
alter table facturas_sri add column if not exists intentos_analisis int default 0;
alter table facturas_sri add column if not exists guardado_en timestamptz default now();
alter table facturas_sri add column if not exists updated_at timestamptz default now();

-- Si tenías datos en raw_data, migra lo rescatable a las columnas nuevas
-- (ajusta esto según lo que realmente tengas en raw_data; es un ejemplo seguro)
update facturas_sri
set xml_original = coalesce(xml_original, raw_data->>'xml_original'),
    estado_extraccion = coalesce(estado_extraccion,
      case when raw_data->>'estado_xml' = 'COMPLETO' then 'XML_OBTENIDO' else 'XML_NO_DISPONIBLE' end)
where raw_data is not null;

-- Asigna un nombre y dueño temporal a filas antiguas para poder aplicar NOT NULL.
-- CAMBIA '<uuid-de-tu-usuario>' por el UUID real de tu usuario en auth.users.
update facturas_sri
set nombre_guardado = coalesce(nombre_guardado, 'Importado (migración)'),
    usuario_id = coalesce(usuario_id, '<c3539795-8436-4be7-9e84-28ac87f22e68>'::uuid)
where nombre_guardado is null or usuario_id is null;

-- Ahora sí, endurece las restricciones
alter table facturas_sri alter column usuario_id set not null;
alter table facturas_sri alter column nombre_guardado set not null;
alter table facturas_sri alter column estado_extraccion set not null;
alter table facturas_sri alter column estado_analisis set not null;
alter table facturas_sri alter column intentos_analisis set not null;
alter table facturas_sri alter column guardado_en set not null;
alter table facturas_sri alter column updated_at set not null;

alter table facturas_sri drop constraint if exists facturas_sri_estado_extraccion_check;
alter table facturas_sri add constraint facturas_sri_estado_extraccion_check
  check (estado_extraccion in ('PENDIENTE','XML_OBTENIDO','XML_NO_DISPONIBLE'));

alter table facturas_sri drop constraint if exists facturas_sri_estado_analisis_check;
alter table facturas_sri add constraint facturas_sri_estado_analisis_check
  check (estado_analisis in ('PENDIENTE_ANALISIS','ANALIZADO','ERROR_PARSEO'));

alter table facturas_sri drop constraint if exists facturas_sri_usuario_clave_unique;
alter table facturas_sri add constraint facturas_sri_usuario_clave_unique
  unique (usuario_id, clave_acceso);

create index if not exists idx_facturas_usuario on facturas_sri(usuario_id);
create index if not exists idx_facturas_estado_analisis on facturas_sri(estado_analisis);
create index if not exists idx_facturas_xml_parseado on facturas_sri using gin (xml_parseado);

-- La columna vieja de cálculos automáticos y raw_data ya no se usan
-- (Python es ahora la única fuente de verdad del cálculo). Descomenta cuando
-- confirmes que ya no las necesitas:
-- alter table facturas_sri drop column if exists total_sin_impuestos;
-- alter table facturas_sri drop column if exists importe_total;
-- alter table facturas_sri drop column if exists raw_data;
-- alter table facturas_sri drop column if exists estado;

-- ============================================
-- 2. TABLAS NUEVAS (no existían, se crean tal cual)
-- ============================================

create table if not exists perfiles (
  id uuid references auth.users(id) primary key,
  es_superadmin boolean not null default false,
  nombre_completo text,
  created_at timestamptz not null default now()
);

create table if not exists suscripciones (
  id uuid default gen_random_uuid() primary key,
  usuario_id uuid references auth.users(id) not null,
  estado text not null default 'inactiva'
    check (estado in ('activa','inactiva','vencida','suspendida_admin')),
  plan text,
  fecha_inicio timestamptz,
  fecha_fin timestamptz,
  actualizado_por uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
create unique index if not exists idx_suscripciones_usuario on suscripciones(usuario_id);

create table if not exists facturas_totales (
  factura_id uuid references facturas_sri(id) on delete cascade primary key,
  subtotal_0 decimal(12,2) default 0,
  subtotal_iva decimal(12,2) default 0,
  valor_iva decimal(12,2) default 0,
  retencion_renta decimal(12,2) default 0,
  retencion_iva decimal(12,2) default 0,
  importe_total decimal(12,2) default 0,
  calculado_en timestamptz not null default now()
);

create table if not exists facturas_detalle (
  id uuid default gen_random_uuid() primary key,
  factura_id uuid references facturas_sri(id) on delete cascade,
  descripcion text,
  cantidad decimal(12,4),
  precio_unitario decimal(12,4),
  subtotal decimal(12,2)
);
create index if not exists idx_detalle_factura on facturas_detalle(factura_id);

create table if not exists borradores_analisis (
  usuario_id uuid references auth.users(id) primary key,
  datos jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists logs_actividad (
  id uuid default gen_random_uuid() primary key,
  usuario_id uuid references auth.users(id),
  rol_actor text not null check (rol_actor in ('usuario','superadmin','sistema')),
  accion text not null,
  entidad text,
  entidad_id uuid,
  detalle jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);
create index if not exists idx_logs_usuario on logs_actividad(usuario_id, created_at desc);
create index if not exists idx_logs_accion on logs_actividad(accion, created_at desc);

-- ============================================
-- 3. FUNCIONES AUXILIARES
-- ============================================

create or replace function es_superadmin_actual()
returns boolean
language sql
security definer
stable
as $$
  select coalesce((select es_superadmin from perfiles where id = auth.uid()), false);
$$;

create or replace function tiene_suscripcion_activa()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from suscripciones
    where usuario_id = auth.uid()
      and estado = 'activa'
      and fecha_fin > now()
  );
$$;

-- ============================================
-- 4. ROW LEVEL SECURITY
-- ============================================

alter table perfiles enable row level security;
alter table suscripciones enable row level security;
alter table facturas_sri enable row level security;
alter table facturas_totales enable row level security;
alter table facturas_detalle enable row level security;
alter table borradores_analisis enable row level security;
alter table logs_actividad enable row level security;

drop policy if exists "usuario ve su perfil, superadmin ve todos" on perfiles;
create policy "usuario ve su perfil, superadmin ve todos"
on perfiles for select
using (id = auth.uid() or es_superadmin_actual());

drop policy if exists "solo superadmin modifica perfiles" on perfiles;
create policy "solo superadmin modifica perfiles"
on perfiles for update
using (es_superadmin_actual());

drop policy if exists "usuario ve su suscripcion, superadmin ve todas" on suscripciones;
create policy "usuario ve su suscripcion, superadmin ve todas"
on suscripciones for select
using (usuario_id = auth.uid() or es_superadmin_actual());

drop policy if exists "solo superadmin administra suscripciones" on suscripciones;
create policy "solo superadmin administra suscripciones"
on suscripciones for all
using (es_superadmin_actual())
with check (es_superadmin_actual());

drop policy if exists "usuario lee sus facturas, superadmin lee todas" on facturas_sri;
create policy "usuario lee sus facturas, superadmin lee todas"
on facturas_sri for select
using (usuario_id = auth.uid() or es_superadmin_actual());

drop policy if exists "usuario con suscripcion activa inserta sus facturas" on facturas_sri;
create policy "usuario con suscripcion activa inserta sus facturas"
on facturas_sri for insert
with check (
  usuario_id = auth.uid()
  and (tiene_suscripcion_activa() or es_superadmin_actual())
);

drop policy if exists "usuario borra sus facturas, superadmin borra todas" on facturas_sri;
create policy "usuario borra sus facturas, superadmin borra todas"
on facturas_sri for delete
using (usuario_id = auth.uid() or es_superadmin_actual());

drop policy if exists "visible si la factura padre es visible" on facturas_totales;
create policy "visible si la factura padre es visible"
on facturas_totales for select
using (
  exists (
    select 1 from facturas_sri f
    where f.id = factura_id
      and (f.usuario_id = auth.uid() or es_superadmin_actual())
  )
);

drop policy if exists "visible si la factura padre es visible" on facturas_detalle;
create policy "visible si la factura padre es visible"
on facturas_detalle for select
using (
  exists (
    select 1 from facturas_sri f
    where f.id = factura_id
      and (f.usuario_id = auth.uid() or es_superadmin_actual())
  )
);

drop policy if exists "cada usuario administra solo su borrador" on borradores_analisis;
create policy "cada usuario administra solo su borrador"
on borradores_analisis for all
using (usuario_id = auth.uid())
with check (usuario_id = auth.uid());

drop policy if exists "usuario ve sus logs, superadmin ve todos" on logs_actividad;
create policy "usuario ve sus logs, superadmin ve todos"
on logs_actividad for select
using (usuario_id = auth.uid() or es_superadmin_actual());

-- ============================================
-- 5. LIMPIEZA AUTOMÁTICA DE BORRADORES ABANDONADOS
-- ============================================
select cron.unschedule('limpiar-borradores-abandonados')
where exists (select 1 from cron.job where jobname = 'limpiar-borradores-abandonados');

select cron.schedule(
  'limpiar-borradores-abandonados',
  '0 3 * * *',
  $$ delete from borradores_analisis where updated_at < now() - interval '30 days' $$
);

-- ============================================
-- 6. PASOS MANUALES DESPUÉS DE CORRER ESTE SCRIPT
-- ============================================
-- a) Reemplaza '<uuid-de-tu-usuario>' arriba por tu UUID real ANTES de correr,
--    o si ya corriste, actualiza esas filas manualmente.
-- b) Márcate como superadmin:
--    insert into perfiles (id, es_superadmin, nombre_completo)
--    values ('<uuid-de-tu-usuario>', true, 'Tu nombre')
--    on conflict (id) do update set es_superadmin = true;
-- c) Date una suscripción de prueba:
--    insert into suscripciones (usuario_id, estado, plan, fecha_inicio, fecha_fin)
--    values ('<uuid-de-tu-usuario>', 'activa', 'prueba', now(), now() + interval '30 days');
