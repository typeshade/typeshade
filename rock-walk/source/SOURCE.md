# rock-walk round 7: sources

Sources for the build in `../public` (commit 4a79fdb on this branch).

## Rebuild the page and blocks

    SCENE=path/to/scene.bin node build6.mjs art-out/ cf-out/

- `build6.mjs` concatenates `src/meshopt_decoder_reference.js`, `src/enc.js`, `src/core.js`, `src/ui.js` into `src/page.html`.
- It injects per-tile page lists from `tools/lists.mjs`.
- It splits `scene.bin` into 64 KiB `public/b/NNN.bin` blocks and writes `wrangler.jsonc` and `README.md` (from `cf-README.md`).
- It also writes an artifact copy (base64, 5 blocks per file) into the first folder.

Checked on Dec 14 2026 with the round 7 `scene.bin` (151,835,160 B): every file in `cf-out/` has the same sha256 as `../` (2,317 blocks, `public/index.html` c593a542...391d).

## Bake scene.bin (not re-run for this commit)

Inputs are Poly Haven `coast_rocks_05` and `namaqualand_boulder_05`: 8K glTF, `diff_8k.png`, `nor_gl_8k.png`. Needs Python 3 with numpy, Pillow and meshoptimizer.

    python bake/tiles2.py <asset>.gltf c<tag>.pkl        # tile tree
    python bake/morph.py c<tag>.pkl m<tag>.pkl           # geomorph distances
    PAGE=128 python bake/tex3.py <tag> <diff.png> <nor_gl.png> 85 p<tag>_128.pkl   # WebP q85 pages, 2 px gutter
    PAGE=128 python bake/pack3b.py <out_dir> <name>:<tag>:p<tag>_128.pkl ...       # scene.bin, pack-info.json, ref-tiles.json

Tags used: `05` (coast_rocks_05), `b5` (namaqualand_boulder_05). `tex3.py` and `pack3b.py` read `c<tag>.pkl` and `m<tag>.pkl` from the working directory.

## Tests

`test/` holds the Node harnesses used during the work (`t5-large.mjs` large scene, `t6-net.mjs` network, `t7-measure.mjs`, `blkmap.mjs`, `waves.py`). Their default paths point at the original work machine; set `SRC`, `SCENE` or `ROOT` where supported, or edit the paths.

`src/meshopt_decoder_reference.js` is meshoptimizer's reference decoder under its own MIT license (header in the file).
