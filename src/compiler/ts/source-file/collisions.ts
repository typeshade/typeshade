import type { SourceFile } from 'typescript/ast';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export function reportCrossDeclarationCollisions(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  consts: readonly { readonly name: string }[],
  bindings: readonly { readonly name: string }[],
  overrides: readonly { readonly name: string }[],
  vars: readonly { readonly name: string }[] = [],
): void {
  const kindOf = new Map<string, string>();
  for (const [kind, list] of [
    ['a module const', consts],
    ['a resource', bindings],
    ['an override', overrides],
    ['a module variable', vars],
  ] as const) {
    for (const d of list) {
      const prev = kindOf.get(d.name);
      if (prev !== undefined && prev !== kind) {
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            undefined,
            `"${d.name}" is declared as ${prev} and as ${kind}; one module-scope name means one thing.`,
            TS_CODES.DUPLICATE_SYMBOL,
          ),
        );
      } else kindOf.set(d.name, kind);
    }
  }
}
