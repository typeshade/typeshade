const CLASSES = `class In { v: f32 = 0.; }
class Cell { v: f32 = 0.; inner: In = new In(); }
class Host {
  q: array<Cell, 2> = [new Cell(), new Cell()];
  me(): Host { return this; }
  get next(): f32 { this.q[0].v += 1.; return this.q[0].v; }
  get fresh(): f32 { this.q[0] = new Cell(); return 1.; }
  put(): void { this.q[0] = new Cell(); }
  all(): void { this.q = mk(9.); }
  bump(): void { this.q[0].v += 1.; this.q[0].inner.v += 1.; }
}
function mk(x: f32): array<Cell, 2> {
  const r: array<Cell, 2> = [new Cell(), new Cell()];
  r[0].v = x;
  r[0].inner.v = x + 1.;
  return r;
}
function same(p: array<Cell, 2>): array<Cell, 2> { return p; }
function cell(c: Cell): Cell { return c; }
function host(h: Host): Host { return h; }
function add(c: Cell): void { c.v += 1.; c.inner.v += 1.; }
function swap(c: Cell): void { c.inner = new In(); c.inner.v = 7.; }
function put(p: array<Cell, 2>): void { p[0] = new Cell(); }
function addAll(p: array<Cell, 2>): void { p.forEach(add); }
function swapAll(p: array<Cell, 2>): void { p.forEach(swap); }
function through(p: array<Cell, 2>): void { put(same(p)); }
`;

const NAMES = ['q[0]', 'q[0].inner', 'h.q[0]'] as const;

const ARRAYS = ['q', 'same(q)', 'same(same(q))', 'h.q', 'h.me().q'] as const;

const CALLS = [
  ...ARRAYS.flatMap((a) => [
    `put(${a})`,
    `through(${a})`,
    `addAll(${a})`,
    `swapAll(${a})`,
    `${a}.forEach(swap)`,
    `${a}.forEach(add)`,
    `${a}[0] = new Cell()`,
    `swap(cell(${a}[0]))`,
    `add(cell(${a}[0]))`,
  ]),
  ...['h', 'h.me()', 'host(h)'].flatMap((h) => [
    `${h}.put()`,
    `${h}.all()`,
    `${h}.bump()`,
    `x = ${h}.next`,
    `x = ${h}.fresh`,
  ]),
];

const ON_THE_LOOP_NAME = [
  'swap(c)',
  'add(c)',
  'swap(cell(c))',
  'swap(q[1])',
  'q[1].inner = new In()',
];

export interface NamedProgram {
  readonly name: string;
  readonly source: string;
}

const program = (body: string): string =>
  `"use typeshade"\n${CLASSES}export function f(): f32 {\n` +
  `let x: f32 = 0.;\nconst q = mk(3.);\nconst h = new Host();\nh.q[0].v = 5.;\nh.q[0].inner.v = 6.;\n${body}\n}\n` +
  '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {\n' +
  '  return vec4(f(), 0., 0., 1.);\n}\n';

export const programsThatKeepAName: readonly NamedProgram[] = [
  ...NAMES.flatMap((place) =>
    CALLS.map((call) => ({
      name: `"${place}" over ${call}`,
      source: program(
        `const c = ${place};\n${call};\nreturn c.v * 100. + q[0].v * 10. + h.q[0].v;`,
      ),
    })),
  ),
  ...[...CALLS, ...ON_THE_LOOP_NAME].map((call) => ({
    name: `an element of "q" over ${call}`,
    source: program(
      `let r: f32 = 0.;\nfor (const c of q) { ${call}; r = r * 10. + c.v + c.inner.v; }\nreturn r;`,
    ),
  })),
];
