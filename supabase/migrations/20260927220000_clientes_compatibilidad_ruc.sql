do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'clientes'
      and column_name = 'nombre'
  ) then
    execute 'alter table public.clientes alter column nombre drop not null';
  end if;
end $$;

drop index if exists public.clientes_usuario_ruc_unique;
create unique index clientes_usuario_ruc_unique
  on public.clientes (usuario_id, ruc);
