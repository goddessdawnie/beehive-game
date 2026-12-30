# Shared picture grids (v1)

A small, static, game-independent picture catalog and pure JavaScript helpers in
`js/picture-grid.js`. No Supabase rows, AI calls, startup fetch, or original PNGs are needed for the grid library itself. Nonograms are its first game consumer: a compact server-side mask catalog validates puzzle unlocks and rewards, while the static grid supplies clues and the color reveal.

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
transparent background is preserved. A finite starter sample is intentional;
do not download the entire million-image dataset or treat its size as a
guarantee of puzzle quality. No runtime dependency on the external service.

To extend the catalog, curate permissively licensed native pixel art or your
own authored assets, convert reviewed sources to a JSON array of objects with
`id,title,category,tags,source,width,height,rgba` (flat 0–255 byte array), and
run `node scripts/import-picture-grids.mjs input.json /tmp/grid-output`.
The importer produces one file per known category and certifies binary masks.
This command replaces output category files rather than appending; include
the complete intended selection when regenerating a catalog, or merge reviewed
records by stable ID and run validation. Source data and licensing details
should be retained in the new grid records; avoid downloading assets at runtime.
The bundled catalog is static JSON and can be extended incrementally for non-rewarded consumers without a database migration. New reward-bearing nonogram pictures also need their stable picture ID, category and certified binary mask registered in the private server catalog; verify exact asset parity in tests.

Deferred by Dawn: user-facing upload/resize/color simplifier, private
personal grid saving, additional puzzle games, and printable diamond-dot/cross-stitch/
journal templates. Build these as consumers of this shared contract.
