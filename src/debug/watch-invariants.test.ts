import { describe, expect, it } from 'bun:test';
import { compileTsSource } from '../compiler/ts/source-file.js';
import {
  arrayT,
  f32T,
  matT,
  samplerT,
  structT,
  texture2dfT,
  vec2fT,
  vec3fT,
  type ModuleDecl,
  type ShaderType,
} from '../core/ir/index.js';
import { compileWatch, DebugWatchError, watchCacheKey } from './watch.js';

function compiled(source: string): ModuleDecl {
  const r = compileTsSource(source, { fileName: 'w.shade.ts' });
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return {
    consts: [...r.consts],
    structs: r.structs.map((s) => s.decl),
    bindings: [...r.bindings],
    funcs: [...r.funcs],
  };
}

function problemsOf(m: ModuleDecl, scope: Map<string, ShaderType>, text: string): string {
  try {
    compileWatch(m, scope, text);
  } catch (e) {
    expect(e).toBeInstanceOf(DebugWatchError);
    return (e as DebugWatchError).problems.join(' ');
  }
  throw new Error(`watch "${text}" compiled`);
}

const EMPTY: ModuleDecl = { consts: [], structs: [], bindings: [], funcs: [] };

describe('a watch text that is not one expression', () => {
  it('is a syntax error, and is not answered as its first declarator', () => {
    const scope = new Map<string, ShaderType>([['a', f32T]]);
    expect(() => compileWatch(EMPTY, scope, 'a, c: f32 = 1.')).toThrow(DebugWatchError);
  });
});

describe('what the snippet cannot spell is left out and named when watched', () => {
  const holder: ModuleDecl = {
    ...EMPTY,
    structs: [
      {
        name: 'Holder',
        fields: [
          { name: 'ok', type: f32T },
          { name: 'tex', type: texture2dfT },
        ],
      },
    ],
  };
  const scope = new Map<string, ShaderType>([['h', structT('Holder')]]);

  it('keeps the spellable field of a struct', () => {
    expect(compileWatch(holder, scope, 'h.ok').type).toEqual(f32T);
  });

  it('names the unspellable field of a struct when it is watched', () => {
    expect(problemsOf(holder, scope, 'h.tex')).toMatch(/tex/);
  });

  it.each([
    ['a texture', texture2dfT],
    ['a sampler', samplerT],
    ['a runtime-sized array', arrayT(f32T)],
  ])('declines %s, so watching it names it', (_label, type) => {
    const withName = new Map<string, ShaderType>([['thing', type]]);
    expect(problemsOf(EMPTY, withName, 'thing')).toMatch(/Unknown identifier "thing"/);
  });
});

describe('matrix names in scope', () => {
  it.each([
    [2, 2],
    [2, 3],
    [3, 4],
    [4, 2],
  ] as const)('spells mat%ix%i', (cols, rows) => {
    const scope = new Map<string, ShaderType>([['m', matT(cols, rows)]]);
    expect(compileWatch(EMPTY, scope, 'm').type).toEqual(matT(cols, rows));
  });

  it.each([2, 3, 4] as const)('spells mat%i<f64>', (n) => {
    const scope = new Map<string, ShaderType>([['m', matT(n, n, 'f64')]]);
    expect(compileWatch(EMPTY, scope, 'm').type).toEqual(matT(n, n, 'f64'));
  });

  it('declines an f64 matrix that is not square, which no source can declare', () => {
    const scope = new Map<string, ShaderType>([['m', matT(2, 3, 'f64')]]);
    expect(problemsOf(EMPTY, scope, 'm')).toMatch(/Unknown identifier "m"/);
  });
});

describe('a helper the snippet cannot give a body', () => {
  const m = compiled(`"use typeshade";

function twice(x: f32): f32 {
  return x * 2.;
}

function basis(x: f32): mat2x2 {
  return mat2x2(x, 0., 0., x);
}

export function fs(a: f32): f32 {
  return a;
}
`);
  const scope = new Map<string, ShaderType>([['a', f32T]]);

  it('is left out, so a call fails with "Unknown function"', () => {
    expect(problemsOf(m, scope, 'basis(a)')).toMatch(/Unknown function/);
  });

  it('leaves the other helpers callable', () => {
    expect(compileWatch(m, scope, 'twice(a)').type).toEqual(f32T);
  });
});

describe('an entry point', () => {
  const m = compiled(`"use typeshade";

function twice(x: f32): f32 {
  return x * 2.;
}

@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(uv.x, 0., 0., 1.);
}
`);
  const scope = new Map<string, ShaderType>([['uv', vec2fT]]);

  it('is not redeclared, so a watch cannot call it', () => {
    expect(problemsOf(m, scope, 'fs(uv)')).toMatch(/Unknown function/);
  });

  it('leaves a plain helper of the same module callable', () => {
    expect(compileWatch(m, new Map([['a', f32T]]), 'twice(a)').type).toEqual(f32T);
  });
});

describe('the cache key of a compiled watch', () => {
  const scopeOf = (t: ShaderType): Map<string, ShaderType> =>
    new Map<string, ShaderType>([
      ['a', f32T],
      ['p', t],
    ]);

  it('is equal for the same text over the same names and types', () => {
    expect(watchCacheKey(scopeOf(vec3fT), 'p.x')).toBe(watchCacheKey(scopeOf(vec3fT), ' p.x '));
  });

  it('does not depend on the order of the names', () => {
    const reversed = new Map<string, ShaderType>([
      ['p', vec3fT],
      ['a', f32T],
    ]);
    expect(watchCacheKey(reversed, 'p.x')).toBe(watchCacheKey(scopeOf(vec3fT), 'p.x'));
  });

  it('differs when a name changes its type', () => {
    expect(watchCacheKey(scopeOf(vec3fT), 'p.x')).not.toBe(watchCacheKey(scopeOf(f32T), 'p.x'));
  });

  it('differs when the text differs', () => {
    expect(watchCacheKey(scopeOf(vec3fT), 'p.x')).not.toBe(watchCacheKey(scopeOf(vec3fT), 'p.y'));
  });
});
