import { describe, expect, it } from 'bun:test';
import { emitGlslModule } from './glsl.js';
import { keepHelpers } from '../testing/keep-helpers.js';
import { f32T } from '../ir/index.js';
import type { Expr, FuncDecl, ModuleDecl, ShaderType } from '../ir/index.js';

const structT = (name: string): ShaderType => ({ kind: 'struct', name }) as ShaderType;
const x: Expr = { op: 'varref', type: f32T, name: 'x' };
const call = (fn: string): Expr => ({ op: 'call', type: f32T, fn, args: [x] });
const caller = (name: string, callee: string): FuncDecl => ({
  name,
  params: [{ name: 'x', type: f32T }],
  ret: f32T,
  body: [{ s: 'return', expr: call(callee) }],
});
const declarations = (text: string, keyword: string): string[] =>
  [...text.matchAll(new RegExp(`^${keyword} (\\w+) \\{`, 'gmu'))].map((m) => m[1]!);

describe('a struct is declared after every struct its fields hold', () => {
  const module: ModuleDecl = {
    consts: [],
    structs: [
      {
        name: 'Outer',
        fields: [
          { name: 'many', type: { kind: 'array', elem: structT('Inner'), size: 2 } as ShaderType },
          { name: 'one', type: structT('Inner') },
        ],
      },
      { name: 'Other', fields: [{ name: 'one', type: structT('Inner') }] },
      { name: 'Inner', fields: [{ name: 'v', type: f32T }] },
    ],
    bindings: [],
    funcs: [
      {
        name: 'h',
        params: [
          { name: 'o', type: structT('Outer') },
          { name: 'p', type: structT('Other') },
        ],
        ret: f32T,
        body: [{ s: 'return', expr: { op: 'lit', type: f32T, value: 0 } }],
      },
    ],
  };
  it('declares the element struct of an array field before the struct that holds it', () => {
    const holder: ModuleDecl = {
      ...module,
      structs: [
        {
          name: 'Holder',
          fields: [
            { name: 'many', type: { kind: 'array', elem: structT('Elem'), size: 2 } as ShaderType },
          ],
        },
        { name: 'Elem', fields: [{ name: 'v', type: f32T }] },
      ],
      funcs: [
        {
          name: 'h',
          params: [{ name: 'o', type: structT('Holder') }],
          ret: f32T,
          body: [{ s: 'return', expr: { op: 'lit', type: f32T, value: 0 } }],
        },
      ],
    };
    expect(declarations(emitGlslModule(holder), 'struct')).toEqual(['Elem', 'Holder']);
  });
  it('declares the structs a spelled struct holds, however deeply', () => {
    const chain: ModuleDecl = {
      ...module,
      structs: [
        { name: 'Top', fields: [{ name: 'mid', type: structT('Mid') }] },
        { name: 'Mid', fields: [{ name: 'leaf', type: structT('Leaf') }] },
        { name: 'Leaf', fields: [{ name: 'v', type: f32T }] },
      ],
      funcs: [
        {
          name: 'h',
          params: [{ name: 'o', type: structT('Top') }],
          ret: f32T,
          body: [{ s: 'return', expr: { op: 'lit', type: f32T, value: 0 } }],
        },
      ],
    };
    expect(declarations(emitGlslModule(chain), 'struct')).toEqual(['Leaf', 'Mid', 'Top']);
  });
  it('declares a shared field struct once, ahead of the structs that hold it', () => {
    const text = emitGlslModule(module);
    expect(declarations(text, 'struct')).toEqual(['Inner', 'Outer', 'Other']);
  });
});

describe('a helper is defined after every helper it calls', () => {
  const funcs = (...fs: FuncDecl[]): ModuleDecl => ({
    consts: [],
    structs: [],
    bindings: [],
    funcs: fs,
  });
  const prototypes = (text: string): string[] =>
    [...text.matchAll(/^float (\w+)\(float x\);$/gmu)].map((m) => m[1]!);
  const emit = (m: ModuleDecl): string => keepHelpers(() => emitGlslModule(m))();
  it('needs no prototype for a call that follows its definition', () => {
    const text = emit(
      funcs(caller('top', 'leaf'), caller('leaf', 'leaf2'), caller('leaf2', 'top2')),
    );
    expect(prototypes(text)).toEqual([]);
  });
  it('keeps a prototype for the back edge of a recursion, and for it alone', () => {
    const text = emit(funcs(caller('a', 'b'), caller('b', 'a')));
    expect(prototypes(text)).toEqual(['a']);
  });
  it('gives a function that calls itself no prototype', () => {
    expect(prototypes(emit(funcs(caller('self', 'self'))))).toEqual([]);
  });
});
