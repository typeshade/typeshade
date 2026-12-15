#!/bin/sh
# Downloads bc7enc (Richard Geldreich, MIT or public domain) and builds tools/bin/bc7tool.
set -e
cd "$(dirname "$0")"
mkdir -p vendor bin
for f in bc7enc.h bc7enc.c rgbcx.h bc7decomp.h bc7decomp.cpp LICENSE; do
  [ -f vendor/$f ] || curl -sSf -o vendor/$f https://raw.githubusercontent.com/richgel999/bc7enc/master/$f
done
cc -O2 -o bin/bc7tool bc7tool.c vendor/bc7enc.c -Ivendor -lm
cc -O2 -c -o bin/bc7enc.o vendor/bc7enc.c -Ivendor
g++ -O2 -o bin/bc7rt bc7rt.cpp vendor/bc7decomp.cpp bin/bc7enc.o -Ivendor -lm
echo built bin/bc7tool bin/bc7rt
