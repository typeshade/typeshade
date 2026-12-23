import type { Expr, Stmt } from '../../ir/nodes.js';
import type { Stores } from '../grad/stored-places.js';
import { rootOf } from '../grad/tangent-types.js';

export type Node =
  | {
      readonly k: 'assign';
      readonly target: Expr;
      readonly expr: Expr;
      readonly first: boolean;
      readonly stores?: Stores;
      readonly inLoop: boolean;
    }
  | {
      readonly k: 'if';
      readonly arms: readonly { readonly cond: Expr; readonly body: readonly Node[] }[];
      readonly elseBody?: readonly Node[];
    }
  | {
      readonly k: 'switch';
      readonly scrut: Expr;
      readonly cases: readonly {
        readonly values: readonly number[];
        readonly body: readonly Node[];
      }[];
      readonly defaultBody?: readonly Node[];
    }
  | {
      readonly k: 'call';
      readonly expr: Expr;
      readonly stores: Stores;
      readonly inLoop: boolean;
    }
  | { readonly k: 'stmt'; readonly stmt: Stmt; readonly inLoop: boolean }
  | {
      readonly k: 'loop';
      readonly cond: Expr;
      readonly body: readonly Node[];
      readonly state: readonly string[];
      readonly trips?: Expr;
    };

export function dropDone(nodes: readonly Node[], done: string): Node[] {
  const out: Node[] = [];
  for (const n of nodes) {
    if (n.k === 'assign' && n.target.op === 'varref' && n.target.name === done) continue;
    if (n.k === 'if')
      out.push({
        ...n,
        arms: n.arms.map((a) => ({ cond: a.cond, body: dropDone(a.body, done) })),
        ...(n.elseBody !== undefined ? { elseBody: dropDone(n.elseBody, done) } : {}),
      });
    else if (n.k === 'switch')
      out.push({
        ...n,
        cases: n.cases.map((c) => ({ values: c.values, body: dropDone(c.body, done) })),
        ...(n.defaultBody !== undefined ? { defaultBody: dropDone(n.defaultBody, done) } : {}),
      });
    else if (n.k === 'loop')
      out.push({ ...n, body: dropDone(n.body, done), state: n.state.filter((x) => x !== done) });
    else out.push(n);
  }
  return out;
}

export function writtenRoots(nodes: readonly Node[], into: Set<string>): void {
  for (const n of nodes) {
    switch (n.k) {
      case 'assign': {
        const r = rootOf(n.target);
        if (r !== undefined) into.add(r);
        for (const { ref } of n.stores?.places ?? []) into.add(ref.name);
        break;
      }
      case 'call':
        for (const { ref } of n.stores.places) into.add(ref.name);
        break;
      case 'if':
        for (const a of n.arms) writtenRoots(a.body, into);
        if (n.elseBody) writtenRoots(n.elseBody, into);
        break;
      case 'switch':
        for (const c of n.cases) writtenRoots(c.body, into);
        if (n.defaultBody) writtenRoots(n.defaultBody, into);
        break;
      case 'loop':
        writtenRoots(n.body, into);
        break;
      case 'stmt':
        break;
    }
  }
}

export function eachNode(nodes: readonly Node[], visit: (n: Node) => void): void {
  for (const n of nodes) {
    visit(n);
    if (n.k === 'if') {
      for (const a of n.arms) eachNode(a.body, visit);
      eachNode(n.elseBody ?? [], visit);
    } else if (n.k === 'switch') {
      for (const c of n.cases) eachNode(c.body, visit);
      eachNode(n.defaultBody ?? [], visit);
    } else if (n.k === 'loop') eachNode(n.body, visit);
  }
}

export function rootsWrittenIn(nodes: readonly Node[]): ReadonlySet<string> {
  const roots = new Set<string>();
  writtenRoots(nodes, roots);
  return roots;
}
