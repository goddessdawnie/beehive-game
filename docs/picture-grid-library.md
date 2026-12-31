# Shared picture grids (v1)

A game-independent picture catalog and pure JavaScript helpers in
`js/picture-grid.js`. Bundled starter grids remain available offline; the shared
private database library stores those starters and all newly harvested grids.
Nonograms are the first game consumer: a compact certified mask catalog
validates unlocks and rewards, while the full shared grid supplies colors and clues.
No startup fetch, paid AI call, or retained original PNG is required.

## Asset contract

A grid contains `version: 1`, integer `width` and `height` (1–256),
`palette` (index 0 is null, meaning transparent/background; other entries are
distinct RGB hex strings, maximum 63 foreground colors), and `rows`.
Each row is exactly width symbols, indexed into the palette by
`0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_`.
For example:

```js
const mini = {
  version: 1, id: 'example', title: 'Two colors',
  width: 3, height: 2, palette: [null, '#123456', '#ffd460'],
  rows: ['010', '122']
};
```

`decodePictureGrid` validates and returns a flat row-major Uint8Array; a
consumer can draw cells, scramble them, derive clues, or count materials.
`pictureColorCounts` includes the transparent/background count at index 0.
`encodePictureGrid` takes a flat array and compactly serializes it; it accepts
optional caller metadata such as stable ID/title/tags/source. Keep provenance
attached when reusing third-party assets. Do not commit the owner's private
photos or grids to the public repository; a later personal import UI needs an
explicit local/private storage policy.

`pictureGridFromRgba` takes byte RGBA pixels already sampled to the intended
grid dimensions, a foreground color budget (1–63, default 8), alpha threshold,
and metadata. Its stable weighted median-cut quantizer has no dithering or
randomness. Transparent pixels are never counted as foreground. It does not
decode files or resize them: a later upload tool can use the same grid contract
and conversion after explicit crop/resize/preview. A proofed print palette may
need a later thread/bead-color mapping step.

## Consumers

```js
import {
  loadPictureGrids, selectPictureGrids, decodePictureGrid,
  binaryNonogramClues, analyzeBinaryNonogram
} from './js/picture-grid.js';
const pictures = await loadPictureGrids({categories: ['animals','nature']});
const candidates = selectPictureGrids(pictures, {
  width: 16, height: 16, nonogramReady: true, excludeIds: []
});
const clues = binaryNonogramClues(candidates[0]);
const pixels = decodePictureGrid(candidates[0]);
```

- Catalog files are lazy-loaded by category, project-relative to the module,
  from `assets/picture-grids/`. No need to load them on initial app launch.
- Material counts, palette and cell positions provide the future basis for
  cross-stitch, diamond-painting and printable journal puzzle templates.
- Binary nonograms use foreground vs background. `analyzeBinaryNonogram`
  builds clues and iterates exact forced-line deductions. A solved result
  proves unique logical solvability by line propagation. Unresolved means
  not certified here, not necessarily unsolvable or ambiguous. Color nonograms
  require a separate multi-color solver/validation; do not apply binary
  certification to color clues. Game-specific difficulty, generation,
  progress, repeat avoidance and reward mechanics remain game responsibilities.
- Mosaic and paint-by-number games can consume the full color grid independently
  of the binary certification; do not discard an attractive picture just
  because it is not a good binary nonogram.

## Starter catalog sources and maintenance

The initial collection is a reviewed sample of native 16×16 artwork from
[Angais / Pixel Art Atlas 1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m),
dataset revision `bf78f8c8cbafa6d07718111a94d41e2dd79ddaa7`, marked synthetic
AI-generated and licensed [CC0-1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Each record retains the original dataset row ID, caption and subject tag.
The palette has been simplified to at most eight foreground colors; the
transparent background is preserved. Do not download the entire dataset or
treat its size as a guarantee of puzzle quality. Existing stored pictures play
without an external dependency. A bounded background importer replenishes the
shared library only when a game has dealt its last unseen picture.

To extend the catalog, curate permissively licensed native pixel art or your
own authored assets, convert reviewed sources to a JSON array of objects with
`id,title,category,tags,source,width,height,rgba` (flat 0–255 byte array), and
run `node scripts/import-picture-grids.mjs input.json /tmp/grid-output`.
The importer produces one file per known category and certifies binary masks.
This command replaces output category files rather than appending; include
the complete intended selection when regenerating a catalog, or merge reviewed
records by stable ID and run validation. Source data and licensing details
should be retained in the new grid records; avoid downloading assets at runtime.
The bundled assets remain static fallback data. All new reward-bearing
nonogram pictures are published atomically to the shared library and certified
mask catalog by the trusted importer; do not insert client-authored proofs.

## Automatic shared replenishment

- Game controllers call the shared `createPicturePoolRefill` helper after
  receiving authoritative counts and a current instance. Exactly when a game
  deals its last unseen picture, it requests a nonblocking refill; there is no
  wait for that picture's solve. The browser can continue playing or close.
- The authenticated `picture-grid-refill` Edge Function reserves a single
  database lease only if the game adapter confirms the owner has no unseen
  pictures. It harvests a page of 100 metadata rows from the pinned train
  split, admits an ordinary-subject allowlist, fetches at most 32 native
  16×16 images in waves of four, and accepts up to 12 per attempt. No user
  context, auth token or paid AI requests leave the project. The source
  revision, exact host/path, PNG dimensions/encoding, byte limits, mask
  density, palette, and unique forced-line solvability are checked. A stable
  source cursor and duplicate ID/silhouette checks prevent replaying the
  same picture. The importer saves only compact grids, not PNGs or logs.
- The server stores each accepted grid and its certified proof atomically.
  A single bounded cursor/lease row prevents concurrent imports and imposes
  a one-minute cooldown on empty/failed attempts; failed transport does not
  consume the source cursor. If a refill is delayed, new-picture actions
  preserve the current instance and do not offer/charge tasks or coins for
  a repeat. The next status or draw sees the expanded catalog.
- Future games can fetch a full grid or keyset-page metadata with the
  authenticated `picture_grid_read` RPC (`p_id`, or `p_category`,
  `p_after`, `p_limit`). It includes starter and harvested images. Generic
  refill registration must add that game's authoritative unseen check;
  nonogram and pixel-paint are supported adapters. Pixel Paint uses both native 16×16 and 32×32 grids; 16×16 can scale to 32×32. The original Kae prototype portrait is a native 32×22 image padded to 32×32 in the shared library, with its original stone background retained for paint and transparent background for other consumers. It is not a certified nonogram. Keep each game's entitlement,
  reward rules and eligibility independent.
- Nonogram receipts carry the selected stored grid; old static receipts
  still load from the original assets. Replenishment consumes one bounded
  free server invocation per exhausted batch and no extra coin/task cost.

Deferred by Dawn: user-facing upload/resize/color simplifier, private
personal grid saving, further puzzle games, and printable diamond-dot/cross-stitch/
journal templates. Build these as consumers of this shared contract.
