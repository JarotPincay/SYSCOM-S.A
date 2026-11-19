create table if not exists public.resumenes_compras_cliente (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  periodo_mes date not null check (date_trunc('month', periodo_mes)::date = periodo_mes),
  comprobantes_count integer not null check (comprobantes_count > 0),
  base_compras numeric(14,2) not null default 0,
  iva_compras numeric(14,2) not null default 0,
  total_compras numeric(14,2) not null default 0,
  retencion_iva numeric(14,2) not null default 0,
  retencion_renta numeric(14,2) not null default 0,
  base_nota_credito numeric(14,2) not null default 0,
  iva_nota_credito numeric(14,2) not null default 0,
  base_nota_debito numeric(14,2) not null default 0,
  iva_nota_debito numeric(14,2) not null default 0,
  detalle_tarifas jsonb not null default '[]'::jsonb
    check (jsonb_typeof(detalle_tarifas) = 'array'),
  actualizado_en timestamptz not null default now(),
  unique (cliente_id, periodo_mes)
);

create index if not exists resumenes_compras_cliente_periodo_idx
  on public.resumenes_compras_cliente (usuario_id, cliente_id, periodo_mes desc);

alter table public.resumenes_compras_cliente enable row level security;

drop policy if exists "usuario lee resumenes de compras de sus clientes"
  on public.resumenes_compras_cliente;
create policy "usuario lee resumenes de compras de sus clientes"
on public.resumenes_compras_cliente for select
using (usuario_id = auth.uid() or es_superadmin_actual());

grant select on public.resumenes_compras_cliente to authenticated;

create or replace function public.guardar_resumenes_compras_cliente(
  p_cliente_id uuid,
  p_claves_acceso text[],
  p_resumenes jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  usuario_actual uuid := auth.uid();
  cliente_objetivo public.clientes%rowtype;
  cantidad_claves integer;
  cantidad_encontrada integer;
  cantidad_guardada integer;
  cantidad_resumida integer;
begin
  if usuario_actual is null then
    raise exception 'Se requiere una sesión autenticada';
  end if;

  select *
  into cliente_objetivo
  from public.clientes
  where id = p_cliente_id
    and usuario_id = usuario_actual
  for update;

  if not found or cliente_objetivo.ruc is null then
    raise exception 'El cliente no existe, no tiene RUC o no pertenece al usuario autenticado';
  end if;

  if coalesce(cardinality(p_claves_acceso), 0) = 0
    or exists (
      select 1
      from unnest(p_claves_acceso) as elemento(clave)
      where elemento.clave !~ '^[0-9]{49}$'
    )
    or coalesce(jsonb_typeof(p_resumenes), 'null') <> 'array'
    or jsonb_array_length(
      case
        when jsonb_typeof(p_resumenes) = 'array' then p_resumenes
        else '[]'::jsonb
      end
    ) = 0 then
    raise exception 'Se requiere una lista válida de comprobantes y resúmenes mensuales';
  end if;

  cantidad_claves := cardinality(p_claves_acceso);
  if cantidad_claves <> (
    select count(distinct elemento.clave)
    from unnest(p_claves_acceso) as elemento(clave)
  ) then
    raise exception 'La lista contiene claves de acceso repetidas';
  end if;

  select coalesce(sum(resumen.comprobantes_count), 0)
  into cantidad_resumida
  from jsonb_to_recordset(p_resumenes) as resumen(
    periodo_mes date,
    comprobantes_count integer
  );
  if cantidad_resumida <> cantidad_claves then
    raise exception 'La cantidad de comprobantes no coincide con los resúmenes enviados';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_resumenes) as resumen(
      periodo_mes date,
      comprobantes_count integer,
      base_compras numeric,
      iva_compras numeric,
      total_compras numeric,
      retencion_iva numeric,
      retencion_renta numeric,
      base_nota_credito numeric,
      iva_nota_credito numeric,
      base_nota_debito numeric,
      iva_nota_debito numeric,
      detalle_tarifas jsonb
    )
    where resumen.periodo_mes is null
      or date_trunc('month', resumen.periodo_mes)::date <> resumen.periodo_mes
      or resumen.comprobantes_count is null
      or resumen.comprobantes_count <= 0
      or coalesce(resumen.base_compras, -1) < 0
      or coalesce(resumen.iva_compras, -1) < 0
      or coalesce(resumen.total_compras, -1) < 0
      or coalesce(resumen.retencion_iva, -1) < 0
      or coalesce(resumen.retencion_renta, -1) < 0
      or coalesce(resumen.base_nota_credito, -1) < 0
      or coalesce(resumen.iva_nota_credito, -1) < 0
      or coalesce(resumen.base_nota_debito, -1) < 0
      or coalesce(resumen.iva_nota_debito, -1) < 0
      or coalesce(jsonb_typeof(resumen.detalle_tarifas), 'null') <> 'array'
  ) then
    raise exception 'Uno o más resúmenes mensuales tienen datos inválidos';
  end if;

  select count(distinct elemento.item->>'claveAcceso')
  into cantidad_encontrada
  from public.borradores_analisis as borrador
  cross join lateral jsonb_array_elements(
    case
      when jsonb_typeof(borrador.datos->'items') = 'array' then borrador.datos->'items'
      else '[]'::jsonb
    end
  ) as elemento(item)
  where borrador.usuario_id = usuario_actual
    and coalesce(
      nullif(borrador.contribuyente_ruc, ''),
      nullif(borrador.cliente_identificacion, ''),
      nullif(borrador.cliente_ruc, '')
    ) = cliente_objetivo.ruc
    and elemento.item->>'claveAcceso' = any(p_claves_acceso);

  if cantidad_encontrada <> cantidad_claves then
    raise exception 'Algunos comprobantes ya no están en los borradores del cliente; actualiza la pantalla';
  end if;

  insert into public.resumenes_compras_cliente (
    usuario_id,
    cliente_id,
    periodo_mes,
    comprobantes_count,
    base_compras,
    iva_compras,
    total_compras,
    retencion_iva,
    retencion_renta,
    base_nota_credito,
    iva_nota_credito,
    base_nota_debito,
    iva_nota_debito,
    detalle_tarifas
  )
  select
    usuario_actual,
    cliente_objetivo.id,
    resumen.periodo_mes,
    resumen.comprobantes_count,
    resumen.base_compras,
    resumen.iva_compras,
    resumen.total_compras,
    resumen.retencion_iva,
    resumen.retencion_renta,
    resumen.base_nota_credito,
    resumen.iva_nota_credito,
    resumen.base_nota_debito,
    resumen.iva_nota_debito,
    resumen.detalle_tarifas
  from jsonb_to_recordset(p_resumenes) as resumen(
    periodo_mes date,
    comprobantes_count integer,
    base_compras numeric,
    iva_compras numeric,
    total_compras numeric,
    retencion_iva numeric,
    retencion_renta numeric,
    base_nota_credito numeric,
    iva_nota_credito numeric,
    base_nota_debito numeric,
    iva_nota_debito numeric,
    detalle_tarifas jsonb
  )
  on conflict (cliente_id, periodo_mes) do update
  set comprobantes_count = public.resumenes_compras_cliente.comprobantes_count + excluded.comprobantes_count,
      base_compras = public.resumenes_compras_cliente.base_compras + excluded.base_compras,
      iva_compras = public.resumenes_compras_cliente.iva_compras + excluded.iva_compras,
      total_compras = public.resumenes_compras_cliente.total_compras + excluded.total_compras,
      retencion_iva = public.resumenes_compras_cliente.retencion_iva + excluded.retencion_iva,
      retencion_renta = public.resumenes_compras_cliente.retencion_renta + excluded.retencion_renta,
      base_nota_credito = public.resumenes_compras_cliente.base_nota_credito + excluded.base_nota_credito,
      iva_nota_credito = public.resumenes_compras_cliente.iva_nota_credito + excluded.iva_nota_credito,
      base_nota_debito = public.resumenes_compras_cliente.base_nota_debito + excluded.base_nota_debito,
      iva_nota_debito = public.resumenes_compras_cliente.iva_nota_debito + excluded.iva_nota_debito,
      detalle_tarifas = public.resumenes_compras_cliente.detalle_tarifas || excluded.detalle_tarifas,
      actualizado_en = now();

  get diagnostics cantidad_guardada = row_count;

  update public.borradores_analisis as borrador
  set datos = jsonb_set(
        borrador.datos,
        '{items}',
        coalesce((
          select jsonb_agg(elemento.item order by elemento.orden)
          from jsonb_array_elements(
            case
              when jsonb_typeof(borrador.datos->'items') = 'array' then borrador.datos->'items'
              else '[]'::jsonb
            end
          ) with ordinality as elemento(item, orden)
          where not (elemento.item->>'claveAcceso' = any(p_claves_acceso))
        ), '[]'::jsonb),
        true
      ),
      updated_at = now()
  where borrador.usuario_id = usuario_actual
    and coalesce(
      nullif(borrador.contribuyente_ruc, ''),
      nullif(borrador.cliente_identificacion, ''),
      nullif(borrador.cliente_ruc, '')
    ) = cliente_objetivo.ruc;

  delete from public.borradores_analisis as borrador
  where borrador.usuario_id = usuario_actual
    and coalesce(
      nullif(borrador.contribuyente_ruc, ''),
      nullif(borrador.cliente_identificacion, ''),
      nullif(borrador.cliente_ruc, '')
    ) = cliente_objetivo.ruc
    and jsonb_array_length(borrador.datos->'items') = 0;

  return cantidad_guardada;
end;
$$;

revoke all on function public.guardar_resumenes_compras_cliente(uuid, text[], jsonb)
  from public, anon;
grant execute on function public.guardar_resumenes_compras_cliente(uuid, text[], jsonb)
  to authenticated;

create or replace function public.reiniciar_contabilidad_cliente(p_cliente_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  usuario_actual uuid := auth.uid();
  cliente_objetivo public.clientes%rowtype;
begin
  if usuario_actual is null then
    raise exception 'Se requiere una sesión autenticada';
  end if;

  select *
  into cliente_objetivo
  from public.clientes
  where id = p_cliente_id
    and usuario_id = usuario_actual
  for update;

  if not found then
    raise exception 'El cliente no existe o no pertenece al usuario autenticado';
  end if;

  delete from public.facturas_sri
  where usuario_id = usuario_actual
    and (
      cliente_id = cliente_objetivo.id
      or (
        cliente_id is null
        and (
          (cliente_objetivo.ruc is not null and cliente_ruc = cliente_objetivo.ruc)
          or (cliente_objetivo.ruc is not null and contribuyente_ruc = cliente_objetivo.ruc)
          or (
            cliente_objetivo.contribuyente_id is not null
            and contribuyente_id = cliente_objetivo.contribuyente_id
          )
        )
      )
    );

  delete from public.comprobantes_facturador
  where usuario_id = usuario_actual
    and (
      cliente_id = cliente_objetivo.id
      or (
        cliente_id is null
        and cliente_objetivo.contribuyente_id is not null
        and contribuyente_id = cliente_objetivo.contribuyente_id
      )
    );

  delete from public.consultas_facturador
  where usuario_id = usuario_actual
    and (
      cliente_id = cliente_objetivo.id
      or (
        cliente_id is null
        and cliente_objetivo.contribuyente_id is not null
        and contribuyente_id = cliente_objetivo.contribuyente_id
      )
    );

  delete from public.resumenes_compras_cliente
  where usuario_id = usuario_actual
    and cliente_id = cliente_objetivo.id;
end;
$$;

revoke all on function public.reiniciar_contabilidad_cliente(uuid) from public, anon;
grant execute on function public.reiniciar_contabilidad_cliente(uuid) to authenticated;

notify pgrst, 'reload schema';
