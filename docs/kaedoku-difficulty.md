# Kaedoku difficulty
9×9 uses the centrally tunable distribution in `js/kaedoku-generate.js`:
Easy 5%, Moderate 15%, Hard 45%, Fiendish 15%, Nefarious 15%, Diabolical 5%.
5×5 and 7×7 retain the four-tier 5/15/45/35 mix.

The existing unique-solution solver, grading and achievement IDs/reward protocol
are unchanged. Nefarious and Diabolical are refinements of the original Fiendish
grade and award the same five coins. No paid unlock is added; new boards and
abandoning a board remain free. Previous saves retain their issued label.

For 9×9 Fiendish candidates, the challenge evaluator applies ordinary
deductions until stuck. At each impasse it tests all hypothetical dragon
placements, selects the cheapest contradiction (not whatever cell happened
to come first), and counts independent placements and advanced deductions.
Mechanical exclusions after a placement are not scored as independent steps;
locked/common exclusions cost one, Hall-set deductions cost two. Nefarious
requires a proof cost of at least three or cost two with six conditional
eliminations. Diabolical requires proof cost at least four and ten conditional
eliminations. These are reproducible strength proxies for this deduction
engine, not a mathematical proof of minimal human solving effort. Candidates
that would need an opaque complete-solver-only hint on this shortest-proof
path are not issued by the new challenge search.

The advanced generator uses deterministic connected boundary mutation with
original, solver-mined seed families (`js/kaedoku-deep-seeds.js`). Seeds were
mined by growing connected regions around valid placements, annealing
boundary mutations toward a unique solution, then favoring deeper proof
profiles. Each seed is independently validated by tests; no seed is served
directly. Favor seed families distant from recent boards, then mutate,
validate a unique solution, grade the result, reject exact canonical keys and
near-lookalikes (including rotations/reflections), and emit a fresh board.
The ten-second watchdog remains; no weaker board is substituted if the
advanced search fails. Existing paid hints and Possibilities sessions are
unchanged. All generation is local deterministic code.

Run `node scripts/benchmark-kaedoku.mjs` for 100 sequential 9×9 draws,
including 20 Nefarious and 10 Diabolical, with the rolling recent-20 guard
and full prior-key rejection. Wall timings depend on hardware; this is a
development CPU calibration, not a handset guarantee.


Relaxing is an opt-in owner-scoped device preference in
`js/play-preferences.js` (normal by default; future games may reuse it).
Kaedoku's Relaxing button affects the *next* draw only, with 60% Easy,
35% Moderate and 5% Hard, never Fiendish or above. Its safe fallback cannot
escalate above the requested difficulty. This first adopter does not change
other games; neither mode changes existing puzzles, rewards or hint gates.

## 11×11 expansion

The new optional size has 121 cells and 11 named, distinct territories.
Legacy encoded layouts/IDs remain unchanged. Region 10 is encoded as the
single character `a`; `g1:11:<121-character layout>` uses the existing
canonical symmetry/owner receipt contract. No old save migration, new
currency, task charge, or award rate. The existing authenticated achievement
Edge function and service-role claim RPC validate the expanded size.
Hard still pays two coins; Fiendish and above five. Lower grades pay zero.
Ordinary play/new boards remain free; teaching hints and Possibilities use
the same Beemium settings.

11×11 uses original seeded connected-boundary mutation rather than burning
the phone's budget on low-uniqueness random growth. Offline roots were derived
from the project's own original 9×9 shapes by inserting a perimeter, placing
two new corner territories, and mutating boundaries; not imported player
screenshots or finite served levels. The exact roots are forbidden outputs;
each result has a unique solution, one character per cell, canonical ID,
balanced connected regions and minimum 28 boundary-edge distance under every
symmetry from the last 20 boards. Up to three singleton territories are allowed
on 11×11 (eight non-singletons minimum); 9×9 limits remain unchanged.
No 11×11 static fallback: if generation fails, keep the current board and
offer another free attempt.

The six-tier Normal distribution matches 9×9. Large-board Nefarious requires
cost 3 or cost 2 with at least 8 conditional eliminations; Diabolical requires
cost 4+ and at least 13. The larger counts scale the earlier 9×9 thresholds
without treating size alone as difficulty. Relaxing retains the 60/35/5 mix.
Hall group-subset evaluation caches unions by subset, preserving the former
deduction order and meaning while reducing redundant work on large boards.

Run `node scripts/benchmark-kaedoku-large.mjs 60` and
`node scripts/benchmark-kaedoku-large.mjs 30 relaxing`. In the measured
development run all 90 boards were unique, connected, valid and fresh:
60 across all six levels, 30 easy/medium/hard with rolling recent-20 protection.
Nefarious used 10–19 conditional exclusions (proof cost 2–3), Diabolical
13–31 (cost 4); generation maximum 761 ms on this development CPU.
These are engine measurements, not phone timings or human percentile claims.
