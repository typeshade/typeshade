#include <cstdio>
#include <cstdlib>
#include "bc7enc.h"
#include "bc7decomp.h"

/* usage: bc7rt <w> <h> <uber> < rgba-tiles > decoded-rgba-tiles. A BC7 round trip, for PSNR. */
int main(int argc, char **argv) {
  int w = atoi(argv[1]), h = atoi(argv[2]), uber = argc > 3 ? atoi(argv[3]) : 0;
  bc7enc_compress_block_init();
  bc7enc_compress_block_params p;
  bc7enc_compress_block_params_init(&p);
  bc7enc_compress_block_params_init_linear_weights(&p);
  p.m_uber_level = uber;
  size_t n = (size_t)w * h * 4;
  unsigned char *tile = (unsigned char *)malloc(n), *dec = (unsigned char *)malloc(n);
  unsigned char block[64], out[16];
  bc7decomp::color_rgba px[16];
  while (fread(tile, 1, n, stdin) == n) {
    for (int by = 0; by < h / 4; by++)
      for (int bx = 0; bx < w / 4; bx++) {
        for (int y = 0; y < 4; y++)
          for (int x = 0; x < 4; x++)
            for (int c = 0; c < 4; c++) block[(y * 4 + x) * 4 + c] = tile[(((by * 4 + y) * w) + bx * 4 + x) * 4 + c];
        bc7enc_compress_block(out, block, &p);
        bc7decomp::unpack_bc7(out, px);
        for (int y = 0; y < 4; y++)
          for (int x = 0; x < 4; x++)
            for (int c = 0; c < 4; c++) dec[(((by * 4 + y) * w) + bx * 4 + x) * 4 + c] = px[y * 4 + x].m_comps[c];
      }
    fwrite(dec, 1, n, stdout);
  }
  return 0;
}
