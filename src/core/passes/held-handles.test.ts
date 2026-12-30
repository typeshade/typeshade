import { describe, expect, it } from 'bun:test';
import type { FuncDecl, Stmt } from '../ir/nodes.js';
import { f32T, voidT, type ShaderType } from '../ir/types.js';
import { keepsHandle } from './held-handles.js';

const TEXTURE: ShaderType = { kind: 'texture', dim: '2d', elem: 'f32' };
const HOLDER: ShaderType = { kind: 'struct', name: 'S' };
const given = { op: 'param', name: 't', type: TEXTURE } as const;
const param = (type: ShaderType, mode?: 'inout'): FuncDecl['params'][number] =>
  mode === undefined ? { name: 't', type } : { name: 't', type, mode };

const f = (body: readonly Stmt[], more: Partial<FuncDecl> = {}): FuncDecl => ({
  name: 'f',
  params: [param(TEXTURE)],
  ret: voidT,
  body,
  ...more,
});

describe('keepsHandle', () => {
  it.each<[string, FuncDecl]>([
    ['a result', f([], { ret: TEXTURE })],
    [
      'a parameter that the function gives a value to',
      f([], { params: [param(TEXTURE, 'inout')] }),
    ],
    ['an object as a parameter', f([], { params: [param(HOLDER)] })],
    ['a let', f([{ s: 'let', name: 'q', expr: given }])],
    ['a var', f([{ s: 'var', name: 'q', type: HOLDER }])],
    [
      'an object that is made',
      f([{ s: 'call', expr: { op: 'construct', type: HOLDER, args: [given] } }]),
    ],
  ])('finds %s', (_name, kept) => {
    expect(keepsHandle(kept, new Set(['S']))).toBe(true);
  });

  it('does not count a texture that a function takes and gives to a call', () => {
    const load: Stmt = {
      s: 'call',
      expr: { op: 'call', fn: 'textureLoad', args: [given], type: f32T },
    };
    expect(keepsHandle(f([load]), new Set(['S']))).toBe(false);
  });
});
