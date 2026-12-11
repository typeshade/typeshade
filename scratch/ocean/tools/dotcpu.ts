// The dark dots of REPORT.md section 21, pixel by pixel on the CPU oracle.
//
// The CPU tier does not filter textures: a sampled read gives a stub, and a derivative gives zero
// (src/core/cpu-runtime/gpu-stubs.ts). So this reads the shaders through `readDocument`, which
// rewrites in memory every sampled read to a bilinear read of a storage array, and every
// derivative of the fragment to a value that the GPU run of `stills dots=` gave. No shader file
// changes.
//
// usage (from scratch/ocean): bun tools/dotcpu.ts <tag of the dots run>
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../../../src/compiler/ts/compile.ts';
import { compileModuleJs } from '../../../src/core/cpu-codegen.ts';
import { atmosphereFor, opticsFor } from '../physics.ts';
import { noiseTexels } from '../noisetex.ts';
import { SCATTER_BASE64 } from '../scatterlut.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tag = process.argv[2] ?? 'dots';
const run = JSON.parse(readFileSync(join(root, 'results-realgpu', 'raw', `dots-${tag}.json`), 'utf8'));
const W = 1920, H = 1080;

const SAMPLERS = `"use typeshade";
declare const T_terrain: storage<array<vec4>, "read">;
declare const T_wet: storage<array<vec4>, "read">;
declare const T_sky: storage<array<vec4>, "read">;
declare const T_disp: storage<array<vec4>, "read">;
declare const T_slope: storage<array<vec4>, "read">;
declare const T_foam: storage<array<vec4>, "read">;
declare const T_noise: storage<array<vec4>, "read">;
declare const T_slab: storage<array<vec4>, "read">;

function wrapped(i: i32, n: i32, repeat: bool): i32 {
  if (repeat) {
    return ((i % n) + n) % n;
  }
  return clamp(i, 0, n - 1);
}
${(['terrain', 'wet', 'sky', 'disp', 'slope', 'foam', 'noise', 'slab'] as const)
  .map((name) => {
    const [w, h, repeat, layered] = { terrain: [512, 512, false, false], wet: [512, 512, false, false], sky: [256, 128, true, false], disp: [256, 256, true, true], slope: [256, 256, true, true], foam: [1024, 1024, true, false], noise: [1024, 1024, true, false], slab: [32, 64, false, false] }[name] as [number, number, boolean, boolean];
    return `
export function s_${name}(uv: vec2${layered ? ', layer: u32' : ''}): vec4 {
  const at = uv * vec2(${w}.0, ${h}.0) - vec2(0.5, 0.5);
  const base = floor(at);
  const f = at - base;
  const x0 = wrapped(i32(base.x), ${w}, ${repeat});
  const x1 = wrapped(i32(base.x) + 1, ${w}, ${repeat});
  const y0 = wrapped(i32(base.y), ${h}, ${repeat});
  const y1 = wrapped(i32(base.y) + 1, ${h}, ${repeat});
  const o = ${layered ? `i32(layer) * ${w * h}` : '0'};
  const a = mix(T_${name}[o + y0 * ${w} + x0], T_${name}[o + y0 * ${w} + x1], f.x);
  const b = mix(T_${name}[o + y1 * ${w} + x0], T_${name}[o + y1 * ${w} + x1], f.x);
  return mix(a, b, f.y);
}`;
  })
  .join('\n')}
`;

function rewrite(file: string, source: string): string {
  let s = source.replace(/\r\n/g, '\n');
  const used = new Set<string>();
  const sample = (name: string) => { used.add(`s_${name}`); return `s_${name}(`; };
  s = s.replace(/textureSampleLevel\((disp|slope), smp, ([^;]*?), (c|2), 0\)/g, (_, t, uv, layer) => `${sample(t)}${uv}, ${layer})`);
  s = s.replace(/textureSampleLevel\(terrainTex, clampSmp, terrainUv\(p\), 0\)/g, () => `${sample('terrain')}terrainUv(p))`);
  s = s.replace(/textureSampleLevel\(wetTex, clampSmp, terrainUv\(p\), 0\)/g, () => `${sample('wet')}terrainUv(p))`);
  s = s.replace(/textureSampleLevel\(skyTex, skySmp, (vec2\(u, [^;]*?\)), 0\)/g, (_, uv) => `${sample('sky')}${uv})`);
  s = s.replace(/textureSample\(foam, smp, ([^;]*?)\);/g, (_, uv) => `${sample('foam')}${uv});`);
  s = s.replace(/textureSampleLevel\(noiseTex, noiseSmp, p \/ 128\.0, 0\)/g, () => `${sample('noise')}p / 128.0)`);
  s = s.replace(/textureSampleLevel\(slabLut, clampSmp, (vec2\([^;]*?\)), 0\)/g, (_, uv) => `${sample('slab')}${uv})`);
  s = s.replace(/textureDimensions\(skyTex\)/g, 'vec2u(256, 128)');
  if (file.endsWith('water.shade.ts')) {
    const swap = (from: string, to: string) => {
      if (!s.includes(from)) throw new Error(`${file}: no ${from}`);
      s = s.split(from).join(to);
    };
    swap('dpdx(w.ground)', 'DD.gx');
    swap('dpdy(w.ground)', 'DD.gy');
    swap('dpdx(slopes)', 'vec2(0, 0)');
    swap('dpdy(slopes)', 'vec2(0, 0)');
    swap('dpdx(w.world)', 'DD.sx');
    swap('dpdy(w.world)', 'DD.sy');
    swap('dpdx(froth.height)', '0.0');
    swap('dpdy(froth.height)', '0.0');
    swap('textureLoad(sceneColor, px, 0).rgb;\n  const straightDepth', 'DD.straight;\n  const straightDepth');
    swap('textureLoad(sceneDepth, px, 0).x;\n  const straightBed', 'DD.depth;\n  const straightBed');
    const log = (after: string, line: string) => {
      const at = s.indexOf(after, s.indexOf('export function fs('));
      if (at < 0) throw new Error(`${file}: no ${after}`);
      const end = s.indexOf('\n', at) + 1;
      s = s.slice(0, end) + line + '\n' + s.slice(end);
    };
    log('const foamAt = ', '  console.log("surf", surf.height, surf.active, surf.weight);');
    log('const n = select(resolved', '  console.log("normal", n, dot(n, toEye), dot(n, V.sunDir), area);');
    log('const reflectance = meanFresnel', '  console.log("fresnel", reflectance);');
    log('const sparkle = ', '  console.log("sky", sky);\n  console.log("sparkle", sparkle);');
    log('const straightSky = ', '  console.log("straight", straight, distance(straightBed, V.camera), range, straightBed.y);');
    log('const path = select(reach', '  console.log("path", path, reach, w.world.y, bedHeight(w.world.xz));');
    log('const level = swash.x;', '  console.log("level", level);');
    log('const cover = 1 - (1 - opacity)', '  console.log("foam", cover, active, residual, edgeFoam);');
    log('color = aerial(color', '  console.log("water", color);\n  console.log("edge", smoothstep(0.0, 0.03, path));');
    s += `
class Derivatives {
  gx: vec2;
  gy: vec2;
  sx: vec3;
  sy: vec3;
  straight: vec3;
  depth: f32;
}
declare const DD: uniform<Derivatives>;
`;
  }
  if (used.size) s = s.replace('"use typeshade";\n', `"use typeshade";\nimport { ${[...used].join(', ')} } from "./cputex.shade.ts";\n`);
  return s;
}

const readDocument = (path: string) => {
  const file = path.replace(/\\/g, '/');
  if (file.endsWith('cputex.shade.ts')) return SAMPLERS;
  try { return rewrite(file, readFileSync(path, 'utf8')); } catch (e) { if ((e as { code?: string }).code === 'ENOENT') return undefined; throw e; }
};

function build(entry: string) {
  const path = join(root, 'src', entry).replace(/\\/g, '/');
  const result = compile(readDocument(path)!, { fileName: path, readDocument });
  const errors = result.diagnostics.filter((d) => d.category === 'error');
  if (errors.length) throw new Error(errors.slice(0, 5).map((d) => `${d.code} ${d.message}`).join('\n'));
  return result.module;
}

const floats = (file: string) => { const b = readFileSync(file); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const half = (v: number) => ((Math as any).f16round ? (Math as any).f16round(v) : v);
const texels = (data: Float32Array) => { const a: number[][] = new Array(data.length / 4); for (let i = 0; i < a.length; i++) a[i] = [half(data[4 * i]!), half(data[4 * i + 1]!), half(data[4 * i + 2]!), half(data[4 * i + 3]!)]; return a; };
const cached = (name: string) => texels(floats(join(root, 'cache', 'scene-A', name)));
const slab = new Float32Array(new (globalThis as any).Float16Array(Uint8Array.from(atob(SCATTER_BASE64), (c) => c.charCodeAt(0)).buffer));
const textures = { T_slab: texels(slab), T_noise: Array.from(noiseTexels(), (v) => [half(v), 0, 0, 1]), T_terrain: cached('terrain.f32'), T_sky: cached('sky.f32'), T_disp: cached('disp.f32'), T_slope: cached('slope.f32'), T_foam: cached('foam.f32'), T_wet: texels(floats(join(root, 'results-realgpu', 'raw', `dots-${tag}-wet.f32`))) };

const view = run.view;
const sunDir = view.sunDir;
// debug 29 gives the linear colour that the GPU run read.
const uniforms = { V: { ...view, debug: 29 },A: { ...atmosphereFor(sunDir), haze: run.haze, tile: [0, 0] }, O: opticsFor(run.chlorophyll, run.ocean), M: run.materials };

const modules = { water: build('water.shade.ts'), scene: build('scene.shade.ts') };

const apply = (m: number[], v: number[]) => [0, 1, 2, 3].map((r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]! + m[12 + r]! * v[3]!);

for (const precision of ['f32', 'f64'] as const) {
  const logs: string[] = [];
  const show = (v: unknown): string => (Array.isArray(v) ? `(${v.map(show).join(', ')})` : typeof v === 'number' ? String(+v.toPrecision(5)) : String(v));
  const sink = (e: any) => logs.push(e.args.map(show).join(' '));
  const [water, scene] = [modules.water, modules.scene].map((m) => compileModuleJs(m, { precision, consoleSink: sink as never }));
  for (const cpu of [water!, scene!]) for (const [name, value] of Object.entries({ ...uniforms, ...textures })) cpu.setBinding(name, value as never);

  const vertices = new Map<number, any>();
  const vertex = (vi: number) => { let v = vertices.get(vi); if (!v) vertices.set(vi, (v = water!.fns.vs!(vi))); return v; };
  const [GX, GY] = view.grid as [number, number];

  run.dots.forEach(([x, y]: [number, number], i: number) => {
    const gpu = (mode: number) => run.values[mode][i] as number[];
    const ndc = [((x + 0.5) / W) * 2 - 1, 1 - ((y + 0.5) / H) * 2];
    // The grid cell of the ground point that the GPU gave, then the triangle of it that holds the pixel.
    const g = gpu(41);
    const flat = apply(view.viewProj, [g[0]!, 0, g[1]!, 1]);
    const cx0 = Math.floor((((flat[0]! / flat[3]!) + 1.3) / 2.6) * GX);
    const cy0 = Math.floor(((flat[1]! / flat[3]! + 2.2) / (view.horizon + 2.2)) * GY);
    let found: { w: any; tri: any[]; weights: number[] } | undefined;
    for (let cy = cy0 - 6; cy <= cy0 + 6 && !found; cy++) for (let cx = cx0 - 4; cx <= cx0 + 4 && !found; cx++) {
      if (cx < 0 || cy < 0 || cx >= GX || cy >= GY) continue;
      for (const t of [0, 3]) {
        const tri = [0, 1, 2].map((k) => vertex(6 * (cy * GX + cx) + t + k));
        const p = tri.map((v) => [v.pos[0] / v.pos[3], v.pos[1] / v.pos[3]]);
        const area = (a: number[], b: number[], c: number[]) => (b[0]! - a[0]!) * (c[1]! - a[1]!) - (c[0]! - a[0]!) * (b[1]! - a[1]!);
        const whole = area(p[0]!, p[1]!, p[2]!);
        const bary = [area(ndc, p[1]!, p[2]!) / whole, area(p[0]!, ndc, p[2]!) / whole, area(p[0]!, p[1]!, ndc) / whole];
        if (bary.every((b) => b >= -1e-6)) {
          const q = bary.map((b, k) => b / tri[k].pos[3]);
          const sum = q[0]! + q[1]! + q[2]!;
          const weights = q.map((v) => v / sum);
          const mix = (f: (v: any) => number) => weights.reduce((a, wk, k) => a + wk * f(tri[k]), 0);
          const w = { pos: [x + 0.5, y + 0.5, 0, 1], ground: [mix((v) => v.ground[0]), mix((v) => v.ground[1])], world: [0, 1, 2].map((c) => mix((v) => v.world[c])), amplitude: mix((v) => v.amplitude) };
          found = { w, tri, weights };
          break;
        }
      }
    }
    if (!found) { console.log(`pixel ${x}:${y}: no triangle found`); return; }
    const { w, tri } = found;
    const [gxx, gxy, gyx, gyy] = gpu(43) as [number, number, number, number];
    const straight = (() => {
      const bed = gpu(42);
      const t = { pos: [x + 0.5, y + 0.5, bed[3]!, 1], world: [bed[0]!, bed[1]!, bed[2]!] };
      return (scene!.fns.terrainFs!(t as never) as any).color.slice(0, 3);
    })();
    water!.setBinding('DD', { gx: [gxx, gxy], gy: [gyx, gyy], sx: [gxx, 0, gxy], sy: [gyx, 0, gyy], straight, depth: gpu(42)[3] } as never);
    logs.length = 0;
    const colour = water!.fns.fs!(w as never) as number[];
    console.log(`\n== ${precision} pixel ${x}:${y}`);
    console.log(`  CPU varyings world ${show(w.world)} ground ${show(w.ground)} amplitude ${show(w.amplitude)}`);
    console.log(`  GPU varyings world ${show(gpu(40).slice(0, 3))} ground ${show(gpu(41).slice(0, 2))} amplitude ${show(gpu(41)[2])} early-return flag ${gpu(40)[3]}`);
    console.log(`  vertex world.y ${tri.map((v) => show(v.world[1])).join(' ')}; vertex ground ${tri.map((v) => show(v.ground)).join(' ')}`);
    const water0 = water!.fns;
    for (const [k, p] of [w.ground, ...tri.map((v) => v.ground)].entries()) {
      const terrain = water0.terrainSample!(p as never) as number[];
      const level = (water0.shoreLevel!(p as never, Math.max(-terrain[2]!, 0) as never) as number);
      const surf = water0.surfWaves!(p as never, terrain as never) as any;
      console.log(`  ${k === 0 ? 'pixel ' : `vert ${k - 1}`} bed ${show(terrain[0])} offshore ${show(Math.max(-terrain[2]!, 0))} level ${show(level)} surf.height ${show(surf.height)}`);
    }
    {
      // The bed point that the terrain pass shows, with the swash level at its place and around it.
      const bed = gpu(42);
      const at = (dx: number, dz: number) => {
        const p = [bed[0]! + dx, bed[2]! + dz];
        const t = water0.terrainSample!(p as never) as number[];
        return [t[0]!, water0.shoreLevel!(p as never, Math.max(-t[2]!, 0) as never) as number];
      };
      const here = at(0, 0);
      console.log(`  shown bed ${show(bed.slice(0, 3))}: heightfield ${show(here[0])} swash level there ${show(here[1])}`);
      const ground = scene!.fns.groundShade!([bed[0]!, bed[1]!, bed[2]!] as never, false as never) as any;
      console.log(`  ground damp ${show(ground.damp)} film ${show(ground.film)} under ${show(ground.under)} sand ${show(ground.sandW)} radiance ${show(ground.radiance)}`);
      console.log(`  level minus bed within +-0.5 m: ${show([[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]].map(([a, b]) => { const v = at(a!, b!); return v[1]! - v[0]!; }))}`);
    }
    for (const line of logs) console.log(`  ${line}`);
    console.log(`  terrainFs straight CPU ${show(straight)}`);
    console.log(`  colour CPU ${show(colour.slice(0, 3))}`);
    console.log(`  colour GPU ${show(gpu(29).slice(0, 3))}`);
  });
}
