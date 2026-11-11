alter table public.clientes
  add column if not exists tipo_declaracion text not null default 'mensual';

update public.clientes
set tipo_declaracion = 'mensual'
where tipo_declaracion is null
   or tipo_declaracion not in ('mensual', 'semestral', 'anual');

alter table public.clientes
  drop constraint if exists clientes_tipo_declaracion_check,
  add constraint clientes_tipo_declaracion_check
    check (tipo_declaracion in ('mensual', 'semestral', 'anual'));

notify pgrst, 'reload schema';
