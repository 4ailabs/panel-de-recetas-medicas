-- =====================================================================
-- 20261209_01_auth_rls.sql
-- Cierra el acceso público a los datos clínicos.
--
-- Antes: cualquiera con la llave pública (anon, incluida en el sitio web)
--        podía leer, modificar y borrar todas las tablas.
-- Después: solo usuarios autenticados que estén en public.app_staff.
--          La página pública de verificación usa la llave service_role
--          desde el servidor (Vercel), que no pasa por RLS.
--
-- NO modifica ni borra datos. Deshacer: 20261209_01_auth_rls.down.sql
-- REQUISITO: aplicar 20261209_02_alta_staff.sql ANTES, o nadie verá datos.
-- =====================================================================
begin;

-- 1. Lista de personas autorizadas (no accesible desde la API pública)
create table if not exists public.app_staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_staff enable row level security;
revoke all on public.app_staff from anon, authenticated;

-- 2. ¿El usuario de la sesión está autorizado?
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_staff where user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- 3. Reemplaza TODAS las políticas existentes por una sola: solo staff.
do $$
declare
  t text;
  r record;
begin
  foreach t in array array[
    'doctors', 'patients', 'prescriptions',
    'prescription_medications', 'prescription_supplements', 'soap_notes',
    'diagnoses', 'symptoms', 'lab_results', 'outcomes', 'rituals'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    for r in
      select policyname from pg_policies where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy %I on public.%I', r.policyname, t);
    end loop;
    execute format(
      'create policy staff_all on public.%I for all to authenticated '
      'using ((select public.is_staff())) with check ((select public.is_staff()))', t);
  end loop;
end $$;

-- 4. Aviso del linter de Supabase: search_path fijo en la función del trigger.
alter function public.update_updated_at_column() set search_path = '';

commit;
