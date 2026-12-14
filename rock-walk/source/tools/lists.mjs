// Every tile's texture-page list, taken out of the tiles so the page can know them from the start (embedded in index.html).
// Layout: for each asset in header order, for each tile: u8 list mip, u8 0, u16 n, n x u16 page id (little endian).
import fs from 'node:fs'; import zlib from 'node:zlib';
const core = await import(process.argv[3] || '/home/user/work/site/src/core.js');
const bin = fs.readFileSync(process.argv[2]);
const zlen = bin.readUInt32LE(8), raw = zlib.inflateRawSync(bin.subarray(16, 16 + zlen));
const sc = core.parseHeader(new Uint8Array(raw.buffer, raw.byteOffset, raw.length));
const parts = []; let total = 0, ids = 0;
for (const A of sc.assets) for (let t = 0; t < A.n; t++) {
  const r = zlib.inflateRawSync(bin.subarray(A.offset[t], A.offset[t] + A.length[t]));
  const sp = core.splitTile(new Uint8Array(r.buffer, r.byteOffset, r.length));
  const b = Buffer.alloc(4 + 2 * sp.pages.length); b.writeUInt8(sp.mt, 0); b.writeUInt16LE(sp.pages.length, 2);
  for (let i = 0; i < sp.pages.length; i++) b.writeUInt16LE(sp.pages[i], 4 + 2 * i);
  parts.push(b); total += b.length; ids += sp.pages.length;
}
const out = Buffer.concat(parts), z = zlib.deflateRawSync(out, { level: 9 });
process.stdout.write(JSON.stringify({ raw: out.length, deflated: z.length, ids, b64: z.toString('base64') }));
