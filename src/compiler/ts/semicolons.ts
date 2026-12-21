// Why: the formatter cannot parse a decorated top-level function, so *.shade.ts is in the `ignorePatterns` of the `[fmt]` section of bunfig.toml and this pass covers shader source.
import ts from 'typescript';

export type SemicolonResult =
  | { readonly ok: true; readonly text: string; readonly inserted: readonly number[] }
  | { readonly ok: false; readonly at: number; readonly message: string };

const STATEMENT_KINDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.VariableStatement,
  ts.SyntaxKind.ExpressionStatement,
  ts.SyntaxKind.ReturnStatement,
  ts.SyntaxKind.BreakStatement,
  ts.SyntaxKind.ContinueStatement,
  ts.SyntaxKind.ThrowStatement,
  ts.SyntaxKind.DoStatement,
  ts.SyntaxKind.DebuggerStatement,
  ts.SyntaxKind.ImportDeclaration,
  ts.SyntaxKind.ImportEqualsDeclaration,
  ts.SyntaxKind.ExportDeclaration,
  ts.SyntaxKind.ExportAssignment,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.PropertyDeclaration,
  ts.SyntaxKind.IndexSignature,
]);

const TYPE_MEMBER_KINDS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.PropertySignature,
  ts.SyntaxKind.MethodSignature,
  ts.SyntaxKind.CallSignature,
  ts.SyntaxKind.ConstructSignature,
  ts.SyntaxKind.IndexSignature,
]);

function missingSemicolonAt(node: ts.Node, sf: ts.SourceFile): number | undefined {
  const kind = node.kind;
  const parent = node.parent as ts.Node | undefined;
  const inTypeBody =
    parent !== undefined && (ts.isInterfaceDeclaration(parent) || ts.isTypeLiteralNode(parent));
  if (inTypeBody ? !TYPE_MEMBER_KINDS.has(kind) : !STATEMENT_KINDS.has(kind)) {
    const bodyless =
      (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.body === undefined;
    if (!bodyless) return undefined;
  }
  const last = node.getLastToken(sf);
  if (last === undefined) return undefined;
  if (last.kind === ts.SyntaxKind.SemicolonToken) return undefined;
  if (inTypeBody) {
    if (last.kind === ts.SyntaxKind.CommaToken) return undefined;
    const next = sf.text
      .slice(node.getEnd())
      .match(/^[ \t]*(\/\/[^\n]*|\/\*[^]*?\*\/[ \t]*)?(\r?\n)?/);
    if (!next?.[2]) return undefined;
  }
  return node.getEnd();
}

export function insertSemicolons(source: string, fileName = 'source.ts'): SemicolonResult {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const parseErrors = (sf as unknown as { parseDiagnostics: readonly ts.Diagnostic[] })
    .parseDiagnostics;
  if (parseErrors.length > 0) {
    const d = parseErrors[0]!;
    return {
      ok: false,
      at: d.start ?? 0,
      message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
    };
  }
  const at: number[] = [];
  const visit = (node: ts.Node): void => {
    const pos = missingSemicolonAt(node, sf);
    if (pos !== undefined) at.push(pos);
    ts.forEachChild(node, visit);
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
