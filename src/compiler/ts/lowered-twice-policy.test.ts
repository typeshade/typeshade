// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import type { Node } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isCallExpression,
  isIdentifier,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { loweredTwice } from '../../testing/lowered-twice.js';
import { generated, programOf } from '../../testing/lowered-once/programs.js';
import { parseSourceFile } from './program/source-file.js';

const KNOWN: Readonly<Record<string, string>> = {
  'function-values/value.ts heldMemberCalls > lower/expression-misc.ts lowerUserCall':
    'argumentsOnce gave up, and keepingIf took back what it moved',
  'function-values/written-function.ts lowerMethod > lower/class-access.ts lowerAccessorRead':
    'the receiver of a getter that writes, after the question whether the name is a method',
  'function-values/written-function.ts lowerMethod > lower/expression-prop.ts lowerPropertyAccessOf':
    'the receiver, after the question whether the name is a method; #2607 lowers it once',
  'function-values/written-function.ts lowerMethod > lower/optional-values.ts lowerOptionalChain':
    'the receiver in an optional chain, after the same question',
  'lower/class-access.ts receiverFor > lower/class-access.ts receiverFor':
    'the receiver of the setter and of the getter of one compound write',
  'lower/class-access.ts receiverFor > lower/statement/lvalue.ts lowerLValue':
    'an element that a setter writes: its base, and then the element',
  'lower/class-methods/mutating.ts lowerMutatingCall > lower/class-methods/mutating.ts lowerMutatingCall':
    'the place that a chain starts from, once for each call of the chain',
  'lower/class-methods/mutating.ts lowerMutatingCall > lower/statement/lvalue.ts lowerLValue':
    'an element that a method writes: its base, and then the element',
  'lower/class-methods/mutating.ts lowerMutatingCall > lower/statement/lvalue.ts lowerMemberLValue':
    'a field that a method writes, read and then lowered as a place',
  'lower/control/for-update.ts lowerUpdate > lower/statement/lvalue.ts lowerLValue':
    'an element under ++: its base, and then the element',
  'lower/control/for-update.ts lowerUpdate > lower/statement/lvalue.ts lowerMemberLValue':
    'a field under ++, lowered as a place',
  'lower/expression-call/counter-arguments.ts lowerArguments > lower/expression-call/counter-arguments.ts lowerArguments':
    'the arguments of a builtin that takes a union, for its message',
  'lower/expression-misc.ts lowerUserCall > lower/expression-misc.ts lowerUserCall':
    'one argument in each arm of a held function value, where argumentsOnce does not apply',
  'lower/expression-prop.ts lowerPropertyAccessOf > lower/class-methods/call.ts lowerClassCall':
    'the receiver of a call, after the question whether the callee holds a function value',
  'lower/expression-prop.ts lowerPropertyAccessOf > lower/class-methods/mutating.ts lowerMutatingCall':
    'the receiver of a writing call, after the same question',
  'lower/expression-prop.ts lowerPropertyAccessOf > lower/expression-prop.ts lowerPropertyAccessOf':
    'the receiver of a callee that is unknown, for the message',
  'lower/optional-values.ts lowerOptionalChain > lower/expression-prop.ts lowerPropertyAccessOf':
    'the receiver behind "?.", which its chain alias answers',
  'lower/optional-values.ts lowerOptionalChain > lower/index-select.ts lowerIndexOf':
    'the list behind "?.[]", which its chain alias answers',
  'lower/optional-values/nullish.ts lowerNullishAssign > lower/statement/lvalue.ts lowerMemberLValue':
    'the target of ??=, lowered as a place',
  'lower/references.ts lowerReferenceArgument > lower/statement/lvalue.ts lowerLValue':
    'an element that a function writes: its base, and then the element',
  'lower/references.ts lowerReferenceArgument > lower/statement/lvalue.ts lowerMemberLValue':
    'a field that a function writes, lowered as a place',
  'lower/statement.ts lowerStatementKind > union/dispatch.ts lowerCaseWithin':
    'one lowering for each case of a union, with the operands behind aliases',
  'union/call.ts lowerUnionCall > lower/expression-call/counter-arguments.ts lowerArguments':
    'the arguments of a builtin that takes a union, which their aliases answer',
  'union/call.ts lowerUnionCall > union/dispatch.ts lowerCaseWithin':
    'one lowering for each case of a union, with the operands behind aliases',
  'union/compound.ts lowerUnionCompound > union/compound.ts caseArithmetic':
    'the two sides of a compound write, which their aliases answer',
};

const CLASSES = `"use typeshade";
class R { k: array<f32, 2> = [1., 2.]; w: f32 = 3.; at(): f32 { return this.w; } }
class Q {
  r: R = new R();
  o: f32 | undefined;
  x: f32 = 1.;
  bump(): f32 { this.x += 1.; return this.x; }
  inc(a: f32): this { this.x += a; return this; }
  get g(): f32 { return this.x; }
  set g(v: f32) { this.x = v; }
  get writes(): f32 { this.x += 1.; return this.x; }
}
class Inner { n: f32 = 0.; bump(): void { this.n += 1.; } }
class Outer { inner: Inner = new Inner(); id() { return this; } up(): void { this.inner.bump(); } }
class Chain { k: f32 = 0.; id() { return this; } poke(): void { this.k = 1.; } go(): void { this.id().poke(); } }
type M = i32 | u32;
type B = f32 | vec3;
function half(m: M): f32 { return f32(m + 1.5); }
function either(): B { return 1.; }
function twice(b: B): B { return b * 2.; }
function op(x: f32): Q | undefined { return x > 0. ? new Q() : undefined; }
function writes(i: Inner): f32 { i.n += 1.; return i.n; }
function sq(a: f32): f32 { return a * a; }
function neg(a: f32): f32 { return -a; }
function pass(f: (a: f32) => f32): f32 { return f(1.); }
function after(k: f32): (a: f32, b: f32) => f32 {
  const g = k > 1. ? sq : neg;
  return (a: f32, b: f32): f32 => g(a) + b;
}
function plain(a: f32, b: f32): f32 { return a * b; }
`;

const BODIES: readonly string[] = [
  'return op(x)?.r.k[1] ?? 1.;',
  'const q = new Q(); q.inc(1.).inc(2.); return q.x;',
  'let qs: array<Q, 2> = [new Q(), new Q()]; qs[1].g = 3.; return qs[1].x;',
  'const q = new Q(); q.g += 1.; return q.g + q.writes;',
  'let qs: array<Q, 2> = [new Q(), new Q()]; qs[1].bump(); return qs[1].x;',
  'const o = new Outer(); o.inner.bump(); return o.inner.n + writes(o.inner);',
  'let xs: array<f32, 2> = [1., 2.]; xs[1]++; const q = new Q(); q.x++; return xs[1] + q.x;',
  'let is: array<Inner, 2> = [new Inner(), new Inner()]; return writes(is[1]);',
  'const c = new Chain(); c.go(); return c.k;',
  'const q = new Q(); q.o ??= x; return q.o ?? 0.;',
  'return vec4(either(), 0., 0., 1.).x;',
  'const a: M = i32(1); return half(a);',
  'let a: M = i32(1); const m: M = u32(2); a += m; return half(a);',
  'const m = x > 1. ? after(2.) : plain; return m(3., 2.);',
  'const r = new R(); const f = x > 0. ? sq : neg; const g = r.at; return f(x) + g();',
  'console.count(); return x;',
  'const b = twice(either()); return x;',
];

const programs = [
  ...BODIES.map((body) => `${CLASSES}export function f(x: f32): f32 { ${body} }\n`),
  programOf(generated(2956, 60)),
];

const DROPS: ReadonlySet<string> = new Set([
  'peek',
  'peeking',
  'withoutTrace',
  'keepingIf',
  'tentatively',
]);
const LOWERS: ReadonlySet<string> = new Set([
  'expression',
  'lvalue',
  'lowerExpression',
  'lowerLValue',
  'lowerIntoPlace',
  'lowerPropertyAccess',
  'lowerOptionalOperand',
]);

const KEPT_WITH_NO_WORD: Readonly<Record<string, string>> = {
  'lower/chains.ts': 'the root of a chain, whose indexes are temporaries already',
  'tagged/type-test.ts': 'the left side of instanceof, whose value is the test',
};

const calleeName = (node: Node): string | undefined => {
  if (!isCallExpression(node)) return undefined;
  const callee = node.expression;
  if (isPropertyAccessExpression(callee)) return callee.name.text;
  return isIdentifier(callee) ? callee.text : undefined;
};

function silentLowerings(file: string, text: string): string[] {
  const found: string[] = [];
  const visit = (node: Node, dropped: boolean): void => {
    const name = calleeName(node);
    const within = dropped || (name !== undefined && DROPS.has(name));
    if (name !== undefined && isCallExpression(node) && LOWERS.has(name) && !within) {
      const silent = node.arguments.some(
        (a) => isArrayLiteralExpression(a) && a.elements.length === 0,
      );
      if (silent) found.push(file);
    }
    node.forEachChild((c) => void visit(c, within));
  };
  visit(parseSourceFile(file, text), false);
  return found;
}

describe('a second lowering of one expression is known (Rule 7.9, #2896)', () => {
  it('each pair of places that lowers one expression twice is in KNOWN, and each is still there', () => {
    const found = [...loweredTwice(programs)];
    expect(
      found.filter(([pair]) => KNOWN[pair] === undefined),
      'One expression is lowered by two places, and each keeps its value. Lower it once and hand ' +
        'the value on, or ask for the type with `peek` (src/compiler/ts/lower/peek.ts). If both ' +
        'lowerings must stay, test that a call in the expression runs once, and add the pair to KNOWN.',
    ).toEqual([]);
    const pairs = new Set(found.map(([pair]) => pair));
    expect(
      Object.keys(KNOWN).filter((pair) => !pairs.has(pair)),
      'These pairs are gone: remove them from KNOWN.',
    ).toEqual([]);
  });

  it('a lowering whose diagnostics go nowhere takes back what it moved', () => {
    const root = fileURLToPath(new URL('./', import.meta.url));
    const found = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .flatMap((f) =>
        silentLowerings(f.replaceAll('\\', '/'), readFileSync(join(root, f), 'utf8')),
      );
    expect(
      [...new Set(found)].sort(),
      'A lowering with `[]` for its diagnostics is asked for its type. Use `peek`, or put it in ' +
        '`scope.withoutTrace` or `scope.keepingIf`.',
    ).toEqual(Object.keys(KEPT_WITH_NO_WORD));
  });

  it('sees a second lowering and a silent one', () => {
    expect(silentLowerings('a.ts', 'scope.lower.expression(node, sourceFile, scope, []);')).toEqual(
      ['a.ts'],
    );
    expect(
      silentLowerings(
        'a.ts',
        'scope.withoutTrace(() => lowerExpression(node, sourceFile, scope, []));',
      ),
    ).toEqual([]);
  });
});
