alter table public.facturas_sri
  add column if not exists cliente_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.facturas_sri'::regclass
      and conname = 'facturas_sri_cliente_id_fkey'
  ) then
    alter table public.facturas_sri
      add constraint facturas_sri_cliente_id_fkey
      foreign key (cliente_id) references public.clientes(id) on delete set null;
  end if;
end $$;

alter table public.comprobantes_facturador
  add column if not exists cliente_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.comprobantes_facturador'::regclass
      and conname = 'comprobantes_facturador_cliente_id_fkey'
  ) then
    alter table public.comprobantes_facturador
      add constraint comprobantes_facturador_cliente_id_fkey
      foreign key (cliente_id) references public.clientes(id) on delete set null;
  end if;
end $$;

alter table public.consultas_facturador
  add column if not exists totales_mensuales jsonb not null default '{}'::jsonb;

create index if not exists facturas_sri_cliente_fecha_idx
  on public.facturas_sri (cliente_id, fecha_emision desc);
create index if not exists comprobantes_facturador_cliente_fecha_idx
  on public.comprobantes_facturador (cliente_id, fecha_emision desc);
create index if not exists consultas_facturador_cliente_consultado_idx
  on public.consultas_facturador (cliente_id, consultado_en desc);

update public.clientes as cliente
set contribuyente_id = (
  select contribuyente.id
  from public.contribuyentes as contribuyente
  where contribuyente.usuario_id = cliente.usuario_id
    and contribuyente.ruc = cliente.ruc
  limit 1
)
where cliente.contribuyente_id is null
  and cliente.ruc is not null
  and exists (
    select 1
    from public.contribuyentes as contribuyente
    where contribuyente.usuario_id = cliente.usuario_id
      and contribuyente.ruc = cliente.ruc
  );

update public.facturas_sri as factura
set cliente_id = (
  select cliente.id
  from public.clientes as cliente
  where cliente.usuario_id = factura.usuario_id
    and (
      (
        factura.contribuyente_id is not null
        and cliente.contribuyente_id = factura.contribuyente_id
      )
      or (
        factura.contribuyente_ruc is not null
        and cliente.ruc = factura.contribuyente_ruc
      )
    )
  order by (
    factura.contribuyente_id is not null
    and cliente.contribuyente_id = factura.contribuyente_id
  ) desc, cliente.activo desc
  limit 1
)
where factura.cliente_id is null
  and exists (
    select 1
    from public.clientes as cliente
    where cliente.usuario_id = factura.usuario_id
      and (
        (
          factura.contribuyente_id is not null
          and cliente.contribuyente_id = factura.contribuyente_id
        )
        or (
          factura.contribuyente_ruc is not null
          and cliente.ruc = factura.contribuyente_ruc
        )
      )
  );

update public.comprobantes_facturador as comprobante
set cliente_id = (
  select cliente.id
  from public.clientes as cliente
  where cliente.usuario_id = comprobante.usuario_id
    and cliente.contribuyente_id = comprobante.contribuyente_id
  order by cliente.activo desc
  limit 1
)
where comprobante.cliente_id is null
  and comprobante.contribuyente_id is not null
  and exists (
    select 1
    from public.clientes as cliente
    where cliente.usuario_id = comprobante.usuario_id
      and cliente.contribuyente_id = comprobante.contribuyente_id
  );

update public.consultas_facturador as consulta
set cliente_id = (
  select cliente.id
  from public.clientes as cliente
  where cliente.usuario_id = consulta.usuario_id
    and cliente.contribuyente_id = consulta.contribuyente_id
  order by cliente.activo desc
  limit 1
)
where consulta.cliente_id is null
  and consulta.contribuyente_id is not null
  and exists (
    select 1
    from public.clientes as cliente
    where cliente.usuario_id = consulta.usuario_id
      and cliente.contribuyente_id = consulta.contribuyente_id
  );

create or replace function public.vincular_registros_contables_cliente()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  contributor_id uuid := new.contribuyente_id;
begin
  if contributor_id is null and new.ruc is not null then
    select contribuyente.id
    into contributor_id
    from public.contribuyentes as contribuyente
    where contribuyente.usuario_id = new.usuario_id
      and contribuyente.ruc = new.ruc
    limit 1;
  end if;

  update public.facturas_sri as factura
  set cliente_id = new.id
  where factura.usuario_id = new.usuario_id
    and factura.cliente_id is null
    and (
      (
        contributor_id is not null
        and factura.contribuyente_id = contributor_id
      )
      or (
        new.ruc is not null
        and factura.contribuyente_ruc = new.ruc
      )
    );

  if contributor_id is not null then
    update public.comprobantes_facturador
    set cliente_id = new.id
    where usuario_id = new.usuario_id
      and cliente_id is null
      and contribuyente_id = contributor_id;

    update public.consultas_facturador
    set cliente_id = new.id
    where usuario_id = new.usuario_id
      and cliente_id is null
      and contribuyente_id = contributor_id;
  end if;

  return new;
end;
$$;

drop trigger if exists clientes_vincular_registros_contables on public.clientes;
create trigger clientes_vincular_registros_contables
after insert or update of usuario_id, contribuyente_id, ruc
on public.clientes
for each row
execute function public.vincular_registros_contables_cliente();

notify pgrst, 'reload schema';
