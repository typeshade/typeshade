import { describe, expect, it } from 'bun:test';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import { aliasTypes, decodeShaderLog, mangle, minify, obfuscate, prune } from '../emit-prod.js';
import { emitGlslModule, emitModule } from '../index.js';

const moduleOf = (body: string) => {
  const r = compile(`"use typeshade";\n${body}`);
  expect(r.diagnostics).toEqual([]);
  return r.module;
};

const REUSED = moduleOf(`const EDGE: f32 = 0.5;
function g(a: vec4, b: vec4, c: vec4): vec4 {
  let t = a * b;
  return t * c + t;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  const p = vec4(q, q);
  const r = vec4(q.y, q.x, q);
  return g(p, r, p * EDGE) + g(r, p, r * EDGE) + vec4(q.x);
}
`);

const SPLIT = moduleOf(`const K: f32 = 0.25;
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(q.x * K * K, f32(q.y) + K, 0., 1.);
}
`);

const TYPED = moduleOf(`const N: i32 = -1;
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(q.x, f32(u32(N)), 0., 1.);
}
`);

describe('the rename map holds no name that left the text', () => {
  it('drops the constant that minify() wrote, so a reused name decodes as the type', () => {
    for (const emit of [
      (renames: Map<string, string>) => emitModule(REUSED, { plugins: obfuscate({ renames }) }),
      (renames: Map<string, string>) =>
        emitGlslModule(REUSED, 'fragment', { plugins: obfuscate({ renames }) }),
      (renames: Map<string, string>) =>
        packModule(REUSED, { emit: { plugins: obfuscate({ renames }) } }).wgsl,
    ]) {
      const renames = new Map<string, string>();
      expect(emit(renames)).not.toContain('const ');
      expect(renames.has('EDGE')).toBe(false);
      const alias = renames.get('vec4<f32>') ?? renames.get('vec4')!;
      expect(decodeShaderLog(alias, renames)).toContain('vec4');
      expect(decodeShaderLog(alias, renames)).not.toContain('EDGE');
    }
  });

  it('drops the constant that prune() dropped', () => {
    const renames = new Map<string, string>();
    const unread = moduleOf(`const SPARE: f32 = 0.5;
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(q, 0., 1.);
}
`);
    emitModule(unread, { plugins: [mangle({ renames }), prune(), aliasTypes({ renames })] });
    expect(renames.has('SPARE')).toBe(false);
  });

  it('keeps the entry that an earlier emit put in a shared map', () => {
    const emits = [
      (renames: Map<string, string>) =>
        emitModule(TYPED, { plugins: [mangle({ renames }), minify()] }),
      (renames: Map<string, string>) =>
        emitGlslModule(TYPED, 'fragment', { plugins: [mangle({ renames }), minify()] }),
    ];
    for (const order of [emits, [...emits].reverse()]) {
      const renames = new Map<string, string>();
      const texts = order.map((emit) => emit(renames));
      expect(texts.filter((t) => t.includes('const '))).toHaveLength(1);
      expect(decodeShaderLog(renames.get('N')!, renames)).toBe('N');
    }
  });

  it('puts back the entry of the same key that an earlier emit of another module made', () => {
    const renames = new Map<string, string>();
    const named = moduleOf(`function other(x: f32): f32 {
  for (let i = 0; i < 4; i++) {
    if (x > 1.) {
      return 2.;
    }
  }
  return x;
}
function K(x: f32): f32 {
  for (let i = 0; i < 4; i++) {
    if (x > 2.) {
      return 3.;
    }
  }
  return x;
}
@fragment
export function fs(q: location<0, vec2>): vec4 {
  return vec4(other(q.x), K(q.y), 0., 1.);
}
`);
    emitModule(named, { plugins: [mangle({ renames })] });
    const functionName = renames.get('K')!;
    const text = emitModule(SPLIT, { plugins: [mangle({ renames }), minify()] });
    expect(text).not.toContain('const ');
    expect(renames.get('K')).toBe(functionName);
  });

  it('keeps a constant that stays in the text', () => {
    const renames = new Map<string, string>();
    const text = emitModule(TYPED, { plugins: [mangle({ renames }), minify()] });
    expect(text).toContain(`const ${renames.get('N')!}:`);
    emitModule(SPLIT, { plugins: [mangle({ renames }), minify()] });
    expect(renames.has('K')).toBe(false);
  });
});
