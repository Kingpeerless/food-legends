-- Existing verified runs predate explicit achievement verification and must
-- remain ineligible for NFT claims until a future trusted verification exists.
ALTER TABLE public.boss_verified_runs
  ADD COLUMN IF NOT EXISTS challenge text,
  ADD COLUMN IF NOT EXISTS configuration_id text,
  ADD COLUMN IF NOT EXISTS boss_defeated boolean,
  ADD COLUMN IF NOT EXISTS no_damage boolean;

-- Nullable additions intentionally leave historical records unknown.
CREATE INDEX IF NOT EXISTS boss_verified_runs_flawless_claim_idx
  ON public.boss_verified_runs (wallet_address, verified_at)
  WHERE boss_defeated IS TRUE
    AND no_damage IS TRUE
    AND replay_version = 1
    AND challenge = 'giant-barbell-arcade-v1'
    AND configuration_id = 'burger-standard-arcade-no-upgrades-flat-v1';
