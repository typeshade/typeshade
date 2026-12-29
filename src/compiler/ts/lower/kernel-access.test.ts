// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import { CpuTexture } from '../../../core/cpu-texture.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { compileModule } from '../../../core/oracle.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';
import { mayNotRun, readsAfterWrite, SEEN_BY_THE_HOST } from '../../../testing/may-not-run.js';
import {
  agreesWithJavaScript,
  textureEntry,
  textureKernel,
} from '../../../testing/texture-programs.js';

const STORES = 'xs.reduce((s, x) => { wr(b, 0, x); return s + x; }, 0.)';

describe('a method that stores into a texture runs after the read that is written first', () => {
  it.each([false, true])('of another parameter, given one texture twice: %s', (isSame) => {
    agreesWithJavaScript(textureKernel(`out[0] = rd(a, 0) * 100. + ${STORES};`), { isSame });
  });

  it.each([false, true])('through a second name, given one texture twice: %s', (isSame) => {
    agreesWithJavaScript(textureKernel(`const q = a; out[0] = rd(q, 0) * 100. + ${STORES};`), {
      isSame,
    });
  });

  it.each([false, true])('in a callback that stores, given one texture twice: %s', (isSame) => {
    agreesWithJavaScript(
      textureKernel('out[0] = xs.reduce((s, x) => s * 2. + rd(a, 0) * 10. + wr(b, 0, x), 0.);'),
      { isSame },
    );
  });

  it('of a binding that an inner function names by a parameter', () => {
    agreesWithJavaScript(
      textureEntry(
        `const xs = [0.5, 3., -1.];
const g = (a: RW): f32 => rd(tex, 0) * 100. + xs.reduce((s, x) => { wr(a, 0, x); return s + x; }, 0.);
out[0] = g(tex);`,
      ),
    );
  });
});

describe('a function that has an effect and gives a texture back', () => {
  const PUT = 'function put(z: RW, y: RW, v: f32): RW { wr(y, 0, v); return z; }';

  it.each([
    ['its store', `out[0] = rd(b, 0) * 100. + xs.reduce((s, x) => s + rd(put(a, b, x), 0), 0.);`],
    [
      'a store through the texture',
      `out[0] = rd(a, 0) * 100. + xs.reduce((s, x) => { textureStore(put(a, b, x), vec2u(0, 0), vec4(x)); return s + x; }, 0.);`,
    ],
    [
      'a store of a function that takes the texture',
      `out[0] = rd(a, 0) * 100. + xs.reduce((s, x) => s + wr(put(a, b, x), 0, x), 0.);`,
    ],
  ])('keeps the order of the read and %s', (_name, body) => {
    agreesWithJavaScript(textureKernel(body, PUT));
  });
});

describe('a function that has an effect and whose result is read at once', () => {
  const MAKE = 'function mk(z: RW, v: f32): S { wr(z, 0, v); return { t: z, k: v }; }';
  const READS = 'xs.reduce((s, x) => s + rd(a, 0) * x, 0.)';
  const MAKES = 'xs.reduce((s, x) => s + rd(mk(a, x).t, 0), 0.)';

  it.each([
    ['before a method', `out[0] = rd(mk(a, 5.).t, 1) + ${READS};`],
    ['before a method, for its number', `out[0] = mk(a, 5.).k + ${READS};`],
    ['in the callback of a reduce', `out[0] = rd(a, 0) + ${MAKES};`],
    [
      'in the callback of a some',
      'out[0] = xs.some((x) => rd(mk(a, x).t, 0) > 1.) ? rd(a, 0) : 0.;',
    ],
  ])('runs in its place %s', (_name, body) => {
    agreesWithJavaScript(textureKernel(body, MAKE));
  });

  it('keeps the method out of a part that may not run', () => {
    bothRefuse(
      textureKernel(`out[0] = n > 1 ? ${MAKES} : 2.;`, MAKE),
      'TS8099',
      mayNotRun('an array of "main"', 'writes "a"'),
    );
  });
});

describe('a method that reads the length of a list', () => {
  it('may be in a part that may not run, after a write of an element', () => {
    agreesWithJavaScript(
      textureKernel(
        `const first = (): f32 => { out[1] = 5.; return 1.; };
out[0] = first() + (n > 2 ? xs.reduce((s, x) => s + x, f32(out.length)) : 0.);`,
      ),
    );
  });
});

describe('a store through a texture that only the run knows', () => {
  it.each([
    [
      'that a function chooses',
      'out[0] = rd(a, 0) * 100. + xs.reduce((s, x) => s + wr(pick(a, b, x), 0, x), 0.);',
      'function pick(z: RW, y: RW, v: f32): RW { if (v > 2.) { return y; } return z; }',
    ],
    [
      'that a local names',
      'let q = a; if (xs[0] > 0.) { q = b; } out[0] = rd(b, 0) * 100. + xs.reduce((s, x) => { textureStore(q, vec2u(0, 0), vec4(x)); return s + x; }, 0.);',
      '',
    ],
    [
      'of an object',
      'const o: S = { t: a, k: 1. }; if (xs[0] > 0.) { o.t = b; } out[0] = rd(b, 0) * 100. + xs.reduce((s, x) => { textureStore(o.t, vec2u(0, 0), vec4(x)); return s + x; }, 0.);',
      '',
    ],
    [
      'of an object that a function takes',
      'const o: S = { t: a, k: 1. }; out[0] = rd(a, 0) * 100. + xs.reduce((s, x) => s + st(o, x), 0.);',
      'function st(o: S, v: f32): f32 { return wr(o.t, 0, v); }',
    ],
  ])('runs after the read on its left: %s', (_name, body, before) => {
    agreesWithJavaScript(textureKernel(body, before));
  });
});

describe('functions that call each other', () => {
  it('each have the effects of the others', () => {
    agreesWithJavaScript(
      textureKernel(
        `out[1] = xs.reduce((s, x) => s + one(1), 0.);
g = 2.;
out[0] = g * 100. + xs.reduce((s, x) => s + two(2), 0.);`,
        `let g = 1.;
function one(n: i32): f32 { g += 1.; return n > 0 ? two(n - 1) : g; }
function two(n: i32): f32 { return n > 0 ? three(n - 1) : g; }
function three(n: i32): f32 { return n > 0 ? one(n - 1) : g; }`,
      ),
    );
  });
});

describe('a method on an array of an inner function', () => {
  it('keeps the order of a binding and a parameter that is it', () => {
    agreesWithJavaScript(
      textureKernel(
        `const g = (z: RW): f32 => rd(a, 0) * 100. + xs.reduce((s, x) => { wr(z, 0, x); return s + x; }, 0.);
out[0] = g(a);`,
      ),
    );
  });
});

describe('a kernel function that names the textures of its module', () => {
  it('reads one before a method stores into it through a name that chooses', () => {
    const { module } = bothTake(
      `"use typeshade";
declare const tex: texture_storage_2d<"r32float", "read_write">;
declare const tex2: texture_storage_2d<"r32float", "read_write">;
export function f(out: array<f32>, xs: array<f32>): void {
  let q = tex;
  if (xs[0] > 0.) { q = tex2; }
  out[0] = textureLoad(tex2, vec2u(0, 0)).x * 100. + xs.reduce((s, x) => { textureStore(q, vec2u(0, 0), vec4(x)); return s + x; }, 0.);
}`,
      { allowedWarnings: ['TS8070'] },
    ).result;
    for (const engine of [compileModule, compileModuleJs as typeof compileModule]) {
      const { fns, setBinding } = engine(module);
      const textures = ['tex', 'tex2'].map((name) => {
        const t = new CpuTexture(1, 1, 'r32float');
        t.store([0, 0], [3, 0, 0, 1]);
        setBinding(name, t as never);
        return t;
      });
      const out = [0];
      fns['f']!(out as never, [0.5, 2] as never);
      expect([out[0], ...textures.map((t) => t.load([0, 0])[0])]).toEqual([302.5, 3, 2]);
    }
  });
});

describe('a method that may not run', () => {
  const CHOOSES = 'let q = a; if (x > 1.) { q = b; }';

  it('may give a local of its function one texture and then another', () => {
    agreesWithJavaScript(
      textureKernel(
        `out[0] = n > 2 ? xs.reduce((s, x) => { ${CHOOSES} return s + rd(q, 0); }, 0.) : 0.;
out[1] = xs.some((x) => { ${CHOOSES} return rd(q, 0) > 6.; }) ? 1. : 0.;`,
      ),
    );
  });

  it.each([
    ['stores into a texture', 'wr(a, 0, x)', 'writes "a"', false],
    ['logs', 'logged(x)', SEEN_BY_THE_HOST, false],
    [
      'stores into a texture that it chooses',
      'chosen(a, b, x)',
      'writes memory that only the run knows',
      true,
    ],
  ])('is refused with its effect where its function %s', (_name, call, effect, isAfterEffect) => {
    const helpers = `function logged(x: f32): f32 { console.log(x); return x; }
function chosen(a: RW, b: RW, x: f32): f32 { ${CHOOSES} return wr(q, 0, x); }`;
    const refused = (body: string, advice = {}): void => {
      bothRefuse(
        textureKernel(body, helpers),
        'TS8099',
        mayNotRun('an array of "main"', effect, { isAfterEffect, ...advice }),
      );
    };
    refused(`out[0] = n > 2 ? xs.reduce((s, x) => s + ${call}, 0.) : 0.;`);
    refused(`out[0] = n > 2 && xs.some((x) => ${call} > 0.) ? 1. : 0.;`, {
      method: 'some',
      start: 'false',
    });
  });

  it('runs only where the condition holds, in the form that the refusal advises', () => {
    for (const least of [0, 9])
      agreesWithJavaScript(
        textureKernel(
          `let r = 0.; if (n > ${String(least)}) { r = xs.reduce((s, x) => s + wr(a, 0, x), 0.); } out[0] = r;`,
        ),
      );
  });
});

describe('a method in one arm of a choice, where the other arm writes what it reads', () => {
  const READS = 'xs.reduce((s, x) => s + x * rd(a, 0), 0.)';
  it.each([
    ['runs where the arm with the method is chosen', `n > 9 ? wr(a, 0, 5.) : ${READS}`],
    ['does not run where the other arm is chosen', `n > 2 ? wr(a, 0, 5.) : ${READS}`],
    ['stands in the first arm', `n > 2 ? ${READS} : wr(a, 0, 5.)`],
    [
      'stands before a method that reads the texel after the choice',
      `(n > 2 ? wr(a, 0, 5.) : 1.) + ${READS}`,
    ],
  ])('%s', (_, value) => {
    agreesWithJavaScript(textureKernel(`out[0] = ${value};`));
  });

  it('is refused where the condition writes it, in both halves', () => {
    bothRefuse(
      textureKernel(`out[0] = wr(a, 0, 5.) > 9. ? 1. : ${READS};`),
      'TS8099',
      readsAfterWrite('an array of "main"'),
    );
  });
});
