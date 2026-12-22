import { describe, it, expect } from 'bun:test';
import { matchExpr, f32, i32, u32, vec4, type Node } from './node.js';
import { f32T, i32T, u32T } from './types.js';
import { emitModule } from '../backends/wgsl.js';
import { lowerModule } from '../passes/match-lower.js';
import {
  scrutI32,
  scrutU32,
  scrutF32,
  moduleFromBody,
  replaceScrutinee,
} from '../testing/match-expr-fixtures.js';

describe('matchExpr — IR construction', () => {
  it('builds an Expr with op=matchExpr, type from default, deterministic case ordering', () => {
    const e = matchExpr(
      i32(0) as Node<'i32'>,
      [
        [0, i32(10)],
        [1, i32(20)],
        [2, i32(30)],
      ],
      i32(99),
    );
    expect(e.expr.op).toBe('matchExpr');
    expect(e.expr.type.kind).toBe('scalar');
    if (e.expr.op === 'matchExpr') {
      expect(e.expr.cases.length).toBe(3);
      expect(e.expr.cases[0]![0]).toBe(0);
      expect(e.expr.cases[2]![0]).toBe(2);
      expect((e.expr.default as { op: string }).op).toBe('lit');
    }
  });

  it('throws on case type mismatch vs default (runtime)', () => {
    expect(() => {
      matchExpr(i32(0) as Node<'i32'>, [[0, vec4(1, 0, 0, 1) as unknown as Node<'i32'>]], i32(99));
    }).toThrow(/\[SD0011\]: matchExpr case type does not match/);
  });

  it('tsc rejects case type mismatch when R is pinned (compile-time gate)', () => {
    expect(() => {
      matchExpr<'u32', 'i32'>(
        u32(0) as Node<'u32'>,
        // @ts-expect-error case Node<'vec4<f32>'> does not satisfy R='i32'
        [[0, vec4(1, 0, 0, 1)]],
        i32(99),
      );
    }).toThrow(/\[SD0011\]: matchExpr case type does not match/);
  });
});

describe('matchExpr — lowerModule pre-emit pass (i32 / u32 scrutinee)', () => {
  it('hoists `var _mr_0` + Stmt.switch with assigns into each case body; i32 scrutinee yields untyped case labels', () => {
    const e = matchExpr(
      i32(0) as Node<'i32'>,
      [
        [0, i32(10)],
        [1, i32(20)],
      ],
      i32(99),
    );
    const mod = moduleFromBody('t_i32', i32T, i32T, [
      { s: 'return', expr: replaceScrutinee(e.expr, scrutI32) },
    ]);
    const lowered = lowerModule(mod);
    const body = lowered.funcs[0]!.body;
    expect(body.length).toBe(3);
    expect(body[0]!.s).toBe('var');
    if (body[0]!.s === 'var') {
      expect(body[0]!.name).toBe('_mr_0');
      expect(body[0]!.type).toEqual(i32T);
    }
    expect(body[1]!.s).toBe('switch');
    if (body[1]!.s === 'switch') {
      expect(body[1]!.scrut.op).toBe('param');
      expect(body[1]!.cases.length).toBe(2);
      const armBody = body[1]!.cases[0]!.body;
      expect(armBody.length).toBe(1);
      expect(armBody[0]!.s).toBe('assign');
      expect(body[1]!.defaultBody).toBeDefined();
      expect(body[1]!.defaultBody!.length).toBe(1);
    }
    expect(body[2]!.s).toBe('return');
    if (body[2]!.s === 'return') {
      expect((body[2]!.expr as { op: string; name?: string }).op).toBe('varref');
      expect((body[2]!.expr as { name?: string }).name).toBe('_mr_0');
    }
  });

  it('u32 scrutinee → emitted WGSL switch carries u32 case labels (`0u`, `1u`)', () => {
    const e = matchExpr(
      u32(0) as Node<'u32'>,
      [
        [0, i32(10)],
        [1, i32(20)],
      ],
      i32(99),
    );
    const mod = moduleFromBody('t_u32', u32T, i32T, [
      { s: 'return', expr: replaceScrutinee(e.expr, scrutU32) },
    ]);
    const wgsl = emitModule(mod);
    expect(wgsl).toMatch(/switch\s+s\s*\{/);
    expect(wgsl).toContain('case 0u: {');
    expect(wgsl).toContain('case 1u: {');
    expect(wgsl).toContain('default: {');
  });
});

describe('matchExpr — non-integer scrutinee cast', () => {
  it('f32 scrutinee → switch scrut wrapped in i32(...)', () => {
    const e = matchExpr(
      f32(0) as Node<'f32'>,
      [
        [0, i32(10)],
        [1, i32(20)],
      ],
      i32(99),
    );
    const mod = moduleFromBody('t_f32', f32T, i32T, [
      { s: 'return', expr: replaceScrutinee(e.expr, scrutF32) },
    ]);
    const lowered = lowerModule(mod);
    const sw = lowered.funcs[0]!.body[1];
    expect(sw!.s).toBe('switch');
    if (sw!.s === 'switch') {
      expect(sw.scrut.op).toBe('call');
      if (sw.scrut.op === 'call') {
        expect(sw.scrut.fn).toBe('i32');
        expect(sw.scrut.args.length).toBe(1);
      }
    }
    const wgsl = emitModule(mod);
    expect(wgsl).toMatch(/switch\s+i32\(s\)/);
  });
});

describe('matchExpr — perf gate (>=10 arms always uses Stmt.switch)', () => {
  it('10-arm match yields a single Stmt.switch with 10 cases (linear-scaling lowering)', () => {
    const cases: ReadonlyArray<readonly [number, Node<'i32'>]> = Array.from(
      { length: 10 },
      (_, k) => [k, i32(k * 10)] as const,
    );
    const e = matchExpr(u32(0) as Node<'u32'>, cases, i32(-1));
    const mod = moduleFromBody('t_ten', u32T, i32T, [
      { s: 'return', expr: replaceScrutinee(e.expr, scrutU32) },
    ]);
    const lowered = lowerModule(mod);
    const body = lowered.funcs[0]!.body;
    expect(body.length).toBe(3);
    expect(body[1]!.s).toBe('switch');
    if (body[1]!.s === 'switch') {
      expect(body[1]!.cases.length).toBe(10);
    }
    const wgsl = emitModule(mod);
    expect(wgsl).not.toMatch(/select\s*\(/);
  });

  it('13-arm match (real OFM landuse shape) reproducibly lowers', () => {
    const cases: ReadonlyArray<readonly [number, Node<'i32'>]> = Array.from(
      { length: 13 },
      (_, k) => [k, i32(k)] as const,
    );
    const e = matchExpr(u32(0) as Node<'u32'>, cases, i32(99));
    const mod = moduleFromBody('t_13', u32T, i32T, [
      { s: 'return', expr: replaceScrutinee(e.expr, scrutU32) },
    ]);
    const wgsl = emitModule(mod);
    expect((wgsl.match(/case \d+u:/g) ?? []).length).toBe(13);
    expect(wgsl).toContain('default: {');
  });
});
