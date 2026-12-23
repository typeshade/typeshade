import { f64T, type Expr, type ShaderType, type Stmt } from '../../ir/index.js';
import { absolute, sampled, UNIT_SIZED, type F64Form } from './form.js';

type Bop = '+' | '-' | '*';
type Body = (a: Expr, b: Expr, c: Expr, d: Expr) => readonly Stmt[];

export function productSums(type: ShaderType, prefix = ''): readonly F64Form[] {
  const joins =
    (bop: Bop) =>
    (a: Expr, b: Expr): Expr => ({ op: 'binop', type, bop, a, b });
  const [plus, minus, times] = [joins('+'), joins('-'), joins('*')];
  const twice = (x: Expr): Expr => times({ op: 'lit', type: f64T, value: 2 }, x);
  const named = (name: string): Expr => ({ op: 'varref', type, name });
  const holds = (name: string, expr: Expr): Stmt => ({ s: 'let', name, expr });
  const adds = (bop: Bop, expr: Expr): Stmt => ({
    s: 'assignOp',
    bop,
    target: named('s'),
    expr,
  });
  const gives = (expr: Expr): Stmt => ({ s: 'return', expr });

  const bodies: Readonly<Record<string, Body>> = {
    product_plus: (a, b, c) => [gives(plus(times(a, b), c))],
    minus_product: (a, b, c) => [gives(minus(c, times(a, b)))],
    products_apart: (a, b, c, d) => [gives(minus(times(a, b), times(c, d)))],
    squares_apart: (a, b, c) => [gives(plus(minus(times(a, a), times(b, b)), c))],
    twice_product_plus: (a, b, c) => [gives(plus(times(twice(a), b), c))],
    named_products: (a, b, c, d) => [
      holds('p', times(a, b)),
      holds('q', times(c, d)),
      gives(plus(minus(twice(named('p')), named('q')), a)),
    ],
    accumulated_products: (a, b, c, d) => [
      { s: 'var', name: 's', type, init: a },
      adds('+', times(b, c)),
      adds('-', times(c, d)),
      gives(named('s')),
    ],
  };
  return Object.entries(bodies).map(([name, body]) => ({
    name: `${prefix}${name}`,
    params: [type, type, type, type],
    ret: type,
    body: ([a, b, c, d]) => body(a!, b!, c!, d!),
    sample: (random) => Array.from({ length: 4 }, () => sampled(type, UNIT_SIZED, random)),
    within: absolute(41),
  }));
}
