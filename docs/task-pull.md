# Shared task pull

One task engine has three selection modes. Direct existing pulls use live
owner-scoped task/Possibility records, existing weighted sampling (overdue 3×,
Anytime 1.5×), property and size eligibility, excluding creative tasks from the
direct route. Timed recurring tasks (a recurrence rule plus a due timestamp)
are eligible for game menus only after the actual due instant, not merely on
the same calendar day. Shared eligibility also rechecks linked redemption;
ordinary nonrecurring dated tasks retain their existing policy. Generated
choices must not reinvent scheduled pet meals. Generated pulls get a bounded current context of all active
Possibilities and open tasks (exact-count pages, cap 500 each; fail closed if
incomplete), recent completed tasks, suggestions/feedback, and uncertain
situation/work information. The same generation prompt, provider, collision,
topic cooldown and banned-song/poem guards are shared. Broad creative
Possibilities and their notes can inspire genuinely specific new tasks.

- **Mixed Beemium** uses an independent 30% roll per task slot, 70% direct.
  A three-offer menu averages 0.9 generated slots; one batched upstream call
  if any slots need it. Direct fallback choices are reserved first. A missing
  or invalid generated item leaves its direct choice unchanged.
- **Cryptogram/Acrostic** call generated mode on the existing 12% quest draw.
  A model may select an eligible source by numbered reference (title/size
  preserved) or invent a small useful task, with Kae's detail and an original
  encoded message; deterministic wrapping is used only when the generated
  message fails text validation. No extra clue
  call; a failed quest draw becomes a non-task local puzzle. Existing
  personal/quest rate limits remain. Existing issues are unchanged.
- **Three Things** shares the same context, generator and validation, keeping
  the ten-position 40% existing / 30% purposeful / 30% playful cycle. A
  linked open task retains its task ID, and a missing direct pick uses a
  purposeful generation. Replace and feedback semantics stay intact.

The browser calls the authenticated task-pull Edge adapter after a new menu or
reroll receipt, before rendering choices. Only service-role task_pull_begin
and task_pull_finish may augment a reserved owner/game/instance/version. SQL
uses the shared owner lock, confirms the benefit is still pending, claims the
attempt before provider access, validates exact source identity and version,
and atomically swaps validated options; the menu version increases to prevent
a stale tap from completing different work. Failed or unavailable generation
leaves the ordinary menu, without charging extra. Existing saved menus remain
unchanged. A retry cannot make another call on the same generation attempt.
The adapter cannot grant a benefit or spend coins.

Linked choices retain their actual source IDs and ordinary rewards; a novel
choice becomes an ordinary Kae-origin task only on explicit Confirm done, in
the same existing transaction that grants the benefit. A generated quote
quest likewise waits for a decoded board and explicit choice. Existing tasks,
catalog ratings, history and reward receipts are preserved. No new log or
background process. The generated detail initially shown alongside the title
is not itself a task completion. Eligibility and duplicate checks are repeated
at redemption; only the actual existing game RPC may complete/spend.

Deploy additive migration, then the task-pull, cryptogram and Three Things Edge
functions with shared sources, then matching verified web assets. Verify
anonymous requests are denied; never test by making a real paid generation
call or real task completion. Restore old Edge/web sources for rollback,
keep additive schema/history and generated records.
