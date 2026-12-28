import type { Expr, FuncDecl, ModuleDecl, ReadonlyNode, ShaderType } from '../ir/index.js';
import { construct, f32T, fn, Node } from '../ir/index.js';
import { mapModuleExprs } from '../passes/opt/ir-transform.js';

type Word = ReadonlyNode<'f32'>;

const VECTORS = ([2, 3, 4] as const).map((n): ShaderType => ({ kind: 'vec', n, elem: 'f32' }));

const lanesOf = (t: ShaderType): number =>
  t.kind === 'scalar' && t.scalar === 'f32' ? 1 : t.kind === 'vec' && t.elem === 'f32' ? t.n : 0;

function lanewise(name: string, type: ShaderType, lane: (x: Word) => Word): FuncDecl {
  return fn(name, { x: type }, ({ x }): ReadonlyNode => {
    const lanes = lanesOf(type);
    if (lanes === 1) return lane(x as Word);
    const laneOf = (i: number): Word =>
      new Node({ op: 'member', type: f32T, base: x.expr, field: 'xyzw'[i]! });
    return construct(
      type,
      Array.from({ length: lanes }, (_, i) => lane(laneOf(i))),
    );
  }).decl;
}

export function withEachResult(
  m: ModuleDecl,
  name: string,
  isTaken: (e: Expr) => boolean,
  lane: (x: Word) => Word,
): ModuleDecl {
  const mapped = mapModuleExprs(m, (e) => {
    const lanes = lanesOf(e.type);
    if (lanes === 0 || !isTaken(e)) return e;
    return { op: 'call', type: e.type, fn: `${name}${lanes}`, args: [e] };
  });
  const helpers = [f32T, ...VECTORS].map((t) => lanewise(`${name}${lanesOf(t)}`, t, lane));
  return { ...mapped, funcs: [...helpers, ...mapped.funcs] };
}
