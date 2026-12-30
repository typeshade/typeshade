// Verifies: Rule 3.2, Rule 11.12
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { lowerForBackend } from '../../emit.js';
import { compileModule } from '../../oracle.js';
import { glslEs300Backend } from './backend.js';
import { countLargeLoopsDown } from './count-down.js';

const TERMS = Array.from({ length: 18 }, (_, i) => `sin(x * ${i + 1}.0) * cos(x * ${i + 2}.0)`);
const HEAVY = `function heavy(x: f32): f32 {
  return ${TERMS.join(' + ')}
}`;

const program = (body: string, before = ''): string => `"use typeshade";
${HEAVY}
${before}
function f(x: f32): f32 {
${body}
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(f(uv.x))
}
`;

function read(source: string): { glsl: string; wgsl: string } {
  const { result } = bothTake(source);
  const before = compileModule(result.module).fns['f']!;
  const after = compileModule(countLargeLoopsDown(result.module)).fns['f']!;
  for (const x of [0, 0.25, -1.5, 3]) expect(after(x), `x=${x}`).toEqual(before(x));
  return { glsl: result.glsl!.fragment, wgsl: result.wgsl! };
}

const header = (glsl: string): readonly string[] =>
  glsl.match(/for \([^{]*\)/g)?.map((h) => h.replace(/^for /, '')) ?? [];

describe('GLSL counts a large loop down, and leaves every other loop as written', () => {
  const counted: Readonly<Record<string, readonly [body: string, ...texts: string[]]>> = {
    'the counter is not read': [
      `  let s = 0.0
  for (let i = 0; i < 4; i++) { s += heavy(s + x) + heavy(s - x) }
  return s`,
      '(int _left0 = 4; (_left0 > 0); _left0 = (_left0 - 1))',
    ],
    'the counter is read, from a negative start': [
      `  let s = 0.0
  for (let i = -3; i < 2; i++) { s += heavy(x + f32(i)) + heavy(x - f32(i)) }
  return s`,
      '(int _left0 = 5; (_left0 > 0); _left0 = (_left0 - 1))',
      'int i = (2 - _left0);',
    ],
    'the counter is unsigned': [
      `  let s = 0.0
  for (let i: u32 = 1; i <= 4; i++) { s += heavy(x + f32(i)) + heavy(x - f32(i)) }
  return s`,
      '(uint _left0 = 4u; (_left0 > 0u); _left0 = (_left0 - 1u))',
      'uint i = (5u - _left0);',
    ],
    'the counter steps by two and is not read': [
      `  let s = 0.0
  for (let i = 0; i < 8; i += 2) { s += heavy(s + x) + heavy(s - x) }
  return s`,
      '(int _left0 = 4; (_left0 > 0); _left0 = (_left0 - 1))',
    ],
    'the counter is read and steps by two': [
      `  let s = 0.0
  for (let i = 0; i < 8; i += 2) { s += heavy(x + f32(i)) + heavy(x - f32(i)) }
  return s`,
      '(int _left0 = 4; (_left0 > 0); _left0 = (_left0 - 1))',
      'int i = (8 - (2 * _left0));',
    ],
    'the counter is unsigned and starts above the largest i32': [
      `  let s = 0.0
  for (let i: u32 = 4000000000; i < 4000000004; i++) {
    s += heavy(x + f32(i - 4000000000)) + heavy(x - f32(i - 4000000000))
  }
  return s`,
      '(uint _left0 = 4u; (_left0 > 0u); _left0 = (_left0 - 1u))',
      'uint i = (4000000004u - _left0);',
    ],
    'LICM takes a call out of its body after it is kept': [
      `  let s = 0.0
  for (let i = 0; i < 3; i++) { s += heavy(s) + heavy(x) }
  return s`,
      '(int _left0 = 3; (_left0 > 0); _left0 = (_left0 - 1))',
    ],
  };
  for (const [name, [body, ...texts]] of Object.entries(counted)) {
    it(name, () => {
      const { glsl, wgsl } = read(program(body));
      for (const text of texts) expect(glsl).toContain(text);
      expect(wgsl).not.toContain('_left');
    });
  }

  it('keeps the WGSL unrolled where the GLSL keeps the loop', () => {
    const { glsl, wgsl } = read(
      program(`  let s = 0.0
  for (let i = 0; i < 4; i++) { s += heavy(s + x) + heavy(s - x) }
  return s`),
    );
    expect(header(glsl)).toHaveLength(1);
    expect(wgsl).not.toContain('for (');
  });

  it('keeps the loop at the level O2 too, which is the default of every emit', () => {
    const { result } = bothTake(
      program(`  let s = 0.0
  for (let i = 0; i < 4; i++) { s += heavy(s + x) + heavy(s - x) }
  return s`),
    );
    const byDefault = lowerForBackend(result.module, glslEs300Backend);
    expect(lowerForBackend(result.module, glslEs300Backend, 'O2')).toEqual(byDefault);
    expect(byDefault.funcs.some((f) => f.body.some((s) => s.s === 'for'))).toBe(true);
  });

  it('measures a callee that is declared after its caller', () => {
    const { glsl } = read(`"use typeshade";
function f(x: f32): f32 {
  let s = 0.0
  for (let i = 0; i < 4; i++) { s += heavy(s + x) + heavy(s - x) }
  return s
}
${HEAVY}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(f(uv.x))
}
`);
    expect(glsl).toContain('int _left0 = 4;');
  });

  it('copies a loop of one turn, whatever the size of its body', () => {
    const { glsl } = read(
      program(`  let s = 0.0
  for (let i = 0; i < 1; i++) { s += heavy(s + x) + heavy(s - x) }
  return s`),
    );
    expect(header(glsl)).toEqual([]);
  });

  it('counts both loops of a nest under two names', () => {
    const { glsl } = read(
      program(`  let s = 0.0
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) { s += heavy(s + x) + heavy(s - x) }
  }
  return s`),
    );
    expect(header(glsl).map((h) => /_left\d/.exec(h)?.[0])).toEqual(['_left1', '_left0']);
  });

  it("gives its name way to the author's _left0 (Rule 3.2)", () => {
    const { glsl } = read(
      program(
        `  let _left0 = x
  let s = 0.0
  for (let i = 0; i < 4; i++) { s += _left1(s + _left0) + _left1(s - _left0) }
  return s`,
        `function _left1(v: f32): f32 { return heavy(v) }`,
      ),
    );
    expect(glsl).toContain('int _left2 = 4;');
  });

  it('counts a loop that samples a texture', () => {
    const { result } = bothTake(`"use typeshade";
${HEAVY}
declare const t: texture_2d<f32>
declare const sm: sampler
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let s = vec4(0.0)
  for (let i = 0; i < 2; i++) {
    s += textureSample(t, sm, uv * f32(i)) * (heavy(s.x) + heavy(s.y))
  }
  return s
}
`);
    const glsl = result.glsl!.fragment;
    expect(glsl).toContain('int _left0 = 2;');
    expect(glsl).toContain('texture(');
  });

  const turns = (head: string, inside = ''): string => `  let s = 0.0
  for (${head}) { ${inside} s += heavy(s + x) + heavy(s - x) }
  return s`;
  const kept: Readonly<Record<string, string>> = {
    'a loop that may break': turns('let i = 0; i < 4; i++', 'if (s > x) { break }'),
    'a loop that may continue': turns('let i = 0; i < 4; i++', 'if (s > x) { continue }'),
    'a loop that writes its counter': turns('let i = 0; i < 4; i++', 'if (x > 2.0) { i += 1 }'),
    'a loop whose bound is a variable': `  let s = 0.0
  let n = 4
  for (let i = 0; i < n; i++) { s += heavy(s + x) + heavy(s - x)
    n -= 1 }
  return s`,
    'a loop that already counts down': turns('let i = 4; i > 0; i--'),
    'a loop of one turn': turns('let i = 0; i < 1; i++'),
    'a loop of no turns': turns('let i = 0; i < 0; i++'),
    'a loop of more turns than the unroller copies': turns('let i = 0; i < 64; i++'),
    'a loop of more nodes than the unroller copies': `  let s = 0.0
  for (let i = 0; i < 8; i++) { s += sin(s + x * f32(i)) * cos(s - x) + sin(s * x) }
  return s`,
  };
  for (const [name, body] of Object.entries(kept)) {
    it(`leaves ${name}`, () => {
      expect(read(program(body)).glsl).not.toContain('_left');
    });
  }

  const copied = (glsl: string): void => {
    expect(glsl).not.toContain('for (');
  };
  const leaving: Readonly<Record<string, readonly [leave: string, read: string]>> = {
    'returns from an if': ['if (s > 3.0) { return vec4(1.0) }', 'heavy(uv.x * f32(i))'],
    'discards from an if': ['if (s > 3.0) { discard; }', 'fwidth(heavy(uv.x * f32(i)))'],
    'returns from an inner loop': [
      'for (let j = 0; j < 9; j++) { if (s > 3.0) { return vec4(1.0) } }',
      'heavy(uv.x * f32(i))',
    ],
  };
  for (const [name, [leave, value]] of Object.entries(leaving)) {
    it(`copies a loop that ${name}, so that ANGLE keeps its derivatives`, () => {
      const { result } = bothTake(`"use typeshade";
${HEAVY}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let s = heavy(uv.y)
  for (let i = 0; i < 2; i++) {
    ${leave}
    s += ${value} + heavy(s)
  }
  return vec4(s)
}
`);
      const glsl = result.glsl!.fragment;
      expect(glsl).not.toContain('_left');
      expect(glsl).not.toContain('i < 2');
    });
  }

  const body = (read: string): string => `  const ts = [a, b]
  for (let i = 0; i < 2; i++) { s += ${read} + heavy(s + uv.x) + heavy(s - uv.x) }`;
  const records = (read: string): string => `  const ms = [new M(a, 1), new M(b, 2)]
  for (let i = 0; i < 2; i++) { s += ${read} + heavy(s + uv.x) + heavy(s - uv.x) }`;
  const lists: Readonly<Record<string, string>> = {
    'samples one by the counter': body('textureSampleLevel(ts[i], sm, uv, 0.0).x'),
    'loads one by the counter': body('textureLoad(ts[i], vec2i(0, 0), 0).x'),
    'measures one by the counter': body('f32(textureDimensions(ts[i]).x)'),
    'passes one to a helper': body('tap(ts[i], uv)'),
    'walks the list': `  const ts = [a, b]
  const pair: array<texture_2d<f32>, 2> = ts
  for (const t of pair) { s += textureSampleLevel(t, sm, uv, 0.0).x + heavy(s + uv.x) + heavy(s - uv.x) }`,
    'samples one out of an instance': records('textureSampleLevel(ms[i].t, sm, uv, 0.0).x'),
    'calls a method of its instance': records('ms[i].get(uv)'),
    'passes its instance to a helper': records('weigh(ms[i])'),
  };
  const numbers: Readonly<Record<string, string>> = {
    'reads only the number beside one': records('ms[i].k'),
    'walks a list of instances for the number': `  const ms = [new M(a, 1), new M(b, 2)]
  for (const m of ms) { s += m.k + heavy(s + uv.x) + heavy(s - uv.x) }`,
    'reads the number beside one two structs deep': `  const ds: array<D, 2> = [{ m: { t: a }, k: 1 }, { m: { t: b }, k: 2 }]
  for (let i = 0; i < 2; i++) { s += ds[i].k + heavy(s + uv.x) + heavy(s - uv.x) }`,
  };
  const overTextures = (loop: string): string => `"use typeshade";
${HEAVY}
declare const a: texture_2d<f32>
declare const b: texture_2d<f32>
declare const sm: sampler
function tap(t: texture_2d<f32>, q: vec2): f32 {
  return textureSampleLevel(t, sm, q, 0.0).x + textureSampleLevel(t, sm, q.yx, 0.0).x
}
class M {
  t: texture_2d<f32>
  k: f32
  constructor(t: texture_2d<f32>, k: f32) { this.t = t; this.k = k }
  get(q: vec2): f32 { return textureSampleLevel(this.t, sm, q, 0.0).x * this.k }
}
interface T { t: texture_2d<f32> }
interface D { m: T; k: f32 }
function weigh(m: M): f32 { return textureSampleLevel(m.t, sm, vec2f(0.5), 0.0).x * m.k }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  let s = 0.0
${loop}
  return vec4(s)
}
`;

  for (const [name, loop] of Object.entries(lists)) {
    it(`copies a loop over a list that holds textures and ${name}, as GLSL ES 3.00 needs`, () => {
      const { result } = bothTake(overTextures(loop));
      const glsl = result.glsl!.fragment;
      copied(glsl);
      expect(glsl).not.toContain('sampler2D[');
      expect(glsl).not.toMatch(/\bM\[2\]|\bD\[2\]/);
    });
  }
  for (const [name, loop] of Object.entries(numbers)) {
    it(`counts a loop down that ${name}, because its list holds no texture in the shader`, () => {
      const { result } = bothTake(overTextures(loop));
      const glsl = result.glsl!.fragment;
      expect(header(glsl)).toEqual([expect.stringMatching(/^\(u?int _left0 = 2u?;/)]);
      expect(glsl).not.toMatch(/sampler2D\[|struct \w+ \{[^}]*sampler2D/);
      expect(glsl).not.toMatch(/\bM\[2\]|\bD\[2\]/);
    });
  }

  it('leaves a small loop to the unroller', () => {
    const { glsl } = read(
      program(`  let s = 0.0
  for (let i = 0; i < 4; i++) { s += sin(s + x) }
  return s`),
    );
    expect(header(glsl)).toEqual([]);
  });

  it('runs after the integers are settled, so the counter keeps its range (Rule 11.12)', () => {
    const { glsl } = read(
      program(`  let s: u32 = u32(heavy(x))
  for (let i: u32 = 0; i < 4; i++) { s += u32(heavy(f32(i))) / (i + 1) }
  return f32(s)`),
    );
    expect(glsl).toContain('_left0');
    expect(glsl).not.toContain('_udiv');
  });
});
