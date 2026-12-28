import { describe, expect, it } from 'bun:test';
import { bothHalves } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../service.js';

const HEAD = `"use typeshade";
interface S { a: f32 }
function gen<T>(x: T): T { return x }
function two<T, U>(a: T, b: U): U { return b }
function mk<T>(v: T, a: array<T, 2>): array<T, 2> { return a }
function free<T>(a: T) { return a }
function first<T>(a: array<T, 2>): T { return a[0] }
const arrow = <T,>(a: T) => a
namespace N { export function id<T>(x: T): T { return x } }
class Cell<T> { v: T
  constructor(v: T) { this.v = v }
  get2(): T { return this.v }
  set2(x: T, k: f32): T { return x } }
export function f(v: vec3, n: i32, u: u32, w: vec2i, s: S, at: array<f32, 2>): f32 {
  `;

const BROKEN = {
  'a member name that is not written': 'function broken(v: vec3): void { const q = v.; }\n',
  'an argument that is not written': 'function broken(v: vec3): void { const q = dot(v, ; }\n',
} as const;

const HIERARCHY = `class Base<T> { v: T
  constructor(v: T) { this.v = v }
  id(x: T): T { return x } }
class Mid<Q, T> extends Base<T> { q: Q
  constructor(q: Q, v: T) { super(v)
    this.q = q } }
class Leaf<A> extends Mid<A, vec3> {}
`;

const source = (body: string, extra = '') => `${HEAD}${body}\n  return 1. }\n${extra}`;

function shown(text: string, offset: number) {
  const service = createTypeshadeLanguageService();
  service.openDocument('/a.shade.ts', text);
  const hover = service.getHover('/a.shade.ts', service.positionAt('/a.shade.ts', offset));
  const open = text.indexOf('(', offset) + 1;
  const help = service.getSignatureHelp('/a.shade.ts', service.positionAt('/a.shade.ts', open));
  return {
    hover: hover?.contents.split('\n')[1],
    help: help?.signatures[help.activeSignature]?.label,
  };
}

const CALLS: readonly (readonly [string, string, string])[] = [
  ['const a = ¦gen(v)', 'function gen(x: vec3): vec3', 'gen(x: vec3): vec3'],
  ['const a = ¦gen(2.)', 'function gen(x: f32): f32', 'gen(x: f32): f32'],
  ['const a = ¦gen(-2)', 'function gen(x: f32): f32', 'gen(x: f32): f32'],
  ['const a = ¦gen(true)', 'function gen(x: bool): bool', 'gen(x: bool): bool'],
  ['const a = ¦gen(n)', 'function gen(x: i32): i32', 'gen(x: i32): i32'],
  ['const a = ¦gen(u)', 'function gen(x: u32): u32', 'gen(x: u32): u32'],
  ['const a = ¦gen(w)', 'function gen(x: vec2i): vec2i', 'gen(x: vec2i): vec2i'],
  ['const a = ¦gen(s)', 'function gen(x: S): S', 'gen(x: S): S'],
  [
    'const a = ¦gen(at)',
    'function gen(x: array<f32, 2>): array<f32, 2>',
    'gen(x: array<f32, 2>): array<f32, 2>',
  ],
  ['const a = ¦gen<i32>(1)', 'function gen(x: i32): i32', 'gen(x: i32): i32'],
  ['const a = ¦gen<number>(1)', 'function gen(x: f32): f32', 'gen(x: f32): f32'],
  ['const a = ¦two(1.5, n)', 'function two(a: f32, b: i32): i32', 'two(a: f32, b: i32): i32'],
  ['const a = ¦free(v)', 'function free(a: vec3): vec3', 'free(a: vec3): vec3'],
  ['const a = ¦free(2.)', 'function free(a: f32): f32', 'free(a: f32): f32'],
  ['const a = ¦first(at)', 'function first(a: array<f32, 2>): f32', 'first(a: array<f32, 2>): f32'],
  ['const a = ¦arrow(1.5)', 'const arrow: (a: f32) => f32', 'arrow(a: f32): f32'],
  ['const a = N.¦id(v)', 'function N.id(x: vec3): vec3', 'id(x: vec3): vec3'],
  ['const a = new Cell<vec3>(v).¦get2()', '(method) Cell<vec3>.get2(): vec3', 'get2(): vec3'],
  [
    'const a = new Cell<i32>(n).¦set2(n, 1.)',
    '(method) Cell<i32>.set2(x: i32, k: f32): i32',
    'set2(x: i32, k: f32): i32',
  ],
];

describe('a generic call keeps its types when another function has a syntax error', () => {
  it.each(CALLS)('%s', (marked, hover, help) => {
    const offset = HEAD.length + marked.indexOf('¦');
    const body = marked.replace('¦', '');
    expect(bothHalves(source(body)).compiler).toEqual([]);
    expect(shown(source(body), offset)).toEqual({ hover, help });
    for (const [what, extra] of Object.entries(BROKEN)) {
      const broken = source(body, extra);
      expect(bothHalves(broken).compiler[0], what).toStartWith('typeshade TS8030: ');
      expect(shown(broken, offset), what).toEqual({ hover, help });
    }
  });

  it.each(['const a = new Mid<i32, vec3>(n, v).¦id(v)', 'const a = new Leaf<i32>(n, v).¦id(v)'])(
    'follows the `extends` clauses to the class of the method: `%s`',
    (marked) => {
      const offset = HEAD.length + marked.indexOf('¦');
      const text = source(marked.replace('¦', ''), HIERARCHY);
      expect(bothHalves(text).compiler).not.toEqual([]);
      expect(shown(text, offset)).toEqual({
        hover: '(method) Base<vec3>.id(x: vec3): vec3',
        help: 'id(x: vec3): vec3',
      });
    },
  );

  it.each([
    ['const a = ¦gen(v', 'gen(x: vec3): vec3'],
    ['const a = ¦two(v, ', 'two(a: vec3, b: U): U'],
    ['const a = ¦gen<i32>(', 'gen(x: i32): i32'],
    ['const a = ¦gen(', 'gen<T>(x: T): T'],
  ])('writes the known types while `%s` is not complete', (marked, help) => {
    const offset = HEAD.length + marked.indexOf('¦');
    const text = source(marked.replace('¦', ''));
    expect(bothHalves(text).compiler[0]).toStartWith('typeshade TS8030: ');
    const read = shown(text, offset);
    expect(read.help).toBe(help);
    expect(read.hover?.endsWith(help.slice(help.indexOf('(')))).toBe(true);
  });

  it.each([
    [
      'in a generic function that nothing calls',
      'function h<U>(u: U, v: vec3): void { const a = ¦gen(v); }',
      'gen(x: vec3): vec3',
    ],
    [
      'with a parameter of a generic function',
      'function h<U>(u: U): void { const a = ¦gen(u); }',
      'gen(x: U): U',
    ],
    [
      'in a generic class that nothing builds',
      'class K<U> { m(v: vec3): void { const a = ¦gen(v); } }',
      'gen(x: vec3): vec3',
    ],
    [
      'beside a parameter of an unknown type',
      'function h(z: Nope, v: vec3): void { const a = ¦gen(v); }',
      'gen(x: vec3): vec3',
    ],
  ])('writes the types of a call %s', (_name, marked, help) => {
    const extra = `${marked.replace('¦', '')}\n`;
    const text = source('', extra);
    const offset = text.indexOf(extra) + marked.indexOf('¦');
    bothHalves(text);
    expect(shown(text, offset)).toEqual({ hover: `function ${help}`, help });
  });

  it.each([
    ['const c = new Cell(1.); const a = c.¦get2()', '(method) Cell<f32>.get2(): f32'],
    [
      'const c = new Cell(1.); const a = c.¦set2(2., 1.)',
      '(method) Cell<f32>.set2(x: f32, k: f32): f32',
    ],
    ['const a = new Cell(true).¦get2()', '(method) Cell<bool>.get2(): bool'],
  ])('writes no `number` for a class that compile() refuses: `%s`', (marked, hover) => {
    const offset = HEAD.length + marked.indexOf('¦');
    const text = source(marked.replace('¦', ''));
    expect(bothHalves(text).compiler[0]).toStartWith('typeshade TS8035: ');
    const read = shown(text, offset);
    expect(read.hover).toBe(hover);
    expect(read.help).toBe(hover.slice(hover.indexOf('.') + 1));
  });
});

const OPERANDS = `interface P { a: f32 }
export function g(n: i32, u: u32, k: f32, v: vec3, w: vec3, m3: mat3x3, d2: vec2f64): void {
  `;

const PICK = 'function pr<T>(a: T, b: T): T { return a }\n';

const DECLARED = { gen: 'gen<T>(x: T): T', pr: 'pr<T>(a: T, b: T): T' } as const;

const OPERAND_CALLS: readonly (readonly [
  call: string,
  clean: string | undefined,
  broken: string,
])[] = [
  ['gen(n + 1)', 'i32', 'i32'],
  ['gen(-n)', 'i32', 'i32'],
  ['gen(n * n)', 'i32', 'i32'],
  ['gen(u + 1)', 'u32', 'u32'],
  ['gen(k * 2.)', 'f32', 'f32'],
  ['gen(k)', 'f32', 'f32'],
  ['gen(v * 2.)', 'vec3', 'vec3'],
  ['gen(m3 * v)', 'vec3', 'vec3'],
  ['gen(d2 * 2.)', 'vec2f64', 'vec2f64'],
  ['gen(v < w)', 'vec3b', 'vec3b'],
  ['gen(n > 1)', 'bool', 'bool'],
  ['gen(m3)', 'mat3x3', 'mat3x3'],
  ['gen(mat4x4(1.))', undefined, 'mat4x4'],
  ['gen(n > 1 ? n : 2)', 'i32', 'T'],
  ['pr(1, n)', undefined, 'T'],
  ['gen([1., 2.])', undefined, 'T'],
];

describe('the broken file shows the clean line, or the declared `T` form, and nothing else', () => {
  it.each(OPERAND_CALLS)('%s', (call, clean, broken) => {
    const head = `${HEAD.slice(0, HEAD.indexOf('export function f('))}${PICK}${OPERANDS}`;
    const text = (extra: string) => `${head}const a = ${call}\n}\n${extra}`;
    const name = call.startsWith('pr') ? 'pr' : 'gen';
    const offset = head.length + 'const a = '.length;
    const line = (type: string) =>
      type === 'T' ? DECLARED[name] : DECLARED[name].replace('<T>', '').replaceAll('T', type);
    if (clean === undefined) {
      expect(bothHalves(text('')).compiler).not.toEqual([]);
    } else {
      expect(bothHalves(text('')).compiler).toEqual([]);
      expect(shown(text(''), offset).help).toBe(line(clean));
    }
    for (const [what, extra] of Object.entries(BROKEN)) {
      expect(shown(text(extra), offset), what).toEqual({
        hover: `function ${line(broken)}`,
        help: line(broken),
      });
    }
  });

  it('writes no type for a string, which compile() refuses', () => {
    const head = `${HEAD}const a = `;
    const text = `${head}gen("x")\n  return 1. }\n${BROKEN['an argument that is not written']}`;
    expect(shown(text, head.length).help).toBe(DECLARED.gen);
  });
});
