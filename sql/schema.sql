-- ============================================================
-- SYSCONSA · Esquema completo de base de datos (Supabase/Postgres)
-- ============================================================

-- ============================================
-- EXTENSIONES NECESARIAS
-- ============================================
create extension if not exists pg_cron;

-- ============================================
-- PERFILES Y SUSCRIPCIONES
-- ============================================
create table perfiles (
  id uuid references auth.users(id) primary key,
  es_superadmin boolean not null default false,
  nombre_completo text,
  created_at timestamptz not null default now()
);

create table suscripciones (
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
create unique index idx_suscripciones_usuario on suscripciones(usuario_id);

-- ============================================
-- FACTURAS DEFINITIVAS (solo lo que el usuario nombró y guardó)
-- ============================================
create table facturas_sri (
  id uuid default gen_random_uuid() primary key,
  usuario_id uuid references auth.users(id) not null,
  nombre_guardado text not null,                 -- obligatorio: sin nombre no hay guardado definitivo
  clave_acceso varchar(49) not null,
  ruc_emisor varchar(13) not null,
  razon_social text,
  fecha_emision date,
  tipo_comprobante text,                          -- lo asigna Python al analizar (FACTURA / RETENCION / ...)
  estado_extraccion text not null default 'PENDIENTE'
    check (estado_extraccion in ('PENDIENTE','XML_OBTENIDO','XML_NO_DISPONIBLE')),
  estado_analisis text not null default 'PENDIENTE_ANALISIS'
    check (estado_analisis in ('PENDIENTE_ANALISIS','ANALIZADO','ERROR_PARSEO')),
  xml_original text,                              -- fuente de verdad, siempre se guarda crudo
  xml_parseado jsonb,                             -- XML->JSON dinámico generado por Python (deno_xtodict)
  motivo_fallo text,
  intentos_analisis int not null default 0,
  guardado_en timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (usuario_id, clave_acceso)
);
create index idx_facturas_usuario on facturas_sri(usuario_id);
create index idx_facturas_estado_analisis on facturas_sri(estado_analisis);
create index idx_facturas_xml_parseado on facturas_sri using gin (xml_parseado);

-- Totales calculados (separado: se puede reprocesar sin tocar la extracción original)
create table facturas_totales (
  factura_id uuid references facturas_sri(id) on delete cascade primary key,
  subtotal_0 decimal(12,2) default 0,
  subtotal_iva decimal(12,2) default 0,
  valor_iva decimal(12,2) default 0,
  retencion_renta decimal(12,2) default 0,
  retencion_iva decimal(12,2) default 0,
  importe_total decimal(12,2) default 0,
  calculado_en timestamptz not null default now()
);

-- Detalle línea por línea (productos/servicios)
create table facturas_detalle (
  id uuid default gen_random_uuid() primary key,
  factura_id uuid references facturas_sri(id) on delete cascade,
  descripcion text,
  cantidad decimal(12,4),
  precio_unitario decimal(12,4),
  subtotal decimal(12,2)
);
create index idx_detalle_factura on facturas_detalle(factura_id);

-- ============================================
-- BORRADOR (uno por usuario, transitorio, se sobrescribe)
-- ============================================
create table borradores_analisis (
  usuario_id uuid references auth.users(id) primary key,  -- 1 sola fila por usuario, siempre
  datos jsonb not null,
  updated_at timestamptz not null default now()
);

-- ============================================
-- LOGS DE ACTIVIDAD (usuario + superadmin)
-- ============================================
create table logs_actividad (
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
create index idx_logs_usuario on logs_actividad(usuario_id, created_at desc);
create index idx_logs_accion on logs_actividad(accion, created_at desc);

-- ============================================
-- FUNCIONES AUXILIARES (usadas en RLS)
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
-- ROW LEVEL SECURITY
-- ============================================
alter table perfiles enable row level security;
alter table suscripciones enable row level security;
alter table facturas_sri enable row level security;
alter table facturas_totales enable row level security;
alter table facturas_detalle enable row level security;
alter table borradores_analisis enable row level security;
alter table logs_actividad enable row level security;

-- PERFILES
create policy "usuario ve su perfil, superadmin ve todos"
on perfiles for select
using (id = auth.uid() or es_superadmin_actual());

create policy "solo superadmin modifica perfiles"
on perfiles for update
using (es_superadmin_actual());

-- SUSCRIPCIONES
create policy "usuario ve su suscripcion, superadmin ve todas"
on suscripciones for select
using (usuario_id = auth.uid() or es_superadmin_actual());

create policy "solo superadmin administra suscripciones"
on suscripciones for all
using (es_superadmin_actual())
with check (es_superadmin_actual());

-- FACTURAS_SRI
create policy "usuario lee sus facturas, superadmin lee todas"
on facturas_sri for select
using (usuario_id = auth.uid() or es_superadmin_actual());

create policy "usuario con suscripcion activa inserta sus facturas"
on facturas_sri for insert
with check (
  usuario_id = auth.uid()
  and (tiene_suscripcion_activa() or es_superadmin_actual())
);

create policy "usuario borra sus facturas, superadmin borra todas"
on facturas_sri for delete
using (usuario_id = auth.uid() or es_superadmin_actual());

-- FACTURAS_TOTALES / DETALLE heredan visibilidad de la factura padre
create policy "visible si la factura padre es visible"
on facturas_totales for select
using (
  exists (
    select 1 from facturas_sri f
    where f.id = factura_id
      and (f.usuario_id = auth.uid() or es_superadmin_actual())
  )
);

create policy "visible si la factura padre es visible"
on facturas_detalle for select
using (
  exists (
    select 1 from facturas_sri f
    where f.id = factura_id
      and (f.usuario_id = auth.uid() or es_superadmin_actual())
  )
);

-- BORRADORES
create policy "cada usuario administra solo su borrador"
on borradores_analisis for all
using (usuario_id = auth.uid())
with check (usuario_id = auth.uid());

-- LOGS
create policy "usuario ve sus logs, superadmin ve todos"
on logs_actividad for select
using (usuario_id = auth.uid() or es_superadmin_actual());

-- ============================================
-- LIMPIEZA AUTOMÁTICA (red de seguridad excepcional, no el mecanismo principal)
-- Borra solo borradores de cuentas abandonadas por 30+ días
-- ============================================
select cron.schedule(
  'limpiar-borradores-abandonados',
  '0 3 * * *',
  $$ delete from borradores_analisis where updated_at < now() - interval '30 days' $$
);

-- ============================================
-- NOTA IMPORTANTE
-- ============================================
-- El primer superadmin debe crearse manualmente después de que ese usuario
-- se registre por Supabase Auth, ejecutando:
--
--   insert into perfiles (id, es_superadmin, nombre_completo)
--   values ('<uuid-del-usuario>', true, 'Nombre del superadmin')
--   on conflict (id) do update set es_superadmin = true;
--
-- Cualquier usuario nuevo que se registre necesita también una fila en
-- `perfiles` (es_superadmin = false por defecto). Lo más limpio es crear
-- un trigger sobre auth.users, o hacerlo desde el frontend tras el signup:
--
--   insert into perfiles (id) values (new.user_id);
