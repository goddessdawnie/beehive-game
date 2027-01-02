# Beehive

Private, mobile-friendly task-and-companion game featuring Kae, a fictional dragon. Live site: https://goddessdawnie.github.io/beehive-game/

## Source of truth

- **GitHub Pages:** `index.html` contains the browser markup and much of the application logic; styles are in `css/beehive.css`, with the game registry in `js/game-registry.js`. No build system or framework. See [AGENTS.md](AGENTS.md) for the maintainer map.
- **Supabase:** persistent user/game state, authenticated database RPCs and DeepSeek-backed Edge Functions.
- **Notion:** operating instructions for the existing scheduled Chat Bee and Work Bee passes. Notion is *not* a second task database.
- **DeepSeek:** generates dialogue, optional Three Things suggestions, and selected cryptogram messages. The LLM has no direct database write tools; server code decides what is read or saved.

## Important data paths

- Tasks: `tasks` → authenticated `complete_task_with_notes` / `set_task_status` → `reward_ledger` and recurring task handling.
- Catalog: `activity_catalog`, `activity_log`; Three Things catalog matches retain `activity_id` on the resulting task.
- Kae: `character_profiles.character_card` is his voice/personality source. `kae-chat` receives selected estate facts and conversation history; `kae-ambient` produces a brief, independent observation. `pet_state` holds comfort.
- Treasury: `reward_shop`, `kae_inventory`, `reward_requests`; `purchase_kae_reward` performs an atomic purchase.
- Play: the 8 AM Bee upserts yesterday’s verified answer into `wordle_latest_answer` without earning a reward. Saving a completed Wordle in the app atomically awards two coins once per owner/puzzle date, through `save_wordle_completion`. The optional in-progress Wordle helper filters an independent lexicon from a checked screenshot or entered guesses, using the shared Beemium exchange; repeated queries of the same normalized evidence are free. The old manual pooled claims are retired; historical ledger entries are preserved. Kaedoku, Gem Vault, Cryptograms, Acrostic, Nonogram and Paintworks retain their separate game-specific reward and optional task mechanics. Three Things uses ordinary task rewards.

Task and gift actions improve Kae's comfort; normal time passage reduces it. Comfort bands inform his circumstances but do not dictate his fictional reactions. Ordinary Three Things completions receive task rewards, not additional play-game coins.

## Maintenance boundaries

Use Supabase RPCs for transitions with reward, inventory or recurrence side effects. Do not update task status directly without preserving the same effects. Keep Kae's character card authoritative and his supporting prompts small. Preserve the difference between deployed features and future game ideas. Executable games are installed in source, as listed in `js/game-registry.js`; database records can disable installed games but cannot load new executable games from URLs.

## Play library

- **Three Things**, **Wordle**, **Sudoku**, **Wumpus**, and **2048** are available alongside the newer puzzle games.
- **Kaedoku** (`kaedoku`): original unique-solution dragon territory puzzles, generated on demand with bounded local procedural generation and a pre-generated fallback. Includes 5×5, 7×7, 9×9 and 11×11, deduction hints and hypothesis mode. 9×9 and 11×11 draws target 5% Easy, 15% Moderate, 45% Hard, 15% Fiendish, 15% Nefarious and 5% Diabolical; smaller boards retain the previous four-tier mix. The optional Relaxing toggle draws 60% Easy, 35% Moderate and 5% Hard for future boards. Advanced boards require deeper conditional proofs (see [difficulty](docs/kaedoku-difficulty.md)). The local worker has a ten-second watchdog; the legacy emergency bank avoids recent lookalikes and easier substitutions, retaining the current board if no safe fallback is available. 11×11 generates fresh boards only. No AI calls; progress is saved locally by signed-in owner, with server-validated Hard and Fiendish achievement rewards (both higher tiers retain the existing five-coin Fiendish award).
- **Gem Vault** (`gem-vault`): a gem-sorting puzzle with on-demand solvable boards, selectable difficulties, and undo/restart. Extra compartments cost 50 Beehive coins or completion of a chosen real-world task; unassisted higher-difficulty wins earn more than assisted wins. Board issuance, purchases and win rewards are verified server-side.
- **Kae’s Secret Correspondence** (`cryptogram`): substitution cryptograms with locally encoded quotations, original messages and optionally fresh DeepSeek-written content. One coin per distinct decoded message, with no hint penalty. A small minority reveal optional quests that can be dismissed, added to tasks, or completed for the normal task reward plus an immediate-completion bonus where eligible. Generation has bounded AI budgets and local fallback.
- **Kae’s Acrostic** (`acrostic`): numbered quotation and direct definition clues share letter assignments in both directions. Seeded vocabulary selection covers every quotation letter; fresh messages reuse the existing bounded AI generator and one-coin, per-message receipt.

- **Nonograms** (`nonogram`): solve certified binary picture puzzles, reveal full-color pixel art, and earn one coin per first distinct solution. First picture free; subsequent pictures unlock for 50 coins or a selected real task. Free undo/restart, owner-scoped progress and server-verified receipts.
- **Kae’s Paintworks** (`pixel-paint`): select a paint bucket and a matching frontier square; finite paint spreads automatically through adjacent same-color pixels. Four ordered supply columns, hidden reserve buckets, five tray slots, optional temporary rescue for a task or 50 coins, free new pictures/restart, one coin per distinct finished picture. Server-saved 16×16 or 32×32 boards and shared picture replenishment.

- **Kae’s Wumpus Hunt** (`hex-wumpus`): original deterministic six-neighbor hex caves (169 Challenge, 37 Relaxing; existing 61-chamber saves remain valid). Challenge uses unfiltered random hazard counts, with genuine uncertain routes, a pannable camera and rare discoveries: roaming Minnie protects against bats, rope saves once from a pit, and landmarks add atmosphere. Relaxing retains certified routes. Explore with pit, bat and scent clues, flag suspicions, aim and fire limited arrows. A pit, Wumpus or exhausted arrows loses the hunt. Free fresh caves, optional shared Beemium rescue (one task or configured coin skip), safe random relocation with only Wumpy moved; old scent clues expire, geography remains. No AI for cave generation; owner-local saves, quiet visual effects and selective haptics.

The [shared Play Task Exchange](docs/play-task-exchange.md) offers up to three eligible tasks for an unlock, with an optional 10-coin reroll when alternative tasks are available. The [shared picture grid library](docs/picture-grid-library.md) supplies reusable, licensed, deterministic color grids and binary nonogram certification for this game and future games and pattern tools. Dealing the last unseen picture triggers a bounded background refill of the shared library, without an AI call.

The puzzle games are ad-free; coins are part of the shared Beehive economy, not real-money purchases.

The repository includes automated database/regression tests, native PostgreSQL overlap and authenticated HTTP checks, and mocked mobile/desktop browser smoke tests. Real signed-in Android acceptance remains complementary to CI.

## Bee plugin development

The private **Bee** plugin source is in `plugins/bee/`. Its backend functions `bee.read` and `bee.command` and corresponding website compatibility changes were deployed, tested and merged in [PR #1](https://github.com/goddessdawnie/beehive-game/pull/1). The private plugin is installed in the user's account; do not create another plugin for routine updates. See [Bee validation and compatibility notes](docs/bee-plugin/VALIDATION.md) and the Notion roadmap for current status. Future changes must start from current `main` and preserve shared task transition/rewards, recurrence, timers and game registry behavior.

Run `npm ci --ignore-scripts && npm test` for standard regressions, `npm run test:browser` with Playwright Chromium for mocked phone/desktop checks, and `npm run test:postgres` only using its documented isolated test environment. These checks are also run in GitHub Actions on pull requests.
