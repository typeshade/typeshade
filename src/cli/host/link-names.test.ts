import { describe, expect, it } from 'bun:test';
import { standIn } from '../explain/driver-fixtures.js';
import { shader } from '../../testing/results-cli.js';

const linked = (host: string, source: string): string => {
  const run = standIn(['explain', '--host', 'h.shade.ts', '--driver', 'fxc', 'a.shade.ts'], {
    '/p/a.shade.ts': shader(source),
    '/p/h.shade.ts': shader(host),
  });
  const page = run.pages[0];
  if (page === undefined) throw new Error(run.out + run.err);
  const [, fragment] = JSON.parse(/const SOURCES = (\[.*?\]);/.exec(page)![1]!) as string[];
  return Buffer.from(fragment!, 'base64').toString();
};

const FRAGMENT = (declared: string, result: string) =>
  `${declared}
@fragment export function fs(p: builtin<"position">): location<0, vec4> { return vec4(${result}); }
`;

const TOP =
  /^(?!precision |layout|in |out )(?:const \S+|uniform (?:highp )?\S+|struct|[A-Za-z]\S*) ([A-Za-z_]\w*)/gm;
const INNER =
  /(?:^[ \t]+|[(,] ?)(?:float|int|uint|bool|[iub]?vec[234]|mat\w+|host\w+) ([A-Za-z_]\w*)/gm;

function faults(text: string): readonly string[] {
  const top = [...text.matchAll(TOP)].map((m) => m[1]!).filter((n) => n !== 'main');
  const code = text.replace(/^struct [^]*?^};/gm, '');
  const inner = new Set([...code.matchAll(INNER)].map((m) => m[1]!));
  const twice = top.filter((name, i) => top.indexOf(name) !== i);
  const hidden = top.filter((name) => inner.has(name));
  const reserved = [...top, ...inner].filter((name) => name.includes('__'));
  return [...twice, ...hidden, ...reserved];
}

const NAMES = ['gain', 'hA', 'hB', 'k', 'foo', 'host_foo', 'host_k', 'host0_P', 'x_', 'smooth'];

const PLACES: Readonly<Record<string, (n: string) => string>> = {
  param: (n) => `export function hA(${n}: f32): f32 { return ${n} * g + k(${n}); }`,
  local: (n) =>
    `export function hA(x: f32): f32 { const ${n} = x + 1.; return ${n} * g + k(${n}); }`,
  counter: (n) =>
    `export function hA(x: f32): f32 { let s = x; for (let ${n} = 0; ${n} < 3; ${n}++) { s += g; } return k(s); }`,
  field: (n) =>
    `interface P { ${n}: f32 }\nexport function hA(x: f32): f32 { const v: P = { ${n}: x }; return v.${n} * g + k(v.${n}); }`,
};

describe('the names of the two linked texts (change 0231, rule 11)', () => {
  const cases = Object.keys(PLACES).flatMap((place) => NAMES.map((name) => [place, name] as const));

  it.each(cases)('a %s named %s takes no name of the text', (place, name) => {
    if (place !== 'field' && (name === 'k' || name === 'hB')) return;
    const host = `const g: f32 = 3.;
export { g as gain };
function k(x: f32): f32 { let a = x; for (let i = 0; i < 4; i++) { a = sin(a); } return a; }
export { k as hB };
${PLACES[place]!(name)}
`;
    const source = FRAGMENT(
      `declare function hA(x: f32): f32;
declare function hB(x: f32): f32;
declare const gain: extern<f32>;`,
      'hA(p.x) + hB(p.y), gain, 1., 1.',
    );
    expect(faults(linked(host, source))).toEqual([]);
  });

  it.each(['gain', 'hB'])('a parameter named %s is not the uniform or the function', (name) => {
    const host = `const g: f32 = 3.;
export { g as gain };
function k(x: f32): f32 { return x * 2.; }
export { k as hB };
export function hA(${name}: f32): f32 { return ${name} * g + k(${name}); }
`;
    const source = FRAGMENT(
      `declare function hA(x: f32): f32;
declare function hB(x: f32): f32;
declare const gain: extern<f32>;`,
      'hA(p.x) + hB(p.y), gain, 1., 1.',
    );
    expect(faults(linked(host, source))).toEqual([]);
  });

  it('defines each name that an export list gives one function or value', () => {
    const text = linked(
      `function k(x: f32): f32 { return x * 2.; }
const g: f32 = 3.;
export { k as hA, k as hB, g as one, g as two };
`,
      FRAGMENT(
        `declare function hA(x: f32): f32;
declare function hB(x: f32): f32;
declare const one: extern<f32>;
declare const two: extern<f32>;`,
        'hA(p.x), hB(p.y), one, two',
      ),
    );
    expect(text).toContain('float hA(float ');
    expect(text).toContain('float hB(float ');
    expect(text).toContain('uniform float one;');
    expect(text).toContain('uniform float two;');
    expect(faults(text)).toEqual([]);
  });

  it('declares the guard of f64 once when both texts take it', () => {
    const body = 'let a = f64(x); for (let i = 0; i < 9; i++) { a = a * a + 0.1; } return f32(a);';
    const text = linked(
      `export function hA(x: f32): f32 { ${body} }\n`,
      FRAGMENT(
        `declare function hA(x: f32): f32;
function own(x: f32): f32 { ${body} }`,
        'hA(p.x), own(p.y), 0., 1.',
      ),
    );
    expect(text.split('uniform highp sampler2D _fp64;')).toHaveLength(2);
    expect(text.indexOf('sampler2D _fp64')).toBeLessThan(text.indexOf('float hA('));
    expect(faults(text)).toEqual([]);
  });

  it('does not let a recursive helper that no stage reaches stop the link', () => {
    const text = linked(
      `interface T { a: f32; n: i32 }
function r(t: T): f32 { return t.n <= 0 ? t.a : r({ a: t.a * 2., n: t.n - 1 }) + r({ a: t.a, n: t.n - 2 }); }
export function hR(x: f32): f32 { return r({ a: x, n: 3 }); }
export function hA(x: f32): f32 { return x * 2.; }
`,
      FRAGMENT(
        `declare function hA(x: f32): f32;
declare function hR(x: f32): f32;`,
        'hA(p.x)',
      ),
    );
    expect(text).toContain('float hA(float ');
    expect(text).not.toContain('struct');
    expect(faults(text)).toEqual([]);
  });
});
