import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { costIn, explained } from '../../testing/explained.js';

const HEAD = `"use typeshade";
declare const k: uniform<f32>;
`;
const ENTRY = `@fragment
export function fs(p: builtin<"position">): vec4 `;

type Row = readonly [characters: number, emittedFunctions: number, callSitesInlined: number];

interface Counted {
  readonly all: number;
  readonly noSourceLine: number;
  readonly rows: Readonly<Record<string, Row>>;
}

function counted(source: string, target: 'wgsl' | 'glsl', entry = 0): Counted {
  const { characters, noSourceLine, functions } = costIn(explained(source), target, entry);
  const nameOf = (line: number, name: string): string =>
    source.split('\n')[line]!.includes(` ${name}`) ? name : `line ${String(line + 1)}`;
  return {
    all: characters,
    noSourceLine,
    rows: Object.fromEntries(
      functions.map((f) => [
        nameOf((f.decl.nameSpan ?? f.decl.span)!.line, f.decl.name),
        [f.characters, f.emittedFunctions, f.callSitesInlined],
      ]),
    ),
  };
}

const wgslOf = (source: string): string => compile(source).wgsl!;
const lengthOf = (...pieces: readonly string[]): number =>
  pieces.reduce((n, piece) => n + piece.length, 0);

function expectPieces(text: string, ...pieces: readonly string[]): void {
  for (const piece of pieces) expect(text).toContain(piece);
}

const WGSL_FS = `@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
`;

describe('the characters of each function', () => {
  it('gives the text of an inlined function to that function, without the argument of the caller', () => {
    const source = `${HEAD}function half(x: f32): f32 { return x * 0.5; }
${ENTRY}{ return vec4(half(p.x), half(p.y), 0., 1.); }
`;
    expect(wgslOf(source)).toEndWith(
      `${WGSL_FS}  return vec4<f32>((p.x * 0.5), (p.y * 0.5), 0.0, 1.0);\n}\n`,
    );
    const half = 2 * lengthOf('(', ' * 0.5)');
    const fs = lengthOf(WGSL_FS, '  return vec4<f32>(', 'p.x', ', ', 'p.y', ', 0.0, 1.0);\n}');
    expect(counted(source, 'wgsl')).toEqual({
      all: fs + half,
      noSourceLine: 0,
      rows: { fs: [fs, 1, 0], half: [half, 0, 2] },
    });
    const glsl = `void main() {\n  vec4 p = gl_FragCoord;\n  _ret = vec4((p.x * 0.5), (p.y * 0.5), 0.0, 1.0);\n}`;
    expect(counted(source, 'glsl')).toEqual({
      all: glsl.length,
      noSourceLine: 0,
      rows: { fs: [glsl.length - half, 1, 0], half: [half, 0, 2] },
    });
  });

  it('counts a function that returns an array, on both targets', () => {
    const source = `${HEAD}function three(x: f32): array<f32, 3> {
  let r: array<f32, 3> = [x, x, x];
  for (let i = 0; i < 20; i++) { r[i % 3] += sin(k * f32(i)); }
  return r;
}
${ENTRY}{ const a = three(p.x); const b = three(p.y); return vec4(a[0], b[1], a[2], 1.); }
`;
    const { wgsl, glsl } = compile(source);
    const from = (text: string, start: string): string => {
      const at = text.indexOf(start);
      expect(at).toBeGreaterThan(0);
      return text.slice(at, text.indexOf('\n}', at) + 2);
    };
    const inWgsl = [from(wgsl!, 'fn three_into('), from(wgsl!, '@fragment\nfn fs(')] as const;
    const inGlsl = [
      from(glsl!.fragment, 'float[3] three('),
      from(glsl!.fragment, 'void main('),
    ] as const;
    const madeByTheCompiler = lengthOf('  var a: array<f32, 3>;\n', '  var b: array<f32, 3>;\n');
    for (const [target, [three, fs], noSourceLine] of [
      ['wgsl', inWgsl, madeByTheCompiler],
      ['glsl', inGlsl, 0],
    ] as const)
      expect(counted(source, target)).toEqual({
        all: three.length + fs.length,
        noSourceLine,
        rows: { three: [three.length, 1, 0], fs: [fs.length - noSourceLine, 1, 0] },
      });
  });

  it('gives a value that two functions share to one of them', () => {
    const source = `${HEAD}function first(x: f32): f32 { return sin(x * k) + 1.; }
function second(x: f32): f32 { return sin(x * k) + 2.; }
${ENTRY}{ return vec4(first(p.x), second(p.x), 0., 1.); }
`;
    expectPieces(
      wgslOf(source),
      '  let _cse0 = sin((p.x * k));\n',
      'vec4<f32>((_cse0 + 1.0), (_cse0 + 2.0), 0.0, 1.0)',
    );
    const { rows, noSourceLine } = counted(source, 'wgsl');
    expect(noSourceLine).toBe(0);
    expect(rows['first']).toEqual([
      lengthOf('  let _cse0 = sin((', ' * k));\n', '(_cse0 + 1.0)'),
      0,
      1,
    ]);
    expect(rows['second']).toEqual([lengthOf('(_cse0 + 2.0)'), 0, 1]);
  });

  it('gives 0 to a function whose value the compiler computed', () => {
    const source = `${HEAD}function area(r: f32): f32 { return r * r * 3.; }
${ENTRY}{ return vec4(p.x * area(2.)); }
`;
    const text = `${WGSL_FS}  return vec4<f32>((p.x * 12.0));\n}`;
    expect(counted(source, 'wgsl')).toEqual({
      all: text.length,
      noSourceLine: 0,
      rows: { fs: [text.length, 1, 0], area: [0, 0, 1] },
    });
  });

  it('adds the copies that the compiler specialized', () => {
    const source = `${HEAD}function curve(x: f32, bend: bool): f32 {
  let s = x;
  for (let i = 0; i < 20; i++) { if (bend) { s = sin(s * k); } else { s = s * k + 1.; } }
  return s;
}
${ENTRY}{ return vec4(curve(p.x, true), curve(p.y, false), curve(p.z, true), 1.); }
`;
    const copy = (name: string, line: string): string =>
      `fn ${name}(x: f32) -> f32 {\n  var s: f32 = x;\n` +
      `  for (var i: i32 = 0; (i < 20); i = (i + 1)) {\n    s = ${line};\n  }\n  return s;\n}`;
    const copies = [copy('_spec0_curve', 'sin((s * k))'), copy('_spec1_curve', '((s * k) + 1.0)')];
    expectPieces(wgslOf(source), ...copies);
    expect(counted(source, 'wgsl').rows['curve']).toEqual([lengthOf(...copies), 2, 0]);
  });

  it('counts a call for each version of its caller, and once for a loop that is written out', () => {
    const versions = `${HEAD}class A { v: f32; }
class B { v: f32; w: f32; }
function small(x: f32): f32 { return x * k; }
function caller<Q extends { v: f32 }>(q: Q): f32 { let s = q.v; for (let i = 0; i < 20; i++) { s = small(s) + sin(s); } return s; }
${ENTRY}{ const a: A = { v: p.x }; const b: B = { v: p.y, w: 1. }; return vec4(caller(a), caller(b), 0., 1.); }
`;
    expect(counted(versions, 'wgsl').rows['small']).toEqual([2 * lengthOf('(', ' * k)'), 0, 2]);
    const writtenOut = `${HEAD}function grow(x: f32): f32 { return x * k + 1.; }
${ENTRY}{ let s = p.x; for (let i = 0; i < 3; i++) { s = grow(s); } return vec4(s); }
`;
    expectPieces(wgslOf(writtenOut), '((s * k) + 1.0)', '((s_1 * k) + 1.0)', '((s_2 * k) + 1.0)');
    expect(counted(writtenOut, 'wgsl').rows['grow']).toEqual([
      3 * lengthOf('((', ' * k) + 1.0)'),
      0,
      1,
    ]);
  });

  it('counts the calls that one entry reaches, and not those of another', () => {
    const source = `${HEAD}function small(x: f32): f32 { return x * k; }
${ENTRY}{ return vec4(small(p.x)); }
@fragment
export function other(p: builtin<"position">): vec4 { return vec4(small(p.x) + small(p.y)); }
`;
    expect(counted(source, 'wgsl', 0).rows['small']![2]).toBe(1);
    expect(counted(source, 'wgsl', 1).rows['small']![2]).toBe(2);
    expect(counted(source, 'glsl', 1).rows['small']![2]).toBe(2);
  });

  it('knows no source line of the emulated f64 functions', () => {
    const source = `"use typeshade";
declare const k: uniform<f64>;
${ENTRY}{ const wide = f64(p.x) * k; return vec4(f32(wide)); }
`;
    const guard = '  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;\n';
    const own = `  let wide = df64_mul(vec2<f32>(p.x, 0.0), k, _fp64_g);
  return vec4<f32>(df64_narrow(wide));
}`;
    const text = wgslOf(source);
    expectPieces(text, `${WGSL_FS}${guard}${own}`);
    const library = text
      .slice(text.indexOf('fn df64_'))
      .trimEnd()
      .split('\n\n')
      .filter((f) => f.startsWith('fn df64_'));
    const fs = lengthOf(WGSL_FS, own);
    expect(library).toHaveLength(5);
    expect(counted(source, 'wgsl')).toEqual({
      all: fs + guard.length + lengthOf(...library),
      noSourceLine: guard.length + lengthOf(...library),
      rows: { fs: [fs, 1, 0] },
    });
  });

  it('gives the callback of a loop that the compiler wrote to the callback, and the loop to no line', () => {
    const source = `${HEAD}declare const xs: storage<f32[]>;
${ENTRY}{ return vec4(xs.reduce((sum, x) => sum + x * k, p.x)); }
`;
    const { rows, noSourceLine, all } = counted(source, 'wgsl');
    const text = wgslOf(source);
    const helper = /^fn array_reduce[\s\S]*?^\}/m.exec(text)![0];
    const inlined = /\((\w+) \+ \(([^()]+) \* k\)\)/.exec(helper)!;
    const callback = lengthOf('(', ' + (', ' * k))');
    expect(inlined[0].length).toBe(callback + lengthOf(inlined[1]!, inlined[2]!));
    expect(Object.values(rows)).toContainEqual([callback, 0, 1]);
    expect(noSourceLine).toBe(helper.length - callback);
    expect(all).toBe(rows['fs']![0] + helper.length);
  });

  it('counts the helper functions that only the GLSL text holds under no source line', () => {
    const source = `${HEAD}${ENTRY}{ const n = i32(p.x); return vec4(f32(100 / n)); }
`;
    const { glsl } = compile(source);
    const helpers = String(glsl!.fragment).match(/^int \w+\([^)]*\) \{[\s\S]*?\}$/gm)!;
    expect(helpers.length).toBeGreaterThan(0);
    expect(counted(source, 'glsl').noSourceLine).toBe(lengthOf(...helpers));
    expect(counted(source, 'wgsl').noSourceLine).toBe(0);
  });

  it('counts both GLSL functions of an entry that returns early', () => {
    const source = `${HEAD}${ENTRY}{ if (p.x > k) { discard; } if (p.y > k) { return vec4(1.); } return vec4(0.); }
`;
    const text = String(compile(source).glsl!.fragment);
    const [impl, main] = text.slice(text.indexOf('vec4 fs_impl')).trimEnd().split('\n\n');
    const own = lengthOf(impl!, main!);
    expect(counted(source, 'glsl')).toEqual({
      all: own,
      noSourceLine: 0,
      rows: { fs: [own, 1, 0] },
    });
  });

  it('counts a call that passes its own reference on', () => {
    const source = `${HEAD}class S { a: f32; b: f32;
  leaf(x: f32): f32 { let s = x; for (let i = 0; i < 20; i++) { s = sin(s + this.a) * this.b; } return s; }
  mid(x: f32): f32 { const y = this.leaf(x); return y * y + this.leaf(y); }
  top(x: f32): f32 { let s = x; for (let i = 0; i < 30; i++) { s = s + this.mid(s); } return s; }
}
${ENTRY}{ const s: S = { a: p.x, b: p.y }; return vec4(s.top(p.z)); }
`;
    const text = wgslOf(source);
    expect(text).toMatch(/S_leaf\(self_, /);
    const { rows, noSourceLine, all } = counted(source, 'wgsl');
    const sum = Object.values(rows).reduce((n, [characters]) => n + characters, 0);
    expect(sum + noSourceLine).toBe(all);
    expect(noSourceLine).toBe(0);
  });
});
