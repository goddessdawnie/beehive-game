# Play Task Exchange: adding a freemium-style benefit

Beehive has one private task/coin exchange, not separate chore mechanics in each
game. **Gem Vault, Kae’s Hidden Pictures (Nonograms), and Kae’s Paintworks use task/coin unlocks.** Cryptograms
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
  links. Existing-mode choices need no generative model. The mixed mode adds generated choices before display; see [shared task pull](task-pull.md).
- A future game may use the common `bee.play_task_candidates(owner, location,
  policy)` pool independently of exchanges. Existing policies are `boost`
  (Tiny/Medium, actionable due/planned date, chosen property, rated active
  Possibilities) and `cryptogram` (undated non-recurring open small tasks,
  cipher-compatible title, tiny neutral-property cleaning fallback). Cryptogram
  quest selection retains its seeded priority and seven-day source cooldown.
  Do not make a game conform to another game's policy just to share code.
- Boost menus use the same private weighted picker for fresh reservations and
  paid rerolls. Eligible overdue tasks (actual due timestamp elapsed) have a
  3× selection weight; eligible Anytime tasks (no due timestamp and not
  explicitly planned for the current Eastern calendar day) have a 1.5× weight.
  Other eligible tasks and Possibilities keep weight 1. No category is guaranteed:
  this is weighted random sampling without replacement after title deduplication,
  not priority buckets or reserved slots. Eligibility, location and existing
  frozen offers remain unchanged; cryptogram selection is unaffected.

## Browser adapter

Use `createPlayTaskLocation` from `js/play-task-location.js` (already created by the
main Play shell) to snapshot the location when starting a new instance.
`js/play-task-exchange.js` provides the accessible offer/confirmation panel:
mount it in a `<div class="play-task-exchange">` using a unique game prefix, and
pass up to three current `offers`, the game caption/benefit text, coin price,
availability and busy state to `paint`. The task callback receives the
selected offer slot; retain that slot in the controller and pass it as
`selectedSlot` to task confirmation. Wire task/confirm/cancel callbacks to
the game's own controller; send the selected slot only to its game-specific
authoritative RPC. Legacy single `offer` paint input is still supported. Use `playTaskOffers` for cached receipt validation. Use textContent,
not HTML, for task titles. A task selection moves the single confirmation
panel immediately beneath its selected row, focuses the neutral labeled group,
and scrolls it into view once. Confirm is still a separate explicit action;
cancel restores focus to the original offer, and pending requests disable the
actions. Ordinary refreshes and successful unlocks do not force scrolling back.
The panel never completes or spends anything by itself. Stationary single-finger
taps select on touch release, suppressing the compatibility click; scrolling,
multitouch and cancelled gestures do not select. Keyboard and mouse click
remain supported. Confirmation still requires its own explicit action.

The browser must keep puzzle moves, proof, receipt sync and reward rules specific
to each title. Add test fixtures for failed/retried actions, owner isolation,
cross-game task reuse and the actual benefit. Preserve existing puzzle saves.


Gem Vault keeps immutable old offer batches and uses up to three choices per new
compartment. New one-compartment draws reserve slots 1–3. Two-compartment
Diabolical/Nefarious draws reserve slots 1–6; first benefit uses 1/3/4 and second
uses 2/5/6 so older clients and saves continue to use slots 1/2. The new
seven-argument game-specific RPC takes `p_offer_slot` and `p_menu_version` (with null
`p_expected_cost` and `p_reroll_request` for tasks); the existing three- and four-argument
endpoints still work. A stale choice fails without completing or charging;
choose another reserved task or spend the current quote. Insufficient eligible
tasks may mean fewer than three choices; location remains frozen at draw.


### Optional paid menu reroll

A pending benefit may explicitly reroll for 10 coins. The shared panel supports
`onReroll`, `confirmation: 'reroll'`, `canReroll`, `rerollCost`, and
`rerollAffordable`. The game adapter holds the owner exchange and pet row
locks, validates the active pending entitlement, and calls
`bee.play_task_reroll(owner,game,instance,slots,request_uuid,expected_version,expected_cost)`.
The helper only charges when an eligible fresh choice exists; it excludes all
current choices from new picks, fills remaining available spots with eligible
old choices, and changes only the specified benefit's slots. Its owner/game/
instance/request ledger reason makes an already successful request idempotent.
Use a stable UUID on retry, and persist pending receipt metadata locally.
Game status returns `menu_version` and `reroll_cost`; task confirmation calls
`bee.play_task_require_menu_version` before redeeming a new entitlement. A stale
version, including a versionless old client after reroll, cannot redeem a
substituted task. A completed entitlement's retry still restores the receipt.
The original location snapshot and any redeemed task links are retained.

Paintworks reserves three offers only when a sixth leftover bucket cannot fit into the five-slot tray. The server validates the active board/version and pending overflow, then atomically redeems a task or spends 50 coins to put that exact bucket into a temporary non-reusable slot. The slot disappears when emptied. Rerolls use the existing 10-coin menu/version contract. Restart is free, abandons unused offers without removing completed task links or undoing legitimate debits. New pictures are free; source-generated supply has a certified no-rescue witness.

### Kaedoku assistance
Each new teaching deduction and each newly entered Possibilities trial uses the shared
three-task menu (mixed generation, 10-coin reroll, 50-coin skip). Normal moves,
reset, undo, Keep/Discard, new boards and reopening the same paid proof are free.
The local board stores a request identity before contacting the server; the game-specific
authenticated RPC atomically grants assistance on the reserved batch with the task
completion or coin debit. Uncertain redemption is checked using the same receipt before
the board can change. A paid visual proof previews only deterministic deductions;
Apply is one undoable move. Existing active hypothesis saves remain playable. A previously
granted receipt cannot charge twice; unused choices are removed after grant, and unpaid
abandoned menus older than a day are pruned on a new request.
