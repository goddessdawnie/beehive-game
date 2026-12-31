# Kae’s Hidden Pictures (Nonograms)

Each binary puzzle uses one of the certified silhouettes in the shared picture
grid catalog. Fill and X modes permit tap or continuous swipes; Clear removes
marks, and Pan scrolls the enlarged board. Undo is stroke-based, restart is free
on an unfinished board, and progress is saved locally by owner and current
instance. X marks are optional: the exact fill mask determines completion.
Filled cells gradually show their final RGB colors; if a background cell is filled by mistake, it gets a stable color from the picture palette, not an error indicator. Unmarked and X-marked cells never expose their target colors. On solution, the exact full RGB image and title are revealed.
Each clue turns green and underlined when its exact run is correctly placed.
When an entire row or column has the right fill mask, its unknown blanks are
crossed out automatically (including initial zero-clue lines). Undo reverses
the initiating gesture and its new automatic crosses together. Existing saves
keep their fill masks and are normalized without awarding another win. No
timers, AI or external service calls.

The first picture is free. Subsequent pictures require one of a fixed menu of up
to three eligible Tiny/Medium tasks (normal task reward) or 50 coins. Task menu
rerolls cost 10 coins only when new eligible alternatives can be issued. An
unfinished current board remains available until the owner confirms a replacement.
The first verified solution of each distinct picture earns one coin; replaying
a previously solved picture gives no new coin. The first catalog cycle draws
every picture once (unseen before seen), then rotates least recently visited.
Catalog dimensions are 16×16 initially.

The private `bee.nonogram_catalog` mask is copied from the reviewed static
asset data and verified against it by tests. Adding new certified assets requires
updating the matching authoritative SQL catalog in an additive migration.
The browser receives an asset ID/category only after entitlement. Static public
assets are naturally inspectable; the UI reveals artwork only on cells the player
chooses to fill, and displays per-run confirmation without revealing unmarked target colors or the title before solution. The authoritative RPC accepts only
authenticated-owner actions (`status`, `prepare`, `task`, `buy`, `reroll`, `claim`),
not arbitrary pictures or amounts. One current progress row and one pending
instance per owner, plus a per-picture seen/solved record, bound retained
game-specific state. Shared redeemed task links remain intact; unused offers
are retired on successful unlock. Task or coin entitlement, owner progress and
ledger change happen in one transaction. Reroll UUIDs, menu version and quotes
protect against stale selection or duplicate spending.

No additional daily Play claim, independent task creation, private photograph
upload, AI, or printable pattern workflow was introduced.
