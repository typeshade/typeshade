// ═══ A compute entry as the WebGL2 executor's pass program (change 0054) ═══
//
// `phase-split.ts` cuts an entry into phases and `memory-words.ts` rewrites its memory to
// 32-bit words. This file turns the result into what the WebGL2 executor (`core/gl-compute.ts`)
// runs: one vertex program, whose outputs transform feedback captures, and the data the
// executor needs to read what it writes.
//
// One vertex is one invocation; its index is `gl_VertexID`. Memory is read from 2D array
// textures in the program's layout (`GlComputeLayout`). Each invocation has a record, one row of
// the record texture of its chunk (`local` is its row). The program:
//
//   1. derives the invocation's builtins from its index and the dispatch's shape (uniforms);
//   2. restores the invocation's state, every private variable of the split entry, from its
//      record, or on the first pass from the variables' initial values and the lengths in the
//      control uniform, so the executor uploads no records;
//   3. if its control texel says it runs (or the uniform says every invocation runs), takes the
//      value its last atomic operation returned, then runs the phase function, whose memory
//      reads are `_phLoad` (its own log first, else the memory texture as the pass began) and
//      whose writes are `_phStore` (to its log);
//   4. writes its record: the resume point, the log's count, the atomic request of the cut it
//      stopped at (a word and two operands) and the log's keys first, which the host reads,
//      then the other state words, then the log's values.
//
// Transform feedback takes 64 words a draw at least, so a longer record is drawn in slices
// (the uniform `group` picks one). A log entry's key is the root in its top four bits and the
// word in the rest; the word of a workgroup root already counts the workgroup's copy
// (`index × fixed`), so the scatter needs no more than the key.

import type { BindingDecl, Expr, FuncDecl, ModuleDecl, Stmt, StructDecl } from '../ir/nodes.js';
import {
  boolT,
  f32T,
  f64T,
  i32T,
  storageTexel,
  u32T,
  vec2iT,
  vec2uT,
  vec3uT,
  vec4fT,
  vec4uT,
  type ShaderType,
} from '../ir/types.js';
import { workgroupShapeOf } from '../ir/index.js';
import { sourceSpanOf } from '../ir/span.js';
import { emitGlslStages } from '../backends/glsl.js';
import { inheritSpellings, spellingsOf } from '../spelling-plan.js';
import { isGlslReserved } from '../backends/glsl-sanitize.js';
import { CAS_RESULT_STRUCTS, typeKey } from '../ir/types.js';
import { validate } from './validate.js';
import { layoutOf } from '../manifest/layout.js';
import { packLayout, type PackGlCompute } from '../manifest-types.js';
import { autoVars } from './opt/index.js';
import { splitPhases } from './phase-split.js';
import { lowerMemoryWords, referenced, type WordPlan } from './memory-words.js';
import { reachFrom } from './stage-bindings.js';
import { texturePairs } from './texture-pairs.js';
import { splitF64 } from '../fp64/df64-lib.js';

/** The width of every texture the executor makes: memory, state and output wrap into rows. */
export const GL_COMPUTE_WIDTH = 2048;

/** The rows of one layer. Memory, state and output are 2D array textures, so a buffer of any
 *  size is layers of `GL_COMPUTE_WIDTH × GL_COMPUTE_LAYER_ROWS` words; 2048 is the least
 *  `MAX_TEXTURE_SIZE` WebGL2 guarantees. */
export const GL_COMPUTE_LAYER_ROWS = 2048;

/** The shape of the executor's textures (`PackGlCompute['layout']`). A test passes a small one,
 *  so a few words already span several layers. */
export type GlComputeLayout = PackGlCompute['layout'];

/** The words of one log: four entries of four lanes (change 0054, decision 4). */
const LOG_WORDS = 16;

/** Where a record keeps what the host reads: the resume point, the log's count, the atomic
 *  request (three words) and the log's keys. */
const PC_WORD = 0;
const COUNT_WORD = 1;
const REQUEST_WORD = 2;
const KEYS_WORD = 5;

/** The bits of the control uniform's `misc.w`: the first pass, and a pass where every
 *  invocation runs and none has an atomic result waiting. */
export const GL_FIRST_PASS = 1;
export const GL_ALL_RUN = 2;

/** The texels one transform feedback draw takes: the 64 interleaved components WebGL2
 *  guarantees. */
const SLICE_TEXELS = 16;

/** One memory root, one atomic cut's request, and what the executor runs for one entry: the
 *  manifest's `PackGlCompute`, which the program runtime reads (change 0054). */
export type GlRoot = PackGlCompute['roots'][number];
export type GlRequest = PackGlCompute['requests'][number];
export type GlComputeProgram = PackGlCompute;

export class GlComputeError extends Error {}

const lit = (v: number, t: ShaderType = u32T): Expr => ({ op: 'lit', type: t, value: v });
const ref = (name: string, type: ShaderType): Expr => ({ op: 'varref', type, name });
const bin = (
  bop: '+' | '-' | '*' | '/' | '%' | '<<' | '|' | '&',
  a: Expr,
  b: Expr,
  t: ShaderType = u32T,
): Expr => ({
  op: 'binop',
  type: t,
  bop,
  a,
  b,
});
const call = (fn: string, type: ShaderType, args: Expr[]): Expr => ({ op: 'call', type, fn, args });
const member = (base: Expr, field: string, type: ShaderType): Expr => ({
  op: 'member',
  type,
  base,
  field,
});
const index = (base: Expr, idx: Expr, type: ShaderType): Expr => ({ op: 'index', type, base, idx });
const assign = (target: Expr, expr: Expr): Stmt => ({ s: 'assign', target, expr });
const cmp = (cop: '<' | '>=' | '==' | '!=', a: Expr, b: Expr): Expr => ({
  op: 'compare',
  type: boolT,
  cop,
  a,
  b,
});

const texU32: ShaderType = { kind: 'texture', dim: '2d-array', elem: 'u32' } as ShaderType;

/** `textureLoad` of word `w` of the array texture `tex`, laid out as `layout` says. */
const fetchIn =
  ({ width, layerRows }: GlComputeLayout) =>
  (tex: string, w: Expr): Expr => {
    const row = bin('/', w, lit(width));
    const coords: Expr = {
      op: 'construct',
      type: vec2iT,
      args: [
        call('i32', i32T, [bin('%', w, lit(width))]),
        call('i32', i32T, [bin('%', row, lit(layerRows))]),
      ],
    };
    const layer = call('i32', i32T, [bin('/', row, lit(layerRows))]);
    return member(
      call('textureLoadArray', vec4uT, [ref(tex, texU32), coords, layer, lit(0, i32T)]),
      'x',
      u32T,
    );
  };

/** The 32-bit lanes of a value of `t`, in the state's order: what a state variable takes. An
 *  emulated double takes the two `f32` words the GPU holds it as, `hi` and then `lo`, as a binding
 *  holds it (Rule 8.21), and a `vecN<f64>` a pair for each lane (#970). Exported for its tests,
 *  which run a double through its words and back on the `f32` oracle. */
export class Lanes {
  constructor(private readonly structs: ReadonlyMap<string, StructDecl>) {}

  count(t: ShaderType): number {
    switch (t.kind) {
      case 'scalar':
      case 'atomic':
        return 1;
      case 'f64':
        return 2;
      case 'vec':
        return t.n;
      case 'vec64':
        return 2 * t.n;
      case 'mat':
        // The emulation carries only `*` and `transpose` for a matrix of doubles (surface §39).
        if (t.elem === 'f64')
          throw new GlComputeError(`a ${typeKey(t)} is not supported yet in state (Rule 11.8)`);
        return t.cols * t.rows;
      case 'struct':
        return this.structs.get(t.name)!.fields.reduce((n, f) => n + this.count(f.type), 0);
      case 'array':
        if (t.size === undefined) throw new GlComputeError('a runtime-sized array in state');
        return t.size * this.count(t.elem);
      default:
        throw new GlComputeError(`a ${t.kind} is not supported yet in state (Rule 11.8)`);
    }
  }

  /** The words of `v`, lane by lane. */
  words(t: ShaderType, v: Expr): Expr[] {
    switch (t.kind) {
      case 'scalar':
      case 'atomic': {
        const s = t.kind === 'scalar' ? t.scalar : t.elem;
        if (s === 'u32') return [v];
        if (s === 'i32') return [call('u32', u32T, [v])];
        if (s === 'f32') return [call('bitcastU32', u32T, [v])];
        if (s === 'bool')
          return [{ op: 'select', type: u32T, cond: v, ifTrue: lit(1), ifFalse: lit(0) }];
        throw new GlComputeError(`a ${s} is not supported yet in state (Rule 11.8)`);
      }
      case 'f64': {
        // `hi` is the nearest `f32`, and `lo` what is left of the double: an `f32` holds it
        // exactly, since the emulation keeps its pair normalized (`fp64-lower.ts`), so `v` reads
        // back as the same pair. The narrow, the subtraction and the widen are the pass's own.
        const hi = call('f32', f32T, [v]);
        const lo = call('f32', f32T, [bin('-', v, call('f64', f64T, [hi]), f64T)]);
        return [call('bitcastU32', u32T, [hi]), call('bitcastU32', u32T, [lo])];
      }
      case 'vec':
        return Array.from({ length: t.n }, (_, k) =>
          this.words(
            { kind: 'scalar', scalar: t.elem },
            member(v, 'xyzw'[k]!, { kind: 'scalar', scalar: t.elem }),
          ),
        ).flat();
      case 'vec64':
        return Array.from({ length: t.n }, (_, k) =>
          this.words(f64T, member(v, 'xyzw'[k]!, f64T)),
        ).flat();
      case 'mat': {
        const col: ShaderType = { kind: 'vec', n: t.rows, elem: 'f32' };
        return Array.from({ length: t.cols }, (_, c) =>
          this.words(col, index(v, lit(c), col)),
        ).flat();
      }
      case 'struct':
        return this.structs
          .get(t.name)!
          .fields.flatMap((f) => this.words(f.type, member(v, f.name, f.type)));
      case 'array':
        return Array.from({ length: t.size! }, (_, i) =>
          this.words(t.elem, index(v, lit(i), t.elem)),
        ).flat();
      default:
        throw new GlComputeError(`a ${t.kind} is not supported yet in state (Rule 11.8)`);
    }
  }

  /** A value of `t` from `words`, consumed from the front. */
  value(t: ShaderType, words: Expr[]): Expr {
    switch (t.kind) {
      case 'scalar':
      case 'atomic': {
        const w = words.shift()!;
        const s = t.kind === 'scalar' ? t.scalar : t.elem;
        if (s === 'u32') return w;
        if (s === 'i32') return call('i32', i32T, [w]);
        if (s === 'f32') return call('bitcastF32', f32T, [w]);
        return cmp('!=', w, lit(0));
      }
      case 'f64': {
        // The pair again: `hi + lo`, which is the double, as the two words are normalized.
        const hi = call('f64', f64T, [call('bitcastF32', f32T, [words.shift()!])]);
        const lo = call('f64', f64T, [call('bitcastF32', f32T, [words.shift()!])]);
        return bin('+', hi, lo, f64T);
      }
      case 'vec':
        return {
          op: 'construct',
          type: t,
          args: Array.from({ length: t.n }, () =>
            this.value({ kind: 'scalar', scalar: t.elem }, words),
          ),
        };
      case 'vec64':
        return {
          op: 'construct',
          type: t,
          args: Array.from({ length: t.n }, () => this.value(f64T, words)),
        };
      case 'mat': {
        const col: ShaderType = { kind: 'vec', n: t.rows, elem: 'f32' };
        return {
          op: 'construct',
          type: t,
          args: Array.from({ length: t.cols }, () => this.value(col, words)),
        };
      }
      case 'struct':
        return {
          op: 'construct',
          type: t,
          args: this.structs.get(t.name)!.fields.map((f) => this.value(f.type, words)),
        };
      case 'array':
        return {
          op: 'construct',
          type: t,
          args: Array.from({ length: t.size! }, () => this.value(t.elem, words)),
        };
      default:
        throw new GlComputeError(`a ${t.kind} is not supported yet in state (Rule 11.8)`);
    }
  }

  /** The words of a constant initializer, evaluated here: a literal or a construct of them. */
  initial(t: ShaderType, init: Expr | undefined): number[] {
    const n = this.count(t);
    if (init === undefined) return new Array<number>(n).fill(0);
    const flat: (number | boolean)[] = [];
    const walk = (e: Expr): void => {
      if (e.op === 'lit') flat.push(e.value);
      else if (e.op === 'construct') e.args.forEach(walk);
      else throw new GlComputeError('a private variable whose initializer is not a literal');
    };
    walk(init);
    const view = new DataView(new ArrayBuffer(4));
    const bitsOf = (x: number): number => {
      view.setFloat32(0, x, true);
      return view.getUint32(0, true);
    };
    const scalars: string[] = [];
    const kinds = (x: ShaderType): void => {
      if (x.kind === 'scalar') scalars.push(x.scalar);
      else if (x.kind === 'f64') scalars.push('f64');
      else if (x.kind === 'vec') for (let k = 0; k < x.n; k++) scalars.push(x.elem);
      else if (x.kind === 'vec64') for (let k = 0; k < x.n; k++) scalars.push('f64');
      else if (x.kind === 'mat') for (let k = 0; k < x.cols * x.rows; k++) scalars.push('f32');
      else if (x.kind === 'struct') this.structs.get(x.name)!.fields.forEach((f) => kinds(f.type));
      else if (x.kind === 'array') for (let i = 0; i < x.size!; i++) kinds(x.elem);
    };
    kinds(t);
    // A vector literal of one argument is a splat.
    const values =
      flat.length === 1 && scalars.length > 1
        ? new Array<number | boolean>(scalars.length).fill(flat[0]!)
        : flat;
    // A double is its pair, `hi` and `lo`, as the pass splits a literal of one.
    return values.flatMap((v, i) => {
      if (typeof v === 'boolean') return [v ? 1 : 0];
      if (scalars[i] === 'f64') return splitF64(v).map(bitsOf);
      if (scalars[i] === 'f32') return [bitsOf(v)];
      return [v >>> 0];
    });
  }
}

/** A sampled texture the pass program reads (`PackGlCompute['textures']`). */
export type GlTexture = NonNullable<PackGlCompute['textures']>[number];

/** Why the pass program cannot bind a handle of type `t`, or `undefined` when it binds it as it
 *  is. GLSL ES 3.00 reads every sampler a fragment stage reads in a vertex stage as well: a 2D,
 *  2D array, 3D or cube texture of any element, a depth texture of those dimensions as the shadow
 *  sampler its comparison sampler fuses into, and the sampler. A 1D, cube array or multisampled
 *  texture is not supported yet on the WebGL2 tier (Rule 10.5). A storage
 *  texture is no sampler: `storageTexturesAsRoots` makes it a memory root. */
function glUnbound(t: ShaderType): string | undefined {
  switch (t.kind) {
    case 'sampler':
    case 'sampler-comparison':
      return undefined;
    case 'texture':
    case 'depth-texture':
      return t.dim === '2d' || t.dim === '2d-array' || t.dim === 'cube' || t.dim === '3d'
        ? undefined
        : 'which is not supported yet on the WebGL2 tier (Rule 10.5)';
    // A storage texture is a memory root of the pass program (`storageTexturesAsRoots`).
    case 'storage-texture':
      return undefined;
    default:
      return undefined;
  }
}

const isHandle = (t: ShaderType): boolean =>
  t.kind === 'texture' ||
  t.kind === 'storage-texture' ||
  t.kind === 'depth-texture' ||
  t.kind === 'sampler' ||
  t.kind === 'sampler-comparison';

/** The GLSL ES 3.00 sampler type the pass program declares a texture of `t` as. */
function glslSamplerOf(t: GlTexture): string {
  const dim = { '2d': '2D', '2d-array': '2DArray', '3d': '3D', cube: 'Cube' }[t.dim ?? '2d'];
  if (t.sample === 'depth') return `sampler${dim}Shadow`;
  return `${t.sample === 'uint' ? 'u' : t.sample === 'sint' ? 'i' : ''}sampler${dim}`;
}

/** The sampled textures `entry` reaches, each with the one sampler its calls pass it (a depth
 *  texture its comparison sampler), or `null` where a texture is only loaded or measured; or the
 *  reason a handle it reaches has no binding in the pass program. */
function sampledTextures(m: ModuleDecl, entry: string): GlTexture[] {
  const decl = m.funcs.find((f) => f.name === entry);
  if (decl === undefined) return [];
  const reach = reachFrom(m, [decl]);
  const handles = m.bindings.filter((b) => reach.bindings.has(b.name) && isHandle(b.type));
  for (const b of handles) {
    const why = glUnbound(b.type);
    if (why !== undefined)
      throw new GlComputeError(`it reaches the ${typeKey(b.type)} "${b.name}", ${why}`);
  }
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const pairs = texturePairs(
    reach.fns,
    byName,
    new Set(byName.keys()),
    new Set(m.bindings.map((b) => b.name)),
    true,
  );
  const out: GlTexture[] = [];
  for (const b of handles) {
    if (b.type.kind !== 'texture' && b.type.kind !== 'depth-texture') continue;
    const with_ = [...(pairs.get(b.name) ?? [])];
    if (with_.length > 1)
      throw new GlComputeError(
        `it samples "${b.name}" with ${with_.map((n) => `"${n}"`).join(' and ')}, and a texture with more than one sampler is not supported yet on the WebGL2 tier`,
      );
    const t = b.type;
    const dim = t.dim as '2d' | '2d-array' | '3d' | 'cube';
    out.push({
      name: b.name,
      sampler: with_[0] ?? null,
      sample:
        t.kind === 'depth-texture'
          ? 'depth'
          : t.elem === 'i32'
            ? 'sint'
            : t.elem === 'u32'
              ? 'uint'
              : 'float',
      // A 2D texture carries no `dim`, as a manifest written before the other dimensions did.
      ...(dim === '2d' ? {} : { dim }),
    });
  }
  return out;
}

/** A storage texture the pass program holds as a memory root (`PackGlCompute['storageTextures']`). */
export type GlStorageTexture = NonNullable<PackGlCompute['storageTextures']>[number];

/** `m` with every storage texture `entry` reaches made a memory root of words (change 0054,
 *  fifth amendment): GLSL ES 3.00 has no image load and store, so the pass program keeps the
 *  texels as a storage array of `vec4`s, four words a texel in the texture's row order, layer
 *  after layer, and the executor reads the texture into it before the first pass and draws it
 *  back after the last. Its writes are then ordinary stores, which take the write log, the
 *  scatter and the phased order of every other store.
 *
 *  The `k`-th texture `t` becomes the storage array `t` and the uniform `_phx_sizek`, whose `s` is
 *  its width, height and layers. `textureStore` is a call of `_phx_stk`, which writes a texel inside the
 *  texture and drops one outside it, as WGSL lets a store do; a texel of a format with fewer than
 *  four channels is stored as the texture would give it back (`(r, 0, 0, 1)`, `(r, g, 0, 1)`), so
 *  a later `textureLoad` of a `read_write` texture reads what WebGPU's does. `textureLoad` is a
 *  call of `_phx_ldk`, which clamps the coordinate into the texture, one of the values WGSL
 *  allows for a read outside it (`_phx_ldk`). `textureDimensions` and `textureNumLayers` read the uniform. */
function storageTexturesAsRoots(
  m: ModuleDecl,
  entry: string,
): { module: ModuleDecl; storage: GlStorageTexture[] } {
  const decl = m.funcs.find((f) => f.name === entry);
  if (decl === undefined) return { module: m, storage: [] };
  const reach = reachFrom(m, [decl]);
  const textures = m.bindings.filter(
    (b) => reach.bindings.has(b.name) && b.type.kind === 'storage-texture',
  );
  if (textures.length === 0) return { module: m, storage: [] };
  for (const f of m.funcs)
    for (const p of f.params)
      if (p.type.kind === 'storage-texture')
        throw new GlComputeError(
          `it passes the ${typeKey(p.type)} "${p.name}" to the function "${f.name}", and the WebGL2 tier reads a storage texture only by its binding's name`,
        );
  const storage: GlStorageTexture[] = [];
  const sizes: StructDecl[] = [];
  const helpers: FuncDecl[] = [];
  const replaced = new Map<string, BindingDecl[]>();
  for (const b of textures) {
    const t = b.type as Extract<ShaderType, { kind: 'storage-texture' }>;
    if (t.access !== 'read' && t.format === 'rgba8snorm')
      throw new GlComputeError(
        `it reaches the ${typeKey(t)} "${b.name}", a format that is not supported yet on the WebGL2 tier (Rule 10.5)`,
      );
    const elem = storageTexel(t.format);
    const texelT: ShaderType = { kind: 'vec', n: 4, elem };
    const arrayT: ShaderType = { kind: 'array', elem: texelT };
    const k = storage.length;
    const size = `_phx_size${String(k)}`;
    const sizeT: ShaderType = { kind: 'struct', name: `_PhSize${String(k)}` };
    const layered = t.dim === '2d-array';
    const S = (j: number): Expr => member(member(ref(size, sizeT), 's', vec4uT), 'xyzw'[j]!, u32T);
    const c = ref('c', vec2iT);
    const cx = member(c, 'x', i32T);
    const cy = member(c, 'y', i32T);
    const l = ref('l', i32T);
    const toI = (e: Expr): Expr => call('i32', i32T, [e]);
    const toU = (e: Expr): Expr => call('u32', u32T, [e]);
    const and = (a: Expr, b2: Expr): Expr => ({
      op: 'logical',
      type: boolT,
      lop: '&&',
      a,
      b: b2,
    });
    const inside = (v: Expr, n: Expr): Expr =>
      and(cmp('>=', v, lit(0, i32T)), {
        op: 'compare',
        type: boolT,
        cop: '<',
        a: v,
        b: toI(n),
      });
    const at = (x: Expr, y: Expr, z: Expr): Expr =>
      bin('+', bin('*', bin('+', bin('*', z, S(1)), y), S(0)), x);
    const params = [{ name: 'c', type: vec2iT }, ...(layered ? [{ name: 'l', type: i32T }] : [])];
    // The texel as the texture keeps it: the channels its format has, the rest (0, 0, 1).
    const channels = /^rgba|^bgra/.test(t.format) ? 4 : /^rg/.test(t.format) ? 2 : 1;
    const one = lit(1, elem === 'f32' ? f32T : elem === 'i32' ? i32T : u32T);
    const zero = lit(0, one.type);
    const v = ref('v', texelT);
    const kept: Expr =
      channels === 4
        ? v
        : {
            op: 'construct',
            type: texelT,
            args: [0, 1, 2, 3].map((j) =>
              j < channels ? member(v, 'xyzw'[j]!, one.type) : j === 3 ? one : zero,
            ),
          };
    const clampTo = (e: Expr, n: Expr): Expr =>
      toU(call('clamp', i32T, [e, lit(0, i32T), bin('-', toI(n), lit(1, i32T), i32T)]));
    const store = `_phx_st${String(k)}`;
    const load = `_phx_ld${String(k)}`;
    if (t.access !== 'read')
      helpers.push({
        name: store,
        params: [...params, { name: 'v', type: texelT }],
        ret: { kind: 'void' },
        body: [
          {
            s: 'if',
            arms: [
              {
                cond: [inside(cy, S(1)), ...(layered ? [inside(l, S(2))] : [])].reduce(
                  and,
                  inside(cx, S(0)),
                ),
                body: [
                  assign(
                    index(
                      ref(b.name, arrayT),
                      at(toU(cx), toU(cy), layered ? toU(l) : lit(0)),
                      texelT,
                    ),
                    kept,
                  ),
                ],
              },
            ],
          },
        ],
      });
    if (t.access !== 'write')
      helpers.push({
        name: load,
        params,
        ret: texelT,
        body: [
          {
            s: 'return',
            expr: index(
              ref(b.name, arrayT),
              at(clampTo(cx, S(0)), clampTo(cy, S(1)), layered ? clampTo(l, S(2)) : lit(0)),
              texelT,
            ),
          },
        ],
      });
    replaced.set(b.name, [
      {
        group: b.group,
        binding: b.binding,
        name: b.name,
        space: 'storage',
        access: t.access === 'read' ? 'read' : 'read_write',
        type: arrayT,
      },
      { group: 3, binding: k, name: size, space: 'uniform', type: sizeT },
    ]);
    sizes.push({ name: sizeT.name, fields: [{ name: 's', type: vec4uT }] });
    storage.push({
      name: b.name,
      format: t.format,
      access: t.access,
      ...(layered ? { dim: '2d-array' as const } : {}),
      texel: elem === 'f32' ? 'float' : elem === 'i32' ? 'sint' : 'uint',
      size,
    });
  }
  const isTex = (e: unknown): e is Expr & { op: 'varref'; name: string } =>
    typeof e === 'object' &&
    e !== null &&
    (e as Expr).op === 'varref' &&
    replaced.has((e as { name: string }).name);
  const funcs = m.funcs.map(
    (f) =>
      deepMap(f, (o) => {
        if (o['op'] !== 'call' || !isTex((o['args'] as Expr[])[0])) return o;
        const args = o['args'] as Expr[];
        const name = (args[0] as { name: string }).name;
        const k = storage.findIndex((x) => x.name === name);
        const size = member(
          ref(storage[k]!.size, { kind: 'struct', name: `_PhSize${String(k)}` }),
          's',
          vec4uT,
        );
        const coord = (e: Expr): Expr => ({ op: 'construct', type: vec2iT, args: [e] });
        const layered = storage[k]!.dim === '2d-array';
        const rest = layered ? [coord(args[1]!), call('i32', i32T, [args[2]!])] : [coord(args[1]!)];
        switch (o['fn']) {
          case 'textureStore':
            return { ...o, fn: `_phx_st${String(k)}`, args: [...rest, args[layered ? 3 : 2]!] };
          case 'textureLoad':
            return { ...o, fn: `_phx_ld${String(k)}`, args: rest };
          case 'textureDimensions':
            return {
              op: 'construct',
              type: vec2uT,
              args: [member(size, 'x', u32T), member(size, 'y', u32T)],
            };
          case 'textureNumLayersStorage':
            return member(size, 'z', u32T);
          default:
            throw new GlComputeError(
              `it calls ${String(o['fn'])} on the storage texture "${name}", which is not supported yet on the WebGL2 tier (Rule 11.8)`,
            );
        }
      }) as FuncDecl,
  );
  return {
    module: {
      ...m,
      structs: [...m.structs, ...sizes],
      bindings: m.bindings.flatMap((b) => replaced.get(b.name) ?? [b]),
      funcs: [...helpers, ...funcs],
    },
    storage,
  };
}

/** Split `entry` of `m` and build its pass program. `m` is a module as `compile()` returns it. */
export function buildGlCompute(
  m: ModuleDecl,
  entry: string,
  layout: GlComputeLayout = { width: GL_COMPUTE_WIDTH, layerRows: GL_COMPUTE_LAYER_ROWS },
): GlComputeProgram {
  validate(m);
  const fetch = fetchIn(layout);
  const W = layout.width;
  const sampled = sampledTextures(m, entry);
  const { module: rooted, storage } = storageTexturesAsRoots(m, entry);
  const plan: WordPlan = lowerMemoryWords(splitPhases(autoVars(rooted), entry));
  const pm = plan.module;
  const structs = new Map<string, StructDecl>([
    ...CAS_RESULT_STRUCTS.map((c) => [c.name, c] as const),
    ...pm.structs.map((s) => [s.name, s] as const),
  ]);
  const lanes = new Lanes(structs);
  const decl = pm.funcs.find((f) => f.name === entry)!;
  const size = workgroupShapeOf(decl) ?? [64, 1, 1];
  const perGroup = size[0] * size[1] * size[2];

  // The record each invocation writes per pass, in words: the resume point, the log's count,
  // the atomic request (a word and two operands) and the log's keys, which the host reads, then
  // every other private variable, then the log's values. A texel holds four words.
  const privates = (pm.vars ?? []).filter((v) => v.space === 'private');
  const pcVar = privates.find((v) => v.name === plan.pc)!;
  if (lanes.count(pcVar.type) !== 1) throw new GlComputeError('a resume point of more than a word');
  const at = new Map<string, number>([[plan.pc, PC_WORD]]);
  const init: [number, number[]][] = [[PC_WORD, lanes.initial(pcVar.type, pcVar.init)]];
  let words = KEYS_WORD + LOG_WORDS;
  for (const v of privates) {
    if (v.name === plan.pc) continue;
    at.set(v.name, words);
    init.push([words, lanes.initial(v.type, v.init)]);
    words += lanes.count(v.type);
  }
  const valuesAt = words;
  const recordTexels = Math.ceil((valuesAt + LOG_WORDS) / 4);
  // Transform feedback takes `SLICE_TEXELS` texels a draw at least, so a longer record is drawn
  // in slices, each into its own buffer.
  const sliceTexels = Math.min(SLICE_TEXELS, recordTexels);
  const slices = Math.ceil(recordTexels / sliceTexels);

  // The control uniform: which slice this draw writes, and the dispatch's shape.
  const CTL = '_phx_ctl';
  const ctlT: ShaderType = { kind: 'struct', name: '_PhCtl' };
  const ctlStruct: StructDecl = {
    name: '_PhCtl',
    fields: [
      { name: 'nwg', type: { kind: 'vec', n: 4, elem: 'u32' } },
      { name: 'misc', type: { kind: 'vec', n: 4, elem: 'u32' } },
      { name: 'lens', type: { kind: 'array', elem: vec4uT, size: 4 } },
    ],
  };
  const ctl = (field: 'nwg' | 'misc', k: number): Expr =>
    member(member(ref(CTL, ctlT), field, vec4uT), 'xyzw'[k]!, u32T);
  const group = ctl('misc', 0);
  const count = ctl('misc', 1);
  const chunkBase = ctl('misc', 2);
  // `FIRST`: the first pass, whose records start from the initial values, so the executor
  // uploads none. `ALL`: every invocation runs and none has an atomic result waiting, so no
  // control texel is read.
  const flags = ctl('misc', 3);
  const flag = (bit: number): Expr => cmp('!=', bin('&', flags, lit(bit)), lit(0));
  // A runtime-sized root's element count, which the first pass takes from the uniform.
  const lens = (r: number): Expr =>
    member(
      index(
        member(ref(CTL, ctlT), 'lens', { kind: 'array', elem: vec4uT, size: 4 }),
        lit(r >> 2),
        vec4uT,
      ),
      'xyzw'[r & 3]!,
      u32T,
    );

  // The memory textures, one per root; the record texture of the invocations this draw runs
  // (one invocation a row); and each invocation's control texel, which the host writes: whether
  // it runs, and what its atomic operation returned.
  const memTex = plan.roots.map((_, i) => `_phx_mem${String(i)}`);
  const REC = '_phx_rec';
  const INV = '_phx_inv';
  const textures = [...memTex, REC, INV];

  // The log, the invocation's index and its workgroup's linear index.
  const LA = '_phx_la';
  const LV = '_phx_lv';
  const LN = '_phx_ln';
  const WG = '_phx_wg';
  const logT: ShaderType = { kind: 'array', elem: u32T, size: LOG_WORDS };
  const extraPrivates = [
    { name: LA, space: 'private' as const, type: logT },
    { name: LV, space: 'private' as const, type: logT },
    { name: LN, space: 'private' as const, type: u32T },
    { name: WG, space: 'private' as const, type: u32T },
  ];

  // `_phLoad(root, word)` and `_phStore(root, word, bits)`.
  const physical = (word: Expr, r: number): Expr =>
    plan.roots[r]!.space === 'workgroup'
      ? bin('+', word, bin('*', ref(WG, u32T), lit(plan.roots[r]!.fixed)))
      : word;
  const key = (r: number, w: Expr): Expr => bin('|', bin('<<', lit(r), lit(28)), w);
  const rootP = ref('root', u32T);
  const wordP = ref('word', u32T);
  const loadBody: Stmt[] = [
    {
      s: 'switch',
      scrut: rootP,
      cases: plan.roots.map((_, r) => {
        const P = ref(`p${String(r)}`, u32T);
        const K = ref(`k${String(r)}`, u32T);
        const I = ref(`i${String(r)}`, u32T);
        return {
          values: [r],
          body: [
            { s: 'let', name: `p${String(r)}`, expr: physical(wordP, r) },
            { s: 'let', name: `k${String(r)}`, expr: key(r, P) },
            {
              s: 'for',
              init: { s: 'var', name: `i${String(r)}`, type: u32T, init: ref(LN, u32T) },
              cond: cmp('>=', I, lit(1)),
              update: assign(I, bin('-', I, lit(1))),
              body: [
                {
                  s: 'if',
                  arms: [
                    {
                      cond: cmp('==', index(ref(LA, logT), bin('-', I, lit(1)), u32T), K),
                      body: [
                        { s: 'return', expr: index(ref(LV, logT), bin('-', I, lit(1)), u32T) },
                      ],
                    },
                  ],
                },
              ],
            },
            { s: 'return', expr: fetch(memTex[r]!, P) },
          ],
        } as { values: number[]; body: Stmt[] };
      }),
      defaultBody: [],
    },
    { s: 'return', expr: lit(0) },
  ];
  const loadFn: FuncDecl = {
    name: '_phLoad',
    params: [
      { name: 'root', type: u32T },
      { name: 'word', type: u32T },
    ],
    ret: u32T,
    body: loadBody,
  };
  const storeFn: FuncDecl = {
    name: '_phStore',
    params: [
      { name: 'root', type: u32T },
      { name: 'word', type: u32T },
      { name: 'bits', type: u32T },
    ],
    ret: { kind: 'void' },
    body: [
      {
        s: 'switch',
        scrut: rootP,
        cases: plan.roots.map((_, r) => ({
          values: [r],
          body: [
            assign(index(ref(LA, logT), ref(LN, u32T), u32T), key(r, physical(wordP, r))),
            assign(index(ref(LV, logT), ref(LN, u32T), u32T), ref('bits', u32T)),
          ],
        })),
        defaultBody: [],
      },
      assign(ref(LN, u32T), bin('+', ref(LN, u32T), lit(1))),
    ],
  };

  // The phase function, no longer an entry.
  const run: FuncDecl = {
    name: '_phx_run',
    params: decl.params.map((p) => ({ name: p.name, type: p.type })),
    ret: { kind: 'void' },
    body: decl.body,
  };

  // The vertex entry: one vertex is one invocation, `idx` in the dispatch and `local` in the
  // record texture of its chunk.
  const idx = ref('idx', u32T);
  const local = ref('local', u32T);
  const LH = layout.layerRows;
  const lidx = ref('lidx', u32T);
  const wl = ref('wl', u32T);
  const nwg = (k: number): Expr => ctl('nwg', k);
  const v3 = (a: Expr, b: Expr, c: Expr): Expr => ({
    op: 'construct',
    type: vec3uT,
    args: [a, b, c],
  });
  const wid = v3(
    bin('%', wl, nwg(0)),
    bin('%', bin('/', wl, nwg(0)), nwg(1)),
    bin('/', wl, bin('*', nwg(0), nwg(1))),
  );
  const lid = v3(
    bin('%', lidx, lit(size[0])),
    bin('%', bin('/', lidx, lit(size[0])), lit(size[1])),
    bin('/', lidx, lit(size[0] * size[1])),
  );
  const builtin = (name: string | undefined): Expr => {
    switch (name) {
      case 'local_invocation_index':
        return lidx;
      case 'local_invocation_id':
        return ref('lid', vec3uT);
      case 'workgroup_id':
        return ref('wid', vec3uT);
      case 'num_workgroups':
        return v3(nwg(0), nwg(1), nwg(2));
      // A subgroup is one invocation on this target (Rule 11.21, change 0117).
      case 'subgroup_invocation_id':
        return lit(0);
      case 'subgroup_size':
        return lit(1);
      case 'subgroup_id':
        return lidx;
      case 'num_subgroups':
        return lit(size[0] * size[1] * size[2]);
      case 'global_invocation_id':
        return {
          op: 'binop',
          type: vec3uT,
          bop: '+',
          a: {
            op: 'binop',
            type: vec3uT,
            bop: '*',
            a: ref('wid', vec3uT),
            b: v3(lit(size[0]), lit(size[1]), lit(size[2])),
          },
          b: ref('lid', vec3uT),
        };
      default:
        throw new GlComputeError(`a compute entry parameter with no builtin (${name ?? 'none'})`);
    }
  };
  // The record texels the restore reads, each fetched once, and the control texel.
  const restoreTexels = Math.ceil(valuesAt / 4);
  const recTexel = (t: number): Expr => ref(`_phx_rt${String(t)}`, vec4uT);
  const fetchRec: Stmt[] = Array.from({ length: restoreTexels }, (_, t) => ({
    s: 'let',
    name: `_phx_rt${String(t)}`,
    expr: call('textureLoadArray', vec4uT, [
      ref(REC, texU32),
      {
        op: 'construct',
        type: vec2iT,
        args: [lit(t, i32T), call('i32', i32T, [bin('%', local, lit(LH))])],
      },
      call('i32', i32T, [bin('/', local, lit(LH))]),
      lit(0, i32T),
    ]),
  }));
  const recWord = (k: number): Expr => member(recTexel(Math.floor(k / 4)), 'xyzw'[k % 4]!, u32T);
  const invRow = bin('/', idx, lit(W));
  const fetchInv: Stmt[] = [
    {
      s: 'var',
      name: '_phx_iv',
      type: vec4uT,
      init: { op: 'construct', type: vec4uT, args: [lit(1), lit(0), lit(0), lit(0)] },
    },
    {
      s: 'if',
      arms: [
        {
          cond: cmp('==', bin('&', flags, lit(GL_ALL_RUN)), lit(0)),
          body: [
            assign(
              ref('_phx_iv', vec4uT),
              call('textureLoadArray', vec4uT, [
                ref(INV, texU32),
                {
                  op: 'construct',
                  type: vec2iT,
                  args: [
                    call('i32', i32T, [bin('%', idx, lit(W))]),
                    call('i32', i32T, [bin('%', invRow, lit(LH))]),
                  ],
                },
                call('i32', i32T, [bin('/', invRow, lit(LH))]),
                lit(0, i32T),
              ]),
            ),
          ],
        },
      ],
    },
  ];
  const iv = (c: number): Expr => member(ref('_phx_iv', vec4uT), 'xyzw'[c]!, u32T);
  const restore: Stmt[] = privates.map((v) => {
    const ws = Array.from({ length: lanes.count(v.type) }, (_, k) => recWord(at.get(v.name)! + k));
    return assign(ref(v.name, v.type), lanes.value(v.type, ws));
  });
  const rootOfLength = new Map(plan.roots.map((r, k) => [`_phx_len_${r.name}`, k]));
  const initial: Stmt[] = privates.map((v) => {
    const r = rootOfLength.get(v.name);
    if (r !== undefined) return assign(ref(v.name, v.type), lanes.value(v.type, [lens(r)]));
    const ws = lanes.initial(v.type, v.init).map((w) => lit(w));
    return assign(ref(v.name, v.type), lanes.value(v.type, ws));
  });
  const begin: Stmt = {
    s: 'if',
    arms: [{ cond: flag(GL_FIRST_PASS), body: initial }],
    elseBody: [...fetchRec, ...restore],
  } as Stmt;
  const pc = ref(plan.pc, u32T);
  // An invocation that resumes after an atomic operation takes the value the host's resolve
  // gave it, from its control texel.
  const results: Stmt = {
    s: 'switch',
    scrut: pc,
    cases: [...plan.requests]
      .filter(([, rq]) => rq.result !== undefined)
      .map(([p, rq]) => {
        const v = privates.find((x) => x.name === rq.result)!;
        return {
          values: [p],
          body: [assign(ref(v.name, v.type), lanes.value(v.type, [iv(1), iv(2)]))],
        };
      }),
    defaultBody: [],
  };
  const outT: ShaderType = { kind: 'array', elem: u32T, size: slices * sliceTexels * 4 };
  const O = ref('o', outT);
  const put = (k: number, e: Expr): Stmt => assign(index(O, lit(k), u32T), e);
  const save: Stmt[] = privates.flatMap((v) =>
    lanes.words(v.type, ref(v.name, v.type)).map((w, k) => put(at.get(v.name)! + k, w)),
  );
  const logOut: Stmt[] = [
    put(COUNT_WORD, ref(LN, u32T)),
    ...Array.from({ length: LOG_WORDS }, (_, i) => [
      put(KEYS_WORD + i, index(ref(LA, logT), lit(i), u32T)),
      put(valuesAt + i, index(ref(LV, logT), lit(i), u32T)),
    ]).flat(),
  ];
  const requestOut: Stmt = {
    s: 'switch',
    scrut: pc,
    cases: [...plan.requests].map(([p, rq]) => ({
      values: [p],
      body: [
        put(REQUEST_WORD, rq.word),
        ...rq.operands
          .slice(0, 2)
          .map((o, i) => put(REQUEST_WORD + 1 + i, lanes.words(o.type, o)[0]!)),
      ],
    })),
    defaultBody: [],
  };
  const OUT = '_PhRec';
  const varyings = Array.from({ length: sliceTexels }, (_, j) => `_phx_o${String(j)}`);
  const outStruct: StructDecl = {
    name: OUT,
    fields: [
      { name: '_phx_p', type: vec4fT, builtin: 'position', attr: '@builtin(position)' },
      ...varyings.map((name, j) => ({
        name,
        type: vec4uT,
        location: j,
        interpolate: 'flat',
        attr: `@location(${String(j)}) @interpolate(flat)`,
      })),
    ],
  };
  const slice = (j: number): Expr => ({
    op: 'construct',
    type: vec4uT,
    args: [0, 1, 2, 3].map((c) =>
      index(O, bin('+', bin('*', group, lit(sliceTexels * 4)), lit(j * 4 + c)), u32T),
    ),
  });
  const main: FuncDecl = {
    name: '_phx_pass',
    params: [{ name: 'vi', type: u32T, builtin: 'vertex_index' }],
    ret: { kind: 'struct', name: OUT },
    attrs: ['@vertex'],
    stage: 'vertex',
    body: [
      { s: 'var', name: 'o', type: outT },
      { s: 'let', name: 'idx', expr: ref('vi', u32T) },
      { s: 'let', name: 'local', expr: bin('-', idx, chunkBase) },
      {
        s: 'if',
        arms: [
          {
            cond: cmp('<', idx, count),
            body: [
              { s: 'let', name: 'lidx', expr: bin('%', idx, lit(perGroup)) },
              { s: 'let', name: 'wl', expr: bin('/', idx, lit(perGroup)) },
              { s: 'let', name: 'wid', expr: wid },
              { s: 'let', name: 'lid', expr: lid },
              assign(ref(WG, u32T), wl),
              assign(ref(LN, u32T), lit(0)),
              begin,
              ...fetchInv,
              {
                s: 'if',
                arms: [
                  {
                    cond: cmp('!=', iv(0), lit(0)),
                    body: [
                      results,
                      {
                        s: 'call',
                        expr: call(
                          '_phx_run',
                          { kind: 'void' },
                          decl.params.map((p) => builtin(p.builtin)),
                        ),
                      },
                    ],
                  },
                ],
              },
              ...save,
              ...logOut,
              requestOut,
            ],
          },
        ],
      },
      {
        s: 'return',
        expr: {
          op: 'construct',
          type: { kind: 'struct', name: OUT },
          args: [
            {
              op: 'construct',
              type: vec4fT,
              args: [lit(0, f32T), lit(0, f32T), lit(0, f32T), lit(1, f32T)],
            },
            ...varyings.map((_, j) => slice(j)),
          ],
        },
      },
    ],
  };

  // The uniforms the entry and its callees read: one only another entry reads is given no value.
  const read = referenced(pm.funcs);
  const module: ModuleDecl = {
    ...pm,
    structs: [...pm.structs, ctlStruct, outStruct],
    bindings: [
      ...pm.bindings.filter((b) => b.space === 'uniform'),
      { group: 1, binding: 0, name: CTL, space: 'uniform', type: ctlT },
      ...textures.map((name, i) => ({
        group: 2,
        binding: i,
        name,
        space: 'uniform' as const,
        type: texU32,
      })),
    ],
    vars: [...(pm.vars ?? []).filter((v) => v.space === 'private'), ...extraPrivates],
    funcs: [...pm.funcs.filter((f) => f.name !== entry), run, loadFn, storeFn, main],
  };
  // Each sampled texture is named `_phx_tex<k>` in the pass program, as the memory roots are
  // named `_phx_mem<r>`: the executor binds a sampler by that name, so the GLSL spelling of the
  // texture the author wrote does not reach the executor (Proposal 0070, C9).
  const samplerNames = new Map(sampled.map((t, k) => [t.name, `_phx_tex${String(k)}`] as const));
  // The legalised module names the same things as `module`, so it takes the plan of `module`.
  // The uniform block names below are read from that plan, the same one the program is emitted with.
  const names = spellingsOf(module).glsl;
  const { vertex } = emitGlslStages(
    inheritSpellings(legalize(renameSamplers(module, samplerNames)), module),
    { vertexEntry: '_phx_pass' },
  );
  // A texture the entry reaches is one the pass program reads by its own name, or the executor
  // would bind it to nothing.
  for (const t of sampled) {
    const type = glslSamplerOf(t);
    const at = samplerNames.get(t.name)!;
    if (!new RegExp(`uniform (?:\\w+ )*${type} ${at};`).test(vertex))
      throw new GlComputeError(`its GLSL declares no ${type} for "${t.name}"`);
  }
  // A uniform block is declared under the GLSL spelling of its struct (the name the program's
  // `uniform` declaration gives the block), or under the wrapper's name for a value that is not
  // a struct.
  const uniforms = pm.bindings
    .filter((b) => b.space === 'uniform' && read.has(b.name) && !isHandle(b.type))
    .map((b) => {
      const layout = layoutOf(b.type, 'std140', structs);
      if ('none' in layout) throw new GlComputeError(`uniform '${b.name}': ${layout.none}`);
      return {
        name: b.name,
        block:
          b.type.kind === 'struct'
            ? (names.structs.get(b.type.name) ?? b.type.name)
            : `_PhU_${b.name}`,
        layout: packLayout(layout),
      };
    });

  const cuts: Record<number, 'barrier' | 'atomic' | 'log'> = {};
  const barriers: Record<number, { fn: string; line: string }> = {};
  for (const [p, c] of plan.cuts) {
    cuts[p] = c.kind;
    if (c.kind !== 'barrier') continue;
    const where = c.stmt ? sourceSpanOf(c.stmt) : undefined;
    barriers[p] = {
      fn: c.fn,
      line: where === undefined ? 'a line without a span' : `line ${where.line}`,
    };
  }
  const requests: Record<number, GlRequest> = {};
  for (const [p, rq] of plan.requests) {
    requests[p] = {
      fn: rq.fn,
      root: rq.root,
      elem: rq.elem,
      ...(rq.result === undefined ? {} : { result: at.get(rq.result)! }),
      pair: rq.fn === 'atomicCompareExchangeWeak',
    };
  }
  const lengthWords: Record<string, number> = {};
  const roots: GlRoot[] = plan.roots.map((r) => {
    const len = `_phx_len_${r.name}`;
    if (at.has(len)) lengthWords[r.name] = at.get(len)!;
    return {
      name: r.name,
      space: r.space,
      fixed: r.fixed,
      stride: r.stride,
      ...(at.has(len) ? { length: len } : {}),
    };
  });
  return {
    entry,
    layout,
    vertex,
    varyings,
    workgroupSize: size,
    roots,
    recordTexels,
    sliceTexels,
    slices,
    pcWord: PC_WORD,
    countWord: COUNT_WORD,
    requestAt: REQUEST_WORD,
    keysAt: KEYS_WORD,
    valuesAt,
    init,
    lengthWords,
    done: plan.done,
    cuts,
    barriers,
    requests,
    uniforms,
    ...(sampled.length > 0 ? { textures: sampled } : {}),
    ...(storage.length > 0 ? { storageTextures: storage } : {}),
  };
}

/** Rebuild plain IR data with `f` applied to every object, children first. A call's `declRef`
 *  and a node's `span` are kept as they are. */
function deepMap(x: unknown, f: (o: Record<string, unknown>) => unknown): unknown {
  if (x === null || typeof x !== 'object') return x;
  if (Array.isArray(x)) return x.map((y) => deepMap(y, f));
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x))
    o[k] = k === 'declRef' || k === 'span' ? v : deepMap(v, f);
  return f(o);
}

/** `m` with each sampled texture's binding and its uses renamed by `names` (Proposal 0070, C9). */
function renameSamplers(m: ModuleDecl, names: ReadonlyMap<string, string>): ModuleDecl {
  if (names.size === 0) return m;
  return deepMap(m, (o) => {
    const name = o['name'];
    if (typeof name !== 'string' || !names.has(name)) return o;
    // A use of the texture, or its binding (the one object with a group and a binding number).
    if (
      o['op'] === 'varref' ||
      (typeof o['group'] === 'number' && typeof o['binding'] === 'number')
    )
      return { ...o, name: names.get(name) };
    return o;
  }) as ModuleDecl;
}

/** `m` as the GLSL writer takes it for the pass program:
 *
 *  - a uniform binding of a type that is not a struct becomes a struct of one field, `v`, whose
 *    std140 bytes are the value's own, since GLSL ES 3.00 binds a uniform buffer as a block;
 *  - the struct `atomicCompareExchangeWeak` answers takes a name of its own, since GLSL keeps
 *    every name with `__` in it;
 *  - a struct field whose name GLSL keeps takes another: memory is words here, so no host reads
 *    a field by its name. */
function legalize(m: ModuleDecl): ModuleDecl {
  const wrapped = new Map<string, ShaderType>();
  const structs: StructDecl[] = [...m.structs];
  const bindings = m.bindings.map((b) => {
    if (b.space !== 'uniform' || b.type.kind === 'struct' || isHandle(b.type)) return b;
    const name = `_PhU_${b.name}`;
    wrapped.set(b.name, b.type);
    structs.push({ name, fields: [{ name: 'v', type: b.type }] });
    return { ...b, type: { kind: 'struct' as const, name } };
  });
  const cas = new Map(CAS_RESULT_STRUCTS.map((c) => [c.name, `_PhCas_${c.name.slice(-3)}`]));
  for (const c of CAS_RESULT_STRUCTS) structs.push({ name: cas.get(c.name)!, fields: c.fields });
  const renamed = new Map<string, Map<string, string>>();
  const fixed = structs.map((s) => {
    const names = new Map<string, string>();
    for (const f of s.fields) if (isGlslReserved(f.name)) names.set(f.name, `_phx_f_${f.name}`);
    if (names.size === 0) return s;
    renamed.set(s.name, names);
    return { ...s, fields: s.fields.map((f) => ({ ...f, name: names.get(f.name) ?? f.name })) };
  });
  const out = deepMap({ ...m, structs: fixed, bindings }, (o) => {
    if (o['kind'] === 'struct' && typeof o['name'] === 'string' && cas.has(o['name'])) {
      return { ...o, name: cas.get(o['name']) };
    }
    if (o['op'] === 'member') {
      const base = o['base'] as Expr;
      const names = base.type.kind === 'struct' ? renamed.get(base.type.name) : undefined;
      const field = o['field'] as string;
      if (names?.has(field)) return { ...o, field: names.get(field) };
    }
    if ((o['op'] === 'varref' || o['op'] === 'param') && wrapped.has(o['name'] as string)) {
      const name = o['name'] as string;
      const t = wrapped.get(name)!;
      return member({ op: 'varref', type: { kind: 'struct', name: `_PhU_${name}` }, name }, 'v', t);
    }
    return o;
  }) as ModuleDecl;
  return out;
}
