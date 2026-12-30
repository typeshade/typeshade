import type { Expr, FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { isHandleVariable } from '../../../../core/passes/handle-variables.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import {
  HandleFlow,
  joined,
  MANY,
  type HandleName,
  type ModuleHolder,
  type Root,
  type Source,
} from './flow.js';
import { type HandleTypes, isUnder, stepOf, type Steps } from './parts.js';

export type { HandleName } from './flow.js';

const RESULT = '';
const nodeOf = (name: string, steps: Steps): string => name + steps.join('');

const isNamed = (e: Expr): e is Expr & { op: 'varref' | 'param' } =>
  e.op === 'varref' || e.op === 'param';

const isPart = (e: Expr): e is Expr & { op: 'member' | 'index' } =>
  e.op === 'member' || e.op === 'index';

export function placeOf(e: Expr): { readonly root: Expr; readonly steps: Steps } {
  if (!isPart(e)) return { root: e, steps: [] };
  const { root, steps } = placeOf(e.base);
  return { root, steps: [...steps, stepOf(e)] };
}

const storesOf = (holder: string): string => `${holder}#stores`;

export interface Callees {
  readonly of: (x: Expr & { op: 'call' }) => FuncDecl | undefined;
  readonly resultOf: (f: FuncDecl, part: Steps) => Root;
  readonly keepsParts?: (f: FuncDecl, p: Param) => boolean;
  readonly givenAs?: (p: Param, part: Steps) => HandleName | undefined;
  readonly argumentOf?: (f: FuncDecl, name: string) => Argument | undefined;
  readonly moduleHolders?: ReadonlyMap<string, ModuleHolder>;
}

type Param = FuncDecl['params'][number];

export interface Argument {
  readonly index: number;
  readonly part: Steps;
}

export class HandleRoots {
  private readonly flow = new HandleFlow();
  private readonly parts = new Map<string, readonly Steps[]>();
  private readonly divided = new Set<string>();
  private readonly hidden: ReadonlySet<string>;
  private readonly variables: ReadonlySet<string>;
  private readonly returned: readonly Steps[];

  constructor(
    f: FuncDecl,
    private readonly types: HandleTypes,
    private readonly callees: Callees,
  ) {
    this.hidden = new Set(f.params.map((p) => p.name));
    this.variables = new Set(f.params.filter(isHandleVariable).map((p) => p.name));
    this.returned = types.partsOf(f.ret);
    for (const p of f.params) this.receive(p);
    for (const [name, holder] of callees.moduleHolders ?? []) this.share(name, holder);
    f.body.forEach((s) => this.declare(s));
    f.body.forEach((s) => this.collect(s));
  }

  isLocal(name: string): boolean {
    return this.parts.has(name);
  }

  private isGivenWhole(e: Expr & { name: string }): boolean {
    return e.op === 'param' && !this.divided.has(e.name);
  }

  rootOf(e: Expr, part: Steps = []): HandleName | undefined {
    const root = this.sourcesOf(e, part)
      .map((source) => this.flow.valueOf(source) ?? MANY)
      .reduce<Root>(joined, undefined);
    return root === MANY ? undefined : root;
  }

  givenBy(e: Expr, part: Steps): Root {
    return this.sourcesOf(e, part)
      .map((source) => this.flow.valueOf(source))
      .reduce<Root>(joined, undefined);
  }

  resultOf(part: Steps): Root {
    return this.flow.valueOf({ at: nodeOf(RESULT, part) }) ?? MANY;
  }

  storedIn(name: string, part: Steps): Root {
    return this.flow.valueOf({ at: nodeOf(storesOf(name), part) });
  }

  private share(name: string, { type, rootOf }: ModuleHolder): void {
    const parts = this.types.partsOf(type);
    this.parts.set(name, parts);
    this.parts.set(storesOf(name), parts);
    for (const part of parts) {
      const root = rootOf(part);
      const isHidden = typeof root === 'object' && this.hidden.has(root.name);
      if (root !== undefined) this.flow.give(nodeOf(name, part), isHidden ? MANY : root);
    }
  }

  private receive(p: Param): void {
    const parts = this.types.partsOf(p.type);
    const given = parts.map((part) => this.callees.givenAs?.(p, part));
    if (parts.length === 0 || given.includes(undefined)) return;
    const name = p.name;
    this.parts.set(name, parts);
    this.divided.add(name);
    parts.forEach((part, i) => this.flow.give(nodeOf(name, part), given[i]!));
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
      if (isNamed(root) && !this.isGivenWhole(root))
        this.store(root.name, steps, s.target.type, s.expr);
    }
    if (s.s === 'return' && s.expr !== undefined)
      for (const part of this.returned)
        for (const source of this.sourcesOf(s.expr, part))
          this.flow.give(nodeOf(RESULT, part), source);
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
      for (const at of this.nodesUnder(this.storedTo(name), [...steps, ...part]))
        for (const source of sources) this.flow.give(at, source);
    }
  }

  private storedTo(name: string): string {
    return this.isLocal(storesOf(name)) ? storesOf(name) : name;
  }

  private lendParts(x: Expr & { op: 'call' }): void {
    const callee = this.callees.of(x);
    callee?.params.forEach((p, i) => {
      const given = x.args[i];
      const isKept = this.callees.keepsParts?.(callee, p);
      if (p.mode === 'inout' && given !== undefined && isKept !== true) this.losePlace(given);
    });
  }

  private losePlace(place: Expr): void {
    const { root, steps } = placeOf(place);
    if (isNamed(root) && !this.isGivenWhole(root)) this.loseParts(root.name, steps);
  }

  private loseParts(name: string, steps: Steps): void {
    for (const place of new Set([name, this.storedTo(name)]))
      for (const at of this.nodesUnder(place, steps)) this.flow.give(at, MANY);
  }

  private nodesUnder(name: string, place: Steps): string[] {
    return (this.parts.get(name) ?? [])
      .filter((part) => isUnder(place, part))
      .map((part) => nodeOf(name, part));
  }

  private sourcesOf(e: Expr, steps: Steps): readonly Source[] {
    if (isPart(e)) return this.sourcesOf(e.base, [stepOf(e), ...steps]);
    if (e.op === 'varref' || e.op === 'param' || e.op === 'constref') {
      if (this.isGivenWhole(e) || !this.isLocal(e.name))
        return [steps.length === 0 && !this.variables.has(e.name) ? e : MANY];
      const nodes = this.nodesUnder(e.name, steps);
      return nodes.length === 0 ? [MANY] : nodes.map((at) => ({ at }));
    }
    const [step, ...rest] = steps;
    if (e.op === 'construct' && step === undefined) return [];
    if (e.op === 'construct' && step !== undefined) {
      const given = this.types.givenTo(e, step);
      return given.flatMap((a) => (a === undefined ? [MANY] : this.sourcesOf(a, rest)));
    }
    return e.op === 'call' ? this.returnedBy(e, steps) : [MANY];
  }

  private returnedBy(x: Expr & { op: 'call' }, part: Steps): readonly Source[] {
    const callee = this.callees.of(x);
    const root = callee && this.callees.resultOf(callee, part);
    if (callee === undefined || root === undefined || root === MANY) return [MANY];
    if (root.op !== 'param') return [this.hidden.has(root.name) ? MANY : root];
    const { index, part: inside } = this.callees.argumentOf?.(callee, root.name) ?? {
      index: callee.params.findIndex((p) => p.name === root.name),
      part: [],
    };
    return this.sourcesOf(x.args[index]!, inside);
  }
}
