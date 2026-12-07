ALTER TABLE public.boss_challenges
  ADD COLUMN wallet_address text NOT NULL;

ALTER TABLE public.boss_challenges
  ADD CONSTRAINT boss_challenges_wallet_address_check
  CHECK (wallet_address ~ '^0x[0-9a-f]{40}$');

CREATE INDEX IF NOT EXISTS boss_challenges_wallet_expiry_idx
  ON public.boss_challenges (wallet_address, expires_at);
