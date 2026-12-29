// Verifies: Rule 7.9
import { describe, expect, it } from 'bun:test';
import type { CpuValue } from '../../../core/oracle.js';
import { runKernelPlan } from '../../../core/testing/kernel-plan.js';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';
import {
  agrees,
  cpuArrays,
  kernelPlan,
  program,
  ramp,
  typescriptArrays,
  zeros,
  type Arrays,
} from '../../../testing/kernel-agreement.js';

const kernel = (body: string): string =>
  `export function f(out: array<f32>, xs: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) {
    ${body}
  }
}`;
const args = [zeros(5), ramp(6, 0.5)];

const maybe = 'let c = 1.; const mb = (d: f32): f32 | undefined => { c += d; return c; };';
const pair = 'let la: array<f32, 2> = [1., 2.];';
const sum = 'xs.reduce((a, x) => a + x, 0.)';
const adds = 'xs.reduce((a, x) => { c += 1.; return a + x * c; }, 0.)';
const replaces = 'xs.reduce((p, q) => { la = [31., 41.]; return p + q; }, 0.)';

describe('an array method of a kernel function beside what stands on its left', () => {
  it.each([
    ['a read, a moved call and a method (issue #3048)', `out[i] = c + (mb(1.) ?? 0.) + ${sum};`],
    ['a method on the left of a moved call', `out[i] = ${adds} + c + (mb(1.) ?? 0.) * c;`],
    ['a method between two moved calls', `out[i] = c + (mb(1.) ?? 0.) * ${adds} + (mb(2.) ?? 0.);`],
    [
      'a moved call as the start value',
      `out[i] = c + xs.reduce((a, x) => a + x * c, mb(2.) ?? 0.);`,
    ],
    [
      'a moved call that a callback gives back',
      `out[i] = xs.reduce((a, x) => c + (mb(x) ?? 0.), 0.);`,
    ],
    ['a variable that the callback writes', `const r = c + ${adds}; out[i] = r + c;`],
    ['two methods and a read of each side', `out[i] = c + ${adds} + c * 10. + ${adds} + c * 100.;`],
    ['a compound assignment', `c += ${adds}; out[i] = c;`],
    ['a start value that a method makes', `out[i] = xs.reduce((a, x) => a + x, c + ${adds}) + c;`],
  ])('gives the value of TypeScript for %s', (_form, body) => {
    agrees(kernel(`${maybe} ${body}`), args);
  });

  it.each([
    [
      'a function value that the start value changes',
      `const p = (a: f32, x: f32): f32 => a + x; const q = (a: f32, x: f32): f32 => a + x * 2.;
    let g = p; const r = xs.reduce(g, xs.reduce((a, x) => { g = q; return a + x; }, 0.));
    out[i] = r + xs.reduce(g, 0.);`,
    ],
    [
      'a captured field that the start value writes',
      `const o = new S(); const r = xs.reduce((a, x) => a + x * o.a, o.next()); out[i] = r + o.a;`,
    ],
    [
      'a list that the index replaces',
      `let w: array<f32, 2> = [1., 2.];
    const r = w[u32(xs.reduce((a, x) => { w = [x, 5.]; return 1.; }, 0.))]; out[i] = r + w[1] * 3.;`,
    ],
    ['the three arguments of select', `out[i] = select(c, ${adds}, c > 2.) + c;`],
    [
      'a closure that returns both',
      `const g = (): f32 => { return c + (mb(1.) ?? 0.) + ${adds}; }; out[i] = g() + c;`,
    ],
  ])('gives the value of TypeScript for %s', (_form, body) => {
    const top = 'class S { a: f32 = 1.; next(): f32 { this.a += 1.; return this.a; } }';
    agrees(`${top}\n${kernel(`${maybe} ${body}`)}`, args);
  });

  it('refuses a method that stops early and whose callback calls a function that writes, in both halves', () => {
    const source = kernel(`let c = 1.; const next = (d: f32): f32 => { c += d; return c; };
    out[i] = c + (xs.some((x) => next(x) > 4.) ? 1. : 2.);`);
    bothRefuse(
      program(source),
      'TS8099',
      'A method on an array of "f" is part of an expression that reads or writes a variable that ' +
        'its function also uses, or that may not run it, which is not supported yet. Read it into ' +
        'a const in a statement of its own first.',
    );
  });

  it('takes an element of unknown index that the callback never writes (issue #2797)', () => {
    agrees(
      kernel(`let c: array<f32, 3> = [0., 3., 5.];
    const r = c[1 + i % 2] + xs.reduce((a, x) => { c[0] += 1.; return a + x; }, 0.);
    out[i] = r + c[0];`),
      args,
    );
  });
});

describe('moved statements inside a waiting method, and an if beside one', () => {
  const top = 'class S { a: f32 = 1.; }';
  const names = `${maybe} let o = new S(); const mo = (): S | undefined => { o.a += 1.; return o; };
    const p = (x: f32): f32 => x + 1.; const q = (x: f32): f32 => x * 2.; let g = p; let r = 0.;`;
  const reads = (x: string): string => `(mo()?.a ?? c) + (mb(g(${x})) ?? 0.) + c`;
  const nested = (inside: string, start: string): string =>
    `xs.reduce((a, x) => { g = q; return a * 0.25 + ${inside}; }, ${start})`;

  it.each([
    ['a callback', `r = c + ${nested(reads('x'), '0.')} + c;`],
    [
      'a callback in a callback',
      `r = c + ${nested(`${nested(reads('x'), 'c')} * 0.25`, 'c')} + c;`,
    ],
    ['a start value in a start value', `r = c + ${nested('x', nested('x', reads('1.')))} + c;`],
    [
      'an if that reads what the unit before it writes',
      'r = c + (mb(1.) ?? 0.); if (c > 1.) { r += c; }',
    ],
    [
      'an if whose one statement is a store',
      'r = c + (mb(1.) ?? 0.); if (c > 1.) { out[i] = c + (mb(1.) ?? 0.); }',
    ],
    [
      'an if whose condition waits',
      `r = c + (mb(1.) ?? 0.); if ((mb(1.) ?? 0.) > c * 0.5) { r = c + ${adds}; }`,
    ],
  ])('gives the value of TypeScript for %s', (_form, body) => {
    const xs = [4, 2, 3, 1] as unknown as CpuValue;
    agrees(`${top}\n${kernel(`${names} ${body} out[i] = r + c + out[i] + o.a;`)}`, [zeros(3), xs]);
  });
});

describe('a captured variable that a callback hands to a call', () => {
  const two = 'function two(x: f32, y: f32): f32 { return x - y * 0.5; }';
  const inside = 'xs.reduce((a, y) => { c += 1.; return a + y; }, 0.)';

  it.each([
    ['a method', inside],
    ['a call that writes it', 'next(1.)'],
    ['a moved call', '(mb(1.) ?? 0.)'],
  ])('is read before %s in a later argument', (_form, later) => {
    agrees(
      `${two}\n${kernel(`${maybe} const next = (d: f32): f32 => { c += d; return c; }; let r = 0.;
    xs.forEach((x) => { r += two(c, ${later}) + x; }); out[i] = r + c;`)}`,
      args,
    );
  });
});

describe('a moved call that writes nothing beside an array method of a kernel function', () => {
  const top = 'function h(v: f32): f32 | undefined { return v > 0. ? v : undefined; }';
  const folded = (value: string, start = '0.'): string => `xs.reduce((a, x) => ${value}, ${start})`;

  it.each([
    ['in the value of the callback', `out[0] = ${folded('a + (h(x) ?? 0.)')};`],
    ['in a maximum', `out[0] = ${folded('max(a, h(x) ?? 0.)')};`],
    [
      'in the start value of the first of two',
      `out[0] = ${folded('a + x', 'h(3.) ?? 0.')} + ${folded('a + x')};`,
    ],
    ['around the method', `const t = h(${folded('a + x')}) ?? 1.; out[0] = t;`],
  ])('keeps the loop on the GPU %s', (_form, body) => {
    const source = program(
      `${top}\nexport function f(out: array<f32>, xs: array<f32>) { ${body} }`,
    );
    const { module } = bothTake(source).result;
    const { plan } = kernelPlan(module);
    const want = typescriptArrays(source, args);
    expect(runKernelPlan(module, 'f', plan, args).arrays).toEqual(want);
    expect(cpuArrays(module, args)).toEqual(want);
  });
});

describe('a store after the loops of a kernel function, which the length of the array guards', () => {
  const top = `interface Q { a: f32; b: f32; }
function put(q: Q, y: f32, z: f32): f32 { q.a = y; q.b = z; return y; }`;
  const after = (body: string): string =>
    `export function f(out: array<f32>, xs: array<f32>) { ${maybe} let n: i32 = 0; ${body} out[2] = c; }`;
  const writesIndex = 'xs.reduce((a, x) => { c += 1.; n = 1; return a + x * c; }, 0.)';

  it.each([
    ['a moved call with no method', 'out[0] = c + (mb(1.) ?? 0.);'],
    ['a method', `out[0] = c + ${adds} + c;`],
    ['a method and a moved call', `out[0] = c + (mb(1.) ?? 0.) + ${adds} + c;`],
    ['an index that the method writes', `out[n] = ${writesIndex} + c;`],
    ['a method in the index', `out[u32(c + ${adds} + 50.) % 2] = c + ${adds};`],
    ['a compound assignment', `out[0] = 3.; out[n] += c + ${writesIndex};`],
    ['a list of two stores', `[out[0], out[u32(mb(1.) ?? 0.) % 2]] = [c, ${adds}];`],
    ['an index past the end', `out[7] = c + ${adds};`],
  ])('gives the value of TypeScript for %s', (_form, body) => {
    const source = program(after(body));
    const { result, compiler, editor } = bothHalves(source);
    expect(compiler).toEqual([]);
    expect(editor.filter((said) => !said.startsWith('typeshade TS8070: '))).toEqual([]);
    const want = typescriptArrays(source, args).map((a) => (a as unknown as number[]).slice(0, 6));
    expect(cpuArrays(result.module, args)).toEqual([want[0]!.slice(0, 5), want[1]] as never);
  });

  it.each([
    ['its value', `put(qs[i], c, c + ${adds});`],
    ['the index of its object', `put(qs[u32(${adds} + 50.) % 2], c, ${adds} + c);`],
  ])(
    'gives the value of TypeScript for a call with a method in %s, in a loop whose range the device holds',
    (_form, body) => {
      const source = program(`${top}
export function f(qs: array<Q>, xs: array<f32>) {
  const n = u32(xs[1]);
  for (let i: u32 = 0; i < n; i++) { ${maybe} ${body} }
}`);
      const { result, compiler, editor } = bothHalves(source);
      expect(compiler).toEqual([]);
      expect(editor.filter((said) => !said.startsWith('typeshade TS8070: '))).toEqual([]);
      const objects = (): Arrays => [
        [0, 0, 0].map(() => ({ a: 0, b: 0 })) as unknown as CpuValue,
        ramp(6, 0.5),
      ];
      expect(cpuArrays(result.module, objects())).toEqual(typescriptArrays(source, objects()));
    },
  );
});

describe('a call past the end of an array of a kernel function', () => {
  it.each([
    ['a moved call', 'mb(1.) ?? 0.'],
    ['a moved call and a method', `(mb(1.) ?? 0.) + ${sum}`],
    ['a method that writes what stands on its left', `c + ${adds}`],
  ])('still runs %s in its arguments', (_form, value) => {
    const source = program(`interface Q { a: f32; b: f32; }
function maybe(q: Q, y: f32): f32 { if (y > 9000.) { q.a = y; } return y; }
export function f(out: array<f32>, qs: array<Q>, xs: array<f32>) {
  ${maybe} const n = u32(xs[1]) + 1;
  for (let i: u32 = 0; i < n; i++) { maybe(qs[i], ${value}); }
  out[0] = c;
}`);
    const { result, compiler } = bothHalves(source);
    expect(compiler).toEqual([]);
    const some: Arrays = [zeros(2), [{ a: 0, b: 0 }] as unknown as CpuValue, ramp(6, 0.5)];
    expect(cpuArrays(result.module, some)).toEqual(typescriptArrays(source, some));
  });
});

describe('an array method of a kernel function whose callback replaces the written object (issue #2917)', () => {
  const refusal = (place: string, name: string): string =>
    `"${place}" is written here, and a call in this statement may replace the ${name} that ` +
    `holds it. TypeScript writes into the ${name} from before the call, ` +
    (name === 'object' ? 'which is not supported yet.' : 'and WGSL into the new one.');

  it.each([
    ['an element', `la[1] = ${replaces};`],
    ['a compound assignment', `la[1] += ${replaces};`],
    ['a statement in a loop of its own', `xs.forEach((x) => { la[1] = ${replaces}; });`],
    ['the header of a loop', `for (la[1] = ${replaces}; la[1] < 5.; la[1] += 1.) { }`],
    [
      'a closure that replaces it',
      `const put = (): void => { la = [31., 41.]; };
    la[1] = xs.reduce((p, q) => { put(); return p + q; }, 0.);`,
    ],
  ])('refuses %s, in both halves', (_form, body) => {
    const source = kernel(`${pair} ${body} out[i] = la[0] * 100. + la[1];`);
    bothRefuse(program(source), 'TS8099', refusal('la[1]', 'object'));
  });

  it('refuses a callback in the index of the written element, in both halves', () => {
    const index = 'u32(xs.reduce((p, q) => { la = [31., 41.]; return 1.; }, 0.))';
    const source = kernel(`${pair} la[${index}] = 5.; out[i] = la[0] * 100. + la[1];`);
    bothRefuse(program(source), 'TS8099', refusal(`la[${index}]`, 'object'));
  });

  it('refuses a function that writes the object and takes the method, in both halves', () => {
    const call = `wr(la, ${replaces})`;
    const source = `function wr(q: array<f32, 2>, y: f32): f32 { q[0] += y; return q[0]; }
${kernel(`${pair} out[i] = ${call} + la[0];`)}`;
    bothRefuse(
      program(source),
      'TS8099',
      `"${call}" passes an object, and a later argument may put another one in its place. The ` +
        'function writes into the object from before, which is not supported yet here. To write ' +
        'into the new object, take the later argument in a const on a line of its own first. To ' +
        'write into an object that nothing else reads, pass a copy that a let holds.',
    );
  });

  it('refuses a component of a vector, in both halves', () => {
    const call = 'xs.reduce((p, q) => { v = vec2(31., 41.); return p + q; }, 0.)';
    const source = kernel(`let v = vec2(1., 2.); v.y = ${call}; out[i] = v.x * 100. + v.y;`);
    bothRefuse(program(source), 'TS8099', refusal('v.y', 'vector'));
  });

  it.each([
    ['a callback that writes another element', 'la[0] = q'],
    ['a callback that replaces another array', 'lb = [q, p]'],
  ])('gives the value of TypeScript for %s', (_form, write) => {
    agrees(
      kernel(`${pair} let lb: array<f32, 2> = [3., 4.];
    la[1] = xs.reduce((p, q) => { ${write}; return p + q; }, 0.);
    out[i] = la[0] * 100. + la[1] + lb[0] * 7. + lb[1];`),
      args,
    );
  });
});

describe('a lane of a double vector beside a method whose callback writes it', () => {
  it.each(['vec2f64(0., 0.)', 'vec2(0., 0.)'])('is read before the method writes: %s', (zero) => {
    const one = zero.startsWith('vec2f64') ? 'f64(1.)' : '1.';
    for (const lane of ['n.x', 'n.r', 'n[0]', 'n.xy.x', 'n.rg.r'])
      for (const written of ['n.x', 'n.r', 'n[0]']) {
        const { module } = bothTake(
          program(
            kernel(`let n = ${zero};
    out[i] = f32(${lane}) * 10. + xs.reduce((a, x) => { ${written} += ${one}; return a + x; }, 0.);`),
          ),
        ).result;
        const [out] = cpuArrays(module, [zeros(2), [0.5, 0.5, 0.5, 0.5]]);
        expect(out, `${lane} beside ${written}`).toEqual([2, 2]);
      }
  });
});
