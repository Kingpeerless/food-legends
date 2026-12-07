CREATE TABLE IF NOT EXISTS public.boss_challenges (
  challenge_id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'processing', 'consumed', 'locked')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  processing_until timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > issued_at)
);

CREATE INDEX IF NOT EXISTS boss_challenges_expiry_idx
  ON public.boss_challenges (expires_at);

CREATE INDEX IF NOT EXISTS boss_challenges_status_expiry_idx
  ON public.boss_challenges (status, expires_at);
