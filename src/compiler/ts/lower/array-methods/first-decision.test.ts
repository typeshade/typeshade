// Verifies: Rule 7.9, Rule 8.18, Rule 8.22
import { describe, expect, it } from 'bun:test';
import { CpuTexture } from '../../../../core/cpu-texture.js';
import { compileModule } from '../../../../core/oracle.js';
import { lowerKernel, lowerKernelGl } from '../../../../core/passes/kernel-lower.js';
import { proveKernels } from '../../../../core/passes/parallel-loop.js';
import { bothHalves, bothTake } from '../../../../testing/both-halves.js';
import {
  agrees,
  cpuArrays,
  glslOf,
  program,
  typescriptArrays,
  zeros,
  type Arrays,
} from '../../../../testing/kernel-agreement.js';

const args = [zeros(3), [4, 2, 3, 1], [2, 4]] as unknown as Arrays;

const kernel = (body: string, before = ''): string =>
  `${before}export function f(out: array<f32>, xs: array<f32>, ys: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { ${body} }
}`;

const NEXT = 'let c = 1.; const next = (d: f32): f32 => { c += d; return c; };';
const END = 'out[i] = r + c * 100.;';

describe('a predicate that writes, on an array of a kernel function (issue #3404)', () => {
  it.each([
    ['some', 'const r = xs.some((x) => next(x) > 4.) ? 1. : 2.;', 501],
    ['every', 'const r = xs.every((x) => next(x) < 4.) ? 1. : 2.;', 502],
    ['findIndex', 'const r = f32(xs.findIndex((x) => next(x) > 4.));', 500],
    ['findLastIndex', 'const r = f32(xs.findLastIndex((x) => next(x) > 2.));', 502],
    ['some that nothing decides', 'const r = xs.some((x) => next(x) > 99.) ? 1. : 2.;', 1102],
    ['findLastIndex at the index 0', 'const r = f32(xs.findLastIndex((x) => next(x) > 9.));', 1100],
  ])('stops where %s decides, on every tier', (_name, body, want) => {
    const m = agrees(kernel(`${NEXT} ${body} ${END}`), args);
    expect(cpuArrays(m, args)[0]).toEqual([want, want, want]);
    expect(glslOf(m)).toContain('_length0');
  });

  it.each([
    [
      'writes the variable itself',
      'const r = xs.some((x) => { c += x; return c > 4.; }) ? 1. : 2.;',
    ],
    [
      'calls a function that calls the writing one',
      'const n2 = (d: f32): f32 => next(d); const r = xs.some((x) => n2(x) > 4.) ? 1. : 2.;',
    ],
    [
      'is a function with a name',
      'const big = (x: f32): bool => next(x) > 4.; const r = xs.some(big) ? 1. : 2.;',
    ],
    [
      'runs another method inside',
      'const r = xs.some((x) => ys.every((y) => next(y) < x)) ? 1. : 2.;',
    ],
    [
      'tests an optional result',
      'const mb = (d: f32): f32 | undefined => { c += d; return d > 2. ? c : undefined; }; const r = xs.some((x) => (mb(x) ?? 9.) > 8.) ? 1. : 2.;',
    ],
    [
      'takes the index',
      'const r = f32(xs.findLastIndex((x, j) => { const q = next(x); return q + f32(j) > 4.; }));',
    ],
    [
      'stands on the right of a read of the variable',
      'const r = c + (xs.some((x) => next(x) > 4.) ? 1. : 2.);',
    ],
  ])('gives the value of TypeScript for a predicate that %s', (_name, body) => {
    agrees(kernel(`${NEXT} ${body} ${END}`), args);
  });

  it.each([
    ['i32', 'c > 4'],
    ['u32', 'c > 4'],
  ])('gives the value of TypeScript for %s elements', (type, test) => {
    agrees(
      `export function f(out: array<${type}>, xs: array<${type}>, ys: array<${type}>) {
  for (let i: u32 = 0; i < out.length; i++) {
    let c: ${type} = 1;
    out[i] = c + ${type}(xs.findIndex((x) => { c += x; return ${test}; }) + 1) + c * 100;
  }
}`,
      args,
    );
  });

  it.each([
    [
      'a field',
      'class S { a: f32 = 1.; }\nfunction bump(s: S, d: f32): f32 { s.a += d; return s.a; }\n',
      'const s = new S(); const r = xs.some((x) => bump(s, x) > 4.) ? 1. : 2.; out[i] = r + s.a * 100.;',
    ],
    [
      'an element',
      '',
      'const a: array<f32, 3> = [1., 2., 3.]; const r = xs.some((x) => { a[i % 3] += x; return a[i % 3] > 4.; }) ? 1. : 2.; out[i] = r + a[0] + a[1] * 10. + a[2] * 100.;',
    ],
    [
      'an element of the array that the loop writes',
      '',
      'const r = xs.some((x) => { out[i] += x; return x < 3.; }) ? 1. : 2.; out[i] += r * 100.;',
    ],
  ])('gives the value of TypeScript for a predicate that writes %s', (_name, before, body) => {
    agrees(kernel(body, before), args);
  });

  it.each([
    [
      'a variable of the module',
      'let c: f32 = 1.; function next(d: f32): f32 { c += d; return c; }\n',
      `c = 1.; const r = xs.some((x) => next(x) > 4.) ? 1. : 2.; ${END}`,
    ],
  ])('gives the value of TypeScript on the CPU tier where it writes %s', (_name, before, body) => {
    const source = program(kernel(body, before));
    const { result, editor } = bothHalves(source);
    expect(result.diagnostics.map((d) => d.code).filter((code) => code !== 'TS8070')).toEqual([]);
    expect(editor).toEqual(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`));
    expect(cpuArrays(result.module, args)).toEqual(typescriptArrays(source, args));
  });

  it('gives the value of TypeScript where it calls a held function after the loops', () => {
    const source = program(
      `export function f(out: array<f32>, xs: array<f32>, ys: array<f32>) { ${NEXT} const h = next; const r = xs.some((x) => h(x) > 4.) ? 1. : 2.; out[0] = r + c * 100.; }`,
    );
    const { result, editor } = bothHalves(source);
    expect(editor).toEqual(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`));
    expect(result.diagnostics.map((d) => d.code).filter((code) => code !== 'TS8070')).toEqual([]);
    expect(cpuArrays(result.module, args)).toEqual(typescriptArrays(source, args));
  });

  it('runs the method only where the condition does not skip it, on every tier', () => {
    agrees(
      kernel(`${NEXT} const r = i > 0 && xs.some((x) => next(x) > 4.) ? 1. : 2.; ${END}`),
      args,
    );
  });
});

const BESIDE =
  'so whether an iteration runs depends on the ones before it. Record the result in an array and read it after the loop.';
const withEffect = (line: number, method: string): string =>
  `This loop runs on the CPU because line ${line} calls "${method}" with a function that has an effect: it writes outside itself, logs, calls the host or has a cast that can fail. So whether an element is read depends on the ones before it. Put the effect in a forEach or a loop of its own.`;
const over = (body: string, params = 'out: array<f32>, xs: array<f32>', before = ''): string =>
  program(`${before}export function f(${params}) { ${body} }`);
const messages = (source: string): readonly string[] =>
  bothTake(source, { allowedWarnings: ['TS8070'] }).result.diagnostics.map((d) => d.message);

describe('the effects of a callback on an array of a kernel function (issue #3411)', () => {
  const elements = [0.5, 3, -1, 3];

  const cycle = `let g = 0.;
function down(n: i32): f32 { if (n > 0) { return up(n - 1); } g += 1.; return g; }
function up(n: i32): f32 { return down(n - 1); }
`;

  it('keeps the order of a method whose function writes through a call cycle', () => {
    const source = over(
      'g = 1.; out[0] = down(0) * 1000. + g * 100. + xs.reduce((a, x) => a + up(1), 0.); out[1] = g;',
      undefined,
      cycle,
    );
    const two = [zeros(2), elements] as unknown as Arrays;
    const { result, compiler } = bothHalves(source);
    expect(compiler).toEqual([]);
    expect(cpuArrays(result.module, two)).toEqual(typescriptArrays(source, two));
    expect(cpuArrays(result.module, two)[0]).toEqual([2218, 6]);
  });

  it.each([9, 0])('runs such a method only where the condition is met, above %s', (least) => {
    const source = over(
      `g = 0.; out[0] = xs.reduce((a, x) => a + down(0), 0.) + (xs[0] > ${String(least)}. ? xs.reduce((a, x) => a + up(1), 0.) : 0.); out[1] = g;`,
      undefined,
      cycle,
    );
    const two = [zeros(2), elements] as unknown as Arrays;
    const { result, compiler } = bothHalves(source);
    expect(compiler).toEqual([]);
    expect(cpuArrays(result.module, two)).toEqual(typescriptArrays(source, two));
  });

  const T = 't: texture_storage_2d<"r32float", "read_write">';
  const put = 'textureStore(t, vec2u(k, 0), vec4(7.));';
  const stored = (source: string): readonly [number, readonly number[]] => {
    const { module } = bothTake(source, { allowedWarnings: ['TS8070'] }).result;
    const t = new CpuTexture(4, 1, 'r32float');
    const out = [0];
    compileModule(module).fns['f']!(out, t as never, elements);
    return [out[0]!, [0, 1, 2, 3].map((x) => t.load([x, 0])[0]!)];
  };
  const params = `out: array<f32>, ${T}, xs: array<f32>`;

  it.each([
    ['itself', '', `(x, j) => { const k = u32(j); ${put} return x > 2.; }`, ''],
    [
      'through a closure of a closure',
      `const p = (k: u32): void => { ${put} }; const q = (k: u32): f32 => { p(k); return 1.; };`,
      '(x, j) => q(u32(j)) * x > 2.',
      '',
    ],
    [
      'through a function of the module',
      '',
      '(x, j) => p(t, u32(j)) * x > 2.',
      `function p(${T}, k: u32): f32 { ${put} return 1.; }\n`,
    ],
  ])('stores no texel after the element that decides, %s', (_form, helper, callback, before) => {
    const source = over(`${helper} const b = xs.some(${callback});`, params, before);
    expect(stored(source)[1]).toEqual([7, 7, 0, 0]);
  });

  it('reads a texel on the left of a method before the method stores it', () => {
    const source = over(
      `const k = 0; out[0] = textureLoad(t, vec2u(0, 0)).x * 100. + xs.reduce((a, x) => { ${put} return a + x; }, 0.);`,
      params,
    );
    expect(stored(source)).toEqual([5.5, [7, 0, 0, 0]]);
  });

  it.each([
    ['a closure', `const st = (x: f32): f32 => { ${put} return x; };`, 'st(x)', ''],
    [
      'a function',
      '',
      'st(t, x)',
      `function st(${T}, x: f32): f32 { const k = 0; ${put} return x; }\n`,
    ],
  ])('reads that texel first where %s stores it', (_form, closure, call, before) => {
    const source = over(
      `const k = 0; ${closure} out[0] = textureLoad(t, vec2u(0, 0)).x * 100. + xs.reduce((a, x) => a + ${call}, 0.);`,
      params,
      before,
    );
    expect(stored(source)).toEqual([5.5, [7, 0, 0, 0]]);
  });

  it.each([
    ['stores a texel', `const p = (k: u32): f32 => { ${put} return 1.; };`, ''],
    ['logs', 'const p = (k: u32): f32 => { console.log(k); return 1.; };', ''],
    ['discards', 'const p = (k: u32): f32 => { if (k > 9) { discard; } return 1.; };', ''],
    [
      'calls the host',
      'const p = (k: u32): f32 => h(f32(k));',
      '/** @pure */\ndeclare function h(x: f32): f32;\n',
    ],
    [
      'has a checked cast',
      'const p = (k: u32): f32 => { const a = make(k); return (a as D).w; };',
      'class A { v: f32 = 1.; }\nclass D extends A { w: f32 = 5.; }\nclass E extends A { z: f32 = 6.; }\nfunction make(k: u32): A { if (k > 2) { return new E(); } return new D(); }\n',
    ],
  ])('keeps a method whose function %s in its arm', (_effect, helper, before) => {
    const sum = 'xs.reduce((a, x, j) => a + p(u32(j)), 0.)';
    const source = over(`${helper} const r = xs[0] > 9. ? ${sum} : 0.;`, params, before);
    const { module } = bothHalves(source).result;
    const f = module.funcs.find(({ name }) => name === 'f')!;
    expect(f.body.filter((s) => s.s === 'for')).toEqual([]);
    const branches = f.body.flatMap((s) => (s.s === 'if' ? [s.arms[0]!.body] : []));
    expect(branches.map((body) => body.filter((s) => s.s === 'for').length)).toEqual([1]);
  });

  it('logs for no element after the one that decides', () => {
    const source = over('out[0] = xs.some((x) => { console.log(x); return x > 2.; }) ? 1. : 2.;');
    const { module } = bothTake(source, { allowedWarnings: ['TS8070'] }).result;
    const logged: unknown[] = [];
    const { fns } = compileModule(module, { consoleSink: (entry) => logged.push(entry.args) });
    fns['f']!([0], elements);
    expect(logged).toEqual([[0.5], [3]]);
  });

  it.each([
    ['only up to the element that decides', 'xs.some((x) => h(x) > 2.) ? 1. : 2.', [0.5, 3]],
    [
      'in the order of the statement',
      'h(9.) + xs.reduce((a, x) => a + h(x), 0.)',
      [9, 0.5, 3, -1, 3],
    ],
  ])('calls the host %s', (_how, value, want) => {
    const source = over(`out[0] = ${value};`, undefined, 'declare function h(x: f32): f32;\n');
    const { result, compiler } = bothHalves(source);
    expect(compiler).toEqual([]);
    const seen: unknown[] = [];
    const h = (x: unknown): number => (seen.push(x), x as number);
    compileModule(result.module, { externs: { h } }).fns['f']!([0], elements);
    expect(seen).toEqual(want);
  });

  it('keeps a predicate that only reads a set a reduction', () => {
    const source = over(
      'out[0] = xs.some((x) => s.has(x)) ? 1. : 2.;',
      'out: array<f32>, xs: array<u32>, s: Set<u32>',
    );
    const { module } = bothTake(source).result;
    const verdicts = proveKernels(module).find((p) => p.fn === 'f')!.loops;
    expect(verdicts.map((v) => v.ok && v.reductions.length)).toEqual([1]);
  });
});

describe('the sentence of a loop that stops at the element that decides', () => {
  it.each(['some', 'every', 'findIndex', 'findLastIndex'])('names %s and its effect', (method) => {
    const source = over(`let c = 1.; const b = xs.${method}((x) => { c += 1.; return x > 2.; });`);
    expect(messages(source)).toEqual([withEffect(2, method)]);
  });

  it.each([
    [
      'a return of a method',
      'if (out[i] > 3.) { return ys.some((x) => x > 1.); } out[i] = 1.;',
      'returns from inside it',
    ],
    [
      'a break beside a method with an effect',
      'let c = 1.; const b = xs.some((x) => { c += 1.; return x > 1.; }); if (b) { break; } out[i] = c;',
      'breaks out of it',
    ],
  ])('names what the author wrote for %s', (_form, body, how) => {
    const source = program(
      `export function f(out: array<f32>, xs: array<f32>): boolean { const ys: array<f32, 2> = [1., 2.]; for (let i: u32 = 0; i < out.length; i++) { ${body} } return false; }`,
    );
    expect(messages(source)).toEqual([
      `This loop runs on the CPU because line 2 ${how}, ${BESIDE}`,
    ]);
  });

  it('names each loop for a method and a break of the author on one line', () => {
    const source = over(
      'let c = 1.; const b = xs.some((x) => { c += 1.; return x > 2.; }); for (let i: u32 = 0; i < out.length; i++) { if (i > 1) { break; } out[i] = c; }',
    );
    expect(messages(source)).toEqual([
      withEffect(2, 'some'),
      `This loop runs on the CPU because line 2 breaks out of it, ${BESIDE}`,
    ]);
  });

  it('leaves the loop to the CPU on both GPU tiers', () => {
    const source = over(
      'let c = 1.; const b = xs.some((x) => { c += 1.; return x > 2.; }); out[0] = c;',
    );
    const { module } = bothHalves(source).result;
    const f = module.funcs.find((x) => x.name === 'f')!;
    const proof = proveKernels(module).find((p) => p.fn === 'f')!;
    expect(proof.loops.map((v) => !v.ok && v.refusal)).toMatchObject([
      { rule: 'R2', why: 'search', method: 'some' },
    ]);
    expect(lowerKernel(f, module, proof)).toHaveProperty('noGpu');
    expect(lowerKernelGl(f, module, proof)).toHaveProperty('noWebgl2');
  });
});
