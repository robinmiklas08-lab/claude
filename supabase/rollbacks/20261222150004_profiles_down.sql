-- Removes everything 0004 created. Auth accounts (auth.users) and the catalogue are not touched.
-- Profiles are people's data: when any exist, this stops unless the same session confirmed it first with
--   set resto.confirm_drop_profiles = 'yes';
-- Everything is ONE statement on purpose. It either happens completely or not at all, also when psql runs the file
-- without --single-transaction and ON_ERROR_STOP. Do not split it.
do $$ begin
  lock table public.profiles in access exclusive mode;  -- nobody can add a profile after the check
  if exists (select 1 from public.profiles) and current_setting('resto.confirm_drop_profiles', true) is distinct from 'yes' then
    raise exception 'public.profiles is not empty. Nothing was removed. Read the note at the top of this file.';
  end if;
  drop table public.profiles;
  drop function private.forbid_profile_identity_change();
  drop function private.normalize_profile();
end $$;
