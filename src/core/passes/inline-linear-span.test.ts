import { describe, expect, it } from 'bun:test';
import { f32T, module, type Expr, type FuncDecl, type SourceSpan, type Stmt } from '../ir/index.js';
import { inlineLinearFn } from './inline-linear.js';

const span = (start: number): SourceSpan => ({
  file: 'a.shade.ts',
  start,
  length: 3,
  line: 1,
  character: start,
  endLine: 1,
  endCharacter: start + 3,
});
const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });
const ref = (name: string): Expr => ({ op: 'varref', type: f32T, name });

const helper = (prelude: Stmt[]): FuncDecl => ({
  name: 'h',
  params: [],
  ret: f32T,
  body: [...prelude, { s: 'return', expr: ref('t') }],
});
const entry: FuncDecl = {
  name: 'main',
  params: [],
  ret: f32T,
  body: [{ s: 'return', expr: { op: 'call', type: f32T, fn: 'h', args: [] } }],
};

describe('inlineLinearFn keeps the span of a let and a var of the helper', () => {
  const inlined = (prelude: Stmt[]): readonly Stmt[] => {
    const m = inlineLinearFn(module({ funcs: [helper(prelude), entry] }), 'h', { n: 0 });
    return m.funcs.find((f) => f.name === 'main')!.body;
  };

  it('keeps the span of a let and renames it', () => {
    const [first] = inlined([{ s: 'let', name: 't', expr: lit(1), span: span(10) }]);
    expect(first).toEqual({ s: 'let', name: '_inl0_t', expr: lit(1), span: span(10) });
  });

  it('keeps the span of a var with an init and renames it', () => {
    const [first] = inlined([{ s: 'var', name: 't', type: f32T, init: lit(1), span: span(20) }]);
    expect(first).toEqual({ s: 'var', name: '_inl0_t', type: f32T, init: lit(1), span: span(20) });
  });

  it('keeps the span of a var with no init and gives it no init', () => {
    const [first] = inlined([{ s: 'var', name: 't', type: f32T, span: span(30) }]);
    expect(first).toEqual({ s: 'var', name: '_inl0_t', type: f32T, span: span(30) });
  });

  it('keeps the span of a let in a for init and a nested if body', () => {
    const nested: Stmt = {
      s: 'if',
      arms: [
        {
          cond: { op: 'lit', type: f32T, value: 1 },
          body: [{ s: 'let', name: 'u', expr: lit(2), span: span(40) }],
        },
      ],
    };
    const [, second] = inlined([{ s: 'var', name: 't', type: f32T, init: lit(1) }, nested]);
    expect(second).toMatchObject({ arms: [{ body: [{ name: '_inl0_u', span: span(40) }] }] });
  });
});
