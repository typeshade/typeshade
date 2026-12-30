import { readFileSync } from 'node:fs';
import { TERRAIN } from './settings.ts';

const file = process.argv[2] ?? 'scratch/ocean/results-realgpu/terrain.f32';
const windAngle = Number(process.argv[3] ?? 0.6);
const raw = readFileSync(file);
const px = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
const n = Math.round(Math.sqrt(px.length / 4)), cell = TERRAIN.cell;
if (n * n * 4 !== px.length) throw new Error(`${file} is not an n x n rgba f32 map`);
const d = (x: number, y: number) => px[(y * n + x) * 4 + 2]!;

let best = -1e9, at = [0, 0], sea = [1, 0];
for (let y = 8; y < n - 8; y += 2) for (let x = 8; x < n - 8; x += 2) {
  const i = (y * n + x) * 4;
  if (Math.abs(px[i]!) > 0.4 || px[i + 1]! < 0.9) continue;
  const gx = d(x - 6, y) - d(x + 6, y), gy = d(x, y - 6) - d(x, y + 6), gl = Math.hypot(gx, gy);
  if (gl < 30) continue;
  const landBehind = px[((y - Math.round((gy / gl) * 20)) * n + (x - Math.round((gx / gl) * 20))) * 4]!;
  const score = -(gx * Math.cos(windAngle) + gy * Math.sin(windAngle)) / gl + (landBehind < 12 ? 0.3 : 0) + (gl > 44 ? 0.3 : 0);
  if (score > best) { best = score; at = [(x + 0.5 - n / 2) * cell, (y + 0.5 - n / 2) * cell]; sea = [gx / gl, gy / gl]; }
}
const height = (wx: number, wz: number) => {
  const u = wx / cell + n / 2 - 0.5, v = wz / cell + n / 2 - 0.5;
  const x = Math.min(Math.max(Math.floor(u), 0), n - 2), y = Math.min(Math.max(Math.floor(v), 0), n - 2);
  const fx = Math.min(Math.max(u - x, 0), 1), fy = Math.min(Math.max(v - y, 0), 1);
  const h = (a: number, b: number) => px[(b * n + a) * 4]!;
  return (h(x, y) * (1 - fx) + h(x + 1, y) * fx) * (1 - fy) + (h(x, y + 1) * (1 - fx) + h(x + 1, y + 1) * fx) * fy;
};
const depthAt = (off: number) => -height(at[0]! + sea[0]! * off, at[1]! + sea[1]! * off);
const offsetForDepth = (target: number) => { for (let off = 0; off < 1200; off += 1) if (depthAt(off) >= target) return off; return NaN; };
let deepCell = [0, 0], deepDistance = Infinity;
for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
  const dpt = -px[(y * n + x) * 4]!;
  if (dpt < 30 || dpt > 40) continue;
  const wx = (x + 0.5 - n / 2) * cell, wz = (y + 0.5 - n / 2) * cell, dist = Math.hypot(wx - at[0]!, wz - at[1]!);
  if (dist < deepDistance) { deepDistance = dist; deepCell = [wx, wz]; }
}
console.log(`nearest water of depth 30 to 40 m: (${deepCell[0]!.toFixed(1)}, ${deepCell[1]!.toFixed(1)}), ${deepDistance.toFixed(0)} m from the beach point`);

console.log(`terrain ${file}: ${n} x ${n}, cell ${cell} m; beach at (${at[0]!.toFixed(1)}, ${at[1]!.toFixed(1)}), seaward direction (${sea[0]!.toFixed(4)}, ${sea[1]!.toFixed(4)}), score ${best.toFixed(3)}`);
const scenes = [
  { name: 'A', distance: 'near', depth: 'shallow', targetDepth: 2, r: 20, hgt: 3 },
  { name: 'B', distance: 'near', depth: 'deep', targetDepth: 30, r: 20, hgt: 3 },
  { name: 'C', distance: 'far', depth: 'shallow', targetDepth: 2, r: 250, hgt: 20 },
  { name: 'D', distance: 'far', depth: 'deep', targetDepth: 30, r: 250, hgt: 20 },
];
const result: unknown[] = [];
for (const s of scenes) {
  const deep = s.depth === 'deep';
  const off = deep ? deepDistance : offsetForDepth(s.targetDepth);
  const dir = deep ? [(deepCell[0]! - at[0]!) / deepDistance, (deepCell[1]! - at[1]!) / deepDistance] : sea;
  const t = deep ? deepCell : [at[0]! + sea[0]! * off, at[1]! + sea[1]! * off];
  const eye = [t[0]! - dir[0]! * s.r, t[1]! - dir[1]! * s.r];
  const ground = height(eye[0]!, eye[1]!);
  const depths: number[] = [];
  for (let k = 0; k <= 300; k += 5) depths.push(-height(t[0]! + dir[0]! * k, t[1]! + dir[1]! * k));
  const view = [];
  for (let k = 0; k <= s.r + 300; k += 5) view.push(-height(eye[0]! + dir[0]! * k, eye[1]! + dir[1]! * k));
  const az = Math.atan2(-dir[0]!, -dir[1]!);
  const line = `scene ${s.name} (${s.distance}, ${s.depth}): distance from the beach point ${off.toFixed(0)} m, target (${t[0]!.toFixed(1)}, ${t[1]!.toFixed(1)}), eye ground ${ground.toFixed(1)} m vs height ${s.hgt} m${ground + 2 > s.hgt ? '  EYE TOO LOW: raise hgt' : ''}; depth under the view line ${Math.min(...view.filter((v) => v > 0)).toFixed(1)} to ${Math.max(...view).toFixed(1)} m; depth under the 300 m beyond the target ${Math.min(...depths).toFixed(1)} to ${Math.max(...depths).toFixed(1)} m`;
  console.log(line);
  result.push({ ...s, offset: off, tx: +t[0]!.toFixed(2), tz: +t[1]!.toFixed(2), az: +az.toFixed(4), ground: +ground.toFixed(2) });
}
console.log(JSON.stringify(result));
