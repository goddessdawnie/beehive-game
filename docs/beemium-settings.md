# Beemium: one balance configuration

The private single-row `bee.beemium_settings` is authoritative for shared game assistance:
skip 50 coins; reroll 10; mixed generated slot chance 30%; menu size 3; overdue
weight 3; Anytime weight 1.5; quote quests 12 per 100 draws. Values are validated
by database constraints. The settings have no authenticated, anon or service-role
table-write grant. An authorized Bee with administrative SQL access can change
one value after Dawn approves the new balance; read back `public.beemium_policy()`
under authenticated user context to confirm. No redeploy needed.

Example (not a request to change the live value):
```sql
update bee.beemium_settings set skip_cost = 50 where singleton;
```

All existing paid-assistance games read costs and issue authoritative quotes in
their own trusted adapter; stale prices reject safely; already successful
reroll request IDs replay even if the price has changed. Menu size (1–8) is
frozen when a menu is reserved. Rerolls keep its actual slots, not the new
default. Two-compartment Vaults reserve twice the configured size and keep
their original slot allocation at size three. Mixed selection and weights
apply at the next reservation/reroll, not to already displayed choices.
Quote games read the settings at the next fresh shared 100-card deck, leaving
in-progress decks intact. Failed reads use the prior safe 12% default; offline
content remains deterministic. Forced-generated quote tasks and Three Things'
40/30/30 mode remain intentional overrides. Existing eligibility, rewards,
task source checks, receipt identity, and game-specific proof are unchanged.

Deploy the migration before the matching versioned web assets; no Edge
deployment required. Do not alter settings in production until Dawn approves
the particular balance change. No new paid gates or price changes in this
release.
