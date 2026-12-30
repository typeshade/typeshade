# Sources

| Item | Value |
| --- | --- |
| Asset | Sand 01 (diffuse map, 8192 x 8192 JPEG) |
| Page | https://polyhaven.com/a/sand_01 |
| File | https://dl.polyhaven.org/file/ph-assets/Textures/jpg/8k/sand_01/sand_01_diff_8k.jpg |
| Author | Rob Tuytel |
| Licence | CC0 1.0 Universal (public domain), as stated by Poly Haven (https://polyhaven.com/license) |
| Downloaded | 2026-12-10 |

The full-resolution source is not committed. `build-archive.ts` takes its path as an argument.

## Stage 2a: the scanned model

| Item | Value |
| --- | --- |
| Asset | Coast Rocks 01 (a scanned coastal rock surface, glTF with one mesh) |
| Page | https://polyhaven.com/a/coast_rocks_01 |
| Files | `https://dl.polyhaven.org/file/ph-assets/Models/gltf/2k/coast_rocks_01/coast_rocks_01_2k.gltf` (2,810 bytes) and `https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k/coast_rocks_01/coast_rocks_01.bin` (19,320,352 bytes, the geometry shared by every resolution; md5 `4cf9d5009388434a0520e1643127a725`) |
| Author | Rob Tuytel (photography, processing), Rico Cilliers (cleanup), as listed by the Poly Haven API |
| Licence | CC0 1.0 Universal (public domain), as stated by Poly Haven (https://polyhaven.com/license) |
| Downloaded | 2026-12-10 |
| Geometry | 348,785 vertices and 679,936 triangles in the file. The build welds duplicate positions (340,583 vertices) and drops no triangle. No texture is used in stage 2a. |

The source model is not committed. `geo/build-tiles.mjs` takes the path of the `.gltf` file as an
argument (the `.bin` file stays beside it).

## Stage 2b: the dense scanned model

| Item | Value |
| --- | --- |
| Asset | Coast Rocks 05 (a scanned coastal rock surface, glTF with one mesh) |
| Page | https://polyhaven.com/a/coast_rocks_05 |
| Files | `https://dl.polyhaven.org/file/ph-assets/Models/gltf/2k/coast_rocks_05/coast_rocks_05_2k.gltf` (2,821 bytes) and `https://dl.polyhaven.org/file/ph-assets/Models/gltf/8k/coast_rocks_05/coast_rocks_05.bin` (22,102,224 bytes; md5 `9d4e639dd13128e96335a5d9828b3f47`) |
| Author | Rob Tuytel, as listed by the Poly Haven API |
| Licence | CC0 1.0 Universal (public domain), as stated by Poly Haven (https://polyhaven.com/license) |
| Downloaded | 2026-12-12 |
| Geometry | 401,298 vertices and 771,724 triangles in the file; bounding box 4.04 x 1.33 x 3.75 m (x -1.851 to 2.187, y -0.253 to 1.077, z -2.102 to 1.646). The Poly Haven API `dimensions` field says 3.04 x 2.82 x 1.00 m; the file box is what the runs use. |

The source model is not committed. `mesh-gpu/` runs both assets (`asset=coast_rocks_01` or `coast_rocks_05`).
