import ts from 'typescript';
import { calleeAt } from '../callee-at.js';
import type { Reading } from '../reading.js';
import {
  COMPOUND_BASE,
  constantTree,
  returnsOf,
  skipParenNodes,
  writtenNumber,
  writtenResultText,
} from '../written-syntax.js';
import { arrivals, enclosingFunction } from './arrival.js';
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
  readonly readingsFrom: (e: ts.Expression) => readonly Reading[];
  readonly constNumber: (e: ts.Expression) => number | undefined;
  readonly declarationOf: (name: string, at: ts.Node) => ts.Node | undefined;
  readonly writtenTypeText: (d: Held, sf: ts.SourceFile) => string | undefined;
}

export interface Call {
  readonly fn: ts.SignatureDeclaration;
  readonly site: ts.CallExpression;
  readonly from: Call | undefined;
}

const STEPS = 20000;
const DEPTH = 200;
const undecided = (): 'free' => 'free';

const COMPONENTS = /^(?:[xyzw]{1,4}|[rgba]{1,4})$/;
const componentIndex = (c: string): number =>
  'xyzw'.includes(c) ? 'xyzw'.indexOf(c) : 'rgba'.indexOf(c);

const holdsBits = (x: Reading, n: ts.Expression): boolean =>
  !x.unknown &&
  !x.unproven &&
  !x.agreeing &&
  Number.isInteger(x.u32) &&
  x.u32 >= I32_MINIMUM &&
  x.u32 <= (x.tree || writtenNumber(n) !== undefined ? 4294967295 : 2147483647);

export interface Given {
  readonly e?: ts.Expression | undefined;
  readonly call: Call | undefined;
}

interface Read {
  readonly value: Value;
  readonly free: Set<ts.SignatureDeclaration>;
}

export class KnownValues {
  private free = new Set<ts.SignatureDeclaration>();
  private readonly read = new WeakMap<object, Map<ts.Node, Read>>();
  private readonly flows = new Map<Held, ReturnType<typeof arrivals>>();
  private readonly uses = new Map<Held, Uses>();
  private readonly noCall = {};
  private steps = 0;
  private depth = 0;

  constructor(private readonly reads: ValueReads) {}

  begin(): void {
    this.steps = 0;
  }

  freeIn(e: ts.Expression, call: Call | undefined): ReadonlySet<ts.SignatureDeclaration> {
    this.at(e, call);
    return this.read.get(call ?? this.noCall)?.get(skipParenNodes(e))?.free ?? new Set();
  }

  at(e: ts.Expression, call: Call | undefined): Value {
    const n = skipParenNodes(e);
    const byNode = this.read.get(call ?? this.noCall) ?? new Map<ts.Node, Read>();
    this.read.set(call ?? this.noCall, byNode);
    const known = byNode.get(n);
    if (known !== undefined) {
      known.free.forEach((f) => this.free.add(f));
      return known.value;
    }
    if (++this.steps > STEPS || this.depth > DEPTH) return undefined;
    const outer = this.free;
    const free = (this.free = new Set());
    byNode.set(n, { value: undefined, free });
    this.depth++;
    const v = this.structural(n, call) ?? this.leaf(n);
    this.depth--;
    const rounds = isScalar(v) && v.kind === 'number' && Math.fround(v.bits) !== v.bits;
    const value = rounds && !this.written(n) ? undefined : v;
    byNode.set(n, { value, free });
    free.forEach((f) => outer.add(f));
    this.free = outer;
    return value;
  }

  private written(e: ts.Expression): boolean {
    const n = skipParenNodes(e);
    if (!ts.isIdentifier(n)) return constantTree(n);
    const d = this.reads.declarationOf(n.text, n);
    return (
      d !== undefined &&
      ts.isVariableDeclaration(d) &&
      (ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const) !== 0 &&
      this.reads.writtenTypeText(d, d.getSourceFile()) === undefined &&
      d.initializer !== undefined &&
      this.written(d.initializer)
    );
  }

  private leaf(n: ts.Expression): Value {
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

  private structural(n: ts.Expression, call: Call | undefined): Value {
    if (ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n))
      return this.at(n.expression, call);
    if (n.kind === ts.SyntaxKind.TrueKeyword) return bool(true);
    if (n.kind === ts.SyntaxKind.FalseKeyword) return bool(false);
    if (ts.isIdentifier(n)) return this.named(n, call);
    if (ts.isPrefixUnaryExpression(n)) return this.prefixed(n, call);
    if (ts.isBinaryExpression(n)) return this.binary(n, call);
    if (ts.isConditionalExpression(n)) {
      return this.chosen(n.condition, n.whenTrue, n.whenFalse, call);
    }
    if (ts.isArrayLiteralExpression(n)) return this.list('array', n.elements, call);
    if (ts.isPropertyAccessExpression(n)) return this.swizzled(n, call);
    if (ts.isElementAccessExpression(n)) return this.element(n, call);
    return ts.isCallExpression(n) ? this.called(n, call) : undefined;
  }

  private chosen(
    condition: ts.Expression,
    yes: ts.Expression,
    no: ts.Expression,
    call: Call | undefined,
  ): Value {
    const known = truth(this.at(condition, call));
    if (known !== undefined) return this.at(known ? yes : no, call);
    return merged(this.at(yes, call), this.at(no, call));
  }

  private prefixed(n: ts.PrefixUnaryExpression, call: Call | undefined): Value {
    const v = this.at(n.operand, call);
    if (n.operator === ts.SyntaxKind.ExclamationToken) {
      const b = truth(v);
      return bool(b === undefined ? undefined : !b);
    }
    if (n.operator === ts.SyntaxKind.MinusToken) {
      return binaryValue(ts.SyntaxKind.MinusToken, scalar('number', 0), v);
    }
    return n.operator === ts.SyntaxKind.TildeToken
      ? binaryValue(ts.SyntaxKind.CaretToken, scalar('number', -1), v)
      : undefined;
  }

  private binary(n: ts.BinaryExpression, call: Call | undefined): Value {
    const k = n.operatorToken.kind;
    if (k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment) return undefined;
    const [a, b] = [this.at(n.left, call), this.at(n.right, call)];
    if (k === ts.SyntaxKind.AmpersandAmpersandToken || k === ts.SyntaxKind.BarBarToken) {
      const ends = k === ts.SyntaxKind.BarBarToken;
      const [x, y] = [truth(a), truth(b)];
      return x === ends || y === ends ? bool(ends) : bool(x === undefined ? undefined : y);
    }
    return bool(compared(k, a, b)) ?? binaryValue(k, a, b);
  }

  private list(of: Tuple['of'], items: readonly ts.Expression[], call: Call | undefined): Value {
    return items.some((e) => ts.isSpreadElement(e) || ts.isOmittedExpression(e))
      ? undefined
      : { of, parts: items.map((e) => this.at(e, call)) };
  }

  private swizzled(n: ts.PropertyAccessExpression, call: Call | undefined): Value {
    if (n.questionDotToken !== undefined || !COMPONENTS.test(n.name.text)) return undefined;
    const v = this.at(n.expression, call);
    if (!isTuple(v) || v.of !== 'vector') return undefined;
    const parts = [...n.name.text].map((c) => v.parts[componentIndex(c)]);
    return parts.length === 1 ? parts[0] : { of: 'vector', parts };
  }

  private indexOf(n: ts.ElementAccessExpression, call: Call | undefined): number | undefined {
    const i = this.at(n.argumentExpression, call);
    return isScalar(i) && i.kind !== 'bool' ? i.bits : undefined;
  }

  private element(n: ts.ElementAccessExpression, call: Call | undefined): Value {
    const v = this.at(n.expression, call);
    const i = this.indexOf(n, call);
    const part = isTuple(v) && i !== undefined ? v.parts[i] : undefined;
    return isTuple(part) && part.of === 'array' ? undefined : part;
  }

  private called(n: ts.CallExpression, call: Call | undefined): Value {
    if (!ts.isIdentifier(n.expression) || n.questionDotToken !== undefined) return undefined;
    const name = n.expression.text;
    const args = n.arguments;
    if ((name === 'i32' || name === 'u32') && args.length === 1) {
      return convertedTo(this.at(args[0]!, call), name);
    }
    const f = calleeAt(name, n, Infinity);
    if (f !== undefined) return this.returned(f, n, call);
    if (this.reads.declarationOf(name, n) !== undefined) return undefined;
    if (args.some(ts.isSpreadElement)) return undefined;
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
    args: readonly ts.Expression[],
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
    f: ts.FunctionLikeDeclaration,
    site: ts.CallExpression,
    from: Call | undefined,
  ): Value {
    if (f.body === undefined || f.typeParameters !== undefined || f.asteriskToken !== undefined) {
      return undefined;
    }
    for (let c = from; c !== undefined; c = c.from) if (c.fn === f) return undefined;
    const call: Call = { fn: f, site, from };
    const results = ts.isBlock(f.body) ? returnsOf(f.body) : [f.body];
    const [first, ...rest] = results.map((r) => this.at(r, call));
    const v = rest.reduce<Value>(merged, first);
    return writtenResultText(f, f.getSourceFile()) === undefined
      ? v
      : heldAs(writtenKind(f.type!), v);
  }

  given(p: ts.ParameterDeclaration, call: Call | undefined): Given | undefined {
    let frame = call;
    while (frame !== undefined && frame.fn !== p.parent) frame = frame.from;
    if (frame === undefined) return undefined;
    const args = frame.site.arguments;
    if (p.dotDotDotToken !== undefined || args.some(ts.isSpreadElement))
      return { call: frame.from };
    const e = args[frame.fn.parameters.indexOf(p)];
    return e === undefined ? { e: p.initializer, call } : { e, call: frame.from };
  }

  usesOf(d: Held): Uses {
    let known = this.uses.get(d);
    if (known === undefined) this.uses.set(d, (known = usesOf(d, this.reads.declarationOf)));
    return known;
  }

  private named(id: ts.Identifier, call: Call | undefined): Value {
    const d = this.reads.declarationOf(id.text, id);
    if (d === undefined || !(ts.isVariableDeclaration(d) || ts.isParameter(d))) return undefined;
    if (!ts.isIdentifier(d.name)) return undefined;
    const { stores, shared } = this.usesOf(d);
    const v = stores.length === 0 ? this.initial(d, call) : this.afterStores(d, stores, id, call);
    return shared && isTuple(v) && v.of === 'array' ? undefined : v;
  }

  private afterStores(
    d: Held,
    stores: readonly Store[],
    id: ts.Identifier,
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
    if (ts.isIdentifier(skipParenNodes(s.target))) return this.asHeld(d, value);
    const target = skipParenNodes(s.target);
    if (!ts.isPropertyAccessExpression(target) && !ts.isElementAccessExpression(target)) {
      return undefined;
    }
    const root = skipParenNodes(target.expression);
    const before = ts.isIdentifier(root) ? this.at(root, call) : undefined;
    if (!isTuple(before)) return undefined;
    const at = ts.isElementAccessExpression(target)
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
        s.operator === ts.SyntaxKind.PlusPlusToken
          ? ts.SyntaxKind.PlusToken
          : ts.SyntaxKind.MinusToken;
      return binaryValue(k, this.at(s.target, call), scalar('number', 1));
    }
    if (s.operator === ts.SyntaxKind.EqualsToken) return this.at(s.value, call);
    const base = COMPOUND_BASE.get(s.operator);
    return base === undefined
      ? undefined
      : binaryValue(base, this.at(s.target, call), this.at(s.value, call));
  }

  private initial(d: Held, call: Call | undefined): Value {
    if (!ts.isParameter(d)) {
      return d.initializer === undefined ? undefined : this.asHeld(d, this.at(d.initializer, call));
    }
    const given = this.given(d, call);
    if (given === undefined) this.free.add(d.parent);
    return given?.e === undefined ? undefined : this.asHeld(d, this.at(given.e, given.call));
  }

  private asHeld(d: Held, v: Value): Value {
    return this.reads.writtenTypeText(d, d.getSourceFile()) === undefined
      ? v
      : heldAs(writtenKind(d.type!), v);
  }
}
