import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { ambientService } from './ambient-fixtures.js';

const TYPES = `interface HasX { x: f32; }
interface HasOpt { a: f32; w?: f32; }
interface Shape extends HasX { area(): f32; }
interface Len { readonly length: number; }
class P { constructor(public x: f32) {} }
class Q extends P { constructor(x: f32, public y: f32) { super(x); } }
class S { constructor(public x: f32) {} area(): f32 { return this.x; } }
class O { constructor(public a: f32, public b?: f32) {} }
class A { constructor(public a: f32) {} }
class G { constructor(public a: f32) {} get x(): f32 { return this.a; } }
class R { constructor(public z: f32) {} }
class Box<T> { constructor(public v: T) {} }
enum E { M, N }
type V = vec2;
type B = V;
type Un = B | f32;
type Rec = { x: f32; y: f32 };
type Ch = "x" | "y";
interface Metres { readonly unit: "m"; }
type Length = f32 & Metres;
type Point = vec2 & Metres;
`;

const BOUNDS = [
  ...['f32', 'i32', 'bool', 'number', 'boolean', 'vec2', 'vec3', 'vec2i', 'vec2b', 'mat2x2'],
  ...['array<f32, 2>', 'array<f32, 3>', 'array<vec2, 2>', 'array<V, 2>', 'array<B, 2>'],
  ...['array<P, 2>', 'V', 'B', 'Un', 'Rec', 'P', 'Q', 'S', 'O', 'A', 'G', 'R', 'Box<f32>'],
  ...['Box<V>', 'E', 'HasX', 'HasOpt', 'Shape', 'Len', '{ x: f32 }', '{ x?: f32 }'],
  ...['{ length: number }', '{ area(): f32 }', '{ a: f32; b?: f32 }', '{ x: vec2 }'],
  ...['{ xy: vec2 }', '{ toFixed(n: number): string }', '{ indexOf(v: f32): i32 }', '{}'],
  ...['object', 'f32[]', 'readonly f32[]', '[f32, f32]', 'keyof P', '1 | 2', '(v: f32) => f32'],
  ...['vec2 & HasX', 'unknown', 'f32 | undefined', 'Un | bool', 'S | V', 'P | array<B, 2>'],
  ...[
    'Record<Ch, f32>',
    'Record<"x", f32>',
    'Record<Ch, f32> | f32',
    'Metres',
    '{ readonly unit: "m" }',
  ],
  ...['Length', 'Ch', 'array<array<f32, 2>, 2>', 'array<Record<Ch, f32>, 2>'],
];

const VALUES = [
  ...['uv.x', '2', 'i32(uv.x)', 'u32(uv.x)', 'uv.x > 1.', 'uv', 'vec3(uv, 1.)', 'vec2i(1, 2)'],
  ...['vec2b(true, false)', 'mat2x2(1., 0., 0., 1.)', 'array<f32, 2>(1., 2.)'],
  ...['array<f32, 3>(1., 2., 3.)', 'array<vec2, 2>(uv, uv)', 'new P(1.)', 'new Q(1., 2.)'],
  ...['array<P, 2>(new P(1.), new P(2.))', 'new S(1.)', 'new O(1.)', 'new A(1.)', 'new G(1.)'],
  ...['new R(1.)', 'new Box<f32>(1.)', 'E.M', '1. as Length', 'uv as Point', 'rec', 'arrQ', 's'],
];

type Shadow = {
  readonly by: 'nothing' | 'the caller' | 'the function' | 'the function around';
  readonly name: string;
};

const SHADOWS: readonly Shadow[] = [
  { by: 'nothing', name: '' },
  ...['V', 'B', 'R', 'HasX'].flatMap((name): Shadow[] => [
    { by: 'the caller', name },
    { by: 'the function', name },
    { by: 'the function around', name },
  ]),
];

const REFUSES: ReadonlySet<unknown> = new Set([2345, 2559, 2739, 2740, 2741]);

const REFUSED_WHERE_V_IS_A_TYPE_PARAMETER = 'Box<V>';

const MARK = '//calls';

function source(bounds: readonly string[], { by, name }: Shadow): string {
  const own = by === 'the function';
  const functions = bounds.map(
    (bound, i) =>
      `function id${i}<${own ? `${name}, ` : ''}TT extends ${bound}>(${own ? `s: ${name}, ` : ''}v: TT): f32 { return 1.; }`,
  );
  const around = by === 'the function around';
  const body = [
    ...(around ? functions : []),
    'let q = 0.;',
    'const rec: Record<Ch, f32> = { x: 1., y: 2. };',
    'const arrQ: array<Q, 2> = [new Q(1., 2.), new Q(3., 4.)];',
    ...(by === 'nothing' || own ? ['const s = uv.x;'] : []),
    ...VALUES.map((value, j) => `const a${j} = ${value};`),
    MARK,
    ...bounds.flatMap((_, i) =>
      VALUES.map((_value, j) => `q = q + id${i}(${own ? 'true, ' : ''}a${j});`),
    ),
  ];
  const entry = '@fragment export function fs(uv: location<0, vec2>): vec4 {';
  return [
    '"use typeshade";',
    TYPES,
    ...(around ? [] : functions),
    ...(by === 'the caller' || around
      ? [
          `function mid<${name}>(s: ${name}, uv: vec2): f32 {`,
          ...body,
          'return q;\n}',
          entry,
          'return vec4(mid(true, uv));\n}',
        ]
      : [entry, ...body, 'return vec4(q);\n}']),
  ].join('\n');
}

function refused(bounds: readonly string[], shadow: Shadow) {
  const text = source(bounds, shadow);
  const first = text.split('\n').indexOf(MARK) + 1;
  const pair = (line: number): string => {
    const at = line - first;
    const bound = bounds[Math.floor(at / VALUES.length)];
    return `extends ${bound}, given ${VALUES[at % VALUES.length]}`;
  };
  const service = ambientService();
  service.openDocument('a.shade.ts', text);
  const typescript = service
    .getDiagnostics('a.shade.ts')
    .filter((d) => d.source === 'typescript')
    .map((d) => `${REFUSES.has(d.code) ? 'refused' : d.message} ${pair(d.range.start.line)}`);
  const compiler = compile(text, { fileName: 'a.shade.ts' })
    .diagnostics.filter((d) => d.category === 'error')
    .map(
      (d) =>
        `${d.message.endsWith(', which does not fit.') ? 'refused' : d.message} ${pair(d.line - 1)}`,
    );
  return { typescript, compiler };
}

describe("compile() refuses a type argument only where TypeScript's checker does (Rule 12.7)", () => {
  for (const shadow of SHADOWS) {
    it(`over each constraint and value, with the type parameter ${shadow.name || '(none)'} of ${shadow.by}`, () => {
      const named = new RegExp(`\\b(?:${shadow.name}|Un|B)\\b`);
      const bounds =
        shadow.by === 'nothing'
          ? BOUNDS
          : BOUNDS.filter(
              (b, i) => b !== REFUSED_WHERE_V_IS_A_TYPE_PARAMETER && (i % 3 === 0 || named.test(b)),
            );
      const { typescript, compiler } = refused(bounds, shadow);
      const checker = new Set(typescript);
      expect(compiler.filter((pair) => !checker.has(pair))).toEqual([]);
      expect(typescript.filter((pair) => !pair.startsWith('refused '))).toEqual([]);
      expect(compiler.length).toBeGreaterThan(typescript.length / 6);
      expect(typescript.length).toBeLessThan(bounds.length * VALUES.length);
    });
  }
});
