// Verifies: Rule 8.17
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../testing/both-halves.js';
import {
  agrees,
  cpuArrays,
  glslOf,
  program,
  ramp,
  typescriptArrays,
  zeros,
} from '../../testing/kernel-agreement.js';

const kernel = (body: string, params = 'out: array<f32>, xs: array<f32>'): string =>
  `export function f(${params}) {
  for (let i: u32 = 0; i < out.length; i++) {
    ${body}
  }
}`;
const args = [zeros(5), ramp(9, 0.5)];

describe('an array method on a captured array in a closure of a kernel function (issue #2664)', () => {
  const forms: readonly (readonly [string, string])[] = [
    ['reduce', 'const g = (): f32 => xs.reduce((a, x) => a + x, 0.);'],
    ['some', 'const g = (): f32 => (xs.some((x) => x > 2.) ? 1. : 0.);'],
    ['every', 'const g = (): f32 => (xs.every((x) => x > -9.) ? 1. : 0.);'],
    ['includes', 'const g = (): f32 => (xs.includes(1.5) ? 1. : 0.);'],
    ['indexOf', 'const g = (): f32 => f32(xs.indexOf(1.5));'],
    ['lastIndexOf', 'const g = (): f32 => f32(xs.lastIndexOf(1.5));'],
    ['findIndex', 'const g = (): f32 => f32(xs.findIndex((x) => x > 1.));'],
    ['findLastIndex', 'const g = (): f32 => f32(xs.findLastIndex((x) => x > 1.));'],
    ['forEach', 'const g = (): f32 => { let s = 0.; xs.forEach((x) => { s += x; }); return s; };'],
  ];
  it.each(forms)('gives the value of TypeScript for %s, on every tier', (_name, closure) => {
    const m = agrees(kernel(`${closure} out[i] = g() + f32(i);`), args);
    expect(glslOf(m)).toContain('_length0');
  });

  it('keeps the methods of nested closures over two arrays apart', () => {
    agrees(
      kernel(
        `const total = (k: f32): f32 => {
      const inner = (): f32 => ys.reduce((a, x) => a + x, k);
      return xs.reduce((a, x) => a + x, 0.) * inner();
    };
    out[i] = total(f32(i)) + ys.reduce((a, x) => a + x, 0.);`,
        'out: array<f32>, xs: array<f32>, ys: array<f32>',
      ),
      [...args, ramp(4, 0.25)],
    );
  });

  it.each([
    ['forEach', 'xs.forEach((x) => { c = c + (mb(x) ?? 0.); }); out[i] = c;'],
    ['reduce', 'out[i] = xs.reduce((a, x) => { const p = c + (mb(x) ?? 0.); return a + p; }, 0.);'],
  ])('keeps the order of a moved call in the function that %s is handed', (_name, body) => {
    const mb = 'const mb = (d: f32): f32 | undefined => { c += d; return c; };';
    agrees(kernel(`let c = 1.; ${mb} ${body}`), args);
  });

  it('writes a captured local through the function that the method is handed', () => {
    const source = program(
      kernel(`let sum = 0.;
    const add = () => { xs.forEach((x) => { sum += x; }); };
    add();
    add();
    out[i] = sum;`),
    );
    const { result, compiler, editor } = bothHalves(source);
    expect([...compiler, ...editor]).toEqual([]);
    expect(cpuArrays(result.module, args)).toEqual(typescriptArrays(source, args));
  });

  it('sees a fill of the captured array as a write, and runs the loop on the CPU tier', () => {
    const source = program(kernel('const g = () => { xs.fill(2.); }; g(); out[i] = 1.;'));
    const { result, editor } = bothHalves(source);
    const said =
      'This loop runs on the CPU because line 4 writes "xs", an element two iterations can ' +
      'share. Write at an index made from "i".';
    expect(result.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([`TS8070 ${said}`]);
    expect(editor).toEqual([`typeshade TS8070: ${said}`]);
    expect(cpuArrays(result.module, args)).toEqual(typescriptArrays(source, args));
  });

  const order = (array: string): string =>
    `A method on ${array} is part of an expression that reads or writes a variable that its ` +
    `function also uses, or that may not run it, which is not supported yet. Read it into a ` +
    `const in a statement of its own first.`;
  const sum = 'xs.reduce((a, x) => { n += 1.; return a + x; }, 0.)';

  it.each([
    ['a conditional', `const r = i > 1 ? ${sum} : 0.;`],
    ['the right of an &&', `const r = i > 1 && ${sum} > 0. ? 1. : 0.;`],
  ])('refuses a callback that writes a local that %s decides', (_name, body) => {
    bothRefuse(
      program(kernel(`const g = (): f32 => { let n = 0.; ${body} return n + r; }; out[i] = g();`)),
      'TS8099',
      order('an array that a local function captures'),
    );
    bothRefuse(
      program(kernel(`let n = 0.; ${body} out[i] = n + r;`)),
      'TS8099',
      order('an array of "f"'),
    );
  });

  it.each([
    ['an operand before it', `const r = n + ${sum};`],
    ['a compound assignment', `let r = 0.; n += ${sum};`],
    ['an index of the target', `let q = [0., 0.]; q[i32(n) % 2] = ${sum}; const r = q[0];`],
  ])(
    'gives the value of TypeScript where the callback writes a local that %s reads',
    (_name, body) => {
      agrees(
        kernel(`const g = (): f32 => { let n = 0.; ${body} return n + r; }; out[i] = g();`),
        args,
      );
      agrees(kernel(`let n = 0.; ${body} out[i] = n + r;`), args);
    },
  );

  const three = 'out: array<f32>, xs: array<f32>, ys: array<f32>';
  const threeArrays = [...args, ramp(4, 0.25)];

  it.each([
    [
      'an element that may be the written one',
      'let c: array<f32, 2> = [0., 3.]; out[i] = c[i % 2] + xs.reduce((a, x) => { c[0] += 1.; return a + x; }, 0.);',
    ],
    [
      'the start value of the method around it',
      'let c = 1.; const r = xs.reduce((a, x) => a + x, c + ys.reduce((a, y) => { c += 1.; return a + y; }, 0.)); out[i] = r + c;',
    ],
  ])('gives the value of TypeScript for a method on the right of %s', (_name, body) => {
    agrees(kernel(body, three), threeArrays);
  });

  it.each([
    [
      'a variable of the module',
      'let c = 1.;',
      'out[i] = c + xs.reduce((a, x) => { c += 1.; return a + x; }, 0.);',
    ],
    [
      'a function that writes a variable of the module',
      'let c = 1.; function twice(): f32 { c *= 2.; return 0.; }',
      'out[i] = twice() + xs.reduce((a, x) => a + x * c, 0.);',
    ],
    [
      'a function that fills the array of the method',
      '',
      'const p = (): f32 => { ys.fill(2.); return 1.; }; out[i] = p() + ys.reduce((a, y) => a + y, 0.);',
    ],
  ])('gives the value of TypeScript on the CPU tier on the right of %s', (_name, module, body) => {
    const source = program(`${module}\n${kernel(body, three)}`);
    const { result, editor } = bothHalves(source);
    expect(result.diagnostics.map((d) => d.code)).toEqual(['TS8070']);
    expect(editor).toEqual(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`));
    expect(cpuArrays(result.module, threeArrays)).toEqual(typescriptArrays(source, threeArrays));
  });

  it('refuses a method that the choice of a function value may not run', () => {
    const body =
      'let c = 0.; const p = (v: f32): f32 => v; const q = (v: f32): f32 => v * 2.; const g = i > 2 ? p : q; const r = g(xs.reduce((a, x) => { c += 1.; return a + x; }, 0.)); out[i] = r + c;';
    bothRefuse(program(kernel(body, three)), 'TS8099', order('an array of "f"'));
  });

  it.each([
    [
      'two methods that share a local',
      'let c = 0.; out[i] = xs.reduce((a, x) => { c += 1.; return a + x; }, 0.) + ys.reduce((a, y) => a + y * c, 0.);',
    ],
    [
      'another element than the written one',
      'let c: array<f32, 2> = [0., 3.]; out[i] = c[1] + xs.reduce((a, x) => { c[0] += 1.; return a + x; }, 0.);',
    ],
    [
      'the length of an array that the callback writes',
      'const v = f32(out.length) * xs.reduce((a, x) => { out[i] += x; return a + x; }, 0.); out[i] += v;',
    ],
    [
      'a method as the start value of another',
      'const r = xs.reduce((a, x) => a + x, ys.reduce((a, y) => a + y, 0.)); out[i] = r;',
    ],
  ])('gives the value of TypeScript for %s', (_name, body) => {
    agrees(kernel(body, three), threeArrays);
  });

  it('gives the value of TypeScript where the callback writes another field', () => {
    agrees(
      `class S { sum: f32 = 0.; n: f32 = 2.; }\n${kernel(
        'const o = new S(); const m = o.n * xs.reduce((a, x) => { o.sum += x; return a + x; }, 0.); out[i] = m + o.sum;',
      )}`,
      args,
    );
  });

  it('reads each function once where many calls share them', () => {
    const levels = Array.from(
      { length: 40 },
      (_, j) => `function h${j + 1}(v: f32): f32 { return h${j}(v) + h${j}(v + 1.); }`,
    ).join('\n');
    const body = 'out[i] = h40(xs.reduce((a, x) => a + x, 0.));';
    const source = `function h0(v: f32): f32 { return v; }\n${levels}\n${kernel(body)}`;
    expect(bothHalves(program(source)).compiler).toEqual([]);
  });

  it('writes the array itself where a callback fills a captured array', () => {
    const source = program(
      'export function f(xs: array<f32>, ys: array<f32>) { xs.forEach((x) => { ys.fill(x); }); }',
    );
    const { result, editor } = bothHalves(source);
    expect(result.diagnostics.map((d) => d.code)).toEqual(['TS8070']);
    expect(editor).toEqual(result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`));
    const arrays = [ramp(4, 0.5), zeros(5)];
    expect(cpuArrays(result.module, arrays)).toEqual(typescriptArrays(source, arrays));
  });

  it('keeps a callback that writes a local where nothing before it in the statement reads it', () => {
    agrees(
      kernel(`const g = (): f32 => {
      let n = 0.;
      const r = ${sum} * 2. + n;
      const s = i > 1 ? xs.reduce((a, x) => a + x, 0.) : -1.;
      return r + s + n;
    };
    out[i] = g();`),
      args,
    );
  });

  it('refuses a function that returns from inside its body, in both halves', () => {
    bothRefuse(
      program(
        kernel(
          'const g = (): f32 => xs.reduce((a, x) => { if (x > 1.) { return a; } return a + x; }, 0.); out[i] = g();',
        ),
      ),
      'TS8099',
      'A method on an array that a local function captures hands its elements to a function that ' +
        'returns from inside its body, which is not supported yet: end it with one return.',
    );
  });

  it("refuses a method in a loop's header, in both halves", () => {
    bothRefuse(
      program(
        kernel(`const g = (): f32 => {
      let s = 0.;
      for (let j: i32 = 0; j < xs.indexOf(1.5); j++) { s += 1.; }
      return s;
    };
    out[i] = g();`),
      ),
      'TS8099',
      "A method on an array that a local function captures is called in a loop's header, where it " +
        'would run on every iteration. Read it into a const before the loop.',
    );
  });
});

describe('a named function handed to an array method of a kernel function (issue #2727)', () => {
  const two = 'out: array<f32>, xs: array<f32>, ys: array<f32>';
  const both = [...args, ramp(4, 0.25)];
  it.each([
    ['a const arrow', 'const add = (a: f32, x: f32): f32 => a + x; out[i] = xs.reduce(add, 0.);'],
    [
      'a function declaration',
      'function add(a: f32, x: f32): f32 { return a + x; } out[i] = xs.reduce(add, 0.);',
    ],
    [
      'one that captures an array',
      'const big = (x: f32): bool => x > ys[0]; out[i] = xs.some(big) ? 1. : 0.;',
    ],
    [
      'one that writes a local',
      'let s = 0.; const add = (x: f32): void => { s += x; }; xs.forEach(add); out[i] = s;',
    ],
    [
      'one that is also called',
      'const big = (x: f32): bool => x > ys[0]; out[i] = (xs.some(big) ? 1. : 0.) + (big(9.) ? 2. : 0.);',
    ],
    [
      'one that a closure hands over and the loop calls',
      `const big = (x: f32): bool => x > ys[0];
    const g = (): f32 => (xs.some(big) ? 1. : 0.);
    out[i] = g() + (big(9.) ? 2. : 0.);`,
    ],
  ])('gives the value of TypeScript for %s', (_name, body) => {
    agrees(kernel(body, two), both);
  });

  it('gives the value of TypeScript for a function of the module declared later', () => {
    agrees(
      `${kernel('out[i] = xs.some(big) ? 1. : 0.;')}\nfunction big(x: f32): bool { return x > 2.; }`,
      args,
    );
  });
});
