# Play Task Exchange: adding a freemium-style benefit

Beehive has one private task/coin exchange, not separate chore mechanics in each
game. **Only the existing Gem Vault adapter currently sells assistance.** Cryptograms
share real-task candidate selection, not the paid-assistance mechanic; their solved
message, task actions, creative generation and bonus remain unchanged.

## Server adapter (trusted code)

- Game wrappers authenticate the owner, validate the game/puzzle/benefit against
  their own authoritative data, and decide the price, number of offers, eligibility
  for a boost, and reward implications. Never expose a generic RPC accepting a
  client-chosen game, task, coin price, or entitlement. The shared SQL functions
  and tables are private, with no client or service-role execute/read grants.
- Use a stable game key (e.g. `gem-vault`) plus a stable instance ID. On successful
  puzzle registration call `bee.play_task_reserve(owner, game, instance, location,
  count)` (1–16 offers). It snapshots unique real tasks/Possibilities, even an
  empty pool, and returns ordered `[{slot,title,difficulty}]`. Repeat calls return
  the same offer set; no task is created or changed during selection.
- Return `bee.play_task_offers_for(owner, game, instance)` with normal game status.
  The batch's location is frozen. The existing shared browser preference provides
  Florence, Williamsburg and Anywhere (Both/unassigned available where appropriate).
- In the one game entitlement transaction, acquire `bee.play_exchange_lock(owner)`
  before the owner pet row/game receipt lock. Recheck whether the benefit was
  already granted; if so return the existing receipt, never charge again.
  For task redemption call `bee.play_task_redeem(owner, game, instance, slot)`;
  for the coin alternative return the current server-defined price in game status,
  display it in the confirmation, and require that quote on a purchase. Use
  `bee.play_spend_coins(owner, cost, reason, expected_cost)` (private, validated
  against the real server price). A stale quote must reject without a debit;
  never trust a client-chosen cost. An existing entitlement retry still returns
  the receipt without a second charge. Record the game benefit in **the same transaction**.
  If the entitlement cannot be granted the completion/debit rolls back as well.
  The coin helper locks the shared pet row before checking the real ledger balance;
  it does not itself know game receipt identity or make a debit idempotent.
- Task redemption revalidates the fixed offer, uses standard task activation and
  completion, honors already-completed-since-offer work, and uniquely records the
  completed task ID across all boost games. Undoing the normal task does not undo
  the game entitlement. Stale offers do not reroll. Retention keeps redeemed task
  links. No generative model needed.
- A future game may use the common `bee.play_task_candidates(owner, location,
  policy)` pool independently of exchanges. Existing policies are `boost`
  (Tiny/Medium, actionable due/planned date, chosen property, rated active
  Possibilities) and `cryptogram` (undated non-recurring open small tasks,
  cipher-compatible title, tiny neutral-property cleaning fallback). Cryptogram
  quest selection retains its seeded priority and seven-day source cooldown.
  Do not make a game conform to another game's policy just to share code.

## Browser adapter

Use `createPlayTaskLocation` from `js/play-task-location.js` (already created by the
main Play shell) to snapshot the location when starting a new instance.
`js/play-task-exchange.js` provides the accessible offer/confirmation panel:
mount it in a `<div class="play-task-exchange">` using a unique game prefix, and
pass the current offer, game caption/benefit text, coin price, availability and
busy state to `paint`. Wire task/confirm/cancel callbacks to the game's own
controller. Use `playTaskOffers` for cached receipt validation. Use textContent,
not HTML, for task titles. The panel never completes or spends anything by itself.

The browser must keep puzzle moves, proof, receipt sync and reward rules specific
to each title. Add test fixtures for failed/retried actions, owner isolation,
cross-game task reuse and the actual benefit. Preserve existing puzzle saves.
