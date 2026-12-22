// Why: the formatter cannot parse a decorated top-level function, so *.shade.ts is in the `ignorePatterns` of the `[fmt]` section of bunfig.toml and this pass covers shader source.
import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isTypeLiteralNode,
} from 'typescript/ast/is';
import { flattenDiagnosticMessage } from 'typescript/sync';
import { withSourceUnit } from './program/compile-unit.js';

export type SemicolonResult =
  | { readonly ok: true; readonly text: string; readonly inserted: readonly number[] }
  | { readonly ok: false; readonly at: number; readonly message: string };

const STATEMENT_KINDS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.VariableStatement,
  SyntaxKind.ExpressionStatement,
  SyntaxKind.ReturnStatement,
  SyntaxKind.BreakStatement,
  SyntaxKind.ContinueStatement,
  SyntaxKind.ThrowStatement,
  SyntaxKind.DoStatement,
  SyntaxKind.DebuggerStatement,
  SyntaxKind.ImportDeclaration,
  SyntaxKind.ImportEqualsDeclaration,
  SyntaxKind.ExportDeclaration,
  SyntaxKind.ExportAssignment,
  SyntaxKind.TypeAliasDeclaration,
  SyntaxKind.PropertyDeclaration,
  SyntaxKind.IndexSignature,
]);

const TYPE_MEMBER_KINDS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PropertySignature,
  SyntaxKind.MethodSignature,
  SyntaxKind.CallSignature,
  SyntaxKind.ConstructSignature,
  SyntaxKind.IndexSignature,
]);

function missingSemicolonAt(node: Node, sf: SourceFile): number | undefined {
  const kind = node.kind;
  const parent = node.parent as Node | undefined;
  const inTypeBody =
    parent !== undefined && (isInterfaceDeclaration(parent) || isTypeLiteralNode(parent));
  if (inTypeBody ? !TYPE_MEMBER_KINDS.has(kind) : !STATEMENT_KINDS.has(kind)) {
    const bodyless =
      (isFunctionDeclaration(node) || isMethodDeclaration(node)) && node.body === undefined;
    if (!bodyless) return undefined;
  }
  const last = node.getLastToken(sf);
  if (last === undefined) return undefined;
  if (last.kind === SyntaxKind.SemicolonToken) return undefined;
  if (inTypeBody) {
    if (last.kind === SyntaxKind.CommaToken) return undefined;
    const next = sf.text
      .slice(node.getEnd())
      .match(/^[ \t]*(\/\/[^\n]*|\/\*[^]*?\*\/[ \t]*)?(\r?\n)?/);
    if (!next?.[2]) return undefined;
  }
  return node.getEnd();
}

export function insertSemicolons(source: string, fileName = 'source.ts'): SemicolonResult {
  const { sf, firstError } = withSourceUnit(fileName, source, (unit) => ({
    sf: unit.sourceFile,
    firstError: unit.syntaxErrors[0],
  }));
  if (firstError !== undefined)
    return { ok: false, at: firstError.pos, message: flattenDiagnosticMessage(firstError, '\n') };
  const at: number[] = [];
  const visit = (node: Node): void => {
    const pos = missingSemicolonAt(node, sf);
    if (pos !== undefined) at.push(pos);
    node.forEachChild(visit);
  };
  visit(sf);
  const unique = [...new Set(at)].sort((a, b) => a - b);
  let text = '';
  let from = 0;
  for (const pos of unique) {
    text += source.slice(from, pos) + ';';
    from = pos;
  }
  text += source.slice(from);
  return { ok: true, text, inserted: unique };
}
