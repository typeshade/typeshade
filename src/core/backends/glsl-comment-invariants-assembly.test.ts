import { describe, expect, it } from 'bun:test';
import { compile } from '../../compiler/ts/compile.js';
import { emitGlslFragment, emitGlslModule } from './glsl.js';
import { keepBranches } from '../testing/keep-branches.js';
import { keepHelpers } from '../testing/keep-helpers.js';
import { keepVars } from '../testing/keep-vars.js';

const preserved = <T>(run: () => T): T => keepBranches(keepVars(keepHelpers(run)))();

const KITCHEN =
  '"use typeshade"\ndeclare const tex: texture_2d<f32>;\ndeclare const atlas: texture_2d_array<f32>;\ndeclare const smp: sampler;\nconst tint: override<f32> = 0.85;\nconst count: override<u32> = 3;\nconst GAIN: f32 = 2.\nconst SCALE: f32 = 0.5\nclass Frame { scale: f32; offset: vec2 }\ndeclare const u: uniform<Frame>;\nclass Inner { v: f32 }\nclass Holder { inner: Inner; w: f32 }\nlet held: Holder\nfunction shade(uv: vec2): f32 { return uv.x * u.scale * GAIN }\nfunction twice(uv: vec2): f32 { return shade(uv) + shade(uv.yx) }\nclass Out { pos: builtin<"position">; uv: location<0, vec2> }\n@vertex export function vs(vi: builtin<"vertex_index">): Out {\n  return { pos: vec4(f32(vi), 0., 0., 1.), uv: vec2(twice(vec2(f32(vi)))) }\n}\n@fragment export function fs(v: Out): vec4 {\n  const n = i32(countOneBits(vi32(v)))\n  const a = textureSample(atlas, smp, v.uv, 1) + textureSample(tex, smp, v.uv)\n  held.w = tint * SCALE\n  return a * f32(n / i32(count)) * held.w\n}\nfunction vi32(v: Out): u32 { return u32(v.uv.x) }\n';

const VERTEX = [
  '#version 300 es',
  'precision highp float;',
  'precision highp int;',
  '',
  '#ifndef tint',
  '#define tint 0.85',
  '#endif',
  'const highp float ov_tint_ = tint;',
  '#undef tint',
  '#ifndef count',
  '#define count 3u',
  '#endif',
  'const highp uint ov_count_ = count;',
  '#undef count',
  'struct Frame {',
  '  float scale;',
  '  vec2 offset;',
  '};',
  '',
  'struct Inner {',
  '  float v;',
  '};',
  '',
  'struct Holder {',
  '  Inner inner;',
  '  float w;',
  '};',
  'const float GAIN = 2.0;',
  'const float SCALE = 0.5;',
  'Holder held = Holder(Inner(0.0), 0.0);',
  'layout(std140) uniform u_block_ {',
  '  Frame u;',
  '};',
  'float shade(vec2 uv) {',
  '  return ((uv.x * u.scale) * GAIN);',
  '}',
  '',
  'float twice(vec2 uv) {',
  '  return (shade(uv) + shade(uv.yx));',
  '}',
  'out vec2 uv;',
  '',
  'void main() {',
  '  uint vi = uint(gl_VertexID);',
  '  float _cse0 = float(vi);',
  '  gl_Position = vec4(_cse0, 0.0, 0.0, 1.0);',
  '  uv = vec2(twice(vec2(_cse0)));',
  '}',
  '',
].join('\n');
const FRAGMENT = [
  '#version 300 es',
  'precision highp float;',
  'precision highp int;',
  'precision highp sampler2DArray;',
  '',
  '#ifndef tint',
  '#define tint 0.85',
  '#endif',
  'const highp float ov_tint_ = tint;',
  '#undef tint',
  '#ifndef count',
  '#define count 3u',
  '#endif',
  'const highp uint ov_count_ = count;',
  '#undef count',
  'struct Inner {',
  '  float v;',
  '};',
  '',
  'struct Holder {',
  '  Inner inner;',
  '  float w;',
  '};',
  '',
  'struct Out {',
  '  vec4 pos;',
  '  vec2 uv;',
  '};',
  'const float GAIN = 2.0;',
  'const float SCALE = 0.5;',
  'Holder held = Holder(Inner(0.0), 0.0);',
  'uniform sampler2D tex;',
  '',
  'uniform sampler2DArray atlas;',
  'uint _popcnt(uint x) {',
  '  x = x - ((x >> 1u) & uint(0x55555555u));',
  '  x = (x & uint(0x33333333u)) + ((x >> 2u) & uint(0x33333333u));',
  '  x = (x + (x >> 4u)) & uint(0x0F0F0F0Fu);',
  '  return (x * uint(0x01010101u)) >> 24u;',
  '}',
  'int _idiv(int a, int b) {',
  '  int d = (b == 0 || (a == int(0x80000000u) && b == -1)) ? 1 : b;',
  '  return a / d;',
  '}',
  '',
  'uint _f2u(float x) {',
  '  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));',
  '}',
  'uint vi32(Out v) {',
  '  return _f2u(v.uv.x);',
  '}',
  'in vec2 uv;',
  'layout(location = 0) out vec4 _ret;',
  '',
  'void main() {',
  '  Out v;',
  '  v.pos = gl_FragCoord;',
  '  v.uv = uv;',
  '  float _c4 = ov_tint_;',
  '  int _c5 = int(ov_count_);',
  '  int n = int(_popcnt(vi32(v)));',
  '  vec4 a = (texture(atlas, vec3(v.uv, float(1))) + texture(tex, v.uv));',
  '  held.w = (_c4 * SCALE);',
  '  _ret = ((a * float(_idiv(n, _c5))) * held.w);',
  '}',
  '',
].join('\n');

const kitchen = compile(KITCHEN);

describe('a stage is assembled section by section, in one order', () => {
  it('compiles the module without a diagnostic', () => {
    expect(kitchen.diagnostics).toEqual([]);
  });
  it('spells the vertex stage', () => {
    expect(preserved(() => emitGlslModule(kitchen.module, 'vertex'))).toBe(VERTEX);
  });
  it('spells the fragment stage', () => {
    expect(preserved(() => emitGlslModule(kitchen.module, 'fragment'))).toBe(FRAGMENT);
  });
  it('pins an override as a hard #define spelled as a literal of its type', () => {
    const text = preserved(() =>
      emitGlslModule(kitchen.module, 'fragment', { overrideValues: { tint: 0.5, count: 7 } }),
    );
    expect(text).toContain(
      '#define tint 0.5\nconst highp float ov_tint_ = tint;\n#undef tint\n' +
        '#define count 7u\nconst highp uint ov_count_ = count;\n#undef count\nstruct Inner {',
    );
    expect(text).not.toContain('#ifndef');
  });
  it('emits every section of the whole module when no stage is named', () => {
    const text = preserved(() => emitGlslModule(kitchen.module));
    expect(text.match(/void main\(\)/gu)).toHaveLength(2);
    expect(text).toContain('uniform sampler2D tex;');
    expect(text).toContain('layout(std140) uniform u_block_ {');
  });
});

describe('a fragment for a host that owns the program hands back what the header carried', () => {
  const fragment = preserved(() => emitGlslFragment(kitchen.module, 'fragment'));
  it('returns the preamble lines as data and the declarations as source', () => {
    expect(fragment.preamble).toEqual([
      '#version 300 es',
      'precision highp float;',
      'precision highp int;',
      'precision highp sampler2DArray;',
    ]);
    expect(fragment.source.startsWith('#define') || fragment.source.startsWith('#ifndef')).toBe(
      true,
    );
    expect(fragment.source).not.toContain('#version');
    expect(fragment.source.endsWith('}\n')).toBe(true);
  });
  it('lists what the stage declares, with the entry omitted from the source', () => {
    expect(fragment.declares).toEqual({
      functions: ['vi32'],
      structs: ['Frame', 'Inner', 'Holder', 'Out'],
      bindings: ['tex', 'atlas', 'smp'],
      consts: ['GAIN', 'SCALE'],
      overrides: ['tint', 'count'],
      entryPoints: ['fs'],
    });
    expect(fragment.requires).toEqual([]);
    expect(fragment.source).not.toContain('void main');
  });
  it('keeps the entry when asked, and still declares every struct it would spell', () => {
    const kept = preserved(() =>
      emitGlslFragment(kitchen.module, 'fragment', { entryPoints: true }),
    );
    expect(kept.source).toContain('void main() {');
    expect(kept.source).toContain('struct Out {');
    expect(fragment.source).toContain('struct Out {');
  });
});
