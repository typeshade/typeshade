#!/usr/bin/env python3
"""Writes the 4K level (one 2x2 box average of the 8K source, as build-archive2.py) as raw RGB to work/sand-4k.rgb."""
import sys, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
p = np.asarray(Image.open(src).convert('RGB')).astype(np.uint16)
p = ((p[0::2, 0::2] + p[0::2, 1::2] + p[1::2, 0::2] + p[1::2, 1::2] + 2) >> 2).astype(np.uint8)
p.tofile(out)
print(p.shape)
