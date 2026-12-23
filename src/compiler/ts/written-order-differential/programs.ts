const HELPERS = `let g: f32 = 0.;
declare const n: storage<atomic<u32>, "read_write">;
declare const result: storage<array<f32>, "read_write">;
class Cell {
  v: f32 = 0.;
  seen: f32 = 1.;
  tick(): f32 { this.v += 1.; return this.v; }
  mixed(): f32 { return this.v * 5. + (this.tick() * 3. + more(mk(this.v))); }
}
interface Pair { v: f32; w: f32; }
function bump(): f32 { g += 1.; return g; }
function count(): f32 { return f32(atomicAdd(n, 1)); }
function add(c: Cell): void { c.v += 1.; }
function mk(x: f32): array<Cell, 2> {
  const r: array<Cell, 2> = [new Cell(), new Cell()];
  r[0].v = x;
  return r;
}
function more(p: array<Cell, 2>): f32 { p.forEach(add); return p[0].v; }
function touch(c: Cell): array<Cell, 2> { c.v += 1.; return mk(c.v); }
function step(c: Cell): f32 { c.v += 1.; return c.v; }
function maybe(c: Cell): f32 | undefined { c.v += 1.; return c.v > 3. ? c.v : undefined; }
function pair(s: Pair): f32 { s.w += 1.; return s.v * 2. + s.w; }
function wrap(x: f32): f32 { return x % 97.; }
function three(a: f32, b: f32, c: f32): f32 { return wrap(a * 3. + b * 5. + c * 7.); }
function sum(a: array<f32, 3>): f32 { return wrap(a[0] + a[1] * 2. + a[2] * 4.); }
class Box { f: () => f32; constructor(f: () => f32) { this.f = f; } go(): f32 { return this.f(); } }
function run(f: () => f32): f32 { return f(); }
function choose(b: bool, f: () => f32, h: () => f32): () => f32 { return b ? f : h; }
`;

const LOCALS = `const d = new Cell();
const e = new Cell();
e.v = 2.;
const q = mk(3.);
const a: array<f32, 3> = [1., 2., 4.];
let k: f32 = 1.;
const inc = (): f32 => { k += 1.; return k; };
const lift = (): f32 => { d.v += 1.; return d.v; };
const dec = (): f32 => { k -= 1.; return k; };
const shift = (y: f32): f32 => { k += y; return k; };
const drop = (y: f32): f32 => { k -= y; return k; };
const chosen = k > 0. ? inc : dec;
const listed = [inc, dec];
const box = new Box(inc);
const given = choose(k > 0., dec, inc);
let later = inc;
if (k > 0.) { later = dec; }
const ones: array<f32, 2> = [1., 1.];
let x: f32 = 1.;`;

const DIGEST =
  'return wrap(x) + wrap(d.v * 3. + e.v * 5.) * 97. + ' +
  'wrap(q[0].v + q[1].v * 3. + a[0] * 5. + a[1] * 7. + a[2] * 9.) * 9409. + ' +
  'fract((k * 3. + g * 5. + f32(atomicLoad(n)) * 7.) / 64.);';

const KERNEL_HELPERS = HELPERS.replace(
  /^(?:let g|declare const \w+|function (?:bump|count)).*\n/gm,
  '',
);

interface Names {
  readonly reads: readonly string[];
  readonly calls: readonly string[];
  readonly arrays: readonly string[];
  readonly cells: readonly string[];
  readonly numbers: string;
}

const IN_A_FUNCTION: Names = {
  reads: ['d.v', 'd.v', 'e.v', 'q[0].v', 'q[1].v', 'a[1]', 'k', 'k', 'g', 'x', 'd.seen', '2.'],
  calls: [
    'step(d)',
    'step(e)',
    'step(q[0])',
    'd.tick()',
    'd.mixed()',
    'inc()',
    'inc()',
    'lift()',
    'bump()',
    'count()',
    'f32(atomicLoad(n))',
  ],
  arrays: ['touch(d)', 'touch(e)', 'touch(q[0])', 'touch(q[1])', 'q'],
  cells: ['d', 'e'],
  numbers: 'a',
};

const HELD_CALLS = [
  'chosen()',
  'listed[0]()',
  'listed[u32(abs(k)) % 2]()',
  'box.f()',
  'box.go()',
  'given()',
  'later()',
  'run(k > 2. ? inc : dec)',
  'ones.map(k > 2. ? drop : shift)[1]',
];

const WITH_HELD_CALLS: Names = {
  ...IN_A_FUNCTION,
  calls: [...IN_A_FUNCTION.calls, ...HELD_CALLS],
};

const WITHOUT_HELD_CALLS: ReadonlySet<string> = new Set(['for update', 'callback']);

const IN_A_KERNEL: Names = {
  reads: ['p[i]', 'p[i]', 'p[0]', 'd.v', '2.'],
  calls: ['write(i)', 'write(i)', 'write(0)', 'step(d)', 'd.tick()', 'd.mixed()'],
  arrays: ['touch(d)'],
  cells: ['d'],
  numbers: 'p',
};

type Pick = <T>(from: readonly T[]) => T;
type Form = (operand: () => string, index: () => string, pick: Pick) => string;

function operands(pick: Pick, names: Names): (depth: number) => string {
  const array = (depth: number): string => pick([`mk(${value(depth)})`, pick(names.arrays)]);
  const value = (depth: number): string => {
    if (depth <= 0) return pick([pick(names.reads), pick(names.calls)]);
    const one = (): string => value(depth - 1);
    return pick([
      () => `(${one()} + ${one()})`,
      () => `wrap(${one()} * 10. + ${one()})`,
      () => `(${one()} - ${one()})`,
      () => `more(${array(depth - 1)})`,
      () => `more(${array(depth - 1)})`,
      () => `more(${array(depth - 1)})`,
      () => `pair({ v: ${one()}, w: ${one()} })`,
      () => `three(${one()}, ${one()}, ${one()})`,
      () => `(${one()} < ${one()} ? ${one()} : ${one()})`,
      () => `(${one()} < 3. && ${one()} > 1. ? 1. : ${one()})`,
      () => `(${one()} < 3. || ${one()} > 1. ? 1. : ${one()})`,
      () => `(maybe(${pick(names.cells)}) ?? ${one()})`,
      () => `${names.numbers}[u32(abs(${one()})) % 3]`,
    ])();
  };
  return value;
}

const inATest = (operand: string): string =>
  operand.replace(/\(maybe\((\w)\) \?\? /g, '(step($1) + ');

export const FORMS: Readonly<Record<string, Form>> = {
  binary: (o) => `x = wrap(${o()} * 10. + (${o()} * 3. + ${o()}));`,
  compound: (o, i, pick) => `${pick(['x', 'd.v', 'k', 'g', `a[${i()}]`])} += ${o()};`,
  'index target': (o, i) => `a[${i()}] = ${o()} + ${o()};`,
  arguments: (o) => `x = three(${o()}, ${o()}, ${o()});`,
  'array literal': (o) => `x = sum([${o()}, ${o()}, ${o()}]);`,
  'object literal': (o) => `const s: Pair = { v: ${o()}, w: ${o()} }; x = wrap(s.v * 3. + s.w);`,
  declarators: (o) => `let s: f32 = ${o()}, t: f32 = ${o()}, u: f32 = ${o()}; x = three(s, t, u);`,
  'for header': (o) =>
    `for (let i: u32 = 0, s: f32 = ${o()}, t: f32 = ${o()}; i < 2; i++) { x = three(x, s, t); }`,
  'for test': (o) =>
    `for (let i: f32 = 0.; i < 4. && i < 2. + abs(${inATest(o())} - ${inATest(o())}); i += 1.) { x = wrap(x + ${o()}); }`,
  'for update': (o) =>
    `for (let i: f32 = 0.; i < 6.; i += 1. + abs(${o()} * 2. + ${o()})) { x = wrap(x + i); }`,
  while: (o) =>
    `let i: f32 = 0.; while (i < 4. && ${inATest(o())} - ${inATest(o())} < 5.) { i += 1.; x = wrap(x + ${o()}); }`,
  'if and else if': (o) =>
    `if (${o()} < ${o()}) { x = ${o()}; } else if (${o()} < ${o()}) { x += 2.; } else { x = 7.; }`,
  '??=': (o, _, pick) =>
    `let s: f32 | undefined = ${pick(['undefined', 'maybe(d)'])}; s ??= ${o()} * 3. + ${o()}; x = wrap(s ?? 9.);`,
  'destructured list': (o) => `[x, a[2]] = [${o()}, ${o()}];`,
  callback: (o) =>
    `const s: array<f32, 2> = [1., 2.]; const t = s.map((y) => y * 10. + (${o()} * 3. + ${o()})); x = wrap(t[0] * 3. + t[1]);`,
  return: (o) => `if (x > 0.) { return wrap(${o()} * 10. + (${o()} * 3. + ${o()})); }`,
};

function random(seed: number): Pick {
  let state = seed;
  return (from) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return from[((t ^ (t >>> 14)) >>> 0) % from.length]!;
  };
}

export function orderedKernels(count: number): string {
  const pick = random(count);
  const value = operands(pick, IN_A_KERNEL);
  const kernels = Array.from({ length: count }, (_, i) => {
    const body = [
      'const write = (j: u32): f32 => { p[j] += 1.; return p[j]; };',
      'const d = new Cell();',
      `p[i] = wrap(p[i] * 10. + (write(i) * 3. + more(mk(${value(2)}))));`,
      `p[i] += ${value(2)};`,
      `out[i] = three(p[i], ${value(1)}, write(i)) + d.v;`,
    ].join(' ');
    return `export function k${i}(p: array<f32>, out: array<f32>): void { for (let i: u32 = 0; i < p.length; i++) { ${body} } }\n`;
  });
  return `"use typeshade"\n${KERNEL_HELPERS}${kernels.join('')}`;
}

export function orderedPrograms(form: string, count: number): readonly string[] {
  return Array.from({ length: count }, (_, seed) => {
    const pick = random(seed * 7919 + form.length * 104729);
    const value = operands(pick, WITHOUT_HELD_CALLS.has(form) ? IN_A_FUNCTION : WITH_HELD_CALLS);
    const operand = (): string => value(pick([0, 0, 1, 1, 2]));
    const index = (): string => `u32(abs(${value(1)})) % 3`;
    const body = FORMS[form]!(operand, index, pick);
    return (
      `"use typeshade"\n${HELPERS}export function f(): f32 {\n${LOCALS}\n${body}\n${DIGEST}\n}\n` +
      '@compute([1]) export function main(): void { result[0] = f(); }\n'
    );
  });
}
