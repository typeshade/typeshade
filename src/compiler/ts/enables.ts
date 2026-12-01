import ts from 'typescript';
import { wgslBackend } from '../../core/backends/wgsl.js';
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- `Capability` is the {@link} target below
import type { Capability, DeclarableCapability } from '../../core/ir/nodes.js';
import { makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { unknownNameSentence } from './unknown-names.js';

const ENABLE_PREFIX = 'enable ';

function extensionTable(): ReadonlyMap<string, DeclarableCapability> {
  const out = new Map<string, DeclarableCapability>();
  for (const [cap, support] of Object.entries(wgslBackend.capProfile)) {
    if (support?.directive === undefined) continue;
    out.set(support.directive, cap as DeclarableCapability);
  }
  return out;
}

export function enableExtensionNames(): readonly string[] {
  return [...extensionTable().keys()].sort();
}

export function isEnableDirective(node: ts.Node): boolean {
  if (!ts.isExpressionStatement(node)) return false;
  const e = node.expression;
  return ts.isStringLiteral(e) && e.text.startsWith(ENABLE_PREFIX);
}

export function collectEnables(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): DeclarableCapability[] {
  const table = extensionTable();
  const out: DeclarableCapability[] = [];
  for (const stmt of sourceFile.statements) {
    if (!isEnableDirective(stmt)) continue;
    const raw = ((stmt as ts.ExpressionStatement).expression as ts.StringLiteral).text;
    const name = raw.slice(ENABLE_PREFIX.length).trim();
    const cap = table.get(name);
    if (cap === undefined) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          stmt,
          unknownNameSentence(
            `Unknown WGSL extension "${name}".`,
            name,
            [enableExtensionNames()],
            `"enable ..." takes one of: ${enableExtensionNames().join(', ')}.`,
          ),
          TS_CODES.ENABLE_NAME,
        ),
      );
      continue;
    }
    if (!out.includes(cap)) out.push(cap);
  }
  return out;
}
