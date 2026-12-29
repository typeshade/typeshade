import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';
import { createTypeshadeLanguageService } from '../../language-service/service.js';

const shapes = `abstract class Shape {
  r: f32 = 1;
  abstract area(): f32;
}
class Disc extends Shape {
  area(): f32 { return 3. * this.r * this.r; }
}
class Square extends Shape {
  side: f32 = 2;
  area(): f32 { return this.side * this.side; }
}
`;
const out = 'declare const out: storage<array<f32>, "read_write">;';
const castBody = 'const s: Shape = new Disc(); const q = s as Square; out[g.x] = q.side;';
const compute = (body: string) => `"use typeshade";
${shapes}
${out}
@compute([4]) export function pick(g: builtin<"global_invocation_id">) { ${body} }
`;
const wgslOf = (source: string): string => bothTake(source).result.wgsl!;

describe('the error record of a program with an unproved cast (change 0161)', () => {
  it('binds one atomic u32 past the module bindings and raises it with atomicMax', () => {
    const wgsl = wgslOf(compute(castBody));
    expect(wgsl).toContain('@group(0) @binding(1) var<storage, read_write> _err: _Err;');
    expect(wgsl).toContain('word: atomic<u32>');
    expect(wgsl).toContain('atomicMax(&_err.word, 33554432u);');
  });

  it('sets a private stop flag and returns after the call that can fail', () => {
    const wgsl = wgslOf(compute(castBody));
    expect(wgsl).toContain('var<private> _err_stop: bool;');
    expect(wgsl).toMatch(/if \(_err_stop\) \{\s*return;\s*\}/);
  });

  it('returns a zero value from a fragment entry', () => {
    const halves = bothHalves(`"use typeshade";
${shapes}
@fragment export function fs(): vec4 { const s: Shape = new Disc(); const q = s as Square; return vec4(q.side, 0., 0., 1.); }
`);
    expect(halves.compiler).toEqual([]);
    expect(halves.editor).toEqual([]);
    expect(halves.result.diagnostics).toEqual([]);
    expect(halves.result.wgsl).toMatch(/if \(_err_stop\) \{\s*return vec4<f32>\(0\.0\);\s*\}/);
  });

  it('returns after the call that takes an argument that can fail', () => {
    const program = (stop: string): string => `"use typeshade";
declare const k: uniform<f32>;
function fac(x: f32): f32 { if (x <= 1.) { return 1.; } return x * fac(x - 1.); }
@fragment export function fs(q: location<0, vec2>): vec4 {
  let f: (x: f32) => f32 = (x: f32): f32 => x; if (k > 0.) { f = (x: f32): f32 => dpdx(x); }
  ${stop} }`;
    const wgsl = wgslOf(program('return vec4(f(fac(3.) * q.x));'));
    const entry = wgsl.slice(wgsl.indexOf('@fragment'), wgsl.indexOf('fn _rs_run'));
    const [argument, choice, stop] = ['let _arg = ', 'switch f.tag', 'if (_err_stop)'].map((part) =>
      entry.indexOf(part),
    );
    expect(argument).toBeGreaterThan(0);
    expect(choice).toBeGreaterThan(argument!);
    expect(stop).toBeGreaterThan(choice!);
    expect(entry.split('_err_stop').length - 1).toBe(1);
    for (const second of ['q.y', 'k + dpdy(q.y)', 'q.y + count()']) {
      const two = wgslOf(`"use typeshade";
declare const k: uniform<f32>;
let n: f32 = 0.;
function count(): f32 { n += 1.; return n; }
function fac(x: f32): f32 { if (x <= 1.) { return 1.; } return x * fac(x - 1.); }
function slope(x: f32, y: f32): f32 { return dpdx(x) + dpdy(x * 2.) + y; }
function times(x: f32, y: f32): f32 { return x * y; }
@fragment export function fs(q: location<0, vec2>): vec4 {
  const g = q.x > 0. ? slope : times; return vec4(g(fac(3.) * q.x, ${second})); }`);
      for (const derivative of ['dpdx(', 'dpdy('])
        expect(two.lastIndexOf(derivative)).toBeLessThan(two.indexOf('if (_err_stop)'));
    }
    const nested = wgslOf(
      program('if (k > 2.) { const r = f(fac(q.x)); return vec4(r); } return vec4(f(fac(2.)));'),
    );
    expect(nested.slice(0, nested.indexOf('fn _rs_run'))).not.toMatch(
      /_err_stop\) \{[^}]*\}\s*(var \w+: f32;\s*)?switch f\.tag/,
    );
  });

  it.each([
    ['const _arg = fac(o[0]); const _b = w(); o[2] = _arg + _b;', 'let _b = w()'],
    ['const _argh = fac(o[0]); const _t = w(); o[2] = _argh + _t;', 'let _t = w()'],
    ['const _arg = fac(o[0]); const _arg_1 = w(); o[2] = _arg + _arg_1;', 'let _arg_1 = w()'],
    ['while (o[0] < 1.) { o[1] = o[1] + 1.; const _arg = fac(o[1]); } o[2] = 1.;', 'o[2] = 1.0'],
    ['const h = o[7] > 0. ? add : sub; o[2] = h(fac(o[1]), w());', 'w();'],
  ])('returns ahead of the next write, whatever the author names a value: %s', (body, write) => {
    const wgsl = wgslOf(`"use typeshade";
declare const o: storage<array<f32>, "read_write">;
function fac(x: f32): f32 { if (x <= 1.) { return 1.; } return x * fac(x - 1.); }
function w(): f32 { o[5] = 9.; return 2.; }
function add(a: f32, b: f32): f32 { return a + b; }
function sub(a: f32, b: f32): f32 { return a - b; }
@compute([1]) export function main(id: builtin<"local_invocation_id">): void { ${body} }`);
    const entry = wgsl.slice(wgsl.indexOf('fn main('), wgsl.indexOf('fn _rs_run'));
    const failing = entry.indexOf('fac(o[');
    const stop = entry.indexOf('if (_err_stop)', failing);
    expect(failing).toBeGreaterThan(0);
    expect(stop).toBeGreaterThan(failing);
    expect(entry.indexOf(write, failing)).toBeGreaterThan(stop);
  });

  it('returns before the call where no chosen function takes the argument that can fail', () => {
    const wgsl = wgslOf(`"use typeshade";
declare const o: storage<array<f32>, "read_write">;
let n: f32 = 0.;
function once(): f32 { n += 1.; return n; }
function fac(x: f32): f32 { if (x <= 1.) { return 1.; } return x * fac(x - 1.); }
@compute([4]) export function main(id: builtin<"local_invocation_id">): void {
  const g: (x: f32, y: f32) => f32 = id.x > 1 ? (x: f32): f32 => x : (x: f32): f32 => x * 2.;
  o[0] = g(1., fac(once())); o[1] = 1.; }`);
    const entry = wgsl.slice(wgsl.indexOf('@compute'), wgsl.indexOf('fn _rs_run'));
    const stop = entry.indexOf('if (_err_stop)');
    expect(stop).toBeGreaterThan(entry.indexOf('fac('));
    expect(entry.indexOf('switch g.tag')).toBeGreaterThan(stop);
  });

  it('adds no record to a program with no checked operation', () => {
    const wgsl = wgslOf(compute('out[g.x] = 1.;'));
    expect(wgsl).not.toContain('_err');
    expect(wgsl).not.toContain('atomic');
  });

  it('keeps a program with no checked operation byte for byte', () => {
    const plain = compute('const s: Shape = new Square(); out[g.x] = s.area();');
    expect(wgslOf(plain)).not.toMatch(/_err|atomicMax/);
  });
});

describe('the stages that cannot hold the record yet', () => {
  it('refuses a vertex entry with "not supported yet"', () => {
    const source = `"use typeshade";
${shapes}
@vertex export function vs(i: builtin<"vertex_index">): vec4 { const s: Shape = new Disc(); const q = s as Square; return vec4(q.side, 0., 0., 1.); }
`;
    const halves = bothHalves(source);
    expect(halves.compiler).toEqual([
      'typeshade TS8015: Backend emit failed: A run-time check in the vertex entry "vs" is not supported yet (change 0161).',
    ]);
    const service = createTypeshadeLanguageService();
    service.openDocument('a.shade.ts', source);
    expect<unknown>(
      service
        .getCompiledOutput('a.shade.ts', 'wgsl')!
        .diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`),
    ).toEqual(halves.compiler);
  });

  it('refuses an entry that already binds the default number of storage buffers', () => {
    const names = Array.from({ length: 8 }, (_, i) => `b${i}`);
    const declared = names.map((n) => `declare const ${n}: storage<array<f32>, "read_write">;`);
    const reads = names.map((n) => `${n}[g.x] = 1.;`).join(' ');
    const halves = bothHalves(`"use typeshade";
${shapes}
${declared.join('\n')}
@compute([4]) export function pick(g: builtin<"global_invocation_id">) { ${castBody.replace('out[g.x]', 'b0[g.x]')} ${reads} }
`);
    expect(halves.compiler).toEqual([
      'typeshade TS8015: Backend emit failed: A run-time check in "pick" (it binds 8 storage buffers, the default limit of a stage) is not supported yet (change 0161).',
    ]);
  });

  const vs =
    '@vertex export function vs(vi: builtin<"vertex_index">): vec4 { return vec4(f32(vi), 0., 0., 1.); }';
  const check = 'const s: Shape = new Disc(); const q = s as Square;';
  const fragmentGlsl = (types: string, fs: string): string => {
    const halves = bothHalves(`"use typeshade";
${shapes}
${types}
${vs}
${fs}
`);
    expect(halves.editor).toEqual([]);
    expect(halves.compiler).toEqual([]);
    return halves.result.glsl!.fragment;
  };

  it('writes the packed word of a vector return to a second GLSL output', () => {
    const glsl = fragmentGlsl(
      '',
      `@fragment export function fs(): vec4 { ${check} return vec4(q.side, 0., 0., 1.); }`,
    );
    expect(glsl).toContain('layout(location = 0) out vec4 _value;');
    expect(glsl).toContain('layout(location = 1) out uint _err_out;');
    expect(glsl).toContain('_err_word = max(_err_word, 33554432u);');
    expect(glsl).toMatch(/if \(_err_stop\) \{\s*return vec4\(0\.0\);\s*\}/);
    expect(glsl).toContain('_err_out = _err_word;');
  });

  it('writes the packed word of a struct return to a second GLSL output', () => {
    const glsl = fragmentGlsl(
      'interface Color { c: location<0, vec4>; }',
      `@fragment export function fs(): Color { ${check} return { c: vec4(q.side, 0., 0., 1.) }; }`,
    );
    expect(glsl).toContain('layout(location = 0) out vec4 c;');
    expect(glsl).toContain('layout(location = 1) out uint _err_out;');
    expect(glsl).toMatch(/if \(_err_stop\) \{\s*return Color\(vec4\(0\.0\)\);\s*\}/);
    expect(glsl).toContain('_err_out = _err_word;');
  });

  it('refuses a fragment entry that writes the location of the record', () => {
    const halves = bothHalves(`"use typeshade";
${shapes}
interface Colors { a: location<0, vec4>; b: location<1, vec4>; }
${vs}
@fragment export function fs(): Colors { ${check} return { a: vec4(q.side), b: vec4(0.) }; }
`);
    expect(halves.editor).toEqual([]);
    expect(halves.compiler).toEqual([]);
    expect(halves.result.glsl).toBeUndefined();
    expect(halves.result.diagnostics.map((d) => d.message).join('\n')).toContain(
      'A run-time check in "fs" (it writes @location(1), the draw buffer of the record) is not supported yet (change 0161).',
    );
  });

  it('writes only the packed word for a fragment entry that returns nothing', () => {
    const glsl = fragmentGlsl(
      '',
      `@fragment export function fs(): void { ${check} if (q.side > 1.) { return; } }`,
    );
    expect(glsl).toContain('layout(location = 1) out uint _err_out;');
    expect(glsl).toContain('_err_out = _err_word;');
  });

  it('leaves the GLSL of a fragment entry with no check without the record', () => {
    const glsl = fragmentGlsl('', '@fragment export function fs(): vec4 { return vec4(1.); }');
    expect(glsl).not.toContain('_err');
  });
});

describe('the names of the record give way to a name of the author', () => {
  const cast = 'const s: Shape = new Disc(); const q = s as Square;';

  it('moves each WGSL name that the author has, and keeps the author names', () => {
    const { wgsl } = bothTake(`"use typeshade";
${shapes}
${out}
const _err_word: f32 = 1;
function _Err(_err: f32): f32 {
  let s = _err;
  for (let k = 0; k < 3; k++) { if (s > 2) { return s; } s += _err_word; }
  return s;
}
@compute([4]) export function pick(g: builtin<"global_invocation_id">) {
  const _err_stop = g.x < 4;
  ${cast}
  if (_err_stop) { out[g.x] = q.side + _Err(1); }
}
`).result;
    expect(wgsl).toContain('var<storage, read_write> _err_: _Err_;');
    expect(wgsl).toContain('atomicMax(&_err_.word,');
    expect(wgsl).toContain('var<private> _err_stop_: bool;');
    expect(wgsl).toContain('let _err_stop = (g.x < 4u);');
    expect(wgsl).toContain('fn _Err(_err: f32) -> f32');
  });

  it.each(['_err_stop', '_err_word', '_err_out_value'])(
    'emits GLSL for a fragment input named %s',
    (name) => {
      const { glsl } = bothTake(`"use typeshade";
${shapes}
@fragment export function fs(${name}: location<0, f32>): vec4 {
  ${cast}
  return vec4(q.side + ${name}, 0, 0, 1);
}
`).result;
      expect(glsl!.fragment).toContain(`in float ${name};`);
      expect(glsl!.fragment).not.toMatch(new RegExp(`\\b(?:bool|uint) ${name}\\b`));
    },
  );

  const loop = (local: string, step: string): string => `function h(x: f32): f32 {
  let ${local} = x;
  for (let i = 0; i < 3; i++) { if (${local} > 9.) { return ${local}; } ${local} += ${step}; }
  return ${local};
}`;

  it('avoids the spelling that the plan gives a builtin parameter named _err_stop$', () => {
    const { wgsl, glsl } = bothTake(`"use typeshade";
${shapes}
${loop('_err_stop', '1.')}
@fragment export function fs(_err_stop$: builtin<"front_facing">, x: location<0, f32>): vec4 {
  ${cast}
  return vec4(q.side, h(x), select(0., 1., _err_stop$), 1.);
}
`).result;
    expect(wgsl).toContain('@builtin(front_facing) _err_stop_: bool');
    expect(wgsl).toMatch(/var<private> _err_stop_\w+: bool;/);
    expect(glsl!.fragment).toContain('bool _err_stop_ = gl_FrontFacing;');
    expect(glsl!.fragment).toMatch(/bool _err_stop_\w+ = false;/);
  });

  it('avoids the spelling that the plan gives a constant named _err$', () => {
    const { wgsl } = bothTake(`"use typeshade";
${shapes}
${out}
const _err$: f32 = 2.;
${loop('_err', '_err$')}
@compute([4]) export function cs(g: builtin<"global_invocation_id">) { ${cast} out[g.x] = h(q.side); }
`).result;
    expect(wgsl).toContain('const _err_: f32 = 2.0;');
    expect(wgsl).toMatch(/var<storage, read_write> _err_\w+: _Err;/);
  });

  it('avoids the spelling that the plan gives a constant named _Err__fs', () => {
    const { glsl } = bothTake(`"use typeshade";
${shapes}
const _Err__fs: f32 = 2.;
@fragment export function fs(x: location<0, f32>): vec4 {
  ${cast}
  let _Err_fs = x;
  if (x > 0.) { _Err_fs += _Err__fs; }
  return vec4(q.side, _Err_fs, 0., 1.);
}
`).result;
    expect(glsl!.fragment).toContain('const float _Err_fs_ = 2.0;');
    expect(glsl!.fragment).not.toContain('struct _Err_fs_ {');
  });

  it('refuses a binding named _err, which is the name the host gives the record', () => {
    const halves = bothHalves(`"use typeshade";
${shapes}
declare const _err: storage<array<f32>, "read_write">;
@compute([4]) export function pick(g: builtin<"global_invocation_id">) { ${cast} _err[g.x] = q.side; }
`);
    expect(halves.editor).toEqual([]);
    expect(halves.compiler.join('\n')).toContain(
      'in a module that declares a binding "_err", the name the host gives the record',
    );
  });
});
