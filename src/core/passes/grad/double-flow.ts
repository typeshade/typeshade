import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { isF64, isMat64, isVec64, type ShaderType } from '../../ir/types.js';
import { isKnownIntrinsic } from '../../intrinsics.js';
import { refuse, shown } from './refusal.js';
import { hasZeroDerivative, isDiffType, rootOf } from './tangent-types.js';

interface Written {
  readonly root: string | undefined;
  readonly value: Expr;
}

const isDouble = (t: ShaderType): boolean => isF64(t) || isVec64(t) || isMat64(t);

const carries = (t: ShaderType): boolean =>
  isDiffType(t) || isDouble(t) || t.kind === 'struct' || t.kind === 'array';

function carriedOperands(e: Expr): readonly Expr[] {
  if (!carries(e.type)) return [];
  switch (e.op) {
    case 'binop':
      return [e.a, e.b];
    case 'unop':
      return [e.a];
    case 'call':
      return e.declRef === undefined && hasZeroDerivative(e.fn) ? [] : e.args;
    case 'member':
    case 'index':
      return [e.base];
    case 'construct':
      return e.args;
    case 'select':
      return [e.ifTrue, e.ifFalse];
    case 'matchExpr':
      return [...e.cases.map(([, x]) => x), e.default];
    default:
      return [];
  }
}

function* writtenValues(body: readonly Stmt[]): Generator<Written> {
  for (const s of body) {
    if (s.s === 'let') yield { root: s.name, value: s.expr };
    else if (s.s === 'var') {
      if (s.init !== undefined) yield { root: s.name, value: s.init };
    } else if (s.s === 'assign' || s.s === 'assignOp')
      yield { root: rootOf(s.target), value: s.expr };
    else if (s.s === 'return') {
      if (s.expr !== undefined) yield { root: undefined, value: s.expr };
    } else if (s.s === 'call') yield { root: undefined, value: s.expr };
    else if (s.s === 'if') {
      for (const arm of s.arms) yield* writtenValues(arm.body);
      if (s.elseBody !== undefined) yield* writtenValues(s.elseBody);
    } else if (s.s === 'for') yield* writtenValues([s.init, s.update, ...s.body]);
    else if (s.s === 'switch') {
      for (const c of s.cases) yield* writtenValues(c.body);
      if (s.defaultBody !== undefined) yield* writtenValues(s.defaultBody);
    }
  }
}

class DoubleFlow {
  private readonly visited = new Set<string>();

  constructor(
    private readonly funcs: ReadonlyMap<string, FuncDecl>,
    private readonly ownAdjoint: ReadonlySet<string>,
  ) {}

  visit(f: FuncDecl, params: readonly string[]): void {
    const key = `${f.name}(${params.join()})`;
    if (params.length === 0 || this.visited.has(key) || this.ownAdjoint.has(f.name)) return;
    this.visited.add(key);
    const active = new Set(params);
    const depends = (e: Expr): boolean =>
      e.op === 'param' || e.op === 'varref' ? active.has(e.name) : carriedOperands(e).some(depends);
    const values = [...writtenValues(f.body)];
    for (let known = -1; known !== active.size;) {
      known = active.size;
      for (const { root, value } of values)
        if (root !== undefined && depends(value)) active.add(root);
    }
    for (const { value } of values) this.check(f, value, depends);
  }

  private check(f: FuncDecl, e: Expr, depends: (x: Expr) => boolean): void {
    const callee =
      e.op === 'call' && !(e.declRef === undefined && isKnownIntrinsic(e.fn))
        ? this.funcs.get(e.fn)
        : undefined;
    for (const x of carriedOperands(e)) {
      if (callee === undefined && isDiffType(e.type) && isDouble(x.type) && depends(x))
        throw refuse(
          `"${f.name}" converts a value that depends on the parameter from ${shown(x.type)} to ${shown(e.type)}; grad carries a derivative through f32, float-vector and float-matrix values only`,
        );
      this.check(f, x, depends);
    }
    if (callee !== undefined && e.op === 'call')
      this.visit(
        callee,
        callee.params.filter((_, i) => depends(e.args[i]!)).map((p) => p.name),
      );
  }
}

export function refuseDoubleFlow(
  m: ModuleDecl,
  fn: string,
  wrt: readonly string[],
  ownAdjoint: readonly string[],
): void {
  const f = m.funcs.find((g) => g.name === fn);
  const typeOf = new Map(f?.params.map((p) => [p.name, p.type]));
  if (f === undefined || !isDiffType(f.ret)) return;
  if (!wrt.every((name) => typeOf.has(name) && isDiffType(typeOf.get(name)!))) return;
  new DoubleFlow(new Map(m.funcs.map((g) => [g.name, g])), new Set(ownAdjoint)).visit(f, wrt);
}
