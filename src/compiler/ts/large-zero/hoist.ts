import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import { mapChildren } from '../../../core/ir/visit.js';
import type { FreshNames } from './names.js';
import {
  expandedZero,
  isLargeZero,
  LARGE_ZERO_LIMIT,
  largeZeroElement,
  literalCount,
  type LargeZero,
} from './marker.js';

export class ZeroHoist {
  readonly before: Stmt[] = [];
  private readonly settled = new Map<Expr, Expr>();

  constructor(
    private readonly names: FreshNames,
    private readonly uses: ReadonlyMap<Expr, number>,
  ) {}

  expr(e: Expr): Expr {
    if (isLargeZero(e)) return this.bound(e);
    const known = this.settled.get(e);
    if (known !== undefined) return known;
    const out = mapChildren(e, (c) => this.expr(c));
    this.settled.set(e, out);
    return out;
  }

  value(e: Expr): Expr {
    return isLargeZero(e) ? this.zero(e) : this.expr(e);
  }

  private bound(marker: LargeZero): Expr {
    const known = this.settled.get(marker);
    if (known !== undefined) return known;
    const zero = this.zero(marker);
    const shared = (this.uses.get(marker) ?? 0) > 1;
    const out = shared && marker.type.size! <= LARGE_ZERO_LIMIT ? this.bind(zero) : zero;
    this.settled.set(marker, out);
    return out;
  }

  private zero(marker: LargeZero): Expr {
    const elem = this.expr(largeZeroElement(marker));
    if (marker.type.size! > LARGE_ZERO_LIMIT) return expandedZero(marker, elem);
    return expandedZero(marker, literalCount(elem) > 1 ? this.bind(elem) : elem);
  }

  private bind(value: Expr): Expr {
    const name = this.names.make();
    this.before.push({ s: 'let', name, expr: value });
    return { op: 'varref', type: value.type, name };
  }
}
