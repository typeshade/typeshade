import type { BinOp } from '../ir/nodes.js';
import type { BinKind } from '../scalar-arith.js';

export function emitScalarBin(
  bop: BinOp,
  a: string,
  b: string,
  kind: BinKind,
  helper: (name: 'intDiv' | 'intRem') => string,
): string {
  if (kind === 'bool') return `((${a} ${bop} ${b}) !== 0)`;
  const int = kind !== 'f32';
  const wrap = (s: string): string => (kind === 'i32' ? `(${s} | 0)` : `(${s} >>> 0)`);
  switch (bop) {
    case '+':
      return int ? wrap(`(${a} + ${b})`) : `(${a} + ${b})`;
    case '-':
      return int ? wrap(`(${a} - ${b})`) : `(${a} - ${b})`;
    case '*':
      return int ? wrap(`Math.imul(${a}, ${b})`) : `(${a} * ${b})`;
    case '/':
      return int ? `${helper('intDiv')}(${a}, ${b}, ${JSON.stringify(kind)})` : `(${a} / ${b})`;
    case '%':
      return int ? `${helper('intRem')}(${a}, ${b}, ${JSON.stringify(kind)})` : `(${a} % ${b})`;
    case '&':
      return kind === 'i32' ? `(${a} & ${b})` : `((${a} & ${b}) >>> 0)`;
    case '|':
      return kind === 'i32' ? `(${a} | ${b})` : `((${a} | ${b}) >>> 0)`;
    case '^':
      return kind === 'i32' ? `(${a} ^ ${b})` : `((${a} ^ ${b}) >>> 0)`;
    case '<<':
      return kind === 'i32' ? `(${a} << ${b})` : `((${a} << ${b}) >>> 0)`;
    case '>>':
      return kind === 'i32' ? `(${a} >> ${b})` : `(${a} >>> ${b})`;
  }
}
