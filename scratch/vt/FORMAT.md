# TSVT archive format, version 1

A TSVT file is one static file that holds the tile pyramid of one texture. A client reads it
with HTTP range requests (`Range: bytes=a-b`). All integers are little-endian `u32`.

## Layout

1. Header, 64 bytes.
2. Level table, `levelCount` entries of 20 bytes.
3. Tile index, `tileCount` entries of 8 bytes.
4. Tile data.

### Header

| Offset | Field | Meaning |
| --- | --- | --- |
| 0 | magic | ASCII `TSVTILE1` |
| 8 | version | `1` |
| 12 | payload | Tile payload size in pixels (128) |
| 16 | border | Border in pixels on each side (4) |
| 20 | baseWidth | Width of level 0 |
| 24 | baseHeight | Height of level 0 |
| 28 | levelCount | Number of levels |
| 32 | tileCount | Number of tiles in all levels |
| 36 | codec | `1` WebP, `2` PNG (KTX2 is stage 3) |
| 40 | levelTableOffset | Offset of the level table |
| 44 | indexOffset | Offset of the tile index |
| 48 | dataOffset | Offset of the first tile byte. The header, table and index end here. |
| 52 | fileSize | Size of the file in bytes |
| 56 | reserved | 8 bytes, zero |

A client reads the first 65536 bytes. When `dataOffset` is larger, it reads `[0, dataOffset)`.

### Level table

Level 0 is the finest level. Each entry holds `width`, `height`, `tilesX`, `tilesY` and
`firstIndex`. A level `l+1` has half the width and height of level `l`, rounded down, minimum 1.
The chain stops at the first level that has one tile. `firstIndex` is the index of the level's
first tile.

### Tile index

The index is row-major per level: the tile `(level, tx, ty)` has the index
`firstIndex[level] + ty * tilesX[level] + tx`. Each entry holds the absolute `offset` and the
`length` in bytes of the tile data.

### Tile data

- A tile is one image of `(payload + 2 * border)` pixels on each side (136 x 136). The payload is
  the inner 128 x 128 pixels. The border holds the pixels of the neighbouring tiles, wrapped at
  the image edge, so that bilinear and anisotropic filtering never read another tile.
- Tiles are stored from the coarsest level to the finest. A client reads the coarsest levels (the
  mip tail) with one range request.
- Inside a level, tiles are stored in Hilbert-curve order. Tiles that are neighbours on screen
  are mostly neighbours in the file, so a request for a region merges into few ranges.
- A mip is a 2 x 2 box average of the level below it. It is computed on the sRGB values.

## Build

`node build-archive.mjs --source <image> --out <file> [--quality 0.85] [--skip-levels n]
[--codec webp|png]`. It decodes the source in headless Chromium and encodes each tile with
`OffscreenCanvas.convertToBlob`. `--skip-levels n` drops the `n` finest levels.

## Version 2 (`TSVTILE2`): fixed-size BC7 tiles, Morton order, no index

Built by `build-archive2.py` (BC7 by bc7enc, MIT or public domain, fetched by `tools/fetch-bc7enc.sh`).

- Header, 64 bytes: magic `TSVTILE2`, version `2`, payload, border, baseWidth, baseHeight, levelCount,
  tileBytes (18496 = 34 x 34 blocks x 16 B), codec (`3` = BC7), dataOffset, fileSize, tileCount.
- Level table, 32 bytes per level: width, height, tilesX, tilesY, firstKey, levelBase, mortonSide, 0.
- No tile index. `offset(level, x, y) = levelBase[level] + morton(x, y) * tileBytes`.
- Levels are stored from the coarsest to the finest. A tile (136 x 136 with a 4 px border) is a fixed
  `tileBytes`. The grid of a level is padded to a power of two for Morton codes (no padding for the
  square 4K and 8K sources).
- The first block is the first N bytes of the file (header, level table, the coarse levels). The client
  requests a fixed N (default 262144) before it knows the header. Tiles that lie fully inside the
  first block are pinned.

## Version 3 (`TSVTILE3`): region blocks

Built from a v2 file by `build-archive3.py`. The same tiles, grouped by quadtree region.

- A region is a subtree of depth D (3): the root tile, its 4 children and its 16 grandchildren. Its
  block holds them in this order, each group in Morton order: coarse to fine, 21 tiles, 388416 B.
- Levels form bands of D levels. The coarsest band is first in the file. Inside a band the region
  blocks stand in Morton order of the region root.
- Header as v2 with `bandDepth` at offset 52. After the level table comes the band table, 16 bytes per
  band: base, regionBytes, depth, rootLevel.
- `offset = bandBase + morton(x >> k, y >> k) * regionBytes + ((4^k - 1) / 3 + morton(x & m, y & m)) * tileBytes`
  where `k = rootLevel - level` and `m = 2^k - 1`.
