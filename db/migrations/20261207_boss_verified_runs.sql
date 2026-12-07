-- Keep verified runs independent from the short-lived challenge ledger.
-- Challenge rows are pruned after expiry; leaderboard history must survive that cleanup.
CREATE TABLE IF NOT EXISTS public.boss_verified_runs (
  challenge_id uuid PRIMARY KEY,
  wallet_address text NOT NULL
    CHECK (wallet_address ~ '^0x[0-9a-f]{40}$'),
  ticks integer NOT NULL
    CHECK (ticks BETWEEN 1 AND 7200),
  player_health integer NOT NULL
    CHECK (player_health > 0),
  phase smallint NOT NULL
    CHECK (phase BETWEEN 1 AND 2),
  replay_version smallint NOT NULL
    CHECK (replay_version > 0),
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS boss_verified_runs_rank_idx
  ON public.boss_verified_runs (ticks ASC, player_health DESC, verified_at ASC);

CREATE INDEX IF NOT EXISTS boss_verified_runs_wallet_best_idx
  ON public.boss_verified_runs (wallet_address, ticks ASC, player_health DESC, verified_at ASC);
