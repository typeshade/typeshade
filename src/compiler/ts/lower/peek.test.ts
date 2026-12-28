import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Expression } from 'typescript/ast';
import { isExpressionStatement } from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import { f32T, i32T } from '../../../core/ir/types.js';
import { LoweringScope } from '../context.js';
import { parseSourceFile } from '../program/source-file.js';
import { lowerDispatch } from './dispatch.js';
import { peek } from './peek.js';

const sourceFile = parseSourceFile('a.shade.ts', 'h();');
const [statement] = sourceFile.statements;
if (statement === undefined || !isExpressionStatement(statement)) throw new Error('no statement');
const node: Expression = statement.expression;

const callOf = (fn: string): Expr => ({ op: 'call', type: i32T, fn, args: [] });

const movingScope = (init: () => Expr = () => callOf('h')): LoweringScope =>
  new LoweringScope(undefined, undefined, {
    ...lowerDispatch,
    expression: (at, _file, scope) => {
      scope.setChainAlias(at, () => callOf('alias'));
      scope.defineTemp('_at', i32T);
      return scope.hoistTemp('_opt', init(), at);
    },
  });

const lower = (scope: LoweringScope): Expr | undefined =>
  scope.lower.expression(node, sourceFile, scope, []);

describe('a lowering that only asks for a type (#2896)', () => {
  it('gives the type, and leaves no statement, no name and no alias', () => {
    const scope = movingScope();
    expect(peek(node, sourceFile, scope)?.type).toEqual(i32T);
    expect(scope.hoistMark()).toBe(0);
    expect(scope.chainAlias(node)).toBeUndefined();
    expect(scope.resolveIr('_opt')).toBeUndefined();
    expect(scope.defineTemp('_at', i32T)).toBe('_at');
    expect(scope.defineTemp('_opt', i32T)).toBe('_opt');
  });

  it('keeps what was there before it', () => {
    const scope = movingScope();
    const kept = scope.hoistTemp('_opt', callOf('before'), callOf('before'));
    scope.setChainAlias(node, () => kept);
    peek(node, sourceFile, scope);
    expect(scope.hoistMark()).toBe(1);
    expect(scope.chainAlias(node)?.()).toBe(kept);
    expect(scope.resolveIr('_opt')).toBeDefined();
  });

  it('takes back its traces when the lowering throws', () => {
    const scope = movingScope(() => {
      throw new Error('lost');
    });
    expect(() => peek(node, sourceFile, scope)).toThrow('lost');
    expect(scope.chainAlias(node)).toBeUndefined();
    expect(scope.defineTemp('_at', i32T)).toBe('_at');
  });

  it('is the only reader of the abstract constants that peeks', () => {
    const root = fileURLToPath(new URL('../', import.meta.url));
    const users = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .filter((f) => readFileSync(join(root, f), 'utf8').includes('peekingReads('))
      .map((f) => relative(root, join(root, f)).replaceAll('\\', '/'))
      .sort();
    expect(users).toEqual(['lower/peek.ts']);
  });
});

describe('an expression that is lowered again in one statement (#2896)', () => {
  it('reads the statement that it moved before', () => {
    const scope = movingScope();
    expect(lower(scope)).toEqual(lower(scope)!);
    expect(scope.takeHoisted(0)).toHaveLength(1);
  });

  it('moves another statement when the first one was taken, or when it moves another value', () => {
    let calls = 0;
    const scope = movingScope(() => callOf(calls++ < 2 ? 'h' : 'other'));
    lower(scope);
    expect(scope.takeHoisted(0)).toHaveLength(1);
    lower(scope);
    lower(scope);
    expect(scope.takeHoisted(0)).toHaveLength(2);
  });

  it('moves one branch for a choice whose arms move a call, under any names', () => {
    const scope = movingScope();
    const choose = (): Expr => {
      const mark = scope.hoistMark();
      const arm = scope.hoistTemp('_opt', callOf('g'), node);
      return scope.selectWithSetup(node, callOf('b'), arm, callOf('z'), scope.takeHoisted(mark));
    };
    expect(choose()).toEqual(choose());
    expect(scope.takeHoisted(0)).toHaveLength(2);
  });

  it('keeps two moves of one place that differ in their type', () => {
    const scope = movingScope();
    const lit = (type: typeof i32T | typeof f32T): Expr => ({ op: 'lit', type, value: 1 });
    scope.hoistTemp('_arg', lit(i32T), node);
    scope.hoistTemp('_arg', lit(f32T), node);
    expect(scope.hoistMark()).toBe(2);
  });
});
