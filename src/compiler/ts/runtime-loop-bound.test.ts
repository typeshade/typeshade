// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
// A loop over data (Rule 7.5, #203).
//
// The loop rule used to refuse every loop a program over data needs (a count from a uniform, an
// array's length, a mesh's triangles) and to accept loops it had no business accepting: a
// `while` with no bound at all, and one of 100,000 trips. Both targets accept a runtime bound
// (measured in #203), and nothing downstream read the 256-trip ceiling but the check itself.
// A `for` is now counted by a start and a bound of any value, with a constant step whose
// direction the compiler still checks; a `while` is an open loop, refused only when it
// certainly never ends.

import { describe, expect, it } from 'vitest';
import { compile } from './compile.js';
import { compileTsSource } from './source-file.js';
import { compileModule } from '../../core/oracle.js';
import { compileModuleJs } from '../../core/cpu-codegen.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import { bothHalves } from '../../testing/both-halves.js';

const errorsOf = (src: string): { code?: string; message: string }[] => {
  const errors = compileTsSource(src).diagnostics.filter((d) => d.category === 'error');
  const editor = bothHalves(src).editor;
  for (const d of errors) expect(editor).toContain(`typeshade ${d.code}: ${d.message}`);
  return errors.map((d) => ({ code: d.code, message: d.message }));
};

/** One `for` in a function of `n: i32` that counts its trips. */
function header(head: string): string {
  return `"use typeshade";
    export function f(n: i32): f32 {
      let a = 0.;
      for (${head}) {
        a += 1.;
      }
      return a;
    }
  `;
}

/** Whether the first `for` of `f` carries the counted fact (Rule 7.5); an open loop does not
 *  (change 0136). The program must compile. */
function isCounted(src: string): boolean {
  const c = compile(src);
  expect(c.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const loop = c.module.funcs.flatMap((f) => f.body).find((st) => st.s === 'for');
  expect(loop, 'no for loop').toBeDefined();
  return loop!.s === 'for' && loop!.counted !== undefined;
}

describe('a for loop takes a runtime bound', () => {
  it('counts to a parameter on both CPU engines', () => {
    const r = compile(header('let i: i32 = 0; i < n; i++'));
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      const f = make(r.module).fns['f']!;
      expect([f(0), f(1), f(1000), f(-3)], make.name).toEqual([0, 1, 1000, 0]);
    }
    expect(r.wgsl).toContain('for (var i: i32 = 0; (i < n); i = (i + 1)) {');
  });

  it('loops over a mesh from its vertex buffer, the #203 program', () => {
    const src = `"use typeshade";
declare const verts: storage<array<vec3f>>;
declare const hits: storage<array<u32>, "read_write">;
@compute([64]) export function main(gid: builtin<"global_invocation_id">): void {
  let count: u32 = 0;
  for (let t: u32 = 0; t < verts.length / 3; t++) {
    if (verts[t * 3].y > f32(gid.x)) {
      count += 1;
    }
  }
  hits[gid.x] = count;
}
`;
    const r = compile(src);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.wgsl).toContain('arrayLength(&verts) / 3u');
    for (const make of [compileModule, compileModuleJs]) {
      const cm = make(r.module);
      // Four triangles whose first vertices sit at y = 0, 1, 2 and 3.
      const verts = [0, 1, 2, 3].flatMap((y) => [
        [0, y, 0],
        [0, 0, 0],
        [0, 0, 0],
      ]);
      const hits = [0, 0];
      // An array of vec3 is an array of arrays on the CPU, which `CpuValue` does not spell.
      cm.setBinding('verts', verts as unknown as CpuValue);
      cm.setBinding('hits', hits);
      cm.fns['main']!([0, 0, 0]);
      cm.fns['main']!([1, 0, 0]);
      expect(hits, make.name).toEqual([3, 2]);
    }
  });

  it('takes its bound from a uniform and its start from the invocation', () => {
    // The strided loop every compute kernel writes: each invocation starts at its own index and
    // steps by the workgroup's width, up to a count the host sets.
    const src = `"use typeshade";
interface Params { count: u32 }
declare const params: uniform<Params>;
declare const src: storage<array<f32>>;
declare const dst: storage<array<f32>, "read_write">;
@compute([64]) export function main(lid: builtin<"local_invocation_index">): void {
  let s = 0.;
  for (let i: u32 = lid; i < params.count; i += 64) {
    s += src[i];
  }
  dst[lid] = s;
}
`;
    const r = compile(src);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    // licm reads the count once, ahead of the loop, since nothing in the body writes it.
    expect(r.wgsl).toContain('let _licm0 = params.count;');
    expect(r.wgsl).toContain('for (var i: u32 = lid; (i < _licm0); i += 64u) {');
  });

  it('emits a uniform-bounded loop in GLSL ES 3.00 as written', () => {
    const src = `"use typeshade";
interface Frame { steps: i32 }
declare const frame: uniform<Frame>;
@fragment export function fs(p: builtin<"position">): vec4f {
  let a = 0.;
  for (let i: i32 = 0; i < frame.steps; i++) {
    a += 0.01;
  }
  return vec4f(a, 0., 0., 1.);
}
`;
    const r = compile(src);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.glsl?.fragment).toMatch(/_licm0 = \w+\.steps;/);
    expect(r.glsl?.fragment).toContain('for (int i = 0; (i < _licm0); i = (i + 1)) {');
  });

  it('gives an unannotated counter the type of a u32 bound, the loop a TypeScript author writes', () => {
    // `data.length` is a u32. An unannotated counter was always an i32, so the first loop a
    // TypeScript author writes was `TS8003 cannot compare i32 and u32`.
    const kernel = (head: string): string => `"use typeshade"
class Params { count: u32 }
declare const params: uniform<Params>
declare const data: storage<array<f32>>
declare const out: storage<array<f32>, "read_write">
@compute([64]) export function sum(gid: builtin<"global_invocation_id">) {
  let s = 0
  for (${head}) {
    s += data[i]
  }
  out[gid.x] = s
}`;
    const byLength = compile(kernel('let i = 0; i < data.length; i++'));
    expect(byLength.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(byLength.wgsl).toContain('for (var i: u32 = 0u; ');
    expect(errorsOf(kernel('let i = 0; i < params.count; i++'))).toEqual([]);
    expect(errorsOf(kernel('let i = 0; params.count > i; i++'))).toEqual([]);
    // The author's annotation wins, and a negative start is not a u32: both keep the i32 the
    // counter always had, so the comparison says what is wrong.
    expect(errorsOf(kernel('let i: i32 = 0; i < data.length; i++')).map((d) => d.code)).toEqual([
      'TS8003',
    ]);
    expect(errorsOf(kernel('let i = -1; i < data.length; i++')).map((d) => d.code)).toEqual([
      'TS8003',
    ]);
    // The bound is read once to learn its type; its own error is still reported once.
    expect(errorsOf(kernel('let i = 0; i < nope.length; i++'))).toEqual([
      { code: 'TS8022', message: 'Unknown identifier "nope".' },
    ]);
    // An i32 bound keeps the i32 counter.
    const byParam = compile(header('let i = 0; i < n; i++'));
    expect(byParam.wgsl).toContain('for (var i: i32 = 0; (i < n); i = (i + 1)) {');
  });

  it('holds a barrier in a runtime-bounded loop to the uniformity rule', () => {
    // A bound every invocation shares keeps the loop uniform, so a barrier in it is legal. A
    // bound from the invocation's own index makes the trip count differ between invocations,
    // which is how a workgroup waits forever, and is TS8052 as a branch on it would be.
    const kernel = (bound: string): string => `"use typeshade";
interface Params { rounds: u32 }
declare const params: uniform<Params>;
declare const out: storage<array<f32>, "read_write">;
let tile: workgroup<array<f32, 64>>;
@compute([64]) export function main(lid: builtin<"local_invocation_index">): void {
  for (let r: u32 = 0; r < ${bound}; r++) {
    tile[lid] = f32(r);
    workgroupBarrier();
  }
  out[lid] = tile[u32(63) - lid];
}
`;
    expect(errorsOf(kernel('params.rounds'))).toEqual([]);
    expect(errorsOf(kernel('lid')).map((d) => d.code)).toEqual(['TS8052']);
  });

  it('takes the runtime headers it cannot count as open loops (change 0136)', () => {
    // Each was refused: a step away from a runtime bound (TS8007), a factor from a start of 0
    // (TS8007), a factor that is not a whole number of 2 or more (TS8006), and `!==` against a
    // runtime bound (TS8006). None of them is proved never to end, since the bound is known
    // only when the loop runs, so each is an open loop, as the same `while` is.
    for (const head of [
      'let i: i32 = 0; i < n; i -= 1',
      'let i: i32 = n; i < 64; i /= 2',
      'let i: i32 = 0; i < n; i *= 2',
      'let i: i32 = 1; i < n; i *= -2',
      'let i: i32 = 0; i !== n; i += 2',
    ]) {
      expect(errorsOf(header(head)), head).toEqual([]);
      expect(isCounted(header(head)), head).toBe(false);
    }
    // The headers it can count stay counted.
    expect(isCounted(header('let i: i32 = n; i > 0; i /= 2'))).toBe(true);
    expect(isCounted(header('let i: i32 = 1; i < n; i *= 2'))).toBe(true);
    expect(compile(header('let i: i32 = 0; i !== n; i += 2')).eval('f', [6])).toBe(3);
  });

  it('takes a bound that is not one as an open loop: the counter itself, or a name the body writes', () => {
    // These were `TS8006 for exit must compare "i" to a bound …` and `TS8006 for bound reads
    // "n", which the loop body writes, …, or write the loop as a while.` (change 0136).
    expect(isCounted(header('let i: i32 = 1; i < i * 2; i++'))).toBe(false);
    const moved = `"use typeshade";
      export function f(n0: i32): i32 {
        let s: i32 = 0;
        let n = n0;
        for (let i: i32 = 0; i < n; i++) {
          if (s > 8) { n = 0; }
          s += i;
        }
        return s;
      }
    `;
    expect(isCounted(moved)).toBe(false);
    // The same loop as a while runs the same trips.
    const asWhile = moved
      .replace('for (let i: i32 = 0; i < n; i++)', 'let i: i32 = 0;\n while (i < n)')
      .replace('s += i;', 's += i; i++;');
    expect(errorsOf(asWhile)).toEqual([]);
    for (const n of [0, 3, 20]) {
      expect(compile(moved).eval('f', [n]), String(n)).toBe(compile(asWhile).eval('f', [n]));
    }
  });

  // A runtime-sized array's length is fixed when the host binds the buffer, so a body that writes
  // the array's elements does not move a bound that reads its length. This is the loop Rule 7.5
  // is written around, and it was refused as one whose body writes its bound.
  it('writes the array it counts over, whose length the body cannot move', () => {
    const kernel = (body: string): string => `"use typeshade";
interface Field { scale: f32; data: array<f32> }
declare const xs: storage<array<f32>, "read_write">;
declare const field: storage<Field, "read_write">;
@compute([64]) export function main(gid: builtin<"global_invocation_id">): void {
  ${body}
}
`;
    for (const body of [
      'for (let i = 0; i < xs.length; i++) { xs[i] = f32(i); }',
      'for (let i = 0; i < xs.length; i++) { xs[i] *= 2.; }',
      'for (let i: u32 = 0; i < xs.length / 2; i++) { xs[i * 2] = 0.; }',
      'for (let i = 0; i < field.data.length; i++) { field.data[i] = field.scale; }',
    ]) {
      expect(errorsOf(kernel(body)), body).toEqual([]);
    }
    // Reading an ELEMENT is still reading what the body writes, and so is a field beside the
    // array in the same binding: each was TS8006, and is an open loop (change 0136).
    for (const body of [
      'for (let i: u32 = 0; i < u32(xs[0]); i++) { xs[0] = 0.; }',
      'for (let i: i32 = 0; i < i32(field.scale); i++) { field.scale = 0.; }',
    ]) {
      expect(errorsOf(kernel(body)), body).toEqual([]);
      expect(isCounted(kernel(body)), body).toBe(false);
    }
  });

  // A fixed array's `.length` is a literal before the check sees it, so this one never tripped;
  // it is here to hold the CPU result of writing the array a loop counts over.
  it('counts over a fixed array it writes, on both CPU engines', () => {
    const r = compile(`"use typeshade";
export function f(k: f32): f32 {
  let xs: array<f32, 4> = array<f32, 4>(1., 2., 3., 4.);
  for (let i = 0; i < xs.length; i++) { xs[i] = xs[i] * k; }
  return xs[0] + xs[1] + xs[2] + xs[3];
}
`);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(r.module).fns['f']!(2), make.name).toBe(20);
    }
  });

  it('counts a long loop, and a nest whose product passes 256, as ordinary loops', () => {
    const r = compile(`"use typeshade";
      export function f(): f32 {
        let a = 0.;
        for (let i: i32 = 0; i < 100000; i++) { a += 1.; }
        for (let y: i32 = 0; y < 64; y++) {
          for (let x: i32 = 0; x < 64; x++) { a += 1.; }
        }
        return a;
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.eval('f', [])).toBe(100000 + 4096);
  });
});

describe('a while loop is an open loop', () => {
  it('walks a stack until it is empty, the BVH traversal shape', () => {
    const r = compile(`"use typeshade";
      export function f(depth: i32): i32 {
        let stack: array<i32, 16> = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        let sp: i32 = 1;
        stack[0] = depth;
        let visited: i32 = 0;
        while (sp > 0) {
          sp -= 1;
          let d = stack[sp];
          visited += 1;
          if (d > 0 && sp < 14) {
            stack[sp] = d - 1;
            stack[sp + 1] = d - 1;
            sp += 2;
          }
        }
        return visited;
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    for (const make of [compileModule, compileModuleJs]) {
      const f = make(r.module).fns['f']!;
      // A full binary tree of depth 3 has 15 nodes.
      expect([f(0), f(1), f(3)], make.name).toEqual([1, 3, 15]);
    }
    expect(r.wgsl).toContain('for (var _w: i32 = 0; (sp > 0); _w = (_w + 1)) {');
  });

  it('leaves while (true) by a break or a return', () => {
    const r = compile(`"use typeshade";
      export function solve(x0: f32): f32 {
        let x = x0;
        while (true) {
          let next = 0.5 * (x + 2. / x);
          if (abs(next - x) < 0.000001) { break; }
          x = next;
        }
        return x;
      }
      export function first(limit: i32): i32 {
        let i: i32 = 0;
        while (true) {
          if (i * i > limit) { return i; }
          i += 1;
        }
        return -1;
      }
    `);
    expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    expect(r.eval('solve', [1])).toBeCloseTo(Math.SQRT2, 5);
    expect(r.eval('first', [50])).toBe(8);
    // The counter the IR's one loop form carries is an i32, never the condition's bool.
    expect(r.wgsl).toContain('for (var _w: i32 = 0; true; _w = (_w + 1)) {');
  });

  it('refuses while (true) with nothing that leaves it', () => {
    expect(
      errorsOf(`"use typeshade";
        export function f(): f32 {
          let a = 0.;
          while (true) { a += 1.; }
          return a;
        }
      `),
    ).toEqual([
      {
        code: 'TS8007',
        message:
          'while (true) has no break or return in its body, so it never ends. Leave it with a ' +
          'break, or write the exit into the condition.',
      },
    ]);
  });

  it('gives the counter an i32 under a float condition', () => {
    const r = compile(`"use typeshade";
      export function f(): f32 { let a = 0.; while (a < 4.) { a += 1.; } return a; }
    `);
    expect(r.wgsl).toContain('for (var _w: i32 = 0; (a < 4.0); _w = (_w + 1)) {');
    expect(r.eval('f', [])).toBe(4);
  });

  it('takes a for with no condition and a break as an open loop (change 0136)', () => {
    // This was `TS8007 for is missing an exit condition. A for loop is counted; a loop that
    // ends at a break is "while (true) { … }".`
    const src = `"use typeshade";
        export function f(): void { for (;;) { break; } }
      `;
    expect(errorsOf(src)).toEqual([]);
    expect(isCounted(src)).toBe(false);
  });
});
