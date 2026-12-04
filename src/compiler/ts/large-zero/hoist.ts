import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { typeKey } from '../../../core/ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../../core/ir/visit.js';
import {
  expandedZero,
  isLargeZero,
  LARGE_ZERO_LIMIT,
  largeZeroElement,
  literalCount,
  type LargeZero,
} from './marker.js';
import { FreshNames, namesOf } from './names.js';

function usesByType(f: FuncDecl): Map<string, number> {
  const uses = new Map<string, number>();
  f.body.forEach((s) =>
    eachStmtExpr(s, (e) =>
      eachExpr(e, (x) => {
        if (isLargeZero(x)) uses.set(typeKey(x.type), (uses.get(typeKey(x.type)) ?? 0) + 1);
      }),
    ),
  );
  return uses;
}

export class ZeroHoist {
  readonly top: Stmt[] = [];
  private readonly names: FreshNames;
  private readonly uses: ReadonlyMap<string, number>;
  private readonly settled = new Map<Expr, Expr>();
  private readonly shared = new Map<string, Expr>();

  constructor(f: FuncDecl) {
    this.names = new FreshNames(namesOf(f));
    this.uses = usesByType(f);
  }

  expr(e: Expr): Expr {
    if (isLargeZero(e)) return this.zero(e);
    const known = this.settled.get(e);
    if (known !== undefined) return known;
    const out = mapChildren(e, (c) => this.expr(c));
    this.settled.set(e, out);
    return out;
  }

  private zero(marker: LargeZero): Expr {
    const key = typeKey(marker.type);
    const known = this.shared.get(key);
    if (known !== undefined) return known;
    const elem = this.expr(largeZeroElement(marker));
    if (marker.type.size! > LARGE_ZERO_LIMIT) return expandedZero(marker, elem);
    const list = expandedZero(marker, literalCount(elem) > 1 ? this.bind(elem) : elem);
    if ((this.uses.get(key) ?? 0) < 2) return list;
    const out = this.bind(list);
    this.shared.set(key, out);
    return out;
  }

  private bind(value: Expr): Expr {
    const name = this.names.make();
    this.top.push({ s: 'let', name, expr: value });
    return { op: 'varref', type: value.type, name };
  }
}
