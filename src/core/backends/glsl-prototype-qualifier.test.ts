import { describe, it, expect } from 'vitest';
import { emitGlslModule } from 'typeshade';
import { f32T } from 'typeshade/core/ir';
import type { Expr, ModuleDecl, Stmt } from 'typeshade';

const voidT = { kind: 'void' } as const;
const ref = (name: string): Expr => ({ op: 'varref', type: f32T, name });
const param = (name: string): Expr => ({ op: 'param', type: f32T, name });
const callTo = (fn: string): Stmt => ({
  s: 'call',
  expr: { op: 'call', type: voidT, fn, args: [ref('x')] },
});
const inoutHelper = (name: string, body: Stmt[]) => ({
  name,
  params: [{ name: 'p', type: f32T, mode: 'inout' as const }],
  ret: voidT,
  body: [
    { s: 'assign', target: param('p'), expr: param('p') } as Stmt,
    ...body,
  ],
});
const wrap = (funcs: ModuleDecl['funcs']): ModuleDecl => ({
  consts: [],
  structs: [],
  bindings: [],
  funcs,
});

const prototypeOf = (text: string, name: string): string | undefined =>
  new RegExp(`^void ${name}\\(([^)]*)\\);$`, 'm').exec(text)?.[1];
const definitionOf = (text: string, name: string): string | undefined =>
  new RegExp(`^void ${name}\\(([^)]*)\\) \\{`, 'm').exec(text)?.[1];

describe('glsl-es300 — a prototype carries the parameter qualifiers of its definition', () => {
  it('keeps `inout` on the prototype of a function reached by a back edge', () => {
    const text = emitGlslModule(
      wrap([inoutHelper('ping', [callTo('pong')]), inoutHelper('pong', [callTo('ping')])]),
    );
    const protos = ['ping', 'pong'].filter((n) => prototypeOf(text, n) !== undefined);
    expect(protos.length).toBeGreaterThan(0);
    for (const n of protos) expect(prototypeOf(text, n)).toBe(definitionOf(text, n));
  });

  it('keeps `inout` on the prototype when a raw helper forces every prototype', () => {
    const rawHelper = {
      name: 'rawy',
      params: [],
      ret: voidT,
      body: [{ s: 'raw', wgsl: 'let _k = 1.0;', glsl: 'float _k = 1.0;' } as unknown as Stmt],
    };
    const text = emitGlslModule(wrap([rawHelper, inoutHelper('bump', [])]));
    expect(prototypeOf(text, 'bump')).toBe('inout float p');
    expect(definitionOf(text, 'bump')).toBe('inout float p');
  });
});
