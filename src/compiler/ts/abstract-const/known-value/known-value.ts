import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  CallExpression,
  ElementAccessExpression,
  Expression,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  PrefixUnaryExpression,
  PropertyAccessExpression,
  SignatureDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNonNullExpression,
  isOmittedExpression,
  isParameterDeclaration,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isSpreadElement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { getCombinedNodeFlags } from 'typescript/ast/utils';
import { calleeAt } from '../callee-at.js';
import type { Reading } from '../reading.js';
import { walkDeclarationOf } from '../walk-declaration.js';
import {
  COMPOUND_BASE,
  constantTree,
  returnsOf,
  skipParenNodes,
  writtenNumber,
  writtenResultText,
} from '../written-syntax.js';
import { arrivals, enclosingFunction } from './arrival.js';
import { givenTo, type Call } from './calls.js';
import { usesOf, type Held, type Store, type Uses } from './stores.js';
import {
  binaryValue,
  bool,
  compared,
  convertedTo,
  I32_MINIMUM,
  isScalar,
  isTuple,
  merged,
  scalar,
  truth,
  type Tuple,
  type Value,
} from './value.js';
import { heldAs, vectorKind, writtenKind } from './written-kind.js';

export interface ValueReads {
  readonly readingsFrom: (e: Expression) => readonly Reading[];
  readonly constNumber: (e: Expression) => number | undefined;
  readonly declarationOf: (name: string, at: Node) => Node | undefined;
  readonly writtenTypeText: (d: Held, sf: SourceFile) => string | undefined;
}

const STEPS = 5000;
const DEPTH = 200;
const NO_INPUT: ReadonlySet<Node> = new Set();
const undecided = (): ReadonlySet<Node> => NO_INPUT;

const COMPONENTS = /^(?:[xyzw]{1,4}|[rgba]{1,4})$/;
const componentIndex = (c: string): number =>
  'xyzw'.includes(c) ? 'xyzw'.indexOf(c) : 'rgba'.indexOf(c);

const holdsBits = (x: Reading, n: Expression): boolean =>
  !x.unknown &&
  !x.unproven &&
  !x.agreeing &&
  Number.isInteger(x.u32) &&
  x.u32 >= I32_MINIMUM &&
  x.u32 <= (x.tree || writtenNumber(n) !== undefined ? 4294967295 : 2147483647);

interface Read {
  readonly value: Value;
  readonly free: Set<SignatureDeclaration>;
}

export class KnownValues {
  private free = new Set<SignatureDeclaration>();
  private readonly read = new WeakMap<object, Map<Node, Read>>();
  private readonly flows = new Map<Held, ReturnType<typeof arrivals>>();
  private readonly uses = new Map<Held, Uses>();
  private readonly noCall = {};
  private steps = 0;
  private cut = false;
  private depth = 0;

  constructor(private readonly reads: ValueReads) {}

  begin(): void {
    this.steps = 0;
    this.cut = false;
  }

  freeIn(e: Expression, call: Call | undefined): ReadonlySet<SignatureDeclaration> {
    this.at(e, call);
    return this.read.get(call ?? this.noCall)?.get(skipParenNodes(e))?.free ?? new Set();
  }

  at(e: Expression, call: Call | undefined): Value {
    const n = skipParenNodes(e);
    const byNode = this.read.get(call ?? this.noCall) ?? new Map<Node, Read>();
    this.read.set(call ?? this.noCall, byNode);
    const known = byNode.get(n);
    if (known !== undefined) {
      known.free.forEach((f) => this.free.add(f));
      return known.value;
    }
    if (++this.steps > STEPS || this.depth > DEPTH) {
      this.cut = true;
      return undefined;
    }
    const outer = this.free;
    const free = (this.free = new Set());
    byNode.set(n, { value: undefined, free });
    this.depth++;
    const v = this.structural(n, call) ?? this.leaf(n);
    this.depth--;
    const rounds = isScalar(v) && v.kind === 'number' && Math.fround(v.bits) !== v.bits;
    const value = rounds && !this.written(n) ? undefined : v;
    if (this.cut) byNode.delete(n);
    else byNode.set(n, { value, free });
    free.forEach((f) => outer.add(f));
    this.free = outer;
    return value;
  }

  private written(e: Expression): boolean {
    const n = skipParenNodes(e);
    if (!isIdentifier(n)) return constantTree(n);
    const d = this.reads.declarationOf(n.text, n);
    return (
      d !== undefined &&
      isVariableDeclaration(d) &&
      (getCombinedNodeFlags(d) & NodeFlags.Const) !== 0 &&
      this.reads.writtenTypeText(d, d.getSourceFile()) === undefined &&
      d.initializer !== undefined &&
      this.written(d.initializer)
    );
  }

  private leaf(n: Expression): Value {
    const xs = this.reads.readingsFrom(n);
    if (xs.length > 0) {
      const bits = xs[0]!.u32 | 0;
      return xs.every((x) => holdsBits(x, n) && (x.u32 | 0) === bits)
        ? scalar('number', bits)
        : undefined;
    }
    const c = this.reads.constNumber(n);
    return c !== undefined && c === (c | 0) ? scalar('number', c) : undefined;
  }

  private structural(n: Expression, call: Call | undefined): Value {
    if (isNonNullExpression(n) || isSatisfiesExpression(n)) return this.at(n.expression, call);
    if (n.kind === SyntaxKind.TrueKeyword) return bool(true);
    if (n.kind === SyntaxKind.FalseKeyword) return bool(false);
    if (isIdentifier(n)) return this.named(n, call);
    if (isPrefixUnaryExpression(n)) return this.prefixed(n, call);
    if (isBinaryExpression(n)) return this.binary(n, call);
    if (isConditionalExpression(n)) {
      return this.chosen(n.condition, n.whenTrue, n.whenFalse, call);
    }
    if (isArrayLiteralExpression(n)) return this.list('array', n.elements, call);
    if (isPropertyAccessExpression(n)) return this.swizzled(n, call);
    if (isElementAccessExpression(n)) return this.element(n, call);
    return isCallExpression(n) ? this.called(n, call) : undefined;
  }

  private chosen(
    condition: Expression,
    yes: Expression,
    no: Expression,
    call: Call | undefined,
  ): Value {
    const known = truth(this.at(condition, call));
    if (known !== undefined) return this.at(known ? yes : no, call);
    return merged(this.at(yes, call), this.at(no, call));
  }

  private prefixed(n: PrefixUnaryExpression, call: Call | undefined): Value {
    const v = this.at(n.operand, call);
    if (n.operator === SyntaxKind.ExclamationToken) {
      const b = truth(v);
      return bool(b === undefined ? undefined : !b);
    }
    if (n.operator === SyntaxKind.MinusToken) {
      return binaryValue(SyntaxKind.MinusToken, scalar('number', 0), v);
    }
    return n.operator === SyntaxKind.TildeToken
      ? binaryValue(SyntaxKind.CaretToken, scalar('number', -1), v)
      : undefined;
  }

  private binary(n: BinaryExpression, call: Call | undefined): Value {
    const k = n.operatorToken.kind;
    if (k >= SyntaxKind.FirstAssignment && k <= SyntaxKind.LastAssignment) return undefined;
    const [a, b] = [this.at(n.left, call), this.at(n.right, call)];
    if (k === SyntaxKind.AmpersandAmpersandToken || k === SyntaxKind.BarBarToken) {
      const ends = k === SyntaxKind.BarBarToken;
      const [x, y] = [truth(a), truth(b)];
      return x === ends || y === ends ? bool(ends) : bool(x === undefined ? undefined : y);
    }
    return bool(compared(k, a, b)) ?? binaryValue(k, a, b);
  }

  private list(of: Tuple['of'], items: readonly Expression[], call: Call | undefined): Value {
    return items.some((e) => isSpreadElement(e) || isOmittedExpression(e))
      ? undefined
      : { of, parts: items.map((e) => this.at(e, call)) };
  }

  private swizzled(n: PropertyAccessExpression, call: Call | undefined): Value {
    if (n.questionDotToken !== undefined || !COMPONENTS.test(n.name.text)) return undefined;
    const v = this.at(n.expression, call);
    if (!isTuple(v) || v.of !== 'vector') return undefined;
    const parts = [...n.name.text].map((c) => v.parts[componentIndex(c)]);
    return parts.length === 1 ? parts[0] : { of: 'vector', parts };
  }

  private indexOf(n: ElementAccessExpression, call: Call | undefined): number | undefined {
    const i = this.at(n.argumentExpression, call);
    return isScalar(i) && i.kind !== 'bool' ? i.bits : undefined;
  }

  private element(n: ElementAccessExpression, call: Call | undefined): Value {
    const v = this.at(n.expression, call);
    const i = this.indexOf(n, call);
    const part = isTuple(v) && i !== undefined ? v.parts[i] : undefined;
    return isTuple(part) && part.of === 'array' ? undefined : part;
  }

  private called(n: CallExpression, call: Call | undefined): Value {
    if (!isIdentifier(n.expression) || n.questionDotToken !== undefined) return undefined;
    const name = n.expression.text;
    const args = n.arguments;
    if ((name === 'i32' || name === 'u32') && args.length === 1) {
      return convertedTo(this.at(args[0]!, call), name);
    }
    const f = calleeAt(name, n, Infinity);
    if (f !== undefined) return this.returned(f, n, call);
    if (this.reads.declarationOf(name, n) !== undefined) return undefined;
    if (args.some(isSpreadElement)) return undefined;
    if (name === 'select' && args.length === 3) {
      return this.chosen(args[2]!, args[1]!, args[0]!, call);
    }
    const types = n.typeArguments?.map((t) => t.getText()).join(',');
    if (name === 'array' && n.typeArguments?.[0] !== undefined) {
      const kind = { array: writtenKind(n.typeArguments[0]) };
      return heldAs(kind, this.list('array', args, call));
    }
    const vector = vectorKind(types === undefined ? name : `${name}<${types}>`);
    return vector === undefined ? undefined : this.constructed(vector, args, call);
  }

  private constructed(
    { vector, size }: { readonly vector: 'i32' | 'u32'; readonly size: number },
    args: readonly Expression[],
    call: Call | undefined,
  ): Value {
    const component = (v: Value): Value =>
      isScalar(v) && v.kind === vector ? v : convertedTo(v, vector);
    const parts: Value[] = [];
    for (const a of args) {
      const v = this.at(a, call);
      if (isTuple(v)) parts.push(...v.parts.map(component));
      else if (v !== undefined || args.length === size) parts.push(component(v));
      else return undefined;
    }
    if (parts.length === 1) return { of: 'vector', parts: Array<Value>(size).fill(parts[0]) };
    return parts.length === size ? { of: 'vector', parts } : undefined;
  }

  private returned(
    f: FunctionLikeDeclaration,
    site: CallExpression,
    from: Call | undefined,
  ): Value {
    if (f.body === undefined || f.typeParameters !== undefined || f.asteriskToken !== undefined) {
      return undefined;
    }
    for (let c = from; c !== undefined; c = c.from) if (c.fn === f) return undefined;
    const call: Call = { fn: f, site, from };
    const results = isBlock(f.body) ? returnsOf(f.body) : [f.body];
    const [first, ...rest] = results.map((r) => this.at(r, call));
    const v = rest.reduce<Value>(merged, first);
    return writtenResultText(f, f.getSourceFile()) === undefined
      ? v
      : heldAs(writtenKind(f.type!), v);
  }

  declared(id: Identifier): boolean {
    return this.reads.declarationOf(id.text, id) !== undefined;
  }

  heldBy(id: Identifier): Held | undefined {
    const d = this.resolve(id.text, id);
    return d !== undefined &&
      (isVariableDeclaration(d) || isParameterDeclaration(d)) &&
      isIdentifier(d.name)
      ? (d as Held)
      : undefined;
  }

  private readonly resolve = (name: string, at: Node): Node | undefined =>
    this.reads.declarationOf(name, at) ?? walkDeclarationOf(name, at);

  usesOf(d: Held): Uses {
    let known = this.uses.get(d);
    if (known === undefined) this.uses.set(d, (known = usesOf(d, this.resolve)));
    return known;
  }

  private named(id: Identifier, call: Call | undefined): Value {
    const d = this.heldBy(id);
    if (d === undefined) return undefined;
    const { stores, shared } = this.usesOf(d);
    const v = stores.length === 0 ? this.initial(d, call) : this.afterStores(d, stores, id, call);
    return shared && isTuple(v) && v.of === 'array' ? undefined : v;
  }

  private afterStores(
    d: Held,
    stores: readonly Store[],
    id: Identifier,
    call: Call | undefined,
  ): Value {
    const fn = enclosingFunction(d.name);
    if (
      fn === undefined ||
      ![id, ...stores.map((s) => s.at)].every((n) => enclosingFunction(n) === fn)
    )
      return undefined;
    let flow = this.flows.get(d);
    if (flow === undefined) {
      const names = this.usesOf(d).names.filter((n) => enclosingFunction(n) === fn);
      flow = arrivals(fn, names, [d, ...stores.map((s) => s.at)], undecided);
      this.flows.set(d, flow);
    }
    const arrival = flow === 'unread' ? undefined : flow.get(id);
    if (arrival === undefined || arrival.sites.size === 0) return undefined;
    const [first, ...rest] = [...arrival.sites].map((site) =>
      site === d
        ? this.initial(d, call)
        : this.stored(
            d,
            stores.find((s) => s.at === site)!,
            call,
          ),
    );
    return rest.reduce<Value>(merged, first);
  }

  private stored(d: Held, s: Store, call: Call | undefined): Value {
    const value = this.assigned(s, call);
    if (isIdentifier(skipParenNodes(s.target))) return this.asHeld(d, value);
    const target = skipParenNodes(s.target);
    if (!isPropertyAccessExpression(target) && !isElementAccessExpression(target)) {
      return undefined;
    }
    const root = skipParenNodes(target.expression);
    const before = isIdentifier(root) ? this.at(root, call) : undefined;
    if (!isTuple(before)) return undefined;
    const at = isElementAccessExpression(target)
      ? this.indexOf(target, call)
      : /^[xyzwrgba]$/.test(target.name.text)
        ? componentIndex(target.name.text)
        : undefined;
    if (at === undefined) return undefined;
    const kind = before.parts.find(isScalar)?.kind;
    const part =
      isScalar(value) && value.kind === 'number' && (kind === 'i32' || kind === 'u32')
        ? convertedTo(value, kind)
        : value;
    return { ...before, parts: before.parts.map((x, i) => (i === at ? part : x)) };
  }

  private assigned(s: Store, call: Call | undefined): Value {
    if (s.operator === undefined) return undefined;
    if (s.value === undefined) {
      const k =
        s.operator === SyntaxKind.PlusPlusToken ? SyntaxKind.PlusToken : SyntaxKind.MinusToken;
      return binaryValue(k, this.at(s.target, call), scalar('number', 1));
    }
    if (s.operator === SyntaxKind.EqualsToken) return this.at(s.value, call);
    const base = COMPOUND_BASE.get(s.operator);
    return base === undefined
      ? undefined
      : binaryValue(base, this.at(s.target, call), this.at(s.value, call));
  }

  private initial(d: Held, call: Call | undefined): Value {
    if (!isParameterDeclaration(d)) {
      return d.initializer === undefined ? undefined : this.asHeld(d, this.at(d.initializer, call));
    }
    const given = givenTo(d, call);
    if (given === undefined) this.free.add(d.parent as SignatureDeclaration);
    return given?.e === undefined ? undefined : this.asHeld(d, this.at(given.e, given.call));
  }

  private asHeld(d: Held, v: Value): Value {
    return this.reads.writtenTypeText(d, d.getSourceFile()) === undefined
      ? v
      : heldAs(writtenKind(d.type!), v);
  }
}
