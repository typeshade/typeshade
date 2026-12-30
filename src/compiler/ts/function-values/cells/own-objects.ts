// Implements: Rule 8.17, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { optionalInner } from '../../optional/registry.js';
import { isValueType } from '../../object-type.js';
import { isFunctionValue } from '../registry.js';
import { calledFunction } from './called.js';
import { isFresh, type Program } from './by-index.js';
import { rootName } from './objects.js';

const carriesAnObject = (type: ShaderType): boolean =>
  !isValueType(type) || isFunctionValue(optionalInner(type) ?? type);

function isOwnObject(program: Program, e: Expr): boolean {
  return isFresh(program, e) && (e.op !== 'call' || e.args.every((a) => !carriesAnObject(a.type)));
}

function perhapsOwn(program: Program, f: FuncDecl): Set<string> {
  const own = new Set(f.params.map((p) => p.name));
  const shared = new Set<string>();
  const put = (name: string, value: Expr | undefined): void => {
    (value === undefined || isOwnObject(program, value) ? own : shared).add(name);
  };
  const walk = (s: Stmt): void => {
    if (s.s === 'let') put(s.name, s.expr);
    if (s.s === 'var') put(s.name, s.init);
    if (s.s === 'assign' && (s.target.op === 'varref' || s.target.op === 'param'))
      put(s.target.name, s.expr);
    eachStmtExpr(s, () => {}, walk);
  };
  f.body.forEach(walk);
  for (const name of shared) own.delete(name);
  return own;
}

export type OwnObjects = ReadonlyMap<FuncDecl, ReadonlySet<string>>;

export function ownObjects(
  program: Program,
  owner: FuncDecl,
  running: readonly FuncDecl[],
): OwnObjects {
  const own = new Map(running.map((f) => [f, perhapsOwn(program, f)]));
  for (const p of owner.params) own.get(owner)!.delete(p.name);
  for (let shrank = true; shrank;) {
    shrank = false;
    const pass = (from: ReadonlySet<string>, x: Extract<Expr, { op: 'call' }>): void => {
      const callee = program.funcs.get(calledFunction(x) ?? '');
      const theirs = callee === undefined ? undefined : own.get(callee);
      x.args.forEach((a, i) => {
        const name = callee?.params[i]?.name;
        if (name === undefined || theirs?.has(name) !== true) return;
        if (from.has(rootName(a) ?? '') || isOwnObject(program, a)) return;
        theirs.delete(name);
        shrank = true;
      });
    };
    for (const [f, mine] of own) {
      const walk = (s: Stmt): void =>
        eachStmtExpr(
          s,
          (e) =>
            eachExpr(e, (x) => {
              if (x.op === 'call') pass(mine, x);
            }),
          walk,
        );
      f.body.forEach(walk);
    }
  }
  return own;
}
