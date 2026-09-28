create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  contribuyente_id uuid references public.contribuyentes(id) on delete set null,
  ruc text,
  razon_social text not null,
  correo text,
  telefono text,
  dia_limite_declaracion smallint check (
    dia_limite_declaracion between 1 and 31
  ),
  notas text,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

alter table public.clientes
  add column if not exists contribuyente_id uuid references public.contribuyentes(id) on delete set null,
  add column if not exists ruc text,
  add column if not exists razon_social text,
  add column if not exists correo text,
  add column if not exists telefono text,
  add column if not exists dia_limite_declaracion smallint,
  add column if not exists notas text,
  add column if not exists activo boolean not null default true,
  add column if not exists creado_en timestamptz not null default now(),
  add column if not exists actualizado_en timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'clientes'
      and column_name = 'nombre'
  ) then
    execute $sql$
      update public.clientes
      set razon_social = coalesce(nullif(btrim(razon_social), ''), nullif(btrim(nombre), ''), 'Cliente sin nombre')
      where razon_social is null or btrim(razon_social) = ''
    $sql$;
    execute 'alter table public.clientes alter column nombre drop not null';
  else
    update public.clientes
    set razon_social = 'Cliente sin nombre'
    where razon_social is null or btrim(razon_social) = '';
  end if;
end $$;

alter table public.clientes
  alter column razon_social set not null,
  drop constraint if exists clientes_dia_limite_declaracion_check,
  add constraint clientes_dia_limite_declaracion_check
    check (dia_limite_declaracion is null or dia_limite_declaracion between 1 and 31);

create index if not exists clientes_usuario_nombre_idx
  on public.clientes (usuario_id, razon_social);
create unique index if not exists clientes_usuario_ruc_unique
  on public.clientes (usuario_id, ruc);

alter table public.clientes enable row level security;

drop policy if exists "usuario administra sus clientes" on public.clientes;
create policy "usuario administra sus clientes"
on public.clientes for all
using (usuario_id = auth.uid() or es_superadmin_actual())
with check (
  (usuario_id = auth.uid() or es_superadmin_actual())
  and (
    contribuyente_id is null
    or exists (
      select 1 from public.contribuyentes contribuyente
      where contribuyente.id = contribuyente_id
        and (contribuyente.usuario_id = auth.uid() or es_superadmin_actual())
    )
  )
);

create table if not exists public.clientes_seguimiento (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  tipo_declaracion text not null,
  periodo_inicio date not null,
  periodo_fin date not null,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'en_revision', 'declarado')),
  fecha_declaracion date,
  notas text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (periodo_fin >= periodo_inicio),
  unique (cliente_id, tipo_declaracion, periodo_inicio, periodo_fin)
);

create index if not exists clientes_seguimiento_usuario_periodo_idx
  on public.clientes_seguimiento (usuario_id, periodo_inicio desc);

alter table public.clientes_seguimiento enable row level security;

drop policy if exists "usuario administra seguimientos de clientes" on public.clientes_seguimiento;
create policy "usuario administra seguimientos de clientes"
on public.clientes_seguimiento for all
using (usuario_id = auth.uid() or es_superadmin_actual())
with check (
  (usuario_id = auth.uid() or es_superadmin_actual())
  and exists (
    select 1 from public.clientes cliente
    where cliente.id = cliente_id
      and (cliente.usuario_id = auth.uid() or es_superadmin_actual())
  )
);

create table if not exists public.consultas_facturador (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  cliente_id uuid references public.clientes(id) on delete set null,
  contribuyente_id uuid references public.contribuyentes(id) on delete set null,
  periodo_inicio date not null,
  periodo_fin date not null,
  modalidad text not null check (modalidad in ('MENSUAL', 'SEMESTRAL', 'ANUAL', 'RANGO')),
  estado text not null default 'completada'
    check (estado in ('en_proceso', 'completada', 'error')),
  comprobantes_count integer not null default 0 check (comprobantes_count >= 0),
  total_ventas numeric(14,2) not null default 0,
  consultado_en timestamptz not null default now(),
  mensaje_error text,
  check (periodo_fin >= periodo_inicio)
);
alter table public.consultas_facturador
  drop constraint if exists consultas_facturador_estado_check;
alter table public.consultas_facturador
  add constraint consultas_facturador_estado_check
  check (estado in ('en_proceso', 'completada', 'parcial', 'error'));

create index if not exists consultas_facturador_usuario_periodo_idx
  on public.consultas_facturador (usuario_id, periodo_inicio desc, periodo_fin desc);

alter table public.consultas_facturador enable row level security;

drop policy if exists "usuario administra sus consultas del facturador" on public.consultas_facturador;
create policy "usuario administra sus consultas del facturador"
on public.consultas_facturador for all
using (usuario_id = auth.uid() or es_superadmin_actual())
with check (
  (usuario_id = auth.uid() or es_superadmin_actual())
  and (
    cliente_id is null
    or exists (
      select 1 from public.clientes cliente
      where cliente.id = cliente_id
        and (cliente.usuario_id = auth.uid() or es_superadmin_actual())
    )
  )
  and (
    contribuyente_id is null
    or exists (
      select 1 from public.contribuyentes contribuyente
      where contribuyente.id = contribuyente_id
        and (contribuyente.usuario_id = auth.uid() or es_superadmin_actual())
    )
  )
);

create table if not exists public.comprobantes_facturador (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  contribuyente_id uuid references public.contribuyentes(id) on delete set null,
  clave_autorizacion text not null,
  fecha_emision date not null,
  tipo_comprobante text not null,
  numero_comprobante text,
  identificacion_receptor text,
  razon_social_receptor text,
  valor_total numeric(14,2) not null,
  subtotal_0 numeric(14,2),
  subtotal_iva numeric(14,2),
  valor_iva numeric(14,2),
  retencion_renta numeric(14,2),
  retencion_iva numeric(14,2),
  importe_total numeric(14,2),
  impuestos jsonb not null default '[]'::jsonb,
  productos jsonb not null default '[]'::jsonb,
  analisis jsonb not null default '{}'::jsonb,
  xml_original text not null,
  xml_parseado jsonb,
  actualizado_en timestamptz not null default now(),
  unique (usuario_id, clave_autorizacion)
);

create index if not exists comprobantes_facturador_usuario_fecha_idx
  on public.comprobantes_facturador (usuario_id, fecha_emision desc);
create index if not exists comprobantes_facturador_contribuyente_fecha_idx
  on public.comprobantes_facturador (contribuyente_id, fecha_emision desc);

alter table public.comprobantes_facturador enable row level security;

drop policy if exists "usuario administra comprobantes del facturador" on public.comprobantes_facturador;
create policy "usuario administra comprobantes del facturador"
on public.comprobantes_facturador for all
using (usuario_id = auth.uid() or es_superadmin_actual())
with check (
  (usuario_id = auth.uid() or es_superadmin_actual())
  and (
    contribuyente_id is null
    or exists (
      select 1 from public.contribuyentes contribuyente
      where contribuyente.id = contribuyente_id
        and (contribuyente.usuario_id = auth.uid() or es_superadmin_actual())
    )
  )
);

create table if not exists public.consultas_facturador_comprobantes (
  consulta_id uuid not null references public.consultas_facturador(id) on delete cascade,
  comprobante_id uuid not null references public.comprobantes_facturador(id) on delete cascade,
  primary key (consulta_id, comprobante_id)
);

alter table public.consultas_facturador_comprobantes enable row level security;

drop policy if exists "usuario ve comprobantes de sus consultas del facturador" on public.consultas_facturador_comprobantes;
create policy "usuario ve comprobantes de sus consultas del facturador"
on public.consultas_facturador_comprobantes for all
using (
  exists (
    select 1
    from public.consultas_facturador consulta
    join public.comprobantes_facturador comprobante
      on comprobante.id = comprobante_id
    where consulta.id = consulta_id
      and consulta.usuario_id = comprobante.usuario_id
      and consulta.contribuyente_id = comprobante.contribuyente_id
      and (consulta.usuario_id = auth.uid() or es_superadmin_actual())
  )
)
with check (
  exists (
    select 1
    from public.consultas_facturador consulta
    join public.comprobantes_facturador comprobante
      on comprobante.id = comprobante_id
    where consulta.id = consulta_id
      and consulta.usuario_id = auth.uid()
      and comprobante.usuario_id = auth.uid()
      and consulta.contribuyente_id = comprobante.contribuyente_id
  )
);
