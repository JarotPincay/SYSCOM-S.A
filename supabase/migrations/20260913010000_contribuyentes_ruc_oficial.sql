-- Entidad única del contribuyente consultado oficialmente en el SRI.
create table if not exists public.contribuyentes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  ruc text not null,
  razon_social text,
  estado text,
  actividad_principal text,
  tipo_contribuyente text,
  regimen text,
  categoria text,
  obligado_contabilidad text,
  agente_retencion text,
  contribuyente_especial text,
  fecha_inicio_actividades date,
  fecha_actualizacion date,
  fecha_cese_actividades date,
  fecha_reinicio_actividades date,
  datos_oficiales jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now(),
  unique (usuario_id, ruc)
);

alter table public.contribuyentes enable row level security;

drop policy if exists "usuario ve sus contribuyentes" on public.contribuyentes;
create policy "usuario ve sus contribuyentes"
on public.contribuyentes for select
using (usuario_id = auth.uid() or es_superadmin_actual());

alter table public.borradores_analisis
  add column if not exists contribuyente_id uuid references public.contribuyentes(id);

alter table public.facturas_sri
  add column if not exists contribuyente_id uuid references public.contribuyentes(id);

create index if not exists idx_facturas_sri_contribuyente_id
  on public.facturas_sri (contribuyente_id);
