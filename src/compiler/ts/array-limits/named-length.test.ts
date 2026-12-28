// Verifies: Rule 6.5
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse, bothTake } from '../../../testing/both-halves.js';

const CONSTANTS = `const A = 4;
const B = 3;
const SIZE = A * B + 1;
const TYPED: u32 = 12;
const FIFTH = TYPED / 5;
const HIGH: u32 = 0x80000000;
const SHIFTED = HIGH >> 29;
namespace LIMITS { export const a = 9; export namespace Inner { export const c = 2; } }
enum Lanes { one = 1, two, four = A, five, six = two * 3, seven = Lanes.six + 1 }
const TWICE = Lanes.two * 2;
const BIT: u32 = 2;
const LEFT_TYPED = (1 << BIT) - 5 + 5;
type Four = 4;
type Queried = typeof A;
`;
const inFile = (rest: string): string => `"use typeshade";\n${CONSTANTS}${rest}\n`;
const reader = (length: string): string =>
  inFile(`function first(xs: array<f32, ${length}>): f32 { return xs[0]; }
export function f(): f32 { return first(new Array(SIZE).fill(1.)); }`);

const PLACES: Readonly<Record<string, (length: string) => string>> = {
  'a parameter that is written': (n) =>
    `function clear(xs: array<f32, ${n}>): void { for (let i = 0; i < xs.length; i++) xs[i] = 0.; }
export function f(): f32 { const xs = new Array(SIZE).fill(1.); clear(xs); return xs[2]; }`,
  'a result': (n) => `function make(): array<f32, ${n}> { return new Array(SIZE).fill(2.); }
export function f(): f32 { return make()[3]; }`,
  'a local': (n) =>
    `export function f(): f32 { const xs: array<f32, ${n}> = new Array(SIZE).fill(2.); return xs[1]; }`,
  'a field': (n) => `class S { p: array<f32, ${n}> = new Array(SIZE).fill(2.); }
export function f(): f32 { const s = new S(); return s.p[1]; }`,
  'an alias': (n) => `type Row = array<f32, ${n}>;
function first(xs: Row): f32 { return xs[0]; }
export function f(): f32 { return first(new Array(SIZE).fill(1.)); }`,
  'a uniform': (n) => `declare const u: uniform<array<vec4f, ${n}>>;
export function f(): f32 { return u[2].x; }`,
  'a storage array': (n) => `declare const b: storage<array<f32, ${n}>>;
export function f(): f32 { return b[2]; }`,
  'a workgroup array': (n) => `let w: workgroup<array<f32, ${n}>>;
@compute([1]) export function f(): void { w[0] = 1.; }`,
};

describe('a constant is the length of a written array type', () => {
  it.each(Object.entries(PLACES))('emits in %s what the number emits', (_place, body) => {
    const named = bothTake(inFile(body('SIZE'))).result;
    const written = bothTake(inFile(body('13'))).result;
    expect(named.wgsl).toBe(written.wgsl!);
    expect(named.glsl).toEqual(written.glsl);
  });

  it.each([
    ['A', 4],
    ['TYPED', 12],
    ['FIFTH', 2],
    ['LIMITS.a', 9],
    ['LIMITS.Inner.c', 2],
    ['Lanes.two', 2],
    ['Lanes.five', 5],
    ['Lanes.seven', 7],
    ['TWICE', 4],
    ['LEFT_TYPED', 4],
    ['Four', 4],
    ['Queried', 4],
    ['typeof A', 4],
    ['(A)', 4],
    ['SHIFTED', 4],
  ])('reads %s', (length, size) => {
    const halves = bothTake(reader(length).replace('new Array(SIZE)', `new Array(${size})`));
    expect(halves.hover('xs: array')).toMatch(/array<f32, (\d+|Lanes\.\w+)>/);
    expect(halves.result.wgsl).toContain(`array<f32, ${size}>`);
  });

  it('refuses a global of the host in both halves, and not a constant that hides it', () => {
    const host = 'declare const HOST: extern<u32>;\n';
    const user = (body: string) => `"use typeshade";\n${host}${body}\n`;
    const halves = bothHalves(
      user('export function f(xs: array<f32, HOST>): f32 { return xs[0]; }'),
    );
    expect(halves.compiler).toHaveLength(1);
    expect(halves.compiler[0]).toContain(
      'An array size cannot use "HOST", a global the host supplies',
    );
    expect(halves.editor).toEqual(halves.compiler);
    const hidden =
      'export function f(): f32 { const HOST = 2; const xs: array<f32, HOST> = [1., 2.]; return xs[1]; }';
    expect(bothTake(user(hidden)).result.eval!('f')).toBe(2);
  });

  it('reads the constant in the constructor of an array', () => {
    const body = 'export function f(): f32 { const xs = array<f32, B>(1., 2., 3.); return xs[2]; }';
    expect(bothTake(inFile(body)).result.eval!('f')).toBe(3);
  });

  it('reads the member of an enum in the length of a class field with no written type', () => {
    const body =
      'class S { p = new Array(Lanes.two).fill(3.); }\nexport function f(): f32 { const s = new S(); return s.p[1] + f32(s.p.length); }';
    expect(bothTake(inFile(body)).result.eval!('f')).toBe(5);
  });

  it('reads a constant of the body, and the nearest one', () => {
    const halves = bothTake(
      inFile(
        `export function f(): f32 { const A = 2; const xs: array<f32, A> = [1., 2.]; return xs[1]; }`,
      ),
    );
    expect(halves.hover('xs: array')).toContain('array<f32, 2>');
  });

  it('computes the value of the example on the CPU', () => {
    const { result } = bothTake(inFile(PLACES['a parameter that is written']!('SIZE')));
    expect(result.eval!('f')).toBe(0);
  });

  it('keeps an override that shares its name with a type', () => {
    const { result } = bothTake(`"use typeshade";
type O = 8;
const O: override<u32> = 4;
let w: workgroup<array<f32, O>>;
@compute([1]) export function f(): void { w[0] = 1.; }
`);
    expect(result.wgsl).toContain('array<f32, O>');
  });
});

const TS8002 = 'TS8002';
const WHY = (name: string, reason: string): string =>
  `"${name}" is not the length of an array: ${reason}.`;
const NO_VALUE = 'it names no value here. A length is a number or a const';
const NO_CONSTANT = 'it names no constant. A length is a number or a const';
const MANY = (what: string): string =>
  `it is a ${what}, so it can have more than one value. A length is a number or a const`;
const UNREAD = (text: string): string =>
  `"${text}" is not supported yet in the length of a written array type`;

const taker = (length: string): string =>
  inFile(`function first(xs: array<f32, ${length}>): f32 { return xs[0]; }
export function f(): f32 { return 1.; }`);

describe('a refused length says which step has no proof', () => {
  it.each([
    ['let n = 4;', 'n', MANY('variable')],
    ['const N = 5 / 2;', 'N', '5 / 2 is 2.5, and each step of a length is a whole number'],
    [
      'const H = 5 / 2; const N = H * 2;',
      'N',
      '5 / 2 is 2.5, and each step of a length is a whole number',
    ],
    ['const N = 5 / 0;', 'N', '5 / 0 has no value'],
    ['const N = 2.5;', 'N', '2.5 is not a whole number that a shader holds'],
    ['const N = A - 4;', 'N', 'it is 0, and an array with no elements is not supported yet'],
    ['const N = A - 7;', 'N', 'it is -3, and a length is 1 or more'],
    ['const N = TYPED - 13;', 'N', '12 - 13 is -1, which u32 does not hold'],
    [
      'const N = 300000 * 300000;',
      'N',
      '300000 * 300000 is 90000000000, which no integer type holds',
    ],
    ['const N = 5 << 30;', 'N', '5 << 30 is 5368709120, which i32 does not hold'],
    [
      'namespace Q { export const S: override<u32> = 8; }',
      'Q.S',
      'an override of a namespace is not supported yet as the size of an array',
    ],
    ['const N = true;', 'N', 'true is a bool'],
    ['const N = Math.max(A, B);', 'N', UNREAD('Math.max(A, B)')],
    ['const N = -A;', 'N', UNREAD('-A')],
    ['enum E { n = 0 }', 'E.n', 'it is 0, and an array with no elements is not supported yet'],
    [
      'enum E { a = 1, n = Math.max(a, 2) }',
      'E.n',
      'the value of this enum member is not supported yet in a written array type',
    ],
    [
      'type N = 8; const N = 4;',
      'N',
      'it is a type and a constant, so it has two meanings. Rename one of them',
    ],
    ['type N = 3 | 4;', 'N', 'it is a type that is no single number'],
    ['', 'Missing', NO_VALUE],
    ['function h(): f32 { return 1.; }', 'h', NO_CONSTANT],
  ])('%s', (declared, length, reason) => {
    const { compiler } = bothRefuse(`${taker(length)}${declared}\n`, TS8002, WHY(length, reason));
    expect(compiler).toHaveLength(1);
  });

  it.each(['SIZE', 'TYPED'])('typeof %s, which holds every number to TypeScript', (name) => {
    const reason = `TypeScript gives it a type that holds every number. Write array<T, ${name}>`;
    bothRefuse(reader(`typeof ${name}`), TS8002, WHY(`typeof ${name}`, reason));
  });

  it('a parameter that hides a constant', () => {
    const source = inFile(`function g(A: i32, xs: array<f32, A>): f32 { return xs[0]; }
export function f(): f32 { return 1.; }`);
    bothRefuse(source, TS8002, WHY('A', MANY('parameter')));
  });

  it('a constant of the body in the signature', () => {
    const source = inFile(`function g(): array<f32, K> { const K = 2; return [1., 2.]; }
export function f(): f32 { return 1.; }`);
    bothRefuse(source, TS8002, WHY('K', NO_VALUE));
  });

  it('a type parameter of a function that hides a constant', () => {
    const source = inFile(`function g<A extends number>(xs: array<f32, A>): f32 { return xs[0]; }
export function f(): f32 { return g(new Array(4).fill(1.)); }`);
    bothRefuse(
      source,
      TS8002,
      '"g" uses "A" as an array length, but generic parameters name types, not lengths (Rule 8.9). ' +
        'Write a helper for each fixed length, or export a kernel taking an unsized array and a ' +
        'separate size argument.',
    );
  });

  it('an override outside a workgroup array', () => {
    const source = inFile(`const O: override<u32> = 4;
function g(xs: array<f32, O>): f32 { return xs[0]; }
export function f(): f32 { return 1.; }`);
    bothRefuse(
      source,
      TS8002,
      '"O" is not the length of this array: it is an override, which the host can change. An ' +
        'override sizes only the outer list of a workgroup array.',
    );
  });

  it('a list of another length', () => {
    bothRefuse(reader('A'), 'TS8003', 'Argument 1 of "first" type mismatch.');
  });
});
