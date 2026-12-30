import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import type { Expr, ModuleDecl, Stmt } from '../ir/nodes.js';
import { readLocalsInPlace } from './local-places.js';

const { module } = bothTake(`"use typeshade";
class P { x: f32 = 0.; }
declare const out: storage<array<f32>>;
function bump(p: P, by: f32): void { p.x += by; }
@compute([1]) export function main(): void {
  const ps: array<P, 2> = [new P(), new P()];
  bump(ps[0], 1.);
  out[0] = ps[1].x;
}`).result;

const main = module.funcs.find((f) => f.name === 'main')!;
const callAt = main.body.findIndex((s) => s.s === 'call');
const stored = main.body[callAt + 1] as Stmt & { s: 'assign'; expr: Expr & { op: 'member' } };
const element = stored.expr.base as Expr & { op: 'index' };

function withCopyOf(index: number): ModuleDecl {
  const idx = { ...element.idx, value: index } as Expr;
  const copy: Stmt = { s: 'let', name: 'q', expr: { ...element, idx } };
  const base: Expr = { op: 'varref', name: 'q', type: element.type };
  const read: Stmt = { ...stored, expr: { ...stored.expr, base } };
  const body = [...main.body.slice(0, callAt), copy, main.body[callAt]!, read];
  return { ...module, funcs: module.funcs.map((f) => (f === main ? { ...f, body } : f)) };
}

const copiesLeft = (m: ModuleDecl): number =>
  readLocalsInPlace(m)
    .funcs.find((f) => f.name === 'main')!
    .body.filter((s) => s.s === 'let' && s.name === 'q').length;

describe('a copy of an element, before a call that writes an element through a parameter', () => {
  it('stays where the call writes the element', () => {
    expect(copiesLeft(withCopyOf(0))).toBe(1);
  });

  it('is read in place where the call writes another element', () => {
    expect(copiesLeft(withCopyOf(1))).toBe(0);
  });
});
