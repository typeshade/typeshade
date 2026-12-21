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
