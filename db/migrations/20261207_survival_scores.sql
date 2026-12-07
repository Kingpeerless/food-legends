-- Survival standings are separate from verified Giant Barbell challenge records.
-- Scores are signed by the player's X Layer wallet, but are self-reported until a
-- deterministic server-side Survival simulator is implemented.
CREATE TABLE IF NOT EXISTS public.survival_scores (
  run_id uuid PRIMARY KEY,
  wallet_address text NOT NULL
    CHECK (wallet_address ~ '^0x[0-9a-f]{40}$'),
  score integer NOT NULL
    CHECK (score BETWEEN 0 AND 1000000000),
  duration integer NOT NULL
    CHECK (duration BETWEEN 1 AND 36000),
  wave smallint NOT NULL
    CHECK (wave BETWEEN 1 AND 250),
  enemies_defeated integer NOT NULL
    CHECK (enemies_defeated BETWEEN 0 AND 6000),
  signed_at timestamptz NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS survival_scores_rank_idx
  ON public.survival_scores (score DESC, wave DESC, duration ASC, enemies_defeated DESC, submitted_at ASC);

CREATE INDEX IF NOT EXISTS survival_scores_wallet_best_idx
  ON public.survival_scores (wallet_address, score DESC, wave DESC, duration ASC, enemies_defeated DESC, submitted_at ASC);

REVOKE ALL ON TABLE public.survival_scores FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE public.survival_scores TO fl_challenge_api;
