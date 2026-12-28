import { describe, it, expect } from 'bun:test';
import {
  fn,
  module,
  f64T,
  f32T,
  isF64,
  mat2f64T,
  vec3f64T,
  toF32,
  sqrt,
  abs,
  floor,
  fract,
  round,
  sin,
  cos,
  normalize,
  distance,
  mix,
  max,
  type Expr,
  type ShaderType,
} from '../ir/index.js';
import { fp64Lower } from './fp64-lower.js';

const returned = (m: ReturnType<typeof module>): Expr => {
  const k = fp64Lower(m).funcs.find((f) => f.name === 'k')!;
  const last = k.body[k.body.length - 1]!;
  if (last.s !== 'return' || last.expr === undefined) throw new Error('k does not return');
  return last.expr;
};

const isCall = (e: Expr): e is Extract<Expr, { op: 'call' }> => e.op === 'call';

const isRenorm = (e: Expr): boolean => isCall(e) && /^df64_([vm]\d_)?settle$/.test(e.fn);

const isLiteral = (e: Expr): boolean =>
  e.op === 'lit' ||
  (e.op === 'construct' && e.args.every(isLiteral)) ||
  (e.op === 'member' && isLiteral(e.base));

const argsOf = (e: Expr): readonly Expr[] => {
  if (!isCall(e)) throw new Error('not a call');
  return e.args.filter((x) => !(isCall(x) && x.fn === 'f64Guard'));
};

type Method = Record<string, (x: unknown) => unknown>;
const send = (a: unknown, op: string, b: unknown): unknown => (a as Method)[op]!(b);
const apply = (f: unknown, ...xs: unknown[]): unknown => (f as (...a: unknown[]) => unknown)(...xs);

const scalar = (body: (a: unknown, b: unknown) => unknown): Expr =>
  returned(
    module({
      funcs: [fn('k', { a: f64T, b: f64T }, (p) => body(p.a, p.b) as never)],
    }),
  );

const vector = (body: (a: unknown, b: unknown) => unknown): Expr =>
  returned(
    module({
      funcs: [fn('k', { a: vec3f64T, b: vec3f64T }, (p) => body(p.a, p.b) as never)],
    }),
  );

describe('a raw operand is renormed before a cancelling op, and only before one', () => {
  it('scalar sub and div renorm both raw operands; add and mul renorm neither', () => {
    for (const op of ['sub', 'div'] as const) {
      const e = scalar((a, b) => send(a, op, b));
      expect(argsOf(e).map(isRenorm), op).toEqual([true, true]);
    }
    for (const op of ['add', 'mul'] as const) {
      const e = scalar((a, b) => send(a, op, b));
      expect(argsOf(e).map(isRenorm), op).toEqual([false, false]);
    }
  });

  it('a helper output is not renormed again', () => {
    const e = scalar((a, b) => send(send(a, 'add', b), 'sub', b));
    expect(argsOf(e).map(isRenorm)).toEqual([false, true]);
  });

  it('vec64 sub and div renorm both raw operands; add and mul renorm neither', () => {
    for (const op of ['sub', 'div'] as const) {
      const e = vector((a, b) => send(a, op, b));
      expect(argsOf(e).map(isRenorm), op).toEqual([true, true]);
    }
    for (const op of ['add', 'mul'] as const) {
      const e = vector((a, b) => send(a, op, b));
      expect(argsOf(e).map(isRenorm), op).toEqual([false, false]);
    }
  });

  it('matrix sub renorms both raw operands; add and mul renorm neither', () => {
    const matrix = (op: string): Expr =>
      returned(
        module({
          funcs: [
            fn('k', { a: mat2f64T, b: mat2f64T }, mat2f64T, (p, bb) => {
              bb.ret(send(p.a, op, p.b) as never);
            }),
          ],
        }),
      );
    expect(argsOf(matrix('sub')).map(isRenorm)).toEqual([true, true]);
    for (const op of ['add', 'mul'])
      expect(argsOf(matrix(op)).map(isRenorm), op).toEqual([false, false]);
  });

  it('a power that divides renorms its base; one that multiplies does not', () => {
    const power = (type: ShaderType, by: number): Expr => {
      const base: Expr = { op: 'param', type, name: 'a' };
      const exponent: Expr = { op: 'lit', type: f64T, value: by };
      return returned({
        ...module({ funcs: [fn('k', { a: type }, (p) => p.a as never)] }),
        funcs: [
          {
            name: 'k',
            params: [{ name: 'a', type }],
            ret: type,
            body: [
              {
                s: 'return',
                expr: {
                  op: 'call',
                  type,
                  fn: 'pow',
                  args: [
                    base,
                    isF64(type) ? exponent : { op: 'construct', type, args: [exponent] },
                  ],
                },
              },
            ],
          },
        ],
      });
    };
    const baseOf = (e: Expr): Expr =>
      isCall(e) && !isRenorm(e) ? baseOf(argsOf(e).find((x) => !isLiteral(x))!) : e;
    for (const type of [f64T, vec3f64T]) {
      for (const by of [-3, -2, -1, -0.5])
        expect(isRenorm(baseOf(power(type, by))), `${type.kind} ** ${by}`).toBe(true);
      for (const by of [0.5, 2, 3])
        expect(isRenorm(baseOf(power(type, by))), `${type.kind} ** ${by}`).toBe(false);
    }
  });

  it('scalar fract and round renorm their operand; sqrt, abs and floor do not', () => {
    const cancelling = { fract, round } as const;
    for (const [name, f] of Object.entries(cancelling)) {
      const e = scalar((a) => apply(f, a));
      expect(isRenorm(argsOf(e)[0]!), name).toBe(true);
    }
    const plain = { sqrt, abs, floor } as const;
    for (const [name, f] of Object.entries(plain)) {
      const e = scalar((a) => apply(f, a));
      expect(isRenorm(argsOf(e)[0]!), name).toBe(false);
    }
  });

  it('sin and cos renorm the operand of the reduction', () => {
    for (const [name, f] of Object.entries({ sin, cos })) {
      const [angle] = argsOf(scalar((a) => apply(f, a)));
      expect(argsOf(angle!).map(isRenorm), name).toEqual([true]);
    }
  });

  it('vec64 fract, round, normalize, sin and cos renorm their operand; abs and floor do not', () => {
    const cancelling = { fract, round, normalize, sin, cos } as const;
    for (const [name, f] of Object.entries(cancelling)) {
      const e = vector((a) => apply(f, a));
      expect(isRenorm(argsOf(e)[0]!), name).toBe(true);
    }
    const plain = { abs, floor } as const;
    for (const [name, f] of Object.entries(plain)) {
      const e = vector((a) => apply(f, a));
      expect(isRenorm(argsOf(e)[0]!), name).toBe(false);
    }
  });

  it('mix renorms both ends', () => {
    const k = (a: unknown, b: unknown): Expr =>
      returned(
        module({
          funcs: [
            fn(
              'k',
              { a: a as never, b: b as never, t: f32T },
              (p) => apply(mix, p.a, p.b, p.t) as never,
            ),
          ],
        }),
      );
    for (const T of [f64T, vec3f64T]) {
      const args = argsOf(k(T, T));
      expect(args.slice(0, 2).map(isRenorm), T.kind).toEqual([true, true]);
    }
  });

  it.each([
    ['a raw operand', (a: unknown) => a],
    ['the raw words that max returns', (a: unknown) => apply(max, a, a)],
  ])('distance renorms both operands of its one vector subtraction: %s', (_what, operand) => {
    const e = returned(
      module({
        funcs: [
          fn('k', { a: vec3f64T, b: vec3f64T }, f32T, (p, bb) => {
            bb.ret(toF32(distance(operand(p.a) as typeof p.a, p.b)));
          }),
        ],
      }),
    );
    const subs: Expr[] = [];
    const visit = (x: Expr): void => {
      if (isCall(x)) {
        if (x.fn === 'df64_v3_sub') subs.push(x);
        x.args.forEach(visit);
      }
    };
    visit(e);
    expect(subs).toHaveLength(1);
    for (const s of subs) expect(argsOf(s).map(isRenorm)).toEqual([true, true]);
  });
});
