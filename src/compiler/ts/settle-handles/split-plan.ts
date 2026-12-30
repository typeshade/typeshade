import type { Expr, FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { isMemoryName } from '../../../core/passes/caller-memory.js';
import { freeName, namesIn } from '../function-values/cells/index-names.js';
import { MANY, type HandleName, type Root } from '../lower/canonical-handles/flow.js';
import type { Steps } from '../lower/canonical-handles/parts.js';
import { type Argument, HandleRoots } from '../lower/canonical-handles/resolve.js';
import type { ModuleHolder } from '../lower/canonical-handles/flow.js';
import type { ModuleHolders } from './module-holders.js';
import type { ValueTypes } from './value-types.js';

const MOST_PARTS_OF_A_PARAMETER = 16;

type Param = FuncDecl['params'][number];

export interface HandleParam {
  readonly part: Steps;
  readonly name: string;
  readonly type: ShaderType;
}

export class SplitPlan {
  private readonly byName: ReadonlyMap<string, FuncDecl>;
  private readonly roots = new Map<FuncDecl, HandleRoots | undefined>();
  private readonly given = new Map<Param, readonly HandleParam[]>();
  private readonly names = new Map<FuncDecl, Set<string>>();
  private readonly asked = new Set<string>();

  constructor(
    m: ModuleDecl,
    readonly types: ValueTypes,
    private readonly whole: ReadonlySet<string>,
    private readonly reserved: ReadonlySet<string>,
    readonly holders: ModuleHolders,
  ) {
    this.byName = new Map(m.funcs.map((f) => [f.name, f]));
  }

  calleeOf(x: Expr & { op: 'call' }): FuncDecl | undefined {
    return this.byName.get(x.fn);
  }

  keepWhole(f: FuncDecl, what: string): void {
    this.asked.add(this.ownerOf(f, what));
  }

  wholeNext(): ReadonlySet<string> {
    return new Set([...this.whole, ...this.asked]);
  }

  private isWhole(f: FuncDecl, what: string): boolean {
    return this.whole.has(this.ownerOf(f, what));
  }

  private ownerOf(f: FuncDecl, what: string): string {
    return this.holders.has(what) ? what : `${f.name} ${what}`;
  }

  keepParamWhole(f: FuncDecl, p: Param): void {
    this.keepWhole(f, `(${p.name})`);
  }

  keepResultWhole(f: FuncDecl): void {
    this.keepWhole(f, 'returned');
  }

  rootsIn(f: FuncDecl): HandleRoots | undefined {
    if (!this.roots.has(f)) {
      this.roots.set(f, undefined);
      const found = new HandleRoots(f, this.types.parts, {
        of: (x) => this.calleeOf(x),
        resultOf: (callee, part) => this.resultOf(callee, part),
        givenAs: (p, part) => {
          const as = this.handleParamsOf(f, p)?.find((h) => h.part.join() === part.join());
          return as && { op: 'param', type: as.type, name: as.name };
        },
        keepsParts: (callee, p) => this.handleParamsOf(callee, p) !== undefined,
        argumentOf: (callee, name) => this.argumentOf(callee, name),
        moduleHolders: this.holders,
      });
      this.roots.set(f, found);
    }
    return this.roots.get(f);
  }

  handleParamsOf(f: FuncDecl, p: Param): readonly HandleParam[] | undefined {
    if (!this.types.isHolder(p.type) || this.isWhole(f, `(${p.name})`)) return undefined;
    const known = this.given.get(p);
    if (known !== undefined) return known;
    const parts = this.types.partsOf(p.type);
    if (!this.types.countsEveryPart(p.type) || parts.length > MOST_PARTS_OF_A_PARAMETER)
      return undefined;
    const made = parts.map((part) => ({
      part,
      name: this.freshName(f, `${p.name}_${part.join('_').replace(/\W/g, '')}`),
      type: this.typeAt(p.type, part),
    }));
    this.given.set(p, made);
    return made;
  }

  isResultSplit(f: FuncDecl): boolean {
    return (
      this.types.isHolder(f.ret) &&
      this.types.countsEveryPart(f.ret) &&
      !this.isWhole(f, 'returned') &&
      this.types.partsOf(f.ret).every((part) => this.resultOf(f, part) !== MANY)
    );
  }

  isSplit(f: FuncDecl, e: Expr): boolean {
    if (e.op !== 'param' && e.op !== 'varref') return false;
    if (this.splitParamOf(f, e) !== undefined) return true;
    if (e.op === 'param' || this.isWhole(f, e.name)) return false;
    const holder = this.holders.get(e.name);
    if (holder !== undefined) return this.isHolderSplit(e.name, holder);
    const roots = this.rootsIn(f);
    if (roots === undefined || !roots.isLocal(e.name)) return false;
    if (isMemoryName(e.type)) return roots.rootOf(e) !== undefined;
    return (
      this.types.countsEveryPart(e.type) &&
      this.types.partsOf(e.type).every((part) => roots.rootOf(e, part) !== undefined)
    );
  }

  isHolderSplit(name: string, { type, rootOf }: ModuleHolder): boolean {
    return (
      !this.whole.has(name) &&
      this.types.countsEveryPart(type) &&
      this.types.partsOf(type).every((part) => rootOf(part) !== MANY)
    );
  }

  splitParamOf(f: FuncDecl, e: Expr): Param | undefined {
    if (e.op !== 'param' && e.op !== 'varref') return undefined;
    return f.params.find((p) => p.name === e.name && this.handleParamsOf(f, p) !== undefined);
  }

  freshName(f: FuncDecl, base: string): string {
    const name = freeName(base, this.namesTakenIn(f));
    this.types.taken.add(name);
    return name;
  }

  partOf(f: FuncDecl, e: Expr, part: Steps): HandleName | undefined {
    return this.rootsIn(f)?.rootOf(e, part);
  }

  private typeAt(t: ShaderType, part: Steps): ShaderType {
    return part.reduce(
      (whole, step) => this.types.innerOf(whole).find((x) => x.step === step)!.type,
      t,
    );
  }

  private resultOf(f: FuncDecl, part: Steps): Root {
    return this.rootsIn(f)?.resultOf(part) ?? MANY;
  }

  argumentOf(f: FuncDecl, name: string): Argument | undefined {
    for (const [index, p] of f.params.entries()) {
      const found = this.handleParamsOf(f, p)?.find((h) => h.name === name);
      if (found !== undefined) return { index, part: found.part };
    }
    return undefined;
  }

  private namesTakenIn(f: FuncDecl): Set<string> {
    const known = this.names.get(f) ?? new Set([...this.reserved, ...namesIn(f)]);
    for (const { name } of this.types.made.values()) known.add(name);
    this.names.set(f, known);
    return known;
  }
}
