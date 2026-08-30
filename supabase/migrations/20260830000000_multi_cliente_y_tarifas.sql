-- ============================================================
-- SYSCONSA · Multi-cliente por RUC + tarifas de IVA dinámicas
-- ============================================================

-- ============================================
-- 1. BORRADORES: uno por (usuario, cliente_ruc)
-- ============================================
alter table borradores_analisis drop constraint borradores_analisis_pkey;
alter table borradores_analisis add column cliente_ruc text not null default '';
alter table borradores_analisis add primary key (usuario_id, cliente_ruc);

-- ============================================
-- 2. FACTURAS_SRI: se etiquetan por cliente
-- ============================================
alter table facturas_sri add column if not exists cliente_ruc text;
create index if not exists idx_facturas_cliente on facturas_sri(usuario_id, cliente_ruc);

-- Único por cliente, no solo por usuario: dos clientes distintos del mismo
-- contador podrían compartir una clave de acceso si algo raro pasara, pero
-- lo importante es que la MISMA factura del MISMO cliente nunca se duplique.
alter table facturas_sri drop constraint if exists facturas_sri_usuario_clave_unique;
alter table facturas_sri add constraint facturas_sri_usuario_cliente_clave_unique
  unique (usuario_id, cliente_ruc, clave_acceso);

-- ============================================
-- 3. IMPUESTOS POR TARIFA (reemplaza el desglose fijo 0%/15%)
-- ============================================
create table if not exists facturas_impuestos (
  id uuid default gen_random_uuid() primary key,
  factura_id uuid references facturas_sri(id) on delete cascade,
  tarifa decimal(5,2) not null,        -- 0.00, 5.00, 12.00, 14.00, 15.00
  base_imponible decimal(12,2) not null default 0,
  valor decimal(12,2) not null default 0,
  calculado_en timestamptz not null default now()
);
create index if not exists idx_impuestos_factura on facturas_impuestos(factura_id);
create unique index if not exists idx_impuestos_factura_tarifa on facturas_impuestos(factura_id, tarifa);

alter table facturas_impuestos enable row level security;

create policy "visible si la factura padre es visible"
on facturas_impuestos for select
using (
  exists (
    select 1 from facturas_sri f
    where f.id = factura_id
      and (f.usuario_id = auth.uid() or es_superadmin_actual())
  )
);

-- ============================================
-- 4. FACTURAS_TOTALES se simplifica: solo importe total y retenciones
--    (el desglose de IVA por tarifa ahora vive en facturas_impuestos)
-- ============================================
alter table facturas_totales drop column if exists subtotal_0;
alter table facturas_totales drop column if exists subtotal_iva;
alter table facturas_totales drop column if exists valor_iva;

-- ============================================
-- 5. PRODUCTOS (los 3 primeros ya viven en facturas_detalle, sin cambios,
--    pero confirmamos el orden de inserción para que la UI tome los primeros 3)
-- ============================================
-- (no requiere cambio de esquema, solo se usa LIMIT 3 en el frontend/consulta)