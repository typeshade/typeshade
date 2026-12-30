import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake, type BothHalvesOptions } from '../../../testing/both-halves.js';
import { engineRuns, typescriptValue } from '../../../testing/typescript-value.js';

const DECLARED = `"use typeshade";
type BF = boolean | f32;
class C { v: f32 = 3.; }
class H { r: BF = 1.; u: f32 | C = 1.; n: f32 = 1.; m = 1.; c: C = new C(); }
class W { h: H = new H(); }
function rd(u: BF): f32 { return typeof u === 'number' ? u : 50.; }
function shown(u: f32 | C): f32 { return typeof u === 'number' ? u : u.v; }
`;
const RUNS = [0.5, 2];

const program = (body: string, before = ''): string =>
  `${DECLARED}${before}export function f(x: f32): f32 { ${body} }\n`;

function runsAsTypeScript(source: string): void {
  const { module } = bothTake(source).result;
  for (const x of RUNS) {
    const want = typescriptValue(source, 'f', [x]);
    for (const { value } of engineRuns(module!, 'f', [x])) expect(value).toBeCloseTo(want, 4);
  }
}

const putsAnother = (what: 'value' | 'object', name: string, place: string): string =>
  `"${name}" names "${place}", and this statement puts another ${what} there while "${name}" is ` +
  `still used. That is not supported yet (change 0142, stage 2). Read what you need from ` +
  `"${name}" before this statement.`;

const refusesTheName = (source: string, place: string, options?: BothHalvesOptions): void => {
  bothRefuse(source, 'TS8099', putsAnother('value', 'q', place), options);
};

const writing = (write: string): string => `function up(h: H, x: f32): f32 { ${write} return 1.; }
function twice(h: H, x: f32): f32 { return up(h, x); }
function inside(w: W, x: f32): f32 { return twice(w.h, x); }
`;
const whereNumber = (write: string): string => `if (typeof h.r === 'number') { ${write} }`;

const WRITES = [
  ['a sum', whereNumber('h.r = h.r + 1.;')],
  ['a negation', whereNumber('h.r = -h.r;')],
  ['a const', whereNumber('const z = h.r + 1.; h.r = z;')],
  ['max', whereNumber('h.r = max(h.r, 4.);')],
  ['a compound assignment', whereNumber('h.r += 1.;')],
  ['a written number', 'h.r = 5.;'],
  ['a parameter', 'h.r = x;'],
  ['a boolean', 'h.r = true;'],
] as const;

describe('a called function that puts a number in a union', () => {
  for (const [write, code] of WRITES) {
    it(`is refused while a name reads the union: ${write}`, () => {
      refusesTheName(
        program('const h = new H(); const q = h.r; up(h, x); return rd(q);', writing(code)),
        'h.r',
      );
    });

    it(`is taken where the name is read before the call: ${write}`, () => {
      runsAsTypeScript(
        program(
          'const h = new H(); const q = h.r; const s = rd(q); up(h, x); return s + rd(h.r);',
          writing(code),
        ),
      );
    });
  }

  const SUM = writing(WRITES[0][1]);

  it.each([
    ['two calls deep', 'const h = new H(); const q = h.r; twice(h, x); return rd(q);', 'h.r'],
    [
      'through a holder',
      'const w = new W(); const q = w.h.r; inside(w, x); return rd(q);',
      'w.h.r',
    ],
    [
      'in a loop',
      'const h = new H(); const q = h.r; for (let i = 0; i < 2; i++) { up(h, x); } return rd(q);',
      'h.r',
    ],
    ['with a let', 'const h = new H(); let q = h.r; up(h, x); return rd(q);', 'h.r'],
    ['with a written type', 'const h = new H(); const q: BF = h.r; up(h, x); return rd(q);', 'h.r'],
    [
      'by a name of a name',
      'const h = new H(); const p = h.r; const q = p; up(h, x); return rd(q);',
      'p',
    ],
  ])('is refused %s', (_, body, place) => {
    refusesTheName(program(body, SUM), place);
  });

  it.each([
    ['h.u = 5.;'],
    ['h.u = x;'],
    ['h.u = x + 1.;'],
    [`if (typeof h.u === 'number') { h.u = h.u + 1.; }`],
  ])('is refused beside a class: %s', (write) => {
    const body = (read: string): string =>
      `const h = new H(); const q = h.u; ${read} return s + shown(h.u);`;
    refusesTheName(program(body('up(h, x); const s = shown(q);'), writing(write)), 'h.u');
    runsAsTypeScript(program(body('const s = shown(q); up(h, x);'), writing(write)));
  });

  it('is refused beside another number', () => {
    const numbers = 'class N { i: i32 | f32 = 1; }\nfunction up(n: N): void { n.i = n.i + 1.5; }\n';
    refusesTheName(
      program('const n = new N(); const q = n.i; up(n); return f32(q);', numbers),
      'n.i',
    );
    runsAsTypeScript(
      program('const n = new N(); const q = n.i; const s = f32(q); up(n); return s;', numbers),
    );
  });

  it.each([
    ['no write after the name', 'const h = new H(); const q = h.r; return rd(q) + x;'],
    ['a name taken after the write', 'const h = new H(); up(h, x); const q = h.r; return rd(q);'],
    [
      'a write of another object',
      'const h = new H(); const g = new H(); const q = h.r; up(g, x); return rd(q) + rd(g.r);',
    ],
    ['a name of a number', 'const h = new H(); const q = h.n; up(h, x); return q + rd(h.r);'],
    ['a name of an object', 'const h = new H(); const q = h.c; up(h, x); q.v = 7.; return h.c.v;'],
  ])('is taken with %s', (_, body) => {
    runsAsTypeScript(program(body, SUM));
  });

  it('is taken where it writes only numbers that are no union', () => {
    const write = writing('h.n = 5.; h.n += x; h.m = 7.; h.m++;');
    runsAsTypeScript(
      program('const h = new H(); const q = h.r; up(h, x); return rd(q) + h.n + h.m;', write),
    );
  });
});

describe('a union whose type is written elsewhere', () => {
  const BODY = 'const h = new U(); const q = h.r; put(h); return rd(q);';
  const PUT = 'function put(h: U): void { h.r = 5.; }\n';

  it.each([
    ['an alias of an alias', `type A = BF;\nclass U { r: A = 1.; }\n${PUT}`, BODY],
    [
      'a class of a namespace',
      `namespace N { export class U { r: BF = 1.; } export function put(h: U): void { h.r = 5.; } }\n`,
      'const h = new N.U(); const q = h.r; N.put(h); return rd(q);',
    ],
    [
      'a type parameter',
      `class U<T> { r: T; constructor(r: T) { this.r = r; } }
function put(h: U<BF>): void { h.r = 5.; }\n`,
      'const h = new U<BF>(1.); const q = h.r; put(h); return rd(q);',
    ],
    [
      'an interface',
      `interface U { r: BF; n: f32 }\n${PUT}`,
      'const h: U = { r: 1., n: 2. }; const q = h.r; put(h); return rd(q);',
    ],
  ])('is found behind %s', (_, before, body) => {
    refusesTheName(program(body, before), 'h.r');
  });

  it.each([['bf(x)'], ['x as BF']])('is found where the value gives the type: %s', (value) => {
    const before = 'function bf(x: f32): BF { if (x > 1.) { return true; } return x; }\n';
    const body = (after: string): string =>
      `let r = ${value}; const up = (): void => { r = 5.; }; const q = r; ${after}`;
    refusesTheName(program(body('up(); return rd(q);'), before), 'r');
    runsAsTypeScript(program(body('const s = rd(q); up(); return s + rd(r);'), before));
  });

  const OTHER = `"use typeshade";
export type BF = boolean | f32;
export type Speed = f32;
export class U { r: BF = 1.; }
`;
  const options: BothHalvesOptions = {
    fileName: '/a.shade.ts',
    compile: { readDocument: (path) => (path.endsWith('/t.shade.ts') ? OTHER : undefined) },
  };
  const importing = (names: string, before: string, body: string): string => `"use typeshade";
import { ${names} } from './t.shade';
${before}export function f(x: f32): f32 { ${body} }\n`;

  it.each([
    [
      'an alias',
      'type BF',
      'class H { r: BF = 1.; }\nfunction up(h: H): void { h.r = 5.; }\n',
      'H',
    ],
    ['a class', 'U', 'function up(h: U): void { h.r = 5.; }\n', 'U'],
    [
      'a class beside a class of this file with a number of that name',
      'U',
      'class K { r: f32 = 2.; }\nfunction up(h: U): void { h.r = 5.; }\n',
      'U',
    ],
  ])('is found in another file: %s', (_, names, before, made) => {
    const body = `const h = new ${made}(); const q = h.r; up(h); return typeof q === 'number' ? q : x;`;
    refusesTheName(importing(names, before, body), 'h.r', options);
  });

  it('is not seen in a number of a file that imports', () => {
    const before = `class C { v: f32 = 3.; }
class M { c: C = new C(); z: Speed = 1.; ${fields(34, ': f32 = 0.')} ${step(34, (n) => `${n} += d;`)} }\n`;
    const body = 'const h = new M(); const q = h.c; h.step(x); q.v += 1.; return h.c.v + h.n3;';
    const { module } = bothTake(importing('type Speed', before, body), options).result;
    for (const { value } of engineRuns(module!, 'f', [0.5])) expect(value).toBe(4.5);
  });
});

describe('a union of an object that structuredClone makes', () => {
  const CLONE = `interface P { r: BF; }
interface Q { i: P; }
`;
  const made = 'const g: P = { r: x };';
  const nested = `${made} const o: Q = { i: g };`;
  const sum = (place: string, write: string): string =>
    `if (typeof ${place} === 'number') { ${place}${write}; }`;

  it.each([
    ['a sum', `${made} const h = structuredClone(g);`, 'h.r', ' += 1.'],
    ['an increment', `${made} const h = structuredClone(g);`, 'h.r', '++'],
    ['a nested field', `${nested} const h = structuredClone(o);`, 'h.i.r', ' += 1.'],
    ['a field of the call', `${nested} const h = structuredClone(o).i;`, 'h.r', '++'],
  ])('is refused while a name reads it: %s', (_, before, place, write) => {
    const body = `${before} const q = ${place}; ${sum(place, write)} return rd(q);`;
    refusesTheName(program(body, CLONE), place);
    runsAsTypeScript(program(`${before} ${sum(place, write)} return rd(${place});`, CLONE));
  });

  it('is refused where a closure writes it', () => {
    const go = `const go = (): f32 => { ${sum('h.r', ' += 1.')} return 1.; };`;
    const body = `${made} const h = structuredClone(g); ${go} const q = h.r; go(); return rd(q);`;
    refusesTheName(program(body, CLONE), 'h.r');
  });
});

const each = (count: number, write: (i: number) => string): string =>
  Array.from({ length: count }, (_, i) => write(i)).join(' ');
const fields = (count: number, type: string): string => each(count, (i) => `n${i}${type};`);
const step = (count: number, write: (name: string) => string): string =>
  `step(d: f32): void { ${each(count, (i) => write(`this.n${i}`))} }`;

describe('a function that writes many numbers', () => {
  const BODY = 'const h = new M(); const q = h.c; h.step(x); q.v += 1.; return h.c.v';

  it.each([
    ['33 sums', 33, ': f32 = 0.', (n: string) => `${n} += d;`],
    ['34 increments', 34, ': f32 = 0.', (n: string) => `${n}++;`],
    ['34 sums of fields without a type', 34, ' = 0.', (n: string) => `${n} += d;`],
    ['34 sums of an alias', 34, ': Speed = 0.', (n: string) => `${n} += d;`],
  ])('keeps a name of another field: %s', (_, count, type, write) => {
    const before = `type Speed = f32;
class M { c: C = new C(); ${fields(count, type)} ${step(count, write)} }\n`;
    runsAsTypeScript(program(`${BODY} + h.n3;`, before));
  });

  it.each([
    ['without an object', ': BF = true', 'rd'],
    ['with an object', ': f32 | C = new C()', 'shown'],
  ])('reads 34 numbers in unions %s apart from another field', (_, type, read) => {
    const before = `class M { c: C = new C(); ${fields(34, type)} ${step(34, (n) => `${n} = 1.;`)} }\n`;
    runsAsTypeScript(program(`${BODY} + ${read}(h.n3);`, before));
    const named = `const h = new M(); const q = h.n3; h.step(x); return ${read}(q);`;
    refusesTheName(program(named, before), 'h.n3');
  });

  it('keeps a name of another field: 34 elements of a list', () => {
    const list = Array.from({ length: 34 }, () => '0.').join(', ');
    const before = `class M { c: C = new C(); n: array<f32, 34> = [${list}];
  step(d: f32): void { ${each(34, (i) => `this.n[${i}] += d;`)} } }\n`;
    runsAsTypeScript(program(`${BODY} + h.n[3];`, before));
  });

  it.each([
    ['of unions in one function', 'BF', (i: number) => `t.l[${i}] = 1.;`, 34, 0],
    ['of unions in two functions', 'BF', (i: number) => `t.l[${i}] = x;`, 17, 17],
    ['of a type parameter', 'S', (i: number) => `t.l[${i}] += 1.;`, 34, 0],
  ])('keeps a name in another list: 34 elements %s', (_, element, write, first, rest) => {
    const isGeneric = element === 'S';
    const list = Array.from({ length: 40 }, () => '0.').join(', ');
    const type = isGeneric ? 'L<f32>' : 'L';
    const before = `class L${isGeneric ? '<S>' : ''} { l: array<${element}, 40>;
  cs: array<C, 2> = [new C(), new C()]; constructor(l: array<${element}, 40>) { this.l = l; } }
function a(t: ${type}, x: f32): void { ${each(first, write)} }
function b(t: ${type}, x: f32): void { a(t, x); ${each(rest, (i) => write(i + first))} }\n`;
    const start = `const t = new ${type}([${list}]);`;
    runsAsTypeScript(
      program(`${start} const q = t.cs[0]; b(t, x); q.v += x; return t.cs[0].v;`, before),
    );
    if (isGeneric) return;
    refusesTheName(program(`${start} const q = t.l[3]; b(t, x); return rd(q);`, before), 't.l[3]');
  });

  const NAMES = (write: string): string =>
    `function up(a: H, d: f32): void { const a0 = a; ${each(9, (i) => `const a${i + 1} = a${i};`)} ${write} }\n`;
  const PATH = `l${'.a'.repeat(9)}`;
  const FIELDS = (write: string): string => `class L0 { n: f32 = 1.; r: BF = 1.; c: C = new C(); }
${each(9, (i) => `class L${i + 1} { a: L${i} = new L${i}(); }`)}
function up(l: L9, d: f32): void { ${PATH}.${write} }\n`;

  it.each([['n += d;'], ['r = 5.;']])(
    'keeps a name of another field behind nine others: %s',
    (write) => {
      const named = 'const h = new H(); const q = h.c; up(h, x); q.v += 1.; return h.c.v + h.n;';
      runsAsTypeScript(program(named, NAMES(`a9.${write}`)));
      const held = `const l = new L9(); const q = ${PATH}.c; up(l, x); q.v += 1.; return ${PATH}.c.v;`;
      runsAsTypeScript(program(held, FIELDS(write)));
    },
  );

  it('refuses a name of the union behind nine others', () => {
    const named = 'const h = new H(); const q = h.r; up(h, x); return rd(q);';
    refusesTheName(program(named, NAMES('a9.r = 5.;')), 'h.r');
    const held = `const l = new L9(); const q = ${PATH}.r; up(l, x); return rd(q);`;
    refusesTheName(program(held, FIELDS('r = 5.;')), `${PATH}.r`);
  });
});

describe('a name of an object that one of two fields gives', () => {
  const PICK = 'function pick(h: H, g: H, x: f32): C { if (x > 1.) { return h.c; } return g.c; }\n';

  it.each([
    ['a number', 'h.n += x;'],
    ['a number in a union without an object', 'h.r = 5.;'],
    ['a sum in a union without an object', whereNumber('h.r += 1.;')],
  ])('stays where the function writes %s', (_, write) => {
    for (const written of [write, 'up(h, x);'])
      runsAsTypeScript(
        program(
          `const h = new H(); const g = new H(); const q = pick(h, g, x); ${written} return q.v + rd(h.r) + h.n;`,
          PICK + writing(write),
        ),
      );
  });
});

describe('a call that puts an object in a union beside a sum there', () => {
  const made = 'renew(h);';
  const sum = `if (typeof h.u === 'number') { h.u += 1.; }`;

  it.each([[`${made} ${sum}`], [`${sum} ${made}`]])(
    'keeps a name of the old object: %s',
    (writes) => {
      const before = `class U { c: C = new C(); u: f32 | C = new C(); }
function held(h: U): C { if (h.u instanceof C) { return h.u; } return h.c; }
function renew(h: U): void { h.u = new C(); }
function put(h: U): void { ${writes} }\n`;
      const body = 'const h = new U(); const q = held(h); put(h); return q.v + shown(h.u) + x;';
      runsAsTypeScript(program(body, before));
    },
  );
});
