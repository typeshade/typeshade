import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { voidT } from '../../../core/ir/types.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { isMemoryName } from '../../../core/passes/caller-memory.js';
import type { Steps } from '../lower/canonical-handles/parts.js';
import { placeOf } from '../lower/canonical-handles/resolve.js';
import type { SplitPlan } from './split-plan.js';
import type { ValueTypes } from './value-types.js';

type Call = Expr & { op: 'call' };
type Param = FuncDecl['params'][number];

const isName = (e: Expr): boolean => e.op === 'varref' || e.op === 'param' || e.op === 'constref';
const isPart = (e: Expr): e is Expr & { op: 'member' | 'index' } =>
  e.op === 'member' || e.op === 'index';

export class SplitExpressions {
  private readonly types: ValueTypes;

  constructor(
    private readonly f: FuncDecl,
    private readonly plan: SplitPlan,
    private readonly isQuiet: (e: Expr) => boolean,
  ) {
    this.types = plan.types;
  }

  read(e: Expr): Expr {
    if (this.types.isHolder(e.type)) return this.whole(e);
    if (isMemoryName(e.type)) return this.handle(e);
    if (e.op === 'call') return this.call(e);
    return this.isPartOfHolder(e) ? this.partOfHolder(e) : mapChildren(e, (c) => this.read(c));
  }

  place(e: Expr): Expr {
    if (this.isSplitPlace(e)) return this.isPartOfHolder(e) ? this.partOfHolder(e) : this.read(e);
    return isPart(e) ? this.partOf(e, this.place(e.base), e.type) : e;
  }

  canDivide(e: Expr): boolean {
    if (this.types.valueOf(e.type) === undefined) return this.isQuiet(e);
    if (!this.types.isHolder(e.type) || isName(e)) return true;
    if (isPart(e)) return this.canDivide(e.base) && (this.isSplitPlace(e) || this.isQuiet(e));
    if (e.op === 'construct') return e.args.every((a) => this.canDivide(a));
    return e.op === 'call' && this.isResultSplit(e);
  }

  canSettle(e: Expr): boolean {
    return this.canDivide(e) || this.runsForItsEffect(e);
  }

  leftOf(e: Expr): Expr | undefined {
    if (this.types.valueOf(e.type) !== undefined) return this.value(e);
    return this.runsForItsEffect(e) ? this.call(e) : undefined;
  }

  private runsForItsEffect(e: Expr): e is Call {
    return (
      e.op === 'call' &&
      this.types.valueOf(e.type) === undefined &&
      !this.isQuiet(e) &&
      this.isResultSplit(e)
    );
  }

  value(e: Expr): Expr {
    if (!this.types.isHolder(e.type)) return this.read(e);
    const type = this.types.valueOf(e.type)!;
    if (!this.isSplitPlace(e)) return this.valueWithin(this.whole(e));
    if (isPart(e)) return this.partOf(e, this.value(e.base), type);
    if (e.op === 'call') return this.call(e);
    if (e.op !== 'construct') return { ...e, type };
    const kept = e.args.filter((a) => this.types.valueOf(a.type) !== undefined);
    return { ...e, type, args: kept.map((a) => this.value(a)) };
  }

  private isSplitPlace(e: Expr): boolean {
    const { root } = placeOf(e);
    return !isName(root) || this.plan.isSplit(this.f, root);
  }

  private handle(e: Expr): Expr {
    const isSplitName = this.plan.isSplit(this.f, e);
    if (isName(e) && !isSplitName) return e;
    const root = this.plan.partOf(this.f, e, []);
    if (root !== undefined && this.isQuiet(e)) return root;
    if (e.op === 'call') return this.call(e);
    return isPart(e)
      ? this.partOf(e, this.read(e.base), e.type)
      : mapChildren(e, (c) => this.read(c));
  }

  private isPartOfHolder(e: Expr): e is Expr & { op: 'member' | 'index' } {
    return isPart(e) && this.types.isHolder(e.base.type);
  }

  private partOfHolder(e: Expr & { op: 'member' | 'index' }): Expr {
    const base = this.canDivide(e.base) ? this.value(e.base) : this.whole(e.base);
    return this.partOf(e, base, e.type);
  }

  private partOf(e: Expr & { op: 'member' | 'index' }, base: Expr, type: Expr['type']): Expr {
    return e.op === 'member' ? { ...e, type, base } : { ...e, type, base, idx: this.read(e.idx) };
  }

  private whole(e: Expr): Expr {
    if (isName(e)) return this.plan.isSplit(this.f, e) ? this.wholeName(e) : e;
    if (isPart(e)) return this.partOf(e, this.whole(e.base), e.type);
    if (e.op !== 'call') return mapChildren(e, (c) => this.read(c));
    if (!this.isResultSplit(e)) return this.call(e);
    this.plan.keepResultWhole(this.plan.calleeOf(e)!);
    return e;
  }

  private wholeName(e: Expr): Expr {
    if (this.plan.splitParamOf(this.f, e) !== undefined) return this.madeWhole(e);
    this.keepWhole(e);
    return e;
  }

  private madeWhole(name: Expr): Expr {
    const type = this.types.valueOf(name.type);
    const make = (t: Expr['type'], part: Steps, value: Expr | undefined): Expr => {
      if (isMemoryName(t)) return this.plan.partOf(this.f, name, part)!;
      if (!this.types.isHolder(t)) return value!;
      const args = this.types.innerOf(t).map(({ step, type: inner, of }) => {
        const kept = this.types.valueOf(inner);
        const at = value && kept && { ...of(value), type: kept };
        return make(inner, [...part, step], at);
      });
      return { op: 'construct', type: t, args };
    };
    return make(name.type, [], type && { ...name, type });
  }

  private valueWithin(e: Expr): Expr {
    if (!this.types.isHolder(e.type)) return e;
    const args = this.types
      .innerOf(e.type)
      .filter(({ type }) => this.types.valueOf(type) !== undefined)
      .map(({ of }) => this.valueWithin(of(e)));
    return { op: 'construct', type: this.types.valueOf(e.type)!, args };
  }

  private isResultSplit(x: Call): boolean {
    const callee = this.plan.calleeOf(x);
    return callee !== undefined && this.plan.isResultSplit(callee);
  }

  private call(x: Call): Expr {
    const callee = this.plan.calleeOf(x);
    if (callee === undefined) return mapChildren(x, (a) => this.read(a));
    const args = callee.params.flatMap((p, i) => this.argument(callee, p, x.args[i]!));
    const type = this.isResultSplit(x) ? (this.types.valueOf(x.type) ?? voidT) : x.type;
    return { ...x, type, args };
  }

  private argument(callee: FuncDecl, p: Param, given: Expr): Expr[] {
    const { root } = placeOf(given);
    const isWholePlace = !this.plan.isSplit(this.f, root);
    const parts = this.plan.handleParamsOf(callee, p);
    if (parts === undefined) return [p.mode === 'inout' ? this.place(given) : this.read(given)];
    const isLent = p.mode === 'inout' && isWholePlace && !this.isEmpty(p);
    if (isLent || !this.canDivide(given)) this.plan.keepParamWhole(callee, p);
    if (isLent || !this.canDivide(given)) return [this.read(given)];
    const handles = parts.map(
      ({ part }) =>
        this.plan.partOf(this.f, given, part) ?? this.handleWithin(this.whole(given), part),
    );
    return this.isEmpty(p) ? handles : [...handles, this.value(given)];
  }

  private handleWithin(whole: Expr, part: Steps): Expr {
    return part.reduce((base, step) => {
      const inner = this.types.innerOf(base.type);
      const at = inner.findIndex((x) => x.step === step);
      return base.op === 'construct' ? base.args[at]! : inner[at]!.of(base);
    }, whole);
  }

  private isEmpty(p: Param): boolean {
    return this.types.valueOf(p.type) === undefined;
  }

  keepWhole(root: Expr): void {
    if (root.op !== 'param' && root.op !== 'varref') return;
    const p = this.plan.splitParamOf(this.f, root);
    if (p !== undefined) this.plan.keepParamWhole(this.f, p);
    else this.plan.keepWhole(this.f, root.name);
  }
}
