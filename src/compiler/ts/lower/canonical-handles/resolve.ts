import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { HandleFlow, joined, MANY, type HandleName, type Root, type Source } from './flow.js';
import { type HandleTypes, isUnder, stepOf, type Steps } from './parts.js';

export type { HandleName } from './flow.js';

const RESULT = '';
const nodeOf = (name: string, steps: Steps): string => name + steps.join('');

const isPart = (e: Expr): e is Expr & { op: 'member' | 'index' } =>
  e.op === 'member' || e.op === 'index';

export function placeOf(e: Expr): { readonly root: Expr; readonly steps: Steps } {
  if (!isPart(e)) return { root: e, steps: [] };
  const { root, steps } = placeOf(e.base);
  return { root, steps: [...steps, stepOf(e)] };
}

export interface Callees {
  readonly of: (x: Expr & { op: 'call' }) => FuncDecl | undefined;
  readonly resultOf: (f: FuncDecl) => Root;
}

export class HandleRoots {
  private readonly flow = new HandleFlow();
  private readonly parts = new Map<string, readonly Steps[]>();
  private readonly hidden: ReadonlySet<string>;

  constructor(
    f: FuncDecl,
    private readonly types: HandleTypes,
    private readonly callees: Callees,
  ) {
    this.hidden = new Set(f.params.map((p) => p.name));
    f.body.forEach((s) => this.declare(s));
    f.body.forEach((s) => this.collect(s));
  }

  isLocal(name: string): boolean {
    return this.parts.has(name);
  }

  rootOf(e: Expr): HandleName | undefined {
    const root = this.sourcesOf(e, [])
      .map((source) => this.flow.valueOf(source) ?? MANY)
      .reduce<Root>(joined, undefined);
    return root === MANY ? undefined : root;
  }

  get result(): Root {
    return this.flow.valueOf({ at: RESULT }) ?? MANY;
  }

  private declare(s: Stmt): void {
    if (s.s === 'let' || s.s === 'var') {
      const type = s.s === 'let' ? s.expr.type : s.type;
      if (this.types.holds(type)) this.parts.set(s.name, this.types.partsOf(type));
    }
    eachStmtExpr(
      s,
      () => {},
      (inner) => this.declare(inner),
    );
  }

  private collect(s: Stmt): void {
    if (s.s === 'let') this.store(s.name, [], s.expr.type, s.expr);
    if (s.s === 'var' && s.init !== undefined) this.store(s.name, [], s.type, s.init);
    if (s.s === 'assign') {
      const { root, steps } = placeOf(s.target);
      if (root.op === 'varref') this.store(root.name, steps, s.target.type, s.expr);
    }
    if (s.s === 'return' && s.expr !== undefined && this.types.holds(s.expr.type))
      for (const source of this.sourcesOf(s.expr, [])) this.flow.give(RESULT, source);
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          if (x.op === 'call') this.lendParts(x);
        }),
      (inner) => this.collect(inner),
    );
  }

  private store(name: string, steps: Steps, type: ShaderType, value: Expr): void {
    if (!this.isLocal(name)) return;
    for (const part of this.types.partsOf(type)) {
      const sources = this.sourcesOf(value, part);
      for (const at of this.nodesUnder(name, [...steps, ...part]))
        for (const source of sources) this.flow.give(at, source);
    }
  }

  private lendParts(x: Expr & { op: 'call' }): void {
    this.callees.of(x)?.params.forEach((p, i) => {
      const given = x.args[i];
      if (p.mode === 'inout' && given !== undefined) this.losePlace(given);
    });
  }

  private losePlace(place: Expr): void {
    const { root, steps } = placeOf(place);
    if (root.op === 'varref') this.loseParts(root.name, steps);
  }

  private loseParts(name: string, steps: Steps): void {
    for (const at of this.nodesUnder(name, steps)) this.flow.give(at, MANY);
  }

  private nodesUnder(name: string, place: Steps): string[] {
    return (this.parts.get(name) ?? [])
      .filter((part) => isUnder(place, part))
      .map((part) => nodeOf(name, part));
  }

  private sourcesOf(e: Expr, steps: Steps): readonly Source[] {
    if (isPart(e)) return this.sourcesOf(e.base, [stepOf(e), ...steps]);
    if (e.op === 'varref' || e.op === 'param' || e.op === 'constref') {
      if (e.op === 'param' || !this.isLocal(e.name)) return [steps.length === 0 ? e : MANY];
      const nodes = this.nodesUnder(e.name, steps);
      return nodes.length === 0 ? [MANY] : nodes.map((at) => ({ at }));
    }
    const [step, ...rest] = steps;
    if (e.op === 'construct' && step !== undefined) {
      const given = this.types.givenTo(e, step);
      return given.flatMap((a) => (a === undefined ? [MANY] : this.sourcesOf(a, rest)));
    }
    return e.op === 'call' && step === undefined ? this.returnedBy(e) : [MANY];
  }

  private returnedBy(x: Expr & { op: 'call' }): readonly Source[] {
    const callee = this.callees.of(x);
    const root = callee && this.callees.resultOf(callee);
    if (callee === undefined || root === undefined || root === MANY) return [MANY];
    if (root.op !== 'param') return [this.hidden.has(root.name) ? MANY : root];
    const at = callee.params.findIndex((p) => p.name === root.name);
    return this.sourcesOf(x.args[at]!, []);
  }
}
