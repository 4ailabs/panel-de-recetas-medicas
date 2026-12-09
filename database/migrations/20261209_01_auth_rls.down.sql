-- =====================================================================
-- Deshace 20261209_01_auth_rls.sql y vuelve al estado anterior
-- (acceso total con la llave pública). Úsalo solo en emergencia.
-- =====================================================================
begin;

do $$
declare t text;
begin
  -- Tablas originales: tenían RLS con política abierta.
  foreach t in array array[
    'doctors', 'patients', 'prescriptions',
    'prescription_medications', 'prescription_supplements', 'soap_notes'
  ] loop
    execute format('drop policy if exists staff_all on public.%I', t);
    execute format('create policy %I on public.%I for all using (true)',
                   'Enable all operations for ' || t, t);
  end loop;
  -- Tablas clínicas extra: no tenían RLS.
  foreach t in array array['diagnoses', 'symptoms', 'lab_results', 'outcomes', 'rituals'] loop
    execute format('drop policy if exists staff_all on public.%I', t);
    execute format('alter table public.%I disable row level security', t);
  end loop;
end $$;

alter function public.update_updated_at_column() reset search_path;
-- app_staff e is_staff() se conservan: son inofensivas y evitan perder la lista.

commit;
