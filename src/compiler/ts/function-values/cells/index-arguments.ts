// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { u32T } from '../../../../core/ir/types.js';
import { mapChildren, mapStmtExpr } from '../../../../core/ir/visit.js';
import { isReadAtCall, readAtCall } from '../../sequence/moved.js';
import { calledFunction } from './called.js';
import { cellIndexName, freeName, nameCellIndexes, namesIn } from './index-names.js';
import { cellKinds, cellRead, type CellKind } from './registry.js';

type Call = Extract<Expr, { op: 'call' }>;

interface CellPlace {
  readonly kind: CellKind;
  readonly at: Expr | undefined;
}

function cellPlace(kinds: readonly CellKind[], e: Expr): CellPlace | undefined {
  let root = e;
  while (root.op === 'member' || root.op === 'index') root = root.base;
  const kind =
    root.op === 'varref'
      ? kinds.find((k) => k.arrayName === (root as { name: string }).name)
      : undefined;
  if (kind === undefined) return undefined;
  const cell = kind.box === undefined ? e : e.op === 'member' ? e.base : undefined;
  return { kind, at: cell?.op === 'index' && cell.base === root ? cell.idx : undefined };
}

export const isWholeCell = (e: Expr): boolean => cellPlace(cellKinds(), e)?.at !== undefined;

export interface IndexedFunctions {
  readonly funcs: readonly FuncDecl[];
  readonly added: readonly FuncDecl[];
}

interface Variant {
  readonly of: FuncDecl;
  readonly at: ReadonlyMap<number, CellKind>;
  readonly name: string;
  body?: FuncDecl;
}

class IndexArguments {
  private readonly kinds = cellKinds();
  private readonly byName: ReadonlyMap<string, FuncDecl>;
  private readonly variants = new Map<string, Variant>();
  private readonly plain = new Set<string>();

  constructor(
    private readonly funcs: readonly FuncDecl[],
    private readonly kept: ReadonlySet<string>,
  ) {
    this.byName = new Map(funcs.map((f) => [f.name, f]));
  }

  private sharedCells(x: Call, callee: FuncDecl): Map<number, CellKind> {
    const places = callee.params.flatMap((p, i) => {
      const place =
        p.mode === 'inout' && x.args[i] !== undefined
          ? cellPlace(this.kinds, x.args[i])
          : undefined;
      return place === undefined ? [] : [{ i, ...place }];
    });
    const shared = places.filter((p) => {
      const same = places.filter((q) => q.kind === p.kind);
      return same.length > 1 && same.every((q) => q.at !== undefined);
    });
    return new Map(shared.map((p) => [p.i, p.kind]));
  }

  private variantOf(callee: FuncDecl, at: ReadonlyMap<number, CellKind>): Variant {
    const key = `${callee.name}:${[...at.keys()].join()}`;
    let variant = this.variants.get(key);
    if (variant === undefined) {
      this.variants.set(key, (variant = { of: callee, at, name: `#${key}` }));
      const held = new Map([...at].map(([i, kind]) => [callee.params[i]!.name, kind]));
      const params = callee.params.map((p, i) =>
        at.has(i) ? { name: cellIndexName(p.name), type: u32T } : p,
      );
      variant.body = nameCellIndexes(this.rewrite({ ...callee, params }, held));
    }
    return variant;
  }

  private rewrite(f: FuncDecl, held: ReadonlyMap<string, CellKind>): FuncDecl {
    const read = (e: Expr): Expr => {
      const inner = mapChildren(e, read);
      if (inner.op === 'varref' || inner.op === 'param') {
        const kind = held.get(inner.name);
        if (kind === undefined) return inner;
        const place = cellRead(kind.type, {
          op: 'varref',
          type: u32T,
          name: cellIndexName(inner.name),
        });
        return isReadAtCall(e) ? readAtCall(place) : place;
      }
      const callee = this.byName.get(calledFunction(inner) ?? '');
      if (inner.op !== 'call' || callee === undefined) return inner;
      const at = this.sharedCells(inner, callee);
      if (at.size === 0) {
        if (callee.name !== f.name) this.plain.add(callee.name);
        return inner;
      }
      const args = inner.args.map((a, i) => (at.has(i) ? cellPlace(this.kinds, a)!.at! : a));
      return { ...inner, args, fn: this.variantOf(callee, at).name };
    };
    const stmt = (s: Stmt): Stmt => mapStmtExpr(s, read, stmt);
    return { ...f, body: f.body.map(stmt) };
  }

  apply(declared: Iterable<string>): IndexedFunctions {
    const callers = this.funcs.map((f) => this.rewrite(f, new Map()));
    if (this.variants.size === 0) return { funcs: [...this.funcs], added: [] };
    const taken = new Set([...declared, ...this.funcs.flatMap((f) => [f.name, ...namesIn(f)])]);
    const all = [...this.variants.values()];
    const replaces = (v: Variant): boolean =>
      !this.plain.has(v.of.name) &&
      !this.kept.has(v.of.name) &&
      all.filter((w) => w.of === v.of).length === 1;
    const given = new Map(
      all.map((v) => [v.name, replaces(v) ? v.of.name : freeName(`${v.of.name}_cells`, taken)]),
    );
    const bodyOf = (v: Variant): FuncDecl =>
      calling({ ...v.body!, name: given.get(v.name)! }, given);
    return {
      funcs: this.funcs.map((f, i) => {
        const instead = all.find((v) => v.of === f && replaces(v));
        return instead === undefined ? calling(callers[i]!, given) : bodyOf(instead);
      }),
      added: all.filter((v) => !replaces(v)).map(bodyOf),
    };
  }
}

function calling(f: FuncDecl, given: ReadonlyMap<string, string>): FuncDecl {
  const expr = (e: Expr): Expr => {
    const inner = mapChildren(e, expr);
    const fn = inner.op === 'call' ? given.get(inner.fn) : undefined;
    return fn === undefined ? inner : ({ ...inner, fn } as Expr);
  };
  const stmt = (s: Stmt): Stmt => mapStmtExpr(s, expr, stmt);
  return { ...f, body: f.body.map(stmt) };
}

export const takeIndexes = (
  funcs: readonly FuncDecl[],
  kept: ReadonlySet<string>,
  declared: Iterable<string>,
): IndexedFunctions => new IndexArguments(funcs, kept).apply(declared);
