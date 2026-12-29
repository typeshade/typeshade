import type { ModuleDecl, ShaderType, Stmt, StructDecl } from '../../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../../ir/visit.js';
import { fnWrites, type FnWrites } from '../../effects.js';
import { isHandle } from '../../gl-compute/textures.js';
import { exprNodeCount } from './body.js';
import type { ForStmt } from './trip-count.js';

export interface ExpandedSizes {
  readonly funcs: ReadonlyMap<string, number>;
  readonly structs: ReadonlyMap<string, StructDecl>;
}

export const MAX_EXPANDED_NODES = 512;

const sizesByTable = new WeakMap<FnWrites, ExpandedSizes>();

export function expandedSizes(m: ModuleDecl): ExpandedSizes {
  const table = fnWrites(m);
  const known = sizesByTable.get(table);
  if (known !== undefined) return known;
  const bodies = new Map(m.funcs.map((f) => [f.name, f.body]));
  const sizes = new Map<string, number>();
  const sizeOf = (name: string): number => {
    const size = sizes.get(name);
    if (size !== undefined) return size;
    const body = bodies.get(name);
    if (body === undefined) return 0;
    sizes.set(name, 0);
    const counted = exprNodeCount(body, sizeOf);
    sizes.set(name, counted);
    return counted;
  };
  for (const name of bodies.keys()) sizeOf(name);
  const expanded = { funcs: sizes, structs: new Map(m.structs.map((s) => [s.name, s])) };
  sizesByTable.set(table, expanded);
  return expanded;
}

function holdsHandle(t: ShaderType, structs: ExpandedSizes['structs']): boolean {
  if (t.kind === 'array') return holdsHandle(t.elem, structs);
  if (t.kind !== 'struct') return isHandle(t);
  return structs.get(t.name)?.fields.some((f) => holdsHandle(f.type, structs)) ?? false;
}

// Why: GLSL ES 3.00 indexes samplers by a constant only and puts none into a list or a struct, and ANGLE on Direct3D takes
// each derivative as 0 in a loop that holds a return or a discard.
function needsItsCopies(body: readonly Stmt[], structs: ExpandedSizes['structs']): boolean {
  let found = false;
  const walk = (s: Stmt): void => {
    found ||= s.s === 'return' || s.s === 'discard';
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          found ||= !isHandle(x.type) && holdsHandle(x.type, structs);
        }),
      walk,
    );
  };
  body.forEach(walk);
  return found;
}

export function tooLargeToCopy(s: ForStmt, turns: number, sizes: ExpandedSizes): boolean {
  if (turns < 2 || needsItsCopies(s.body, sizes.structs)) return false;
  return turns * exprNodeCount(s.body, (fn) => sizes.funcs.get(fn) ?? 0) > MAX_EXPANDED_NODES;
}
