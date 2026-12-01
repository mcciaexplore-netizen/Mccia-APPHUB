-- Widens the Attendance check-in radius from 200 m to 300 m. Paste the whole file into the SQL Editor of the production database (Supabase,
-- or Neon if DB_DRIVER is not "pg"). Data only: no table or column changes, no migration number used. Safe to run more than once.
--
-- The radius lives INSIDE the office setting (value -> office -> radiusM), not at the top of the row: setting a top-level "radiusM" would
-- change nothing. Only office.radiusM is written; the office's name and position, the office IPs and every other Attendance setting stay
-- as they are. A leftover hand-written office.radius key is removed, because radiusM wins over it anyway.
--
-- The code's default is now 300 m too, so a row with no office setting already uses 300 m.
--
-- BEFORE: see what is there now (and keep it, to go back):
--   SELECT value -> 'office' FROM att_settings WHERE key = 'config';
-- TO GO BACK to 200 m: run this file again with 200 in place of 300.

UPDATE att_settings
SET value = jsonb_set(value, '{office}', ((value -> 'office') - 'radius') || '{"radiusM": 300}'::jsonb)
WHERE key = 'config' AND jsonb_typeof(value -> 'office') = 'object';

-- Afterwards this should return 300 (or no row: no office setting, and the code's default of 300 m applies):
-- SELECT value -> 'office' -> 'radiusM' AS radius_m FROM att_settings WHERE key = 'config';
