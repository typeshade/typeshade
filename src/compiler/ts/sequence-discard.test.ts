import { describe, expect, it } from 'bun:test';
import { emitModuleAt } from '../../core/backends/wgsl.js';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const CLIP = `function clip(x: f32): u32 {
  if (x > 0.5) { discard; }
  return 1;
}
`;

const READ_WRITE_STORAGE_ON_WEBGL2 = 'Backend emit failed: glsl-es300 storage-emul';

const program = (body: string, declarations: string): string => `"use typeshade";
${CLIP}${declarations}@fragment export function fs(uv: location<0, vec2>): vec4 {
  ${body}
  return vec4(f32(z));
}
`;

const entryOf = (text: string): string => text.slice(text.search(/fn fs\(|void main\(/));

function entries(body: string, declarations = ''): { wgsl: string; glsl: string; o0: string } {
  const { result } = bothTake(program(body, declarations), {
    allowedWarnings: [READ_WRITE_STORAGE_ON_WEBGL2],
  });
  return {
    wgsl: entryOf(result.wgsl!),
    glsl: entryOf(result.glsl?.fragment ?? ''),
    o0: entryOf(emitModuleAt(result.module, 'O0')),
  };
}

const callsOf = (fn: string, text: string): number => text.split(`${fn}(`).length - 1;

describe('a call that can discard stays when its result is not needed (#2953)', () => {
  const KEPT: readonly (readonly [expression: string, calls: number])[] = [
    ['clip(uv.x) * 0', 1],
    ['0 * clip(uv.x)', 1],
    ['clip(uv.x) & 0', 1],
    ['0 & clip(uv.x)', 1],
    ['clip(uv.x) % 1', 1],
    ['clip(uv.x) - clip(uv.x)', 2],
    ['clip(uv.x) ^ clip(uv.x)', 2],
    ['select(4, 4, clip(uv.x) > 0)', 1],
    ['clip(uv.x) > 0 ? 4 : 4', 1],
    ['select(clip(uv.x), 4, true)', 1],
    ['vec2(1., f32(clip(uv.x))).x', 1],
    ['(vec2u(clip(uv.x)) * 0).x', 1],
  ];
  for (const [expression, calls] of KEPT) {
    it(expression, () => {
      const e = entries(`const z = ${expression};`);
      expect(callsOf('clip', e.wgsl)).toBe(calls);
      expect(callsOf('clip', e.glsl)).toBe(calls);
      expect(callsOf('clip', e.o0)).toBe(calls);
    });
  }

  it('reaches the discard two calls below', () => {
    const e = entries(
      'const z = outer(uv.x) * 0;',
      `function inner(x: f32): u32 { return clip(x) + 1; }
function outer(x: f32): u32 { return inner(x) * 2; }
`,
    );
    expect(callsOf('outer', e.wgsl)).toBe(1);
    expect(callsOf('outer', e.glsl)).toBe(1);
  });

  it('through a helper that ignores its argument', () => {
    const e = entries(
      'const z = second(clip(uv.x), 3);',
      'function second(a: u32, b: u32): u32 { return b; }\n',
    );
    expect(callsOf('clip', e.wgsl)).toBe(1);
    expect(callsOf('clip', e.glsl)).toBe(1);
  });

  it('and a pure call still folds away', () => {
    const e = entries(
      'const z = noise(uv.x) * 0 + (noise(uv.x) - noise(uv.x));',
      'function noise(x: f32): u32 { return u32(x * 7.); }\n',
    );
    expect(callsOf('noise', e.wgsl)).toBe(0);
    expect(callsOf('noise', e.glsl)).toBe(0);
    expect(e.wgsl).toContain('return vec4<f32>(0.0);');
  });
});

describe('a call that can discard runs only where it is written (#2953)', () => {
  const LOOP = 'let z = 0.; const n = u32(uv.y); for (let i = 0; i < n; i++)';

  it('in the body of a loop that may not run', () => {
    for (const add of ['f32(clip(uv.x)) * 2.', 'f32(clip(uv.x) + clip(uv.x))']) {
      const e = entries(`${LOOP} { z += ${add}; }`);
      for (const text of [e.wgsl, e.glsl]) {
        expect(text.indexOf('clip(')).toBeGreaterThan(text.indexOf('for ('));
      }
    }
  });

  it('in a while condition, which both halves still take', () => {
    const e = entries('let z = 0; while (z < 3 && clip(uv.x) > 0) { z++; }');
    for (const text of [e.wgsl, e.glsl]) expect(text).toMatch(/for \(.*clip\(/);
    const folded = entries('let z = 0; while (clip(uv.x) * 0 + z < 3) { z++; }');
    for (const text of [folded.wgsl, folded.glsl]) expect(text).toMatch(/for \(.*clip\(/);
  });

  it('in the arm of a conditional whose arm also takes a derivative', () => {
    const e = entries(
      'const z = limit > 0.5 ? edge(uv.x) : 4.;',
      `declare const limit: uniform<f32>;
function edge(x: f32): f32 { const w = fwidth(x); if (x > 0.5) { discard; } return w; }
`,
    );
    expect(e.wgsl).toMatch(/if \(\(limit > 0\.5\)\) \{\s+_seq0 = edge\(/);
    expect(e.wgsl).not.toContain('select(');
  });

  it('so a derivative in that arm that cannot be computed before it is refused, as in an if', () => {
    const declarations = `function edge(x: f32): f32 {
  let w = 0.;
  for (let i = 0; i < 3; i++) { w += fwidth(x * f32(i)); }
  if (x > 0.5) { discard; }
  return w;
}
`;
    const sentence = (where: string, place: string): string =>
      `fwidth() is reached ${where} "uv" (a fragment input at @location(0)), which WGSL's derivative_uniformity rule refuses: it differences neighbouring invocations, and one that did not run has no value to difference against. The compiler could not compute it before the ${place}: its operand changes on each iteration of a loop that not every invocation runs. Compute the value it differences before the ${place}, call fwidth() there, and use the result inside.`;
    bothRefuse(
      program('const z = uv.y > 0.1 ? edge(uv.x) : 1.;', declarations),
      'TS8052',
      sentence('in an arm of a ?: whose condition reads', '?:'),
    );
    bothRefuse(
      program('let z = 1.; if (uv.y > 0.1) { z = edge(uv.x); }', declarations),
      'TS8052',
      sentence('under', 'branch'),
    );
  });

  const STORE = `declare const st: storage<array<u32>, "read_write">;
function bump(): u32 { st[0] = st[0] + 1; return 1; }
`;

  it('after the storage write that comes before it', () => {
    const { wgsl } = entries(
      'let z = 0.; if (uv.y > 0.5) { z = f32(clip(uv.x)); } st[0] = 7; const q = clip(uv.x);',
      STORE,
    );
    expect(callsOf('clip', wgsl)).toBe(2);
    expect(wgsl.indexOf('clip(')).toBeGreaterThan(wgsl.indexOf('if ('));
    expect(wgsl.lastIndexOf('clip(')).toBeGreaterThan(wgsl.indexOf('st[0] = 7u'));
  });

  it('not before a branch that writes and does not call it', () => {
    const { wgsl } = entries(
      'let z = 0.; if (uv.y > 0.5) { st[0] = 7; } else if (clip(uv.x) + clip(uv.x) > 2) { z = 1.; }',
      STORE,
    );
    expect(wgsl.indexOf('clip(')).toBeGreaterThan(wgsl.indexOf('st[0] = 7u'));
  });

  it('before a writing call at its right', () => {
    const { wgsl } = entries('const z = clip(uv.x) + bump();', STORE);
    expect(wgsl.indexOf('clip(')).toBeLessThan(wgsl.indexOf('bump('));
  });
});

describe('a function that calls a discarding helper is still optimized (#2953)', () => {
  it('shares a repeat and moves an invariant that hold no such call', () => {
    const e = entries(
      `const q = clip(uv.x);
  const a = sin(uv.x * 3.) + 1.;
  const b = sin(uv.x * 3.) + 2.;
  let z = a * b;
  for (let i = 0; i < u32(uv.y); i++) { z += cos(uv.y * 5.); }`,
    );
    for (const text of [e.wgsl, e.glsl]) {
      expect(callsOf('sin', text)).toBe(1);
      expect(text.indexOf('cos(')).toBeLessThan(text.indexOf('for ('));
    }
  });
});

describe('a specialized copy of a function keeps a call that can discard (#2953)', () => {
  const copies = (declarations: string, body: string): string[] => {
    const { result } = bothTake(program(body, declarations));
    return [result.wgsl!, result.glsl!.fragment];
  };

  it.each([
    [
      'a loop condition',
      'while (vec2(i, f32(clip(x))).x < 3.) { i += 1.; if (flag) { i += 1.; } }',
    ],
    ['a loop update', 'for (; i < 3.; i += vec2(1., f32(clip(x))).x) { if (flag) { i += 1.; } }'],
  ])('in %s', (_, loop) => {
    const texts = copies(
      `function h(x: f32, flag: bool): f32 { let i = 0.; ${loop} return i; }
`,
      'const z = h(uv.x, false) + h(uv.y, true);',
    );
    for (const text of texts) expect(callsOf('clip', text)).toBe(3);
  });
});
