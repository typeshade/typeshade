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
