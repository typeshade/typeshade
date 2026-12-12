#include <stdio.h>
#include <stdlib.h>
#include "bc7enc.h"

/* usage: bc7tool <tileW> <tileH> <uber> < rgba-tiles > bc7-tiles. Both sizes are multiples of 4. */
int main(int argc, char **argv) {
  int w = atoi(argv[1]), h = atoi(argv[2]), uber = argc > 3 ? atoi(argv[3]) : 0;
  bc7enc_compress_block_init();
  bc7enc_compress_block_params p;
  bc7enc_compress_block_params_init(&p);
  bc7enc_compress_block_params_init_linear_weights(&p);
  p.m_uber_level = uber;
  size_t n = (size_t)w * h * 4;
  unsigned char *tile = malloc(n);
  unsigned char block[64], out[16];
  while (fread(tile, 1, n, stdin) == n) {
    for (int by = 0; by < h / 4; by++)
      for (int bx = 0; bx < w / 4; bx++) {
        for (int y = 0; y < 4; y++)
          for (int x = 0; x < 4; x++)
            for (int c = 0; c < 4; c++) block[(y * 4 + x) * 4 + c] = tile[(((by * 4 + y) * w) + bx * 4 + x) * 4 + c];
        bc7enc_compress_block(out, block, &p);
        fwrite(out, 1, 16, stdout);
      }
  }
  return 0;
}
