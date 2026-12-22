import type { ExpressionStatement, Node, SourceFile, StringLiteral } from 'typescript/ast';
import { isExpressionStatement, isStringLiteral } from 'typescript/ast/is';
import { wgslBackend } from '../../core/backends/wgsl.js';
import type { DeclarableCapability } from '../../core/ir/nodes.js';
import { DERIVED_CAPABILITIES } from '../../core/ir/derived-capabilities.js';
import { makeDiagnostic } from './diagnostic.js';
import { TS_CODES } from './codes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { unknownNameSentence } from './unknown-names.js';

const ENABLE_PREFIX = 'enable ';

const isDerived = (cap: string): boolean =>
  (DERIVED_CAPABILITIES as readonly string[]).includes(cap);

function extensionTable(): ReadonlyMap<string, DeclarableCapability> {
  const out = new Map<string, DeclarableCapability>();
  for (const [cap, support] of Object.entries(wgslBackend.capProfile)) {
    if (support?.directive === undefined || isDerived(cap)) continue;
    out.set(support.directive, cap as DeclarableCapability);
  }
  return out;
}

function derivedExtensionNamed(name: string): string | undefined {
  return Object.entries(wgslBackend.capProfile).find(
    ([cap, support]) => isDerived(cap) && support?.directive === name,
  )?.[0];
}

export function enableExtensionNames(): readonly string[] {
  return [...extensionTable().keys()].sort();
}

export function isEnableDirective(node: Node): boolean {
  if (!isExpressionStatement(node)) return false;
  const e = node.expression;
  return isStringLiteral(e) && e.text.startsWith(ENABLE_PREFIX);
}

export function collectEnables(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): DeclarableCapability[] {
  const table = extensionTable();
  const out: DeclarableCapability[] = [];
  for (const stmt of sourceFile.statements) {
    if (!isEnableDirective(stmt)) continue;
    const raw = ((stmt as ExpressionStatement).expression as StringLiteral).text;
    const name = raw.slice(ENABLE_PREFIX.length).trim();
    const cap = table.get(name);
    if (cap === undefined && derivedExtensionNamed(name) !== undefined) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          stmt,
          `The WGSL extension "${name}" is turned on by the type that needs it: write the type, not the directive.`,
          TS_CODES.ENABLE_NAME,
        ),
      );
      continue;
    }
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
