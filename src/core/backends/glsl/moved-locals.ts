// Implements: Rule 8.28 (docs/language-design.md; traced in reqs/).
import type {
  Expr,
  FuncDecl,
  ModuleDecl,
  ModuleVarDecl,
  Stmt,
  StructDecl,
} from '../../ir/index.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../ir/visit.js';
import { isGlslReserved } from '../glsl-sanitize.js';
import { bodyHasRaw } from '../../passes/opt/dce.js';
import { GLSL_WRITER_GLOBALS } from '../../reserved-words.js';
import { keyedParam, lowerGlobalPlaceArguments, placeRoot } from '../glsl-global-places.js';

const movedLocals = new WeakSet<ModuleVarDecl>();

export const isMovedLocal = (v: ModuleVarDecl): boolean => movedLocals.has(v);

export function movedLocalReached(v: ModuleVarDecl, fns: readonly FuncDecl[]): boolean {
  let hit = false;
  const see = (e: Expr): void =>
    eachExpr(e, (x) => {
      if (x.op === 'varref' && x.name === v.name) hit = true;
    });
  for (const f of fns) for (const s of f.body) eachStmtExpr(s, see);
  return hit;
}

interface Local {
  readonly name: string;
  readonly type: ShaderType;
  moved?: string;
}

type Scope = ReadonlyMap<string, Local | null>;

const isLoweredNumber = (name: string): boolean =>
  name.startsWith('DF64Vec') || name.startsWith('DF64Mat');

const isPlaceType = (t: ShaderType): boolean =>
  (t.kind === 'struct' && !isLoweredNumber(t.name)) || (t.kind === 'array' && t.size !== undefined);

function zeroOf(t: ShaderType, structs: ReadonlyMap<string, StructDecl>): Expr {
  switch (t.kind) {
    case 'scalar':
      return { op: 'lit', type: t, value: t.scalar === 'bool' ? false : 0 };
    case 'vec':
      return {
        op: 'construct',
        type: t,
        args: [zeroOf({ kind: 'scalar', scalar: t.elem }, structs)],
      };
    case 'mat': {
      const column: ShaderType = { kind: 'vec', n: t.rows, elem: 'f32' };
      return {
        op: 'construct',
        type: t,
        args: Array.from({ length: t.cols }, () => zeroOf(column, structs)),
      };
    }
    case 'array':
      return {
        op: 'construct',
        type: t,
        args: Array.from({ length: t.size ?? 0 }, () => zeroOf(t.elem, structs)),
      };
    case 'struct': {
      const decl = structs.get(t.name);
      if (decl !== undefined)
        return { op: 'construct', type: t, args: decl.fields.map((f) => zeroOf(f.type, structs)) };
      break;
    }
    default:
      break;
  }
  return { op: 'construct', type: t, args: [] };
}

function zeroable(t: ShaderType, structs: ReadonlyMap<string, StructDecl>): boolean {
  switch (t.kind) {
    case 'scalar':
    case 'vec':
    case 'mat':
      return true;
    case 'array':
      return t.size !== undefined && zeroable(t.elem, structs);
    case 'struct': {
      const decl = structs.get(t.name);
      return decl !== undefined && decl.fields.every((f) => zeroable(f.type, structs));
    }
    default:
      return false;
  }
}

export function glslDeclaredNames(m: ModuleDecl): Set<string> {
  const names = new Set<string>([
    'main',
    '_ret',
    ...GLSL_WRITER_GLOBALS,
    ...m.funcs.map((f) => f.name),
    ...m.structs.flatMap((s) => s.fields.map((f) => f.name)),
    ...m.bindings.map((b) => `${b.name}_block_`),
    ...(m.vars ?? []).map((v) => v.name),
    ...m.bindings.map((b) => b.name),
    ...m.consts.map((c) => c.name),
    ...m.structs.map((s) => s.name),
    ...(m.overrides ?? []).map((o) => o.name),
    ...(m.externs ?? []).map((x) => x.spelling?.glsl ?? x.name),
  ]);
  const seeStmt = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') names.add(s.name);
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'varref' || x.op === 'param') names.add(x.name);
        }),
      seeStmt,
    );
  };
  for (const f of m.funcs) {
    for (const p of f.params) names.add(p.name);
    for (const s of f.body) seeStmt(s);
  }
  return names;
}

type DeclStmt = Stmt & { s: 'let' | 'var' };

interface Visitor {
  readonly expr: (e: Expr, scope: ReadonlyMap<string, Local | null>) => Expr;
  readonly decl: (s: DeclStmt, scope: Map<string, Local | null>) => Stmt;
}

function walkBody(body: readonly Stmt[], outer: Scope, v: Visitor): Stmt[] {
  const scope = new Map(outer);
  return body.map((s) => walkStmt(s, scope, v));
}

function walkStmt(s: Stmt, scope: Map<string, Local | null>, v: Visitor): Stmt {
  const x = (e: Expr): Expr => v.expr(e, scope);
  switch (s.s) {
    case 'let':
    case 'var':
      return v.decl(s, scope);
    case 'assign':
    case 'assignOp':
      return { ...s, target: x(s.target), expr: x(s.expr) };
    case 'call':
      return { ...s, expr: x(s.expr) };
    case 'return':
      return s.expr === undefined ? s : { ...s, expr: x(s.expr) };
    case 'if':
      return {
        ...s,
        arms: s.arms.map((a) => ({ cond: x(a.cond), body: walkBody(a.body, scope, v) })),
        elseBody: s.elseBody === undefined ? undefined : walkBody(s.elseBody, scope, v),
      };
    case 'for': {
      const head = new Map(scope);
      const init = walkStmt(s.init, head, v);
      return {
        ...s,
        init,
        cond: v.expr(s.cond, head),
        update: walkStmt(s.update, head, v),
        body: walkBody(s.body, head, v),
      };
    }
    case 'switch':
      return {
        ...s,
        scrut: x(s.scrut),
        cases: s.cases.map((c) => ({ values: c.values, body: walkBody(c.body, scope, v) })),
        defaultBody: s.defaultBody === undefined ? undefined : walkBody(s.defaultBody, scope, v),
      };
    default:
      return s;
  }
}

const initOf = (s: DeclStmt): Expr | undefined => (s.s === 'let' ? s.expr : s.init);
const typeOf = (s: DeclStmt): ShaderType => (s.s === 'let' ? s.expr.type : s.type);

function paramScope(f: FuncDecl): Scope {
  return new Map(f.params.map((p) => [p.name, null]));
}

export function moveLocalPlaces(m: ModuleDecl): ModuleDecl {
  const byName = new Map(m.funcs.map((f) => [f.name, f]));
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const locals = new Map<Stmt, Local>();
  const wanted = new Set<Local>();

  const analyse: Visitor = {
    expr: (e, scope) => {
      eachExpr(e, (c) => {
        if (c.op !== 'call') return;
        const callee = byName.get(c.fn);
        if (callee === undefined) return;
        callee.params.forEach((p, at) => {
          const arg = c.args[at];
          if (arg === undefined || !keyedParam(callee, p)) return;
          const root = placeRoot(arg);
          const local = root === undefined ? undefined : scope.get(root.name);
          if (local) wanted.add(local);
        });
      });
      return e;
    },
    decl: (s, scope) => {
      const init = initOf(s);
      if (init !== undefined) analyse.expr(init, scope);
      const type = typeOf(s);
      const eligible = isPlaceType(type) && (init !== undefined || zeroable(type, structs));
      const local: Local | null = eligible ? { name: s.name, type } : null;
      if (local !== null) locals.set(s, local);
      scope.set(s.name, local);
      return s;
    },
  };
  for (const f of m.funcs) if (!bodyHasRaw(f.body)) walkBody(f.body, paramScope(f), analyse);
  if (wanted.size === 0) return m;

  const taken = glslDeclaredNames(m);
  const fresh = (wantedName: string): string => {
    const base = wantedName.replace(/_+/g, '_').replace(/^gl_/, 'gl');
    let name = base;
    for (let n = 2; taken.has(name) || isGlslReserved(name); n++) name = `${base}_${n}`;
    taken.add(name);
    return name;
  };

  const vars: ModuleVarDecl[] = [];
  const rename = (e: Expr, scope: ReadonlyMap<string, Local | null>): Expr => {
    if (e.op === 'varref') {
      const moved = scope.get(e.name)?.moved;
      return moved === undefined ? e : { ...e, name: moved };
    }
    return mapChildren(e, (c) => rename(c, scope));
  };
  const funcs = m.funcs.map((f): FuncDecl => {
    const rewrite: Visitor = {
      expr: rename,
      decl: (s, scope) => {
        const init = initOf(s);
        const value = init === undefined ? undefined : rename(init, scope);
        const local = locals.get(s);
        if (local === undefined || !wanted.has(local)) {
          scope.set(s.name, null);
          if (value === undefined) return s;
          return s.s === 'let' ? { ...s, expr: value } : { ...s, init: value };
        }
        const name = fresh(`${f.name}_${s.name}`);
        local.moved = name;
        const decl: ModuleVarDecl = { name, space: 'private', type: local.type };
        movedLocals.add(decl);
        vars.push(decl);
        scope.set(s.name, local);
        return {
          s: 'assign',
          target: { op: 'varref', type: local.type, name },
          expr: value ?? zeroOf(local.type, structs),
          ...(s.span === undefined ? {} : { span: s.span }),
        };
      },
    };
    return { ...f, body: walkBody(f.body, paramScope(f), rewrite) };
  });
  if (vars.length === 0) return m;
  return lowerGlobalPlaceArguments(
    { ...m, funcs, vars: [...(m.vars ?? []), ...vars] },
    new Set(vars.map((v) => v.name)),
    taken,
  );
}
