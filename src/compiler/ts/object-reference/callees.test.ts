import { describe, expect, it } from 'bun:test';
import type { CallExpression, Node } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';
import { calleesOf } from './callees.js';

function callsOf(source: string): readonly CallExpression[] {
  const calls: CallExpression[] = [];
  const visit = (n: Node): void => {
    if (isCallExpression(n)) calls.push(n);
    n.forEachChild(visit);
  };
  visit(parseSourceFile('m.shade.ts', source));
  return calls;
}

describe('calleesOf', () => {
  it('finds the callees of a call once', () => {
    const [ofAFunction, ofAParameter] = callsOf(`
      const twice = (x: f32): f32 => x * 2.;
      function run(f: (x: f32) => f32, x: f32): f32 { return f(x); }
      const y = run(twice, 1.);
    `);
    for (const call of [ofAFunction!, ofAParameter!]) {
      const callees = calleesOf(call);
      expect(callees).toHaveLength(1);
      expect(calleesOf(call)).toBe(callees);
    }
  });

  it('gives a held function that is found only when another holder settles', () => {
    const calls = callsOf(`
      const twice = (x: f32): f32 => x * 2.;
      const apply = (g: (x: f32) => f32, x: f32): f32 => g(x);
      function use(h: (g: (x: f32) => f32, x: f32) => f32, x: f32): f32 { return h(twice, x); }
      const y = use(apply, 1.);
    `);
    const [throughG, throughH] = ['g', 'h'].map((name) =>
      calls.find((c) => c.expression.getText() === name)!,
    );
    expect(calleesOf(throughG!)).toHaveLength(1);
    expect(calleesOf(throughH!)).toHaveLength(1);
  });
});
