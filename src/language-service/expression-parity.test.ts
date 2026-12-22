// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { beforeAll, describe, expect, it } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isElementAccessExpression,
  isExpression,
  isIdentifier,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { isNumberLiteralType, isStringLiteralType, isUnionType, TypeFlags } from 'typescript/sync';
import type { Checker, Type, TypeReference } from 'typescript/sync';
import { SHADE_FILES } from '../../examples/_example-file.js';
import { compileTsProgram } from '../compiler/ts/source-file.js';
import type { ShaderType } from '../core/ir/types.js';
import { SHADE_DTS } from './ambient.js';
import { optionalInner, optionalAbsence } from '../compiler/ts/optional.js';
import { createTypeshadeLanguageService } from './service.js';
import { LanguageSession } from './session/language-session.js';
import { request } from './session/request.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const readRoot = (uri: string): string | undefined => {
  try {
    return readFileSync(join(ROOT, uri), 'utf8');
  } catch {
    return undefined;
  }
};

function shippedPrograms(): { readonly uri: string; readonly text: string }[] {
  const files: string[] = [...SHADE_FILES.values()]
    .filter((f) => !/^(?:hosts|path)\//.test(f))
    .map((f) => join(ROOT, 'examples', f));
  for (const d of readdirSync(join(ROOT, 'journeys'), { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of readdirSync(join(ROOT, 'journeys', d.name))) {
      if (f.endsWith('.shade.ts')) files.push(join(ROOT, 'journeys', d.name, f));
    }
  }
  return files.sort().map((path) => ({
    uri: `/${relative(ROOT, path).split('\\').join('/')}`,
    text: readFileSync(path, 'utf8'),
  }));
}

function spell(t: ShaderType): string {
  switch (t.kind) {
    case 'scalar':
      return t.scalar;
    case 'f64':
      return 'f64';
    case 'vec':
      return `vec${t.n}<${t.elem}>`;
    case 'vec64':
      return `vec${t.n}<f64>`;
    case 'mat':
      return `mat${t.cols}x${t.rows}<${t.elem}>`;
    case 'array':
      return t.size === undefined
        ? `array<${spell(t.elem)}>`
        : `array<${spell(t.elem)}, ${t.size}>`;
    case 'atomic':
      return `atomic<${t.elem}>`;
    case 'struct': {
      const inner = optionalInner(t);
      return inner === undefined
        ? t.name
        : [
            spell(inner),
            ...(optionalAbsence(t)! & 2 ? ['null'] : []),
            ...(optionalAbsence(t)! & 1 ? ['undefined'] : []),
          ]
            .sort()
            .join(' | ');
    }
    default:
      return t.kind;
  }
}

function spellTs(
  checker: Checker,
  t: Type,
  structs: ReadonlyMap<string, string> = new Map(),
): string {
  const again = (u: Type): string => spellTs(checker, u, structs);
  if (t.flags & TypeFlags.Any) return 'any';
  if (t.flags & TypeFlags.BooleanLike) return 'bool';
  if (isUnionType(t)) {
    const parts = [...new Set(t.getTypes().map((u) => again(u)))].sort();
    return parts.length === 1 ? parts[0]! : parts.join(' | ');
  }
  if (t.getAliasSymbol()?.name === 'ReadView' && t.getAliasTypeArguments()[0] !== undefined) {
    return again(t.getAliasTypeArguments()[0]!);
  }
  if (checker.isTupleType(t)) {
    const elems = checker.getTypeArguments(t as TypeReference);
    const spelled = [...new Set(elems.map((e) => again(e)))];
    return spelled.length === 1 ? `array<${spelled[0]}, ${elems.length}>` : 'tuple';
  }
  const literal = (x: Type): string =>
    isStringLiteralType(x) || isNumberLiteralType(x) ? String(x.value) : checker.typeToString(x);
  const tuple = (x: Type): readonly Type[] => {
    const nn = checker.getNonNullableType(x);
    return checker.isTupleType(nn) ? checker.getTypeArguments(nn as TypeReference) : [];
  };
  for (const p of checker.getPropertiesOfType(t)) {
    const tag = /^__@(\w+)Tag@/.exec(p.escapedName as string)?.[1];
    if (tag === undefined) continue;
    const value = checker.getTypeOfSymbol(p);
    const args = tuple(value);
    switch (tag) {
      case 'f32':
      case 'i32':
      case 'u32':
      case 'f64':
        return tag;
      case 'vec':
        return `vec${literal(args[1]!)}<${literal(args[0]!)}>`;
      case 'vec64':
        return `vec${literal(checker.getNonNullableType(value))}<f64>`;
      case 'mat':
        return `mat${literal(args[1]!)}x${literal(args[2]!)}<${literal(args[0]!)}>`;
      case 'array': {
        const n = literal(args[1]!);
        const elem = again(args[0]!);
        return n === 'number' ? `array<${elem}>` : `array<${elem}, ${n}>`;
      }
      case 'atomic':
        return `atomic<${again(checker.getNonNullableType(value))}>`;
      default:
        return `#${tag}`;
    }
  }
  if (t.flags & TypeFlags.NumberLike) return 'number';
  const name = t.getAliasSymbol()?.name ?? t.getSymbol()?.name;
  if (name !== undefined && name !== '__type' && name !== '__object') {
    const namespacedStruct = [...structs.values()].find((structName) =>
      structName.endsWith(`_${name}`),
    );
    return namespacedStruct ?? name;
  }

  const fields = checker
    .getPropertiesOfType(t)
    .map((p) => p.name)
    .filter((n) => !n.startsWith('__@'))
    .sort()
    .join(',');
  const structName = structs.get(fields);
  if (structName !== undefined) return structName;
  return checker.typeToString(t);
}

interface Divergence {
  readonly uri: string;
  readonly text: string;
  readonly reads: string;
  readonly compiler: string;
  readonly editor: string;
}

function expressionsBySpan(
  sf: SourceFile,
  mapStart: (offset: number) => number,
  mapEnd: (offset: number) => number,
): Map<string, Expression> {
  const out = new Map<string, Expression>();
  const visit = (node: Node): void => {
    if (isExpression(node)) {
      const key = `${mapStart(node.getStart(sf))}:${mapEnd(node.getEnd())}`;
      if (!out.has(key)) out.set(key, node);
    }
    node.forEachChild(visit);
  };
  visit(sf);
  return out;
}

const isNumericConstant = (node: Expression): boolean =>
  isNumericLiteral(node) ||
  (isPrefixUnaryExpression(node) && isNumericLiteral(node.operand)) ||
  (isParenthesizedExpression(node) && isNumericConstant(node.expression));

function isAbstractCall(
  node: Expression,
  editor: string,
  compilerOf: ReadonlyMap<Expression, string>,
): boolean {
  if (!isCallExpression(node) || !/^(number|array<number, \d+>)$/.test(editor)) return false;
  const numeric = node.arguments.filter(
    (a) => !/^(bool|vec[234]<bool>)$/.test(compilerOf.get(a) ?? ''),
  );
  return numeric.length > 0 && numeric.every(isNumericConstant);
}

function readsOf(node: Expression): string | undefined {
  if (isPropertyAccessExpression(node)) return `.${node.name.text}`;
  if (isElementAccessExpression(node)) return '[]';
  if (isCallExpression(node)) {
    const callee = node.expression;
    if (isPropertyAccessExpression(callee)) return `.${callee.name.text}()`;
    if (isIdentifier(callee)) return `${callee.text}()`;
    return '()';
  }
  return undefined;
}

function inputsOf(node: Expression): readonly Expression[] {
  if (isPropertyAccessExpression(node)) return [node.expression];
  if (isElementAccessExpression(node)) return [node.expression, node.argumentExpression];
  if (isCallExpression(node)) {
    const receiver = isPropertyAccessExpression(node.expression)
      ? [node.expression.expression]
      : [];
    return [...node.arguments, ...receiver];
  }
  return [];
}

function firstDivergences(
  programs: readonly { readonly uri: string; readonly text: string }[],
  ambientLib: string = SHADE_DTS,
): { readonly divergences: Divergence[]; readonly compared: number } {
  const divergences: Divergence[] = [];
  let compared = 0;
  for (const { uri, text } of programs) {
    const { result, sourceFile: written } = compileTsProgram(text, {
      fileName: uri,
      readDocument: readRoot,
    });
    const session = new LanguageSession({ ambientLib, readDocument: readRoot });
    session.openDocument(uri, text, undefined);
    request(session, (view) => {
      const checker = view.checker;
      const projection = view.plan.projectionOf(uri)!;
      const structs = new Map(
        result.structs.map((c) => [
          c.decl.fields
            .map((f) => f.name)
            .sort()
            .join(','),
          c.decl.name,
        ]),
      );
      const identity = (offset: number): number => offset;
      const inWritten = expressionsBySpan(written, identity, identity);
      const inProjected = expressionsBySpan(
        view.sourceFile(uri)!,
        (o) => projection.toOriginal(o),
        (o) => projection.toOriginal(o),
      );

      const agrees = new Map<Expression, boolean>();
      const typed: { node: Expression; compiler: string; editor: string }[] = [];
      for (const e of result.expressions) {
        const key = `${e.start}:${e.start + e.length}`;
        const node = inWritten.get(key);
        const seen = inProjected.get(key);
        if (node === undefined || seen === undefined) continue;
        const compiler = spell(e.type);
        const editor = spellTs(checker, checker.getTypeAtLocation(seen), structs);
        agrees.set(node, compiler === editor);
        typed.push({ node, compiler, editor });
        compared++;
      }
      const compilerOf = new Map(typed.map((t) => [t.node, t.compiler]));
      for (const { node, compiler, editor } of typed) {
        if (compiler === editor) continue;
        const reads = readsOf(node);
        if (reads === undefined) continue;
        if (isAbstractCall(node, editor, compilerOf)) continue;
        const clean = inputsOf(node).every((i) => isNumericConstant(i) || agrees.get(i) !== false);
        if (!clean) continue;
        divergences.push({ uri, text: node.getText(written), reads, compiler, editor });
      }
    });
    session.closeDocument(uri);
  }
  return { divergences, compared };
}

const groupOf = (d: Divergence): string => `${d.reads} | ${d.compiler} | ${d.editor}`;

const KNOWN: Readonly<Record<string, 'A'>> = {
  'determinant() | f32 | number': 'A',
};

describe('the editor gives every expression the type the compiler gives it (Rule 12.7, 0015)', () => {
  const programs = shippedPrograms();

  it('sees a divergence when one is there: the declaration #271 fixed, put back', () => {
    const fixed = 'readonly length: number extends N ? u32 : N';
    expect(SHADE_DTS).toContain(fixed);
    const before = SHADE_DTS.replace(fixed, 'readonly length: N');
    const example = programs.filter((p) => p.uri.endsWith('/array-length.shade.ts'));
    expect(example).toHaveLength(1);
    const { divergences } = firstDivergences(example, before);
    expect(divergences.map(groupOf)).toContain('.length | u32 | number');
    expect(firstDivergences(example).divergences.map(groupOf)).not.toContain(
      '.length | u32 | number',
    );
  });

  it('types an array(...) of typed values as the compiler does: element and count (class C)', () => {
    const text = `"use typeshade";
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const a = array(uv.x, uv.y, 1.);
  const b = array(vec2(uv.x), uv);
  const c = array<vec4, 2>(vec4(uv, 0., 1.), vec4(1.));
  const i = array(i32(uv.x), i32(uv.y));
  return c[1] * (a[2] + b[0].x + f32(i[0]));
}
`;
    const probe = [{ uri: '/probe/array.shade.ts', text }];
    const service = createTypeshadeLanguageService();
    service.openDocument('/probe/array.shade.ts', text);
    expect(service.getDiagnostics('/probe/array.shade.ts')).toEqual([]);
    expect(firstDivergences(probe).divergences.map(groupOf)).toEqual([]);
    const before = SHADE_DTS.replace(/^declare function array<V extends readonly.*\n/m, '');
    expect(before).not.toBe(SHADE_DTS);
    expect(firstDivergences(probe, before).divergences.map(groupOf)).toEqual([
      'array() | array<f32, 3> | array<number>',
      'array() | array<vec2<f32>, 2> | array<vec2<f32>>',
      'array() | array<i32, 2> | array<i32>',
    ]);
  });

  it('reads every shipped program, and compares enough of each to mean something', () => {
    expect(programs.length).toBeGreaterThanOrEqual(80);
    expect(programs.some((p) => p.uri.startsWith('/journeys/'))).toBe(true);
  });

  let divergences: readonly Divergence[] = [];
  let compared = 0;
  beforeAll(() => {
    ({ divergences, compared } = firstDivergences(programs));
  }, 120_000);

  it('compared the front end and the checker on thousands of expressions', () => {
    expect(compared).toBeGreaterThanOrEqual(10000);
  });

  it('finds no first divergence KNOWN does not list', () => {
    const unknown = divergences.filter((d) => KNOWN[groupOf(d)] === undefined);
    expect(
      unknown.map((d) => `${groupOf(d)}   at ${d.uri}: ${d.text.replace(/\s+/g, ' ')}`),
    ).toEqual([]);
  });

  it('lists no group that has stopped occurring', () => {
    const seen = new Set(divergences.map(groupOf));
    expect(Object.keys(KNOWN).filter((g) => !seen.has(g))).toEqual([]);
  });
});
