// ═══ The compile gate's compute cases: entries no example has (Rule 8.24, change 0054) ═══
//
// The entry-call leg calls every `@compute` entry of the examples on each tier
// (`scripts/entry-calls-page.ts`). These are entries no example has, which the WebGL2 tier must
// still run; adding them to `examples/` would change the set of examples, which is a proposal's
// to change. `scripts/entry-calls.ts` reads them as it reads an example: the module the Vite
// plugin generates, its manifest, a call on every tier against WebGPU.
//
// `textured` reads a 2D texture three ways (`textureDimensions`, `textureLoad`, and
// `textureSampleLevel` through the sampler, past the right edge, where the address mode wraps
// it) inside a loop with two barriers, so the pass program binds the texture and its sampler on
// every pass, and the scatter between the passes reads its integer textures on units a sampler
// was bound to. The page gives every texture an 8 x 8 image and every sampler `nearest` and
// `repeat`, and samples at texel centres, so each tier reads the same texels and the values are
// exact. The CPU tier does not run an entry that reaches a texture yet (Rules 8.24 and 11.8); WebGPU is
// the reference.
//
// `twiddle` and `butterfly` compute the twiddle of an FFT in the emulated double (§39), `sin` and
// `cos` of an `f64` angle in a helper, as typeshade/typeaudio#9 does (#966). Each reads and writes
// a storage array, so its pass program reads a memory root on unit 0 beside the `_fp64` guard,
// whose texel of 1.0 the executor binds on a unit of its own. The emulation multiplies by the
// guard, so a guard that reads anything else changes the values. `butterfly` reads its pair across
// a barrier, so the guard is bound on every pass; `twiddle` reaches none, so the CPU tier runs it.
// `across` keeps its angle, an `f64`, and its twiddle, a `vec2f64`, in locals across the barrier,
// so the pass program carries each double in its record as two `f32` words, `hi` and `lo` (#970).
//
// `emulationNames` names a module constant `_phx_wg` and a helper `_phLoad`, as the pass program of the
// WebGL2 tier declares them itself; each takes a fresh GLSL spelling there (#2141, Rule 3.2).
//
// `largeDoubles` runs each `f64` operation on operands of 2^103 to 2^127, whose result fits an `f32`,
// a small dividend over such a divisor, and a quotient of two operands near the least normal (#2678). Two results past the largest `f32`
// add 1 each where they are infinite. A driver that reassociates the test for them turns the finite
// sum of slot 9 into an infinity, which no run on the CPU shows. Each value it writes is a ratio from 0.01 to 40, so a NaN, a 0 or a wrong word shows. The CPU tier
// computes in binary64, so it is the reference that the GPU tiers cannot agree past.
//
// `doubleStorage` writes scalar and vec2/3/4 doubles with nonzero low words, then reads
// them across a storage barrier. Its f32 check magnifies the low word, so losing it cannot
// hide within a relative comparison tolerance. Both GL tiers must run it (#1021).
//
// `doubleState` keeps a matrix of doubles and an infinite double in locals across a storage
// barrier, and moves a vector of doubles by a uniform of doubles read as a whole. The pass program
// carries each lane as the high and the low word of its value, and an infinity has the low word 0:
// a low word of -inf would turn it into a NaN, and the quotient it is read through into a NaN too.
// Its last store leaves a finite value, since the page cannot compare two infinities.
//
// `twoWordSum` keeps a 64-bit sum in two `atomic<u32>` words, by the old value that `atomicAdd`
// returns (#138). The old values depend on the order of the invocations, and the words do not. It
// writes the words byte by byte, so a wrong low bit is past the page's relative tolerance.
//
// `PROGRAM_CASES` are entries the call layer cannot call at all: they reach a texture that has
// no host value there (#204), so the page dispatches each through the program runtime alone, on
// WebGPU and on its WebGL2 tier, from the manifest `packModule` writes, and holds WebGL2 to
// WebGPU. The page makes every texture from `ProgramTexture`, its texels from `texelOf`, on both
// tiers alike. `handles` reads a 2D array, a 3D and a cube texture and compares two depth textures,
// at texel centres, so the texels read are the same on each tier. `storage` reads and writes three
// storage textures across a barrier, and the page reads each texture back as bytes; its stores
// are values no rounding mode puts on either side of a step (no `k + 0.5` of 255). `volume` reads
// and writes two 3D storage textures, four slices deep (change 0226): what it loads of every
// slice goes into `out`, and the page reads the first slice of each texture back.
//
// It uses no Node API.

/** Each case as an author writes it, by its id. */
export const COMPUTE_CASES = {
  largeDoubles: `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
@compute([25]) export function main(li: builtin<"local_invocation_index">): void {
  const word = bitcast<f32>((li + 230) << 23);
  const big = word * 1.75;
  const x = f64(big);
  const w = f64(1.) / f64(f32(li + 3));
  const v = vec2f64(x * f64(0.375), x * f64(0.5));
  out[li * 10] = f32(x * w) / big;
  out[li * 10 + 1] = f32(x / (x * w)) / f32(li + 3);
  out[li * 10 + 2] = f32(sqrt(x)) / sqrt(big);
  out[li * 10 + 3] = f32(mix(x, -x, 0.25)) / big;
  out[li * 10 + 4] = f32(length(v)) / big;
  out[li * 10 + 5] = f32(distance(v, v * w)) / big;
  out[li * 10 + 6] = f32(normalize(v).x);
  const small = bitcast<f32>((li + 190) << 23);
  const least = bitcast<f32>((li + 1) << 23);
  const past = select(0., 1., f32(x + x) > 3.3e38) + select(0., 1., f32(x / w * x) > 3.3e38);
  out[li * 10 + 8] = f32(f64(small) / x) * (big / small) + past;
  out[li * 10 + 9] = f32(f64(least * 1.75) / f64(least * 1.25)) + f32(f64(1.5 / least) * f64(least)) + f32(x + x * f64(0.0078125)) / big;
  out[li * 10 + 7] = f32((v / v.yx).y * (v * w).x / v.x);
}
`,
  doubleStorage: `"use typeshade";
declare const scalar: storage<array<f64>, "read_write">;
declare const pairs: storage<array<vec2f64>, "read_write">;
declare const triples: storage<array<vec3f64>, "read_write">;
declare const quads: storage<array<vec4f64>, "read_write">;
declare const checks: storage<array<f32>, "read_write">;
@compute([4]) export function main(gid: builtin<"global_invocation_id">): void {
  const i = gid.x;
  const x = f64(1.) + f64(0.000000007450580596923828125) * f64(f32(i + 1));
  scalar[i] = x;
  pairs[i] = vec2f64(x, -x);
  triples[i] = vec3f64(x, x + f64(1.), -x);
  quads[i] = vec4f64(x, -x, x + f64(2.), x - f64(2.));
  quads[i] += vec4f64(f64(0.5));
  checks[i * 2] = f32(quads[i][2] - quads[i].x);
  storageBarrier();
  const v = triples[i].zyx;
  pairs[i] = vec2f64(v.x, v.z);
  checks[i * 2 + 1] = f32((scalar[i] - f64(1.)) * f64(134217728.));
}
`,
  doubleState: `"use typeshade";
declare const by: uniform<vec2f64>;
declare const kept: storage<array<f64>, "read_write">;
declare const out: storage<array<f32>, "read_write">;
@compute([4]) export function main(li: builtin<"local_invocation_index">): void {
  const x = f64(f32(li + 1)) + f64(f32(li + 3)) / 1073741824.;
  const turn = mat2<f64>(x, x + 1., -x, x * 2.);
  const past = x * 1e38 * 1e38;
  const at = vec2f64(x, -x) + by;
  kept[li] = past;
  storageBarrier();
  const seen = turn * vec2f64(2., 1.);
  out[li * 4] = f32((seen.x - f64(f32(li + 1))) * 1073741824.);
  out[li * 4 + 1] = f32((seen.y - f64(f32(li * 4 + 6))) * 1073741824.);
  out[li * 4 + 2] = f32(1. / past) + f32(1. / kept[li]) + 1.;
  out[li * 4 + 3] = f32((at - by).x) - f32((at - by).y);
  kept[li] = x;
}
`,
  textured: `"use typeshade";

declare const photo: texture_2d<f32>;
declare const smp: sampler;
declare const out: storage<array<f32>, "read_write">;
let row: workgroup<array<f32, 8>>;

function lum(c: vec4f): f32 {
  return c.x * 0.25 + c.y * 0.5 + c.z * 0.25;
}

@compute([8, 1, 1]) export function blurRow(li: builtin<"local_invocation_index">): void {
  const dims = textureDimensions(photo);
  for (let y: u32 = 0; y < dims.y; y++) {
    row[li] = lum(textureLoad(photo, vec2i(i32(li), i32(y)), 0));
    workgroupBarrier();
    const uv = vec2f(f32(li + 1) + 0.5, f32(y) + 0.5) / vec2f(dims);
    const right = lum(textureSampleLevel(photo, smp, uv, 0.));
    out[y * 8 + li] = row[(li + 7) % 8] * 100. + right + f32(dims.x * 1000);
    workgroupBarrier();
  }
}
`,
  twiddle: `"use typeshade";

declare const data: storage<array<f32>, "read_write">;

function rotation(k: u32, n: u32): vec2f {
  const angle: f64 = f64(-6.283185307179586) * f64(f32(k)) / f64(f32(n));
  return vec2f(f32(cos(angle)), f32(sin(angle)));
}

@compute([64, 1, 1]) export function twiddle(gid: builtin<"global_invocation_id">): void {
  const w = rotation(gid.x, 64);
  data[gid.x] = data[gid.x] * w.x + w.y;
}
`,
  butterfly: `"use typeshade";

declare const data: storage<array<f32>, "read_write">;
let tile: workgroup<array<f32, 64>>;

function rotation(k: u32, n: u32): vec2f {
  const angle: f64 = f64(-6.283185307179586) * f64(f32(k)) / f64(f32(n));
  return vec2f(f32(cos(angle)), f32(sin(angle)));
}

@compute([64, 1, 1]) export function butterfly(li: builtin<"local_invocation_index">): void {
  tile[li] = data[li];
  workgroupBarrier();
  const k = li % 32;
  const w = rotation(k, 64);
  if (li < 32) {
    data[li] = tile[k] + tile[k + 32] * w.x;
  } else {
    data[li] = tile[k] - tile[k + 32] * w.y;
  }
}
`,
  across: `"use typeshade";

declare const data: storage<array<f32>, "read_write">;
let tile: workgroup<array<f32, 64>>;

@compute([64, 1, 1]) export function across(li: builtin<"local_invocation_index">): void {
  const k = li % 32;
  const angle: f64 = f64(-6.283185307179586) * f64(f32(k)) / f64(64.);
  const w = vec2f64(cos(angle), sin(angle));
  tile[li] = data[li];
  workgroupBarrier();
  if (li < 32) {
    data[li] = tile[k] + tile[k + 32] * f32(w.x) + f32(angle);
  } else {
    data[li] = tile[k] - tile[k + 32] * f32(w.y);
  }
}
`,
  emulationNames: `"use typeshade";

declare const data: storage<array<f32>, "read_write">;
let tile: workgroup<array<f32, 64>>;
const _phx_wg = 2.;

function _phLoad(a: f32): f32 {
  return a * _phx_wg + 1.;
}

@compute([64, 1, 1]) export function names(li: builtin<"local_invocation_index">): void {
  tile[li] = _phLoad(data[li]);
  workgroupBarrier();
  data[li] = tile[63 - li];
}
`,
  twoWordSum: `"use typeshade";

declare const contributions: storage<array<i32>>;
declare const words: storage<array<atomic<u32>>, "read_write">;
declare const bytes: storage<array<u32>, "read_write">;

@compute([64, 1, 1]) export function twoWordSum(li: builtin<"local_invocation_index">): void {
  const c = (contributions[li] - 2) * 300000000 + i32(li);
  const low = u32(c);
  const old = atomicAdd(words[0], low);
  const carry = select(u32(0), u32(1), old + low < old);
  const extension = select(u32(0), u32(0xffffffff), c < 0);
  atomicAdd(words[1], extension + carry);
  storageBarrier();
  if (li < 8) {
    bytes[li] = (atomicLoad(words[li / 4]) >> ((li % 4) * 8)) & 0xff;
  }
}
`,
} as const;

/** The cases that must run on both WebGL2 tiers, the call layer's and the program runtime's: a
 *  case skipped there would pass the gate having shown nothing. */
export const ON_WEBGL2: readonly (keyof typeof COMPUTE_CASES)[] = [
  'largeDoubles',
  'textured',
  'twiddle',
  'butterfly',
  'across',
  'doubleStorage',
  'doubleState',
  'emulationNames',
];

/** A texture a program case binds, as the page makes it on each tier. */
export interface ProgramTexture {
  /** A sampled texture, or a storage texture the entry reads or writes. */
  readonly kind: 'sampled' | 'storage';
  readonly dim: '2d' | '2d-array' | '3d' | 'cube';
  readonly format: 'rgba8unorm' | 'rgba8uint' | 'r32float' | 'r32uint' | 'depth16unorm';
  /** Width, height, and layers or depth. */
  readonly size: readonly [number, number, number];
}

/** An entry the program runtime alone can dispatch, with how the page binds it. */
export interface ProgramCase {
  readonly source: string;
  readonly entry: string;
  readonly workgroups: number;
  readonly textures: Readonly<Record<string, ProgramTexture>>;
  readonly samplers: Readonly<
    Record<string, { readonly filter?: 'nearest'; readonly compare?: 'less' }>
  >;
  /** The `array<f32>` storage binding the entry writes, and its length, if it writes one. */
  readonly out?: { readonly name: string; readonly length: number };
}

/** Channel `c` of texel `(x, y, z)` of a texture of `format`, as the page uploads it: a byte for
 *  an 8-bit format, a float or an integer for a 32-bit one, a 16-bit word for depth16unorm. */
export function texelOf(
  format: ProgramTexture['format'],
  x: number,
  y: number,
  z: number,
  c: number,
): number {
  switch (format) {
    case 'rgba8unorm':
    case 'rgba8uint':
      return (x * 37 + y * 11 + z * 5 + c * 3 + 1) % 256;
    case 'r32float':
      return ((x + y * 8 + z * 64) % 17) / 4 - 1;
    case 'r32uint':
      return x + y * 8 + z * 64 + 1;
    case 'depth16unorm':
      return ((x * 7 + y * 3 + z * 5) % 16) * 4096;
  }
}

export const PROGRAM_CASES: Readonly<Record<string, ProgramCase>> = {
  handles: {
    source: `"use typeshade";

declare const layers: texture_2d_array<f32>;
declare const vol: texture_3d<u32>;
declare const env: texture_cube<f32>;
declare const shadow: texture_depth_2d;
declare const cascades: texture_depth_2d_array;
declare const smp: sampler;
declare const cmp: sampler_comparison;
declare const out: storage<array<f32>, "read_write">;

@compute([64, 1, 1]) export function handles(li: builtin<"local_invocation_index">): void {
  const x = i32(li % 4);
  const y = i32((li / 4) % 4);
  const z = i32(li / 16);
  const a = textureLoad(layers, vec2i(x, y), z % 3, 0);
  const b = textureLoad(vol, vec3i(x, y, z), 0);
  const axis = li % 6;
  const s = f32(li / 6 % 4) * 0.5 - 0.75;
  const t = f32(li / 24 % 2) * 0.5 - 0.25;
  let dir = vec3f(1., s, t);
  if (axis == 1) { dir = vec3f(-1., s, t); }
  if (axis == 2) { dir = vec3f(s, 1., t); }
  if (axis == 3) { dir = vec3f(s, -1., t); }
  if (axis == 4) { dir = vec3f(s, t, 1.); }
  if (axis == 5) { dir = vec3f(s, t, -1.); }
  const c = textureSampleLevel(env, smp, dir, 0.);
  const uv = (vec2f(f32(x), f32(y)) + 0.5) / 4.;
  const ref = f32(li % 16) / 16. + 1. / 32.;
  const d = textureSampleCompareLevel(shadow, cmp, uv, ref);
  const e = textureSampleCompareLevel(cascades, cmp, uv, z % 2, ref);
  const dims = textureDimensions(vol);
  out[li] = a.x + a.y * 2. + c.z * 4. + f32(b.x + b.w) * 8. + d * 16. + e * 32. + f32(dims.z) * 64.;
}
`,
    entry: 'handles',
    workgroups: 1,
    textures: {
      layers: { kind: 'sampled', dim: '2d-array', format: 'rgba8unorm', size: [4, 4, 3] },
      vol: { kind: 'sampled', dim: '3d', format: 'rgba8uint', size: [4, 4, 4] },
      env: { kind: 'sampled', dim: 'cube', format: 'rgba8unorm', size: [4, 4, 6] },
      shadow: { kind: 'sampled', dim: '2d', format: 'depth16unorm', size: [4, 4, 1] },
      cascades: { kind: 'sampled', dim: '2d-array', format: 'depth16unorm', size: [4, 4, 2] },
    },
    samplers: { smp: { filter: 'nearest' }, cmp: { filter: 'nearest', compare: 'less' } },
    out: { name: 'out', length: 64 },
  },
  handleNames: {
    source: `"use typeshade";

declare const _phx_rec: texture_2d<f32>;
declare const out: storage<array<f32>, "read_write">;

@compute([8, 1, 1]) export function names(gid: builtin<"global_invocation_id">): void {
  out[gid.x] = textureLoad(_phx_rec, vec2i(i32(gid.x), 0), 0).x;
}
`,
    entry: 'names',
    workgroups: 1,
    textures: { _phx_rec: { kind: 'sampled', dim: '2d', format: 'rgba8unorm', size: [8, 1, 1] } },
    samplers: {},
    out: { name: 'out', length: 8 },
  },
  storage: {
    source: `"use typeshade";

declare const acc: texture_storage_2d<"r32float", "read_write">;
declare const img: texture_storage_2d<"rgba8unorm", "write">;
declare const ids: texture_storage_2d<"r32uint", "write">;
let row: workgroup<array<f32, 8>>;

@compute([8, 1, 1]) export function paint(lid: builtin<"local_invocation_id">, wid: builtin<"workgroup_id">): void {
  const at = vec2i(i32(lid.x), i32(wid.x));
  const seen = textureLoad(acc, at).x;
  row[lid.x] = seen;
  workgroupBarrier();
  const left = row[(lid.x + 7) % 8];
  textureStore(acc, at, vec4f(seen * 2. + left, 0., 0., 0.));
  const dims = textureDimensions(img);
  textureStore(img, vec2u(lid.x, wid.x), vec4f(f32(lid.x) / 7., f32(wid.x) / 7., left / 7., 1.));
  textureStore(ids, at, vec4u(lid.x + wid.x * dims.x, u32(0), u32(0), u32(0)));
}
`,
    entry: 'paint',
    workgroups: 8,
    textures: {
      acc: { kind: 'storage', dim: '2d', format: 'r32float', size: [8, 8, 1] },
      img: { kind: 'storage', dim: '2d', format: 'rgba8unorm', size: [8, 8, 1] },
      ids: { kind: 'storage', dim: '2d', format: 'r32uint', size: [8, 8, 1] },
    },
    samplers: {},
  },
  volume: {
    source: `"use typeshade";

declare const acc: texture_storage_3d<"r32float", "read_write">;
declare const img: texture_storage_3d<"rgba8unorm", "write">;
declare const out: storage<array<f32>, "read_write">;

@compute([5, 3, 4]) export function solid(gid: builtin<"global_invocation_id">): void {
  const i = gid.x + gid.y * 5 + gid.z * 15;
  const seen = textureLoad(acc, vec3i(gid)).x;
  out[i] = seen;
  textureStore(acc, vec3i(gid), vec4f(seen * 2. + 1., 0., 0., 0.));
  const dims = textureDimensions(img);
  textureStore(img, gid, vec4f(f32(gid.x) / 7., f32(gid.z) / 7., f32(dims.z) / 7., 1.));
}
`,
    entry: 'solid',
    workgroups: 1,
    textures: {
      acc: { kind: 'storage', dim: '3d', format: 'r32float', size: [5, 3, 4] },
      img: { kind: 'storage', dim: '3d', format: 'rgba8unorm', size: [5, 3, 4] },
    },
    samplers: {},
    out: { name: 'out', length: 60 },
  },
};
