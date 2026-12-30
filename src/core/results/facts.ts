import type { Expr, FuncDecl, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { eachStmtExpr, mapChildren } from '../ir/visit.js';
import { isBarrierIntrinsic } from '../intrinsics.js';
import { authoredOf, isPlaceholder } from '../host-spelling.js';
import { rankedMembers, rankedTags, shapeOf, type Choice, type Shapes } from './shape.js';

export interface HostBodies {
  readonly defined: ReadonlySet<string>;
  readonly waiting: ReadonlySet<string>;
}

const NO_BODIES: HostBodies = { defined: new Set(), waiting: new Set() };

export interface FunctionFacts {
  readonly host: ReadonlySet<string>;
  readonly barrier: boolean;
  readonly callees: ReadonlySet<string>;
  readonly used: ReadonlySet<string>;
  readonly reads: ReadonlyMap<string, string>;
}

export interface Named {
  readonly shared: (name: string) => string;
  readonly param: (f: FuncDecl, index: number) => string;
}

export function declaredPaths(
  type: ShaderType,
  path: string,
  shapes: Shapes,
  out = new Map<string, string>(),
): Map<string, string> {
  if (type.kind === 'struct') {
    const choice = shapes.choiceOf(type);
    if (choice !== undefined) return chosenPaths(type.name, choice, path, shapes, out);
    for (const f of shapes.structs.get(type.name)?.fields ?? [])
      declaredPaths(f.type, `${path}.${f.name}`, shapes, out);
    return out;
  }
  if (type.kind === 'array') {
    out.set(path, type.size === undefined ? 'array' : `array of ${String(type.size)}`);
    return declaredPaths(type.elem, `${path}[]`, shapes, out);
  }
  out.set(path, shapeOf(type, shapes));
  return out;
}

function chosenPaths(
  struct: string,
  choice: Choice,
  path: string,
  shapes: Shapes,
  out: Map<string, string>,
): Map<string, string> {
  if (choice.kind === 'optional') return declaredPaths(choice.inner, `${path}?`, shapes, out);
  if (choice.kind === 'union') {
    out.set(path, `union of ${String(choice.members.length)}, absence ${String(choice.absence)}`);
    rankedMembers(choice.members, shapes).forEach((member, rank) =>
      declaredPaths(choice.members[member]!, `${path}#${String(rank)}`, shapes, out),
    );
    return out;
  }
  const tags = rankedTags(choice, shapes);
  out.set(path, `one of ${String(tags.length)}`);
  if (choice.forms.size === 0) {
    for (const f of shapes.structs.get(struct)?.fields ?? [])
      if (f.name !== choice.field) declaredPaths(f.type, `${path}.${f.name}`, shapes, out);
    return out;
  }
  tags.forEach((tag, rank) => {
    for (const [written, , type] of choice.forms.get(tag)?.fields ?? [])
      declaredPaths(type, `${path}#${String(rank)}.${written}`, shapes, out);
  });
  return out;
}

interface Chain {
  readonly path: string;
  readonly type: ShaderType;
  readonly indices: readonly Expr[];
}

function directFacts(
  f: FuncDecl,
  shapes: Shapes,
  shared: ReadonlyMap<string, ShaderType>,
  functions: ReadonlySet<string>,
  named: Named,
  bodies: HostBodies,
): FunctionFacts {
  const reads = new Map<string, string>();
  const callees = new Set<string>();
  const used = new Set<string>();
  const host = new Set<string>();
  let barrier = false;
  const needs = (name: string): void => {
    const authored = authoredOf(name);
    if (!bodies.defined.has(authored)) host.add(authored);
    barrier ||= bodies.waiting.has(authored);
  };
  const locals = new Set<string>();
  const collect = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') locals.add(s.name);
    eachStmtExpr(s, () => {}, collect);
  };
  f.body.forEach(collect);
  const params = new Map(f.params.map((p, i) => [p.name, { type: p.type, index: i }]));
  const rootOf = (name: string): { path: string; type: ShaderType } | undefined => {
    const param = params.get(name);
    if (param !== undefined)
      return { path: `param:${named.param(f, param.index)}`, type: param.type };
    const type = locals.has(name) ? undefined : shared.get(name);
    if (type === undefined) return undefined;
    used.add(name);
    return { path: named.shared(name), type };
  };
  const chain = (e: Expr): Chain | undefined => {
    if (e.op === 'varref' || e.op === 'param') {
      const root = rootOf(e.name);
      return root === undefined ? undefined : { ...root, indices: [] };
    }
    if (e.op === 'member') {
      const base = chain(e.base);
      if (base === undefined || base.type.kind !== 'struct') return base;
      if (shapes.choiceOf(base.type) !== undefined) return base;
      return { path: `${base.path}.${e.field}`, type: e.type, indices: base.indices };
    }
    if (e.op === 'index') {
      const base = chain(e.base);
      if (base === undefined || base.type.kind !== 'array')
        return base && { ...base, indices: [...base.indices, e.idx] };
      return { path: `${base.path}[]`, type: e.type, indices: [...base.indices, e.idx] };
    }
    return undefined;
  };
  const walk = (e: Expr): void => {
    if (e.op === 'externref') needs(e.name);
    if (e.op === 'call') {
      if (e.host === true || isPlaceholder(e.fn)) needs(e.fn);
      else if (e.declRef === undefined && isBarrierIntrinsic(e.fn)) barrier = true;
      else if (e.fn === 'workgroupUniformLoad') barrier = true;
      if (functions.has(e.fn)) callees.add(e.fn);
    }
    const at = chain(e);
    if (at !== undefined) {
      for (const [path, type] of declaredPaths(at.type, at.path, shapes)) reads.set(path, type);
      at.indices.forEach(walk);
      return;
    }
    mapChildren(e, (child) => {
      walk(child);
      return child;
    });
  };
  const statement = (s: Stmt): void => {
    if (s.s === 'assign') {
      walk(s.expr);
      const at = chain(s.target);
      if (at === undefined) walk(s.target);
      else at.indices.forEach(walk);
      return;
    }
    eachStmtExpr(s, walk, statement);
  };
  f.body.forEach(statement);
  return { host, barrier, callees, used, reads };
}

export function factsOf(
  m: ModuleDecl,
  shapes: Shapes,
  named: Named,
  bodies: HostBodies = NO_BODIES,
): ReadonlyMap<string, FunctionFacts> {
  const shared = new Map<string, ShaderType>([
    ...m.bindings.map((b) => [b.name, b.type] as const),
    ...(m.vars ?? []).map((v) => [v.name, v.type] as const),
  ]);
  const functions = new Set(m.funcs.map((f) => f.name));
  const direct = new Map(
    m.funcs.map((f) => [f.name, directFacts(f, shapes, shared, functions, named, bodies)]),
  );
  return new Map(
    m.funcs.map((f) => {
      const seen = new Set<string>();
      const reads = new Map<string, string>();
      const used = new Set<string>();
      const host = new Set<string>();
      let barrier = false;
      const visit = (name: string): void => {
        if (seen.has(name)) return;
        seen.add(name);
        const own = direct.get(name)!;
        for (const h of own.host) host.add(h);
        barrier ||= own.barrier;
        for (const [path, type] of own.reads)
          if (name === f.name || !path.startsWith('param:')) reads.set(path, type);
        for (const u of own.used) used.add(u);
        own.callees.forEach(visit);
      };
      visit(f.name);
      return [f.name, { host, barrier, callees: direct.get(f.name)!.callees, used, reads }];
    }),
  );
}
