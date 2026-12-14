import fs from 'node:fs'; import zlib from 'node:zlib';
const core = await import('/home/user/work/site/src/core.js');
const bin = fs.readFileSync('/home/user/work/site/data4/scene.bin');
const zlen = bin.readUInt32LE(8); const raw = zlib.inflateRawSync(bin.subarray(16, 16 + zlen));
const sc = core.parseHeader(new Uint8Array(raw.buffer, raw.byteOffset, raw.length));
const B = 65536, map = {};
const add = (b, s) => { (map[b] ||= new Set()).add(s); };
for (const A of sc.assets) {
  for (let t = 0; t < A.n; t++) for (let b = Math.floor(A.offset[t] / B); b <= Math.floor((A.offset[t] + A.length[t] - 1) / B); b++) add(b, A.name.slice(0, 5) + ' tile L' + A.level[t]);
  for (let o = 0; o < A.np; o++) for (let b = Math.floor(A.poff[o] / B); b <= Math.floor((A.poff[o] + A.plen[o] - 1) / B); b++) add(b, A.name.slice(0, 5) + ' page m' + A.pmip[o]);
}
console.log('header', 16 + zlen);
const d = JSON.parse(fs.readFileSync(process.argv[2]));
for (const r of d.reqs.slice(0, +(process.argv[3] || 120))) { const b = +r.url.match(/(\d+)\.bin/)[1]; console.log(r.t0.toFixed(0).padStart(6), r.t1.toFixed(0).padStart(6), 'f' + r.frame, String(b).padStart(4), [...(map[b] || ['header?'])].join(', ')); }
