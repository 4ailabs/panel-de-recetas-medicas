-- =====================================================================
-- Da acceso al panel a un usuario ya creado en Supabase Auth.
-- 1. Supabase → Authentication → Users → Add user (correo + contraseña).
-- 2. Reemplaza el correo abajo y ejecuta en el SQL Editor.
-- (Se puede ejecutar antes de 20261209_01: crea la tabla si no existe.)
-- =====================================================================
create table if not exists public.app_staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_staff enable row level security;
revoke all on public.app_staff from anon, authenticated;

insert into public.app_staff (user_id)
select id from auth.users where email = lower('CORREO@EJEMPLO.COM')
on conflict do nothing
returning user_id;  -- si no devuelve una fila, el correo no existe en Auth
