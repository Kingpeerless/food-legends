# JUNK FOOD WORLD database production migration runbook

This runbook describes repository migration dependencies; it does not establish
which migrations have been applied to any database. Before production work,
reconcile the authoritative database migration ledger and inspect the target
schema. Do not infer migration status from filenames or this repository.

## Explicit dependency-safe order

For a fresh database, apply the following sequence. `survival_scores` is
independent of the boss schema and can be applied after its required role exists.

1. `20261207_boss_challenges.sql` — creates `public.boss_challenges`.
2. `20261207_boss_challenge_wallet_binding.sql` — only after its historical-row
   preflight below is satisfied.
3. `20261207_boss_verified_runs.sql` — creates `public.boss_verified_runs`.
4. `20261207_survival_scores.sql` — independent; requires the
   `fl_challenge_api` role because it grants privileges to it.
5. `20261208_boss_verified_achievements.sql` — alters `boss_verified_runs`.
6. `20261209_food_legends_nft_attestation_issuances.sql` — references
   `boss_verified_runs` and adds the issuance `signature` column.
7. `20261210_fl_challenge_api_permissions.sql` — verifies the role and all four
   tables exist, then grants the current stores' minimum table permissions.

The repository contains no migration runner or migration ledger, so this is a
manual dependency order, not a claim about actual execution order. In
particular, a naive lexical ordering places
`20261207_boss_challenge_wallet_binding.sql` before
`20261207_boss_challenges.sql`, which fails on a fresh database. Use the
organization's migration mechanism and authoritative ledger; do not rename or
rewrite existing migrations to change apparent order.

## Wallet-binding historical-row blocker

`20261207_boss_challenge_wallet_binding.sql` adds `wallet_address TEXT NOT NULL`
without a default or backfill. It fails if `boss_challenges` already contains
rows. The prior challenge schema stores a token hash, not a recoverable wallet
address, so do not assign wallet identity to historical records by assumption.

Before applying it, operators must:

1. Check the authoritative migration ledger and current table definition to
   determine whether this migration already ran. Do not rerun it blindly; its
   `ADD COLUMN` and constraint additions are not idempotent.
2. Read-only inspect the row count and statuses, including active/unexpired and
   processing rows, during a maintenance window.
3. Establish a documented, independently verified backfill if trustworthy
   wallet data exists outside this table. Otherwise wait for/resolve outstanding
   challenges under an approved retention procedure and confirm the table is
   empty before applying the `NOT NULL` addition.
4. Take the approved backup/snapshot and validate the plan against a production-
   like copy before the production change.

Do not delete or rewrite historical rows merely to make the migration pass.
No database was queried for this runbook, so the production row count and
applicability are unknown.

## Grants migration prerequisites and scope

Before `20261210_fl_challenge_api_permissions.sql`, create/confirm role
`fl_challenge_api` through the approved role-management process and apply all
four prerequisite table migrations. The grants migration raises an exception
if the role, `public` schema, or any required table is missing; it never skips
a grant. Apply it only after checking the migration ledger.

It grants schema `USAGE` and:

| Table | Grants | Store operations |
| --- | --- | --- |
| `public.boss_challenges` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | Issue, lookup, claim/release, consume challenges, expired-row cleanup |
| `public.boss_verified_runs` | `SELECT`, `INSERT` | Persist verified runs; leaderboard and eligibility reads |
| `public.food_legends_nft_attestation_issuances` | `SELECT`, `INSERT`, `UPDATE` | Atomic issue, recover, and renew expired attestation |
| `public.survival_scores` | `SELECT`, `INSERT` | Submit and retrieve wallet-signed Survival scores |

`DELETE` is granted only on `boss_challenges`, for its best-effort expired-row
cleanup. No `DELETE` is granted on verified runs, attestation issuances, or
Survival scores. No `UPDATE` or `DELETE` is granted on verified runs or Survival
scores. The existing Survival migration also grants `SELECT`/`INSERT` and revokes
`PUBLIC` privileges on that table; this new migration does not change other
roles' privileges or RLS settings.

## Post-application verification

Using an approved read-only database session, verify effective privileges for
`fl_challenge_api` (and confirm the application connection uses that role):

```sql
SELECT
  has_schema_privilege('fl_challenge_api', 'public', 'USAGE') AS public_usage,
  has_table_privilege('fl_challenge_api', 'public.boss_challenges', 'SELECT') AS challenge_select,
  has_table_privilege('fl_challenge_api', 'public.boss_challenges', 'INSERT') AS challenge_insert,
  has_table_privilege('fl_challenge_api', 'public.boss_challenges', 'UPDATE') AS challenge_update,
  has_table_privilege('fl_challenge_api', 'public.boss_challenges', 'DELETE') AS challenge_delete,
  has_table_privilege('fl_challenge_api', 'public.boss_verified_runs', 'SELECT') AS runs_select,
  has_table_privilege('fl_challenge_api', 'public.boss_verified_runs', 'INSERT') AS runs_insert,
  has_table_privilege('fl_challenge_api', 'public.food_legends_nft_attestation_issuances', 'SELECT') AS issuance_select,
  has_table_privilege('fl_challenge_api', 'public.food_legends_nft_attestation_issuances', 'INSERT') AS issuance_insert,
  has_table_privilege('fl_challenge_api', 'public.food_legends_nft_attestation_issuances', 'UPDATE') AS issuance_update,
  has_table_privilege('fl_challenge_api', 'public.survival_scores', 'SELECT') AS survival_select,
  has_table_privilege('fl_challenge_api', 'public.survival_scores', 'INSERT') AS survival_insert,
  has_table_privilege('fl_challenge_api', 'public.survival_scores', 'UPDATE') AS survival_update,
  has_table_privilege('fl_challenge_api', 'public.survival_scores', 'DELETE') AS survival_delete;
```

Expected: all granted privileges above are true; `survival_update` and
`survival_delete` are false absent separate approved grants. Also inspect the
target database's RLS state and policies; this migration deliberately does not
change them:

```sql
SELECT n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity
FROM pg_catalog.pg_class AS c
JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'boss_challenges', 'boss_verified_runs',
    'food_legends_nft_attestation_issuances', 'survival_scores'
  );

SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_catalog.pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'boss_challenges', 'boss_verified_runs',
    'food_legends_nft_attestation_issuances', 'survival_scores'
  );
```

If RLS is enabled, confirm that existing policies permit these server operations
for the application role. Do not disable RLS or invent policies as part of this
grants migration. Record the observed schema, grants, RLS/policy state, and
applied migration identifiers in the deployment record.
