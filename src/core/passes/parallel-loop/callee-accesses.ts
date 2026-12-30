import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { sourceSpanOf } from '../../ir/span.js';
import { eachExpr } from '../../ir/visit.js';
import { moduleNamesReadBy } from '../memory-reads.js';
import { texelsOf } from './callee-texels.js';
import { exprsOf, rootName, walk } from './statement-walk.js';
import type { Ctx, LoopRefusal } from './types.js';

type IsOwnTexel = (texture: string, coordinate: Expr) => boolean;

export function calleeReading(
  x: Expr & { op: 'call' },
  names: ReadonlySet<string>,
  byName: ReadonlyMap<string, FuncDecl>,
  isOwnTexel: IsOwnTexel = () => false,
): string | undefined {
  const callee = byName.get(x.fn);
  if (callee === undefined) return undefined;
  const loaded = texelsOf(x, byName).flatMap(({ place, isStore, coordinate }) => {
    const root = rootName(place);
    const isOwn = root !== undefined && coordinate !== undefined && isOwnTexel(root, coordinate);
    return root === undefined || isStore || isOwn ? [] : [root];
  });
  return [...loaded, ...moduleNamesReadBy(callee)].find((name) => names.has(name));
}

export interface LoopNames {
  readonly written: ReadonlySet<string>;
  readonly local: ReadonlySet<string>;
  readonly isOwnTexel: IsOwnTexel;
}

export function calleeRefusal(
  body: readonly Stmt[],
  { written, local, isOwnTexel }: LoopNames,
  c: Ctx,
): LoopRefusal | undefined {
  let found: LoopRefusal | undefined;
  walk(body, (st) =>
    exprsOf(st, (e) =>
      eachExpr(e, (x) => {
        if (found !== undefined || x.op !== 'call' || !c.byName.has(x.fn)) return;
        const at = sourceSpanOf(st);
        const name = calleeReading(x, written, c.byName, isOwnTexel);
        if (name !== undefined && !local.has(name))
          found = { rule: 'R4', why: 'callee-reads', callee: x.fn, name, at };
      }),
    ),
  );
  return found;
}

export function calleeStoreRefusal(
  body: readonly Stmt[],
  local: ReadonlySet<string>,
  c: Ctx,
): LoopRefusal | undefined {
  let found: LoopRefusal | undefined;
  walk(body, (st) =>
    exprsOf(st, (e) =>
      eachExpr(e, (x) => {
        if (found !== undefined || x.op !== 'call') return;
        for (const { place, isStore, coordinate } of texelsOf(x, c.byName)) {
          const writes = rootName(place);
          if (isStore && coordinate === undefined && writes !== undefined && !local.has(writes))
            found ??= { rule: 'R5', callee: x.fn, writes, isTexel: true, at: sourceSpanOf(st) };
        }
      }),
    ),
  );
  return found;
}
