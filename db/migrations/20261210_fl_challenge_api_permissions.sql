-- Minimum table privileges required by the current server-side stores.
-- Check every prerequisite before applying any grants; never silently skip.
DO $$
DECLARE
  required_table text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = 'fl_challenge_api'
  ) THEN
    RAISE EXCEPTION 'Required database role fl_challenge_api is missing';
  END IF;

  IF pg_catalog.to_regnamespace('public') IS NULL THEN
    RAISE EXCEPTION 'Required database schema public is missing';
  END IF;

  FOREACH required_table IN ARRAY ARRAY[
    'boss_challenges',
    'boss_verified_runs',
    'food_legends_nft_attestation_issuances',
    'survival_scores'
  ] LOOP
    IF pg_catalog.to_regclass('public.' || required_table) IS NULL THEN
      RAISE EXCEPTION 'Required table public.% is missing', required_table;
    END IF;
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA public TO fl_challenge_api;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.boss_challenges
  TO fl_challenge_api;

GRANT SELECT, INSERT
  ON TABLE public.boss_verified_runs
  TO fl_challenge_api;

GRANT SELECT, INSERT, UPDATE
  ON TABLE public.food_legends_nft_attestation_issuances
  TO fl_challenge_api;

GRANT SELECT, INSERT
  ON TABLE public.survival_scores
  TO fl_challenge_api;
