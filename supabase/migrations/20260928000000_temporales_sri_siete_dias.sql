update public.borradores_analisis AS b
set datos = jsonb_set(
  b.datos,
  '{items}',
  coalesce((
    select jsonb_agg(
      case
        when elemento.item->>'recibidoEn' ~ '^\d{4}-\d{2}-\d{2}T' then elemento.item
        else jsonb_set(elemento.item, '{recibidoEn}', to_jsonb(b.updated_at::text), true)
      end
      order by elemento.orden
    )
    from jsonb_array_elements(
      case
        when jsonb_typeof(b.datos->'items') = 'array' then b.datos->'items'
        else '[]'::jsonb
      end
    ) with ordinality as elemento(item, orden)
  ), '[]'::jsonb),
  true
)
where jsonb_typeof(b.datos->'items') = 'array';

create or replace function public.eliminar_comprobantes_temporales_expirados()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  fecha_limite timestamptz := now() - interval '7 days';
begin
  update public.borradores_analisis AS b
  set datos = jsonb_set(
        b.datos,
        '{items}',
        coalesce((
          select jsonb_agg(elemento.item order by elemento.orden)
          from jsonb_array_elements(
            case
              when jsonb_typeof(b.datos->'items') = 'array' then b.datos->'items'
              else '[]'::jsonb
            end
          ) with ordinality as elemento(item, orden)
          where case
            when elemento.item->>'recibidoEn' ~ '^\d{4}-\d{2}-\d{2}T'
              then (elemento.item->>'recibidoEn')::timestamptz
            else b.updated_at
          end >= fecha_limite
        ), '[]'::jsonb),
        true
      ),
      updated_at = now()
  where exists (
    select 1
    from jsonb_array_elements(
      case
        when jsonb_typeof(b.datos->'items') = 'array' then b.datos->'items'
        else '[]'::jsonb
      end
    ) as elemento(item)
    where case
      when elemento.item->>'recibidoEn' ~ '^\d{4}-\d{2}-\d{2}T'
        then (elemento.item->>'recibidoEn')::timestamptz
      else b.updated_at
    end < fecha_limite
  );

  delete from public.borradores_analisis AS b
  where not exists (
    select 1
    from jsonb_array_elements(
      case
        when jsonb_typeof(b.datos->'items') = 'array' then b.datos->'items'
        else '[]'::jsonb
      end
    ) as elemento(item)
    where case
      when elemento.item->>'recibidoEn' ~ '^\d{4}-\d{2}-\d{2}T'
        then (elemento.item->>'recibidoEn')::timestamptz
      else b.updated_at
    end >= fecha_limite
  );
end;
$$;

revoke all on function public.eliminar_comprobantes_temporales_expirados() from public, anon, authenticated;

select cron.unschedule('limpiar-borradores-abandonados')
where exists (
  select 1 from cron.job where jobname = 'limpiar-borradores-abandonados'
);

select cron.schedule(
  'limpiar-borradores-abandonados',
  '0 * * * *',
  'select public.eliminar_comprobantes_temporales_expirados()'
);
