import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { DERIVATIVE_INTRINSICS } from '../../intrinsics.js';
import { eachOperand } from '../access.js';
import type { NonUniformSource, ParamWrite, Summary, ReturnDeps } from './types.js';
import { targetIndices, rootVarref } from './places.js';

const sameSet = (a: ReadonlySet<number>, b: ReadonlySet<number>): boolean =>
  a.size === b.size && [...a].every((x) => b.has(x));

const sameSummary = (a: Summary, b: Summary | undefined): boolean =>
  b !== undefined &&
  a.nonUniform === b.nonUniform &&
  sameSet(a.params, b.params) &&
  a.writes.size === b.writes.size &&
  [...a.writes].every(([i, w]) => {
    const other = b.writes.get(i);
    return (
      other !== undefined && other.nonUniform === w.nonUniform && sameSet(w.params, other.params)
    );
  });

function returnDepsOf(
  f: FuncDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  known: ReturnDeps,
  readsNonUniformSpace: (name: string) => boolean,
): Summary {
  const positionOf = new Map(f.params.map((p, i) => [p.name, i]));
  const localDeps = new Map<string, Set<number>>();
  const result = new Set<number>();
  let resultNonUniform: NonUniformSource | undefined;
  let controlNonUniform: NonUniformSource | undefined;
  const localNonUniform = new Map<string, NonUniformSource>();
  let sawNonUniform: NonUniformSource | undefined;
  const written = new Set<string>();
  for (const [name, i] of positionOf)
    if (f.params[i]!.mode === 'inout') localDeps.set(name, new Set([i]));

  const depsOf = (e: Expr): Set<number> => {
    const acc = new Set<number>();
    const visit = (x: Expr): void => {
      if (x.op === 'param') {
        const i = positionOf.get(x.name);
        if (i !== undefined) acc.add(i);
        return;
      }
      if (x.op === 'varref') {
        if (readsNonUniformSpace(x.name)) sawNonUniform ??= 'memory';
        sawNonUniform ??= localNonUniform.get(x.name);
        for (const d of localDeps.get(x.name) ?? []) acc.add(d);
        return;
      }
      if (x.op === 'call' && x.declRef === undefined && DERIVATIVE_INTRINSICS.has(x.fn))
        sawNonUniform ??= 'derivative';
      if (x.op === 'call' && byName.has(x.fn)) {
        const summary = known.get(x.fn);
        if (summary !== undefined) {
          sawNonUniform ??= summary.nonUniform;
          x.args.forEach((a, i) => {
            if (summary.params.has(i)) visit(a);
          });
          return;
        }
      }
      eachOperand(x, (c, access) => {
        if (access !== 'length') visit(c);
      });
    };
    visit(e);
    return acc;
  };

  const readOf = (e: Expr): { deps: Set<number>; nonUniform: NonUniformSource | undefined } => {
    sawNonUniform = undefined;
    const deps = depsOf(e);
    return { deps, nonUniform: sawNonUniform };
  };

  const grow = (name: string, deps: Iterable<number>): void => {
    const prior = localDeps.get(name) ?? new Set<number>();
    for (const d of deps) prior.add(d);
    localDeps.set(name, prior);
  };

  const mark = (name: string, source: NonUniformSource | undefined): void => {
    if (source !== undefined && !localNonUniform.has(name)) localNonUniform.set(name, source);
  };

  const branchOn = (cond: { nonUniform: NonUniformSource | undefined }): void => {
    resultNonUniform ??= cond.nonUniform;
    controlNonUniform ??= cond.nonUniform;
  };

  const growArguments = (e: Expr, control: ReadonlySet<number>): void =>
    eachExpr(e, (x) => {
      if (x.op !== 'call') return;
      for (const [at, write] of known.get(x.fn)?.writes ?? []) {
        const root = x.args[at] && rootVarref(x.args[at]);
        if (root === undefined) continue;
        written.add(root);
        const sources = [...write.params].flatMap((i) => (x.args[i] ? [readOf(x.args[i])] : []));
        grow(root, [...control, ...sources.flatMap((r) => [...r.deps])]);
        mark(root, write.nonUniform ?? sources.find((r) => r.nonUniform)?.nonUniform);
      }
    });

  const walk = (stmts: readonly Stmt[], control: ReadonlySet<number>): void => {
    for (const s of stmts) {
      eachStmtExpr(
        s,
        (e) => growArguments(e, control),
        () => undefined,
      );
      switch (s.s) {
        case 'let': {
          const r = readOf(s.expr);
          grow(s.name, r.deps);
          mark(s.name, r.nonUniform);
          break;
        }
        case 'var': {
          if (s.init) {
            const r = readOf(s.init);
            grow(s.name, r.deps);
            mark(s.name, r.nonUniform);
          }
          break;
        }
        case 'assign':
        case 'assignOp': {
          const root = rootVarref(s.target);
          if (root !== undefined) {
            const value = readOf(s.expr);
            const indices = targetIndices(s.target).map(readOf);
            grow(root, [...value.deps, ...control, ...indices.flatMap((i) => [...i.deps])]);
            written.add(root);
            mark(root, value.nonUniform ?? indices.find((i) => i.nonUniform)?.nonUniform);
          }
          break;
        }
        case 'return': {
          if (s.expr) {
            const r = readOf(s.expr);
            for (const d of r.deps) result.add(d);
            resultNonUniform ??= r.nonUniform;
          }
          for (const d of control) result.add(d);
          break;
        }
        case 'if': {
          const all = new Set<number>(control);
          for (const arm of s.arms) {
            const c = readOf(arm.cond);
            branchOn(c);
            for (const d of c.deps) all.add(d);
            walk(arm.body, new Set([...control, ...c.deps]));
          }
          if (s.elseBody) walk(s.elseBody, all);
          break;
        }
        case 'for': {
          walk([s.init], control);
          const loopCond = readOf(s.cond);
          branchOn(loopCond);
          const inner = new Set([
            ...control,
            ...loopCond.deps,
            ...exitConditions(s.body, LOOP_JUMPS).flatMap((c) => [...depsOf(c)]),
          ]);
          walk(s.body, inner);
          walk([s.update], inner);
          break;
        }
        case 'switch': {
          const scrut = readOf(s.scrut);
          branchOn(scrut);
          const inner = new Set([...control, ...scrut.deps]);
          const caseControl = (body: readonly Stmt[]): Set<number> =>
            new Set([
              ...inner,
              ...exitConditions(body, SWITCH_JUMPS).flatMap((c) => [...depsOf(c)]),
            ]);
          for (const cs of s.cases) walk(cs.body, caseControl(cs.body));
          if (s.defaultBody) walk(s.defaultBody, caseControl(s.defaultBody));
          break;
        }
        default:
          break;
      }
    }
  };

  const size = (): number =>
    [...localDeps.values()].reduce((n, v) => n + v.size, 0) +
    result.size +
    localNonUniform.size +
    written.size +
    (resultNonUniform ? 1 : 0) +
    (controlNonUniform ? 1 : 0);
  for (let i = 0; i <= f.body.length + 2; i++) {
    const before = size();
    walk(f.body, new Set());
    if (size() === before) break;
  }
  const writes = new Map<number, ParamWrite>();
  f.params.forEach((p, i) => {
    if (p.mode !== 'inout' || !written.has(p.name)) return;
    writes.set(i, {
      params: localDeps.get(p.name) ?? new Set(),
      nonUniform: localNonUniform.get(p.name) ?? controlNonUniform,
    });
  });
  return { params: result, nonUniform: resultNonUniform, writes };
}

const LOOP_JUMPS: ReadonlySet<Stmt['s']> = new Set(['break', 'continue']);
const SWITCH_JUMPS: ReadonlySet<Stmt['s']> = new Set(['break']);

function exitConditions(body: readonly Stmt[], jumps: ReadonlySet<Stmt['s']>): Expr[] {
  const out: Expr[] = [];
  const holds = (stmts: readonly Stmt[], js: ReadonlySet<Stmt['s']>): boolean => {
    let found = false;
    for (const s of stmts) {
      if (js.has(s.s)) found = true;
      else if (s.s === 'if') {
        const arms = [...s.arms.map((a) => a.body), ...(s.elseBody ? [s.elseBody] : [])];
        if (arms.map((b) => holds(b, js)).some(Boolean)) {
          out.push(...s.arms.map((a) => a.cond));
          found = true;
        }
      } else if (s.s === 'switch') {
        const inner = new Set([...js].filter((j) => j !== 'break'));
        const cases = [...s.cases.map((c) => c.body), ...(s.defaultBody ? [s.defaultBody] : [])];
        if (cases.map((b) => holds(b, inner)).some(Boolean)) {
          out.push(s.scrut);
          found = true;
        }
      }
    }
    return found;
  };
  holds(body, jumps);
  return out;
}

export function returnDependencies(
  m: ModuleDecl,
  byName: ReadonlyMap<string, FuncDecl>,
  readsNonUniformSpace: (name: string) => boolean,
): ReturnDeps {
  const out = new Map<string, Summary>();
  for (const f of m.funcs)
    out.set(f.name, {
      params: new Set(),
      nonUniform: undefined,
      writes: new Map(),
    });
  for (let round = 0; round <= m.funcs.length + 1; round++) {
    let changed = false;
    for (const f of m.funcs) {
      const next = returnDepsOf(f, byName, out, readsNonUniformSpace);
      if (!sameSummary(next, out.get(f.name))) {
        out.set(f.name, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;
}
