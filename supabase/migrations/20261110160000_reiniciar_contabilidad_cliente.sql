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
end;
$$;

revoke all on function public.reiniciar_contabilidad_cliente(uuid) from public, anon;
grant execute on function public.reiniciar_contabilidad_cliente(uuid) to authenticated;

notify pgrst, 'reload schema';
