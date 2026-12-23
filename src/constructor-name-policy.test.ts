// Verifies: Rule 9.5 (docs/language-design.md; traced in reqs/).
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isStringLiteral,
  isSwitchStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { describe, expect, it } from 'bun:test';
import { parseSourceFile } from './compiler/ts/program/source-file.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const TREES = ['core', 'compiler', 'language-service'];

const CONSTRUCTOR = /^(f16|f32|i32|u32|f64|bool|array|vec[234]\w*|mat[234]\w*)$/;
const IN_A_PATTERN = /\b[fiu]32\b|\[iu\]32|vec\[234\]|mat\[234\]/;
const IMPORTED_TABLES = new Set(['SCALAR_CAST', 'VEC_CTOR', 'MAT_CTOR', 'TYPED_BUILTIN']);
const TYPE_READERS = new Set(['scalarOfTypeText', 'lookupTypeName', 'isIntegerType', 'vectorKind']);
const NAME_READERS = new Set(['callName', 'builtinName']);
const CALLEE = /(^|\.)(callee|expression)!?$/;
const CALLEE_PARAMETERS = new Set(['callee', 'fn']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'testing' ? [] : sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

function constructorMatchesIn(fileName: string, text: string): string[] {
  const source = parseSourceFile(fileName, text);
  const bound = new Map<string, Node[]>();
  const collect = (n: Node): void => {
    if ((isVariableDeclaration(n) || isParameterDeclaration(n)) && isIdentifier(n.name)) {
      bound.set(n.name.text, [...(bound.get(n.name.text) ?? []), n]);
    }
    n.forEachChild(collect);
  };
  collect(source);

  const declaredFor = (id: Node, name: string): Node | undefined => {
    const around = (d: Node): Node => {
      let up = d.parent;
      while (
        up.kind !== SyntaxKind.Block &&
        up.kind !== SyntaxKind.SourceFile &&
        up.kind !== SyntaxKind.ArrowFunction &&
        up.kind !== SyntaxKind.FunctionDeclaration &&
        up.kind !== SyntaxKind.MethodDeclaration
      )
        up = up.parent;
      return up;
    };
    return (bound.get(name) ?? [])
      .filter((d) => around(d).pos <= id.pos && id.end <= around(d).end)
      .sort((a, b) => around(b).pos - around(a).pos)[0];
  };

  const isCalleeName = (e: Node, depth = 0): boolean => {
    if (depth > 4) return false;
    if (isPropertyAccessExpression(e)) {
      if (e.name.text === 'fn') return true;
      return e.name.text === 'text' && CALLEE.test(e.expression.getText(source));
    }
    if (isCallExpression(e)) {
      const read = e.expression;
      if (isIdentifier(read)) return NAME_READERS.has(read.text);
      return (
        isPropertyAccessExpression(read) &&
        read.name.text === 'getText' &&
        CALLEE.test(read.expression.getText(source))
      );
    }
    if (isConditionalExpression(e)) {
      return isCalleeName(e.whenTrue, depth + 1) || isCalleeName(e.whenFalse, depth + 1);
    }
    if (!isIdentifier(e)) return false;
    const d = declaredFor(e, e.text);
    if (d === undefined) return false;
    if (isParameterDeclaration(d)) return CALLEE_PARAMETERS.has(e.text);
    return (
      isVariableDeclaration(d) &&
      d.initializer !== undefined &&
      isCalleeName(d.initializer, depth + 1)
    );
  };

  const holdsConstructors = (e: Node): boolean => {
    if (!isIdentifier(e)) return IN_A_PATTERN.test(e.getText(source));
    if (IMPORTED_TABLES.has(e.text)) return true;
    const d = /^[A-Z_\d]+$/.test(e.text) ? declaredFor(e, e.text) : undefined;
    return (
      d !== undefined &&
      isVariableDeclaration(d) &&
      d.initializer !== undefined &&
      IN_A_PATTERN.test(d.initializer.getText(source))
    );
  };

  const found: string[] = [];
  const say = (n: Node): void => {
    found.push(`${fileName}: ${n.getText(source).replace(/\s+/g, ' ').slice(0, 90)}`);
  };
  const visit = (n: Node): void => {
    if (isBinaryExpression(n) && n.operatorToken.kind !== SyntaxKind.EqualsToken) {
      const sides = [n.left, n.right] as const;
      if (
        sides.some(
          (s, i) => isStringLiteral(s) && CONSTRUCTOR.test(s.text) && isCalleeName(sides[1 - i]!),
        )
      )
        say(n);
    } else if (isCallExpression(n) && n.expression.getText(source) === 'isCall') {
      const named = n.arguments[1];
      if (named !== undefined && isStringLiteral(named) && CONSTRUCTOR.test(named.text)) say(n);
    } else if (isCallExpression(n)) {
      const [last] = [...n.arguments].slice(-1);
      if (last !== undefined && isCalleeName(last)) {
        const f = n.expression;
        if (isPropertyAccessExpression(f)) {
          const table = f.name.text === 'hasOwn' ? n.arguments[0]! : f.expression;
          if (/^(has|test|includes|exec|hasOwn)$/.test(f.name.text) && holdsConstructors(table))
            say(n);
        } else if (isIdentifier(f) && TYPE_READERS.has(f.text)) say(n);
      }
    } else if (isElementAccessExpression(n)) {
      if (isCalleeName(n.argumentExpression) && holdsConstructors(n.expression)) say(n);
    } else if (isSwitchStatement(n) && isCalleeName(n.expression)) {
      for (const c of n.caseBlock.clauses) {
        if ('expression' in c && c.kind === SyntaxKind.CaseClause) {
          const label = (c as { expression: Node }).expression;
          if (isStringLiteral(label) && CONSTRUCTOR.test(label.text)) say(label);
        }
      }
    }
    n.forEachChild(visit);
  };
  visit(source);
  return found;
}

const KNOWN: readonly string[] = [
  'compiler/ts/abstract-const.ts: /^(i32|u32|f32|f16|bool|vec[234][iuf]?|mat[234](x[234])?f?|array)$/.test(callee.text)',
  'compiler/ts/abstract-const.ts: CASTS.has(callee.text)',
  'compiler/ts/abstract-const.ts: TYPED_BUILTIN.test(callee)',
  'compiler/ts/abstract-const.ts: TYPED_BUILTIN.test(init.expression.text)',
  'compiler/ts/abstract-const.ts: TYPED_BUILTIN.test(object.expression.text)',
  'compiler/ts/abstract-const.ts: VALUE_TYPE.test(n.expression.text)',
  "compiler/ts/abstract-const.ts: callee === 'f32'",
  "compiler/ts/abstract-const.ts: callee === 'i32'",
  "compiler/ts/abstract-const.ts: callee === 'u32'",
  'compiler/ts/abstract-const.ts: scalarOfTypeText(callee)',
  'compiler/ts/abstract-const.ts: scalarOfTypeText(e.expression.text)',
  'compiler/ts/abstract-const/constant-value.ts: /^[iu]32$/.test(n.expression.getText())',
  "compiler/ts/abstract-const/converting-readers.ts: p.expression.text === 'i32'",
  "compiler/ts/abstract-const/converting-readers.ts: p.expression.text === 'u32'",
  "compiler/ts/abstract-const/edited-quotient.ts: n.expression.getText() === 'f32'",
  "compiler/ts/abstract-const/edited-quotient.ts: type !== 'f32'",
  "compiler/ts/abstract-const/edited-quotient.ts: type !== 'i32'",
  "compiler/ts/abstract-const/edited-quotient.ts: type !== 'u32'",
  "compiler/ts/abstract-const/edited-quotient.ts: type === 'f32'",
  'compiler/ts/abstract-const/element-stores.ts: TYPED_AGGREGATE.test(init.expression.text)',
  'compiler/ts/abstract-const/float-valued.ts: FLOAT_TYPE.test(name)',
  "compiler/ts/abstract-const/held-use.ts: p.expression.text === 'u32'",
  "compiler/ts/abstract-const/i32-minimum.ts: isCall(up, 'i32')",
  "compiler/ts/abstract-const/known-value/known-value.ts: name === 'array'",
  "compiler/ts/abstract-const/known-value/known-value.ts: name === 'i32'",
  "compiler/ts/abstract-const/known-value/known-value.ts: name === 'u32'",
  'compiler/ts/abstract-const/known-value/known-value.ts: vectorKind(types === undefined ? name : `${name}<${types}>`)',
  'compiler/ts/abstract-const/number-of.ts: isIntegerType(type)',
  "compiler/ts/abstract-const/quotient-readers.ts: callee === 'f32'",
  "compiler/ts/abstract-const/quotient-readers.ts: callee === 'i32'",
  "compiler/ts/abstract-const/quotient-readers.ts: callee === 'u32'",
  'compiler/ts/abstract-const/quotient-readers.ts: scalarOfTypeText(callee)',
  'compiler/ts/abstract-const/reduce-reads.ts: INITIALS.has(initial.expression.text)',
  'compiler/ts/abstract-const/syntax-lookup.ts: /^(vec[234]|mat[234]x[234])$/.test(callee.text)',
  'compiler/ts/abstract-const/syntax-lookup.ts: /^(vec[234]|mat[234]x[234])[uifh]$/.test(callee.text)',
  'compiler/ts/abstract-const/typed-node.ts: /^(i32|u32|f32|vec[234][iuf]?)$/.test(n.expression.text)',
  'compiler/ts/abstract-const/written-conversion.ts: TYPED_CONSTRUCTOR.test(n.expression.text)',
  'compiler/ts/abstract-const/written-conversion.ts: WRITTEN_CONVERSION.test(n.expression.text)',
  "compiler/ts/abstract-const/written-syntax.ts: n.expression.getText() === 'i32'",
  'compiler/ts/initializer-type.ts: lookupTypeName(e.expression.text)',
  'compiler/ts/lit-coerce.ts: STATED_TYPE.test(expr.fn)',
  "compiler/ts/lit-coerce.ts: expr.fn === 'u32'",
  "compiler/ts/lit-coerce.ts: part.fn === 'u32'",
  "compiler/ts/loop-bound/float-exact.ts: e.fn === 'f32'",
  "compiler/ts/loop-bound/float-exact.ts: e.fn === 'f64'",
  "compiler/ts/loop-bound/fold-const.ts: expr.fn === 'f32'",
  "compiler/ts/loop-bound/fold-const.ts: expr.fn === 'i32'",
  "compiler/ts/loop-bound/fold-const.ts: expr.fn === 'u32'",
  "compiler/ts/loop-bound/module-number.ts: over.fn === 'f32'",
  'compiler/ts/lower/control/for-header.ts: COUNTER_TYPES.includes(start.expression.text)',
  'compiler/ts/lower/expression-call.ts: MAT_CTOR[name]',
  'compiler/ts/lower/expression-call.ts: SCALAR_CAST[name]',
  'compiler/ts/lower/expression-call.ts: VEC_CTOR[name]',
  "compiler/ts/lower/expression-call.ts: name === 'array'",
  'compiler/ts/lower/made-array/readable.ts: CASTS.has(e.fn)',
  'compiler/ts/lower/statement/pattern-element-source.ts: TYPE_CONSTRUCTOR.test(callee.text)',
  "compiler/ts/lower/statement/pattern-element-source.ts: callee.text === 'array'",
  'compiler/ts/lower/two-reading-consumer.ts: /^(u32|i32)$/.test(callee.text)',
  "compiler/ts/lower/two-reading-consumer.ts: callee.text === 'array'",
  'compiler/ts/lower/two-reading-value.ts: /^(u32|i32)$/.test(n.expression.getText())',
  "compiler/ts/lower/written-check.ts: n.expression.text === 'array'",
  'compiler/ts/lower/written-forms.ts: /^vec[234]([iu])?$/.exec(callee.text)',
  "compiler/ts/lower/written-shape.ts: callee === 'array'",
  "compiler/ts/lower/written-shape.ts: callee === 'i32'",
  "compiler/ts/lower/written-shape.ts: callee === 'u32'",
  "compiler/ts/module-const-f64.ts: ['f64', 'f32', 'i32', 'u32'].includes(expr.fn)",
  "compiler/ts/rounded-float-lit.ts: n.expression.text === 'f32'",
  "compiler/ts/untyped-integer.ts: amount.fn === 'u32'",
  "compiler/ts/written-literal.ts: ['i32', 'u32', 'f32'].includes(n.expression.text)",
  "core/backends/glsl-int.ts: e.fn === 'i32'",
  "core/backends/glsl-int.ts: e.fn === 'u32'",
  "core/backends/glsl/settled-integers.ts: x.fn !== 'i32'",
  "core/backends/glsl/settled-integers.ts: x.fn !== 'u32'",
  "core/backends/glsl/settled-integers.ts: x.fn === 'u32'",
  'core/backends/glsl/value-range.ts: CONVERSIONS.has(e.fn)',
  'core/backends/glsl/value-range.ts: CONVERSIONS.has(fn)',
  "core/backends/wgsl/typed-constants.ts: e.fn !== 'f32'",
  "core/backends/wgsl/typed-constants.ts: e.fn === 'i32'",
  "core/backends/wgsl/typed-constants.ts: e.fn === 'u32'",
  "core/cpu-codegen.ts: e.fn === 'i32'",
  "core/cpu-codegen.ts: e.fn === 'u32'",
  "core/debug/interp.ts: e.fn === 'i32'",
  "core/debug/interp.ts: e.fn === 'u32'",
  "core/emit.ts: e.fn === 'i32'",
  "core/emit.ts: e.fn === 'u32'",
  "core/oracle.ts: e.fn === 'i32'",
  "core/oracle.ts: e.fn === 'u32'",
  "core/passes/const-expr.ts: e.fn !== 'u32'",
  "core/passes/const-value.ts: e.fn === 'i32'",
  "core/passes/const-value.ts: e.fn === 'u32'",
  "core/passes/fp64-lower/expr.ts: e.fn === 'f32'",
  "core/passes/fp64-lower/expr.ts: e.fn === 'f64'",
  "core/passes/fp64-lower/expr.ts: e.fn === 'i32'",
  "core/passes/fp64-lower/expr.ts: e.fn === 'u32'",
  "core/passes/fp64-lower/pair.ts: x.fn === 'f64'",
  "core/passes/kernel-lower-ir/element-locals.ts: bound.fn === 'i32'",
  "core/passes/kernel-lower-ir/element-locals.ts: bound.fn === 'u32'",
  "core/passes/kernel-stores.ts: e.fn === 'u32'",
  "core/passes/opt/const-fold.ts: e.fn !== 'f32'",
  "core/passes/opt/const-fold.ts: e.fn !== 'i32'",
  "core/passes/opt/const-fold.ts: e.fn !== 'u32'",
  'core/passes/opt/if-convert/pure.ts: PURE_CALLS.has(e.fn)',
  "core/passes/parallel-loop/expression-equality.ts: e.fn === 'i32'",
  "core/passes/parallel-loop/expression-equality.ts: e.fn === 'u32'",
];

describe('a match of a constructor name on a call asks for the declaration (Rule 9.5)', () => {
  const found = [
    ...new Set(
      TREES.flatMap((tree) => sourceFiles(join(ROOT, tree))).flatMap((path) =>
        constructorMatchesIn(relative(ROOT, path).split(sep).join('/'), readFileSync(path, 'utf8')),
      ),
    ),
  ].sort();

  it('no source file gains a match on the name alone', () => {
    const added = found.filter((match) => !KNOWN.includes(match));
    expect(
      added,
      'Each line is `file: match`, and the match reads the name of a call as a value constructor. ' +
        'A function the author declares under that name takes the call (Rule 9.5), so the name ' +
        'alone does not say that the call is a conversion. Ask `castOf` (src/core/ir/cast-of.ts) ' +
        'of a call of the IR, and `constructorCallee` ' +
        '(src/compiler/ts/abstract-const/constructor-callee.ts) of a call in the source.',
    ).toEqual([]);
  });

  it('KNOWN lists no match that is gone', () => {
    expect(KNOWN.filter((match) => !found.includes(match))).toEqual([]);
  });

  it('sees each form of a match, and spares a name that is no callee', () => {
    const matchesOf = (text: string) =>
      constructorMatchesIn('x.ts', text).map((match) => match.slice('x.ts: '.length));
    expect(matchesOf("const a = e.fn === 'f32';")).toEqual(["e.fn === 'f32'"]);
    expect(matchesOf("const name = n.expression.text;\nconst a = 'u32' !== name;")).toEqual([
      "'u32' !== name",
    ]);
    expect(matchesOf('const a = /^(f32|i32)$/.test(callee.text);')).toEqual([
      '/^(f32|i32)$/.test(callee.text)',
    ]);
    expect(matchesOf("const CASTS = new Set(['f32']);\nconst a = CASTS.has(e.fn);")).toEqual([
      'CASTS.has(e.fn)',
    ]);
    expect(matchesOf('const a = VEC_CTOR[n.expression.getText()];')).toEqual([
      'VEC_CTOR[n.expression.getText()]',
    ]);
    expect(matchesOf("switch (e.fn) { case 'f32': break; }")).toEqual(["'f32'"]);
    expect(matchesOf("const a = isCall(up, 'i32');")).toEqual(["isCall(up, 'i32')"]);
    expect(matchesOf("const a = type.elem === 'f32' || key === 'array';")).toEqual([]);
    expect(matchesOf("const a = e.fn === 'fract';")).toEqual([]);
  });
});
