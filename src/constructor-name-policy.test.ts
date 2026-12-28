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

const ASKERS = ['core/ir/cast-of.ts', 'compiler/ts/abstract-const/constructor-callee.ts'];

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
        else if (isIdentifier(f) && f.text === 'own' && holdsConstructors(n.arguments[0]!)) say(n);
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

const RESOLVED_FIRST = 'the declaration of the name took the call in the lines above';
const BUILTIN_ONLY = '`lowerCall` returns first for a call that is no `isBuiltinCall`';
const TEXT_DECLARES_FIRST = 'the first test of `call` leaves for a function that the text declares';

const ASKED: ReadonlyMap<string, string> = new Map([
  [
    'compiler/ts/abstract-const.ts: CASTS.has(callee.text)',
    'a declared name gives no origin on either side of the test',
  ],
  [
    'compiler/ts/abstract-const.ts: scalarOfTypeText(e.expression.text)',
    'the name follows `new`, so it names a class and no function',
  ],
  [
    'compiler/ts/abstract-const/reduce-reads.ts: INITIALS.has(initial.expression.text)',
    'the next test refuses a name that the file declares anywhere',
  ],
  [
    'compiler/ts/lower/control/for-header.ts: COUNTER_TYPES.includes(start.expression.text)',
    'the next test, `builtin`, resolves the name in the scope',
  ],
  ['compiler/ts/lower/expression-call.ts: own(MAT_CTOR, name)', RESOLVED_FIRST],
  ['compiler/ts/lower/expression-call.ts: own(SCALAR_CAST, name)', RESOLVED_FIRST],
  ['compiler/ts/lower/expression-call.ts: own(VEC_CTOR, name)', RESOLVED_FIRST],
  ["compiler/ts/lower/expression-call.ts: name === 'array'", RESOLVED_FIRST],
  [
    'core/backends/glsl/value-range.ts: CONVERSIONS.has(fn)',
    'each caller of `writesNoArgument` looks for a function of the module first',
  ],
  ['core/emit-minify/abstract-literals.ts: CONSTANT_CALLS.has(callee)', TEXT_DECLARES_FIRST],
  ['core/emit-minify/abstract-literals.ts: FLOAT_TYPE.test(callee)', TEXT_DECLARES_FIRST],
  ['core/emit-minify/abstract-literals.ts: NOT_FLOAT_RESULT.test(callee)', TEXT_DECLARES_FIRST],
  ['core/passes/fp64-lower/calls.ts: TO_SCALAR[e.fn]', BUILTIN_ONLY],
  ["core/passes/fp64-lower/calls.ts: e.fn === 'f64'", BUILTIN_ONLY],
  [
    'core/passes/grad/tangent-types.ts: RULES[fn]',
    'the caller in `double-flow/walk.ts` leaves for a call with a `declRef` first',
  ],
  [
    'core/passes/opt/if-convert/pure.ts: PURE_CALLS.has(e.fn)',
    'the test before it is `e.declRef === undefined`',
  ],
]);

describe('a match of a constructor name on a call asks for the declaration (Rule 9.5)', () => {
  const files = TREES.flatMap((tree) => sourceFiles(join(ROOT, tree)))
    .map((path) => relative(ROOT, path).split(sep).join('/'))
    .filter((file) => !ASKERS.includes(file));
  const found = [
    ...new Set(
      files.flatMap((file) => constructorMatchesIn(file, readFileSync(join(ROOT, file), 'utf8'))),
    ),
  ].sort();

  it('no source file gains a match on the name alone', () => {
    const added = found.filter((match) => !ASKED.has(match));
    expect(
      added,
      'Each line is `file: match`, and the match reads the name of a call as a value constructor. ' +
        'A function the author declares under that name takes the call (Rule 9.5), so the name ' +
        'alone does not say that the call is a conversion. Ask `castOf` (src/core/ir/cast-of.ts) ' +
        'of a call of the IR, and `constructorCallee` ' +
        '(src/compiler/ts/abstract-const/constructor-callee.ts) of a call in the source. A match ' +
        'that asks another way goes in ASKED with the reason.',
    ).toEqual([]);
  });

  it('ASKED lists no match that is gone', () => {
    expect([...ASKED.keys()].filter((match) => !found.includes(match))).toEqual([]);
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
    expect(matchesOf('const a = own(VEC_CTOR, callee.text);')).toEqual([
      'own(VEC_CTOR, callee.text)',
    ]);
    expect(matchesOf("switch (e.fn) { case 'f32': break; }")).toEqual(["'f32'"]);
    expect(matchesOf("const a = isCall(up, 'i32');")).toEqual(["isCall(up, 'i32')"]);
    expect(matchesOf("const a = type.elem === 'f32' || key === 'array';")).toEqual([]);
    expect(matchesOf("const a = e.fn === 'fract';")).toEqual([]);
  });
});
