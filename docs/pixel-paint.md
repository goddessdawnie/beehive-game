# Kae’s Paintworks
A deterministic strategy puzzle consuming the shared picture library. A picture's
palette index zero is an actual paintable background in this game (otherwise
transparent), with optional authored `paintBackground` or a neutral green.
Native 16×16 starter grids can be enlarged to 32×32; Kae’s original 32×22
prototype artwork is padded to 32×32. New/refilled images are shared, with
separate visited IDs and no payment for a new picture.

The security-definer owner adapter `public.pixel_paint` delegates to private
`bee.pixel_paint`. Its board generator walks a seeded exposure frontier, filling whole same-color
components, then pools paint for separated regions of that color into larger
buckets. A known free solution uses at most four regular tray slots, leaving
one spare. Four independent ordered supply columns preserve first-use order
along that witness; later pours can consume pooled paint in the tray.
Making different region choices can occupy more slots. A pour traverses
orthogonally through matching already-painted pixels without spending paint
on those pixels. Other colors are barriers; the amount still limits the fill.
The bottom two rows start exposed; all other cells become available only
next to filled pixels. A tap on a wrong, locked, or filled cell snaps to the
nearest exposed matching color (distance in grid coordinates, row-major
tie-break); an exact matching tap is never redirected. If no matching cell
is exposed, no move is sent. Lower masked
runs reveal only a count of containers; the head is always visible. Colors
and full picture metadata are returned for display, but undisclosed supply
colors and witness are not returned to the client.

Each pour is one RPC and one atomic persisted revision, no streaming requests
per pixel and no AI. Server rejects inaccessible, mismatched, stale and hidden
bucket moves. Five normal tray slots hold remnants (or deliberately parked
new supply); a sixth pending remnant may be rescued through the shared Play
Task Exchange. One optional 50-coin or real-task rescue creates one temporary
slot for that exact paint, subsequently removed as it empties. A restart
restores the initial deterministic supply without charging (an explicit restart of a legacy board upgrades to pooled supply with the same picture and seed; migration and refresh do not reset active progress); legitimate
previous rescue spends and completed tasks are not refunded. Finishing
awards one coin once per distinct picture. One active state per owner, one
seen row per unique picture, no move log. Version and owner instance checks
make response retries, rapid taps, and multi-device stale actions harmless.

## Linked paint and visual foundations (rules 3)

A new picture (or deliberate restart of a legacy one) groups perceptually
near foreground shades using a deterministic complete-link weighted RGB
threshold. The game paints with representative colors; the underlying
original grid is retained, and all its original shading is revealed on
completion. Blank side columns may be cropped for a portrait-friendly
12×16 or 24×32 layout; square art that would be clipped remains square.
Eight original native 24×32 portraits are seeded in the shared library and preferred when unvisited; the nonogram catalog is unchanged. Selection ranks a bounded unseen shortlist by connected-region balance and
portrait suitability rather than deleting or modifying shared library art.
Large regions are split into finite buckets, and full disconnected regions
can share a bucket. Quantities sum exactly to the play grid.

Linked pairs appear after the first three pictures, with a simpler picture
every fourth level (the first upgraded board introduces links immediately for an experienced player). The two supply members occupy different lanes and may
be at different depths. A pair can only be taken when both are exposed;
a visible link badge or line identifies the partner. Both members pour in
stable ID order from the same drop location, independently snapping to
the nearest currently accessible matching cell. If either has no available
match, its full amount remains. Any left-over paint loses its link as soon
as the pair leaves the supply. One overflowing pair is one rescue
incident, granting a temporary slot for each true surplus bucket. Either
member can be picked, and drag/drop and tap-to-pour remain equivalent.

The seeded generator builds a certified common-drop sequence before
placing linked pairs into separate lanes. Pooled unlinked groups occupy
at most five tray positions together with linked remnants and deliberately parked future buckets along this witness; some linked partners are deliberately drawn before their colors are accessible, giving the player a real tray decision without a forced rescue. Some partners sit behind future single buckets; the certificate includes explicitly parking those buckets when needed. Ordinary players must still
choose which lane to uncover and where to pour. Ice, hammer crates, keys,
and cannons remain future mechanics. Existing progress is untouched until
an explicit new picture or restart, and rewards are unchanged.

Dark mode uses a dark playing canvas, with a subtle high-contrast edge for only low-contrast paint. New linked pairs occupy adjacent supply columns, potentially at different depths; pair numbers identify matching partners even offscreen. Existing boards retain their exact supplies.
