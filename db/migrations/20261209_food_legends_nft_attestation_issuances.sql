-- One issuance per recipient and verified run, enforced atomically by unique keys.
CREATE TABLE IF NOT EXISTS public.food_legends_nft_attestation_issuances (
  recipient text PRIMARY KEY
    CHECK (recipient ~ '^0x[0-9a-f]{40}$'),
  challenge_id uuid NOT NULL UNIQUE
    REFERENCES public.boss_verified_runs (challenge_id),
  nonce numeric(78, 0) NOT NULL UNIQUE
    CHECK (nonce >= 0),
  deadline bigint NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now()
);

-- Store the exact signed payload so a retry can recover it after a lost HTTP
-- response or client reload. Existing records remain NULL and fail closed.
ALTER TABLE public.food_legends_nft_attestation_issuances
  ADD COLUMN IF NOT EXISTS signature text;
