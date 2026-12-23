import type { SourceFile } from 'typescript/ast';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { hostGlobalsOf } from '../host-functions/registry.js';

export function reportCrossDeclarationCollisions(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  consts: readonly { readonly name: string }[],
  bindings: readonly { readonly name: string }[],
  overrides: readonly { readonly name: string }[],
  vars: readonly { readonly name: string }[] = [],
  hosts: readonly { readonly name: string }[] = hostGlobalsOf(sourceFile),
): void {
  const kindOf = new Map<string, string>();
  const report = (name: string, prev: string, kind: string): void =>
    void diagnostics.push(
      makeDiagnostic(
        sourceFile,
        undefined,
        `"${name}" is declared as ${prev} and as ${kind}; one module-scope name means one thing.`,
        TS_CODES.DUPLICATE_SYMBOL,
      ),
    );
  const supplied = new Set(hosts.map((h) => h.name));
  for (const [kind, list] of [
    ['a resource', bindings],
    ['an override', overrides],
  ] as const)
    for (const d of list)
      if (supplied.has(d.name)) report(d.name, 'a global the host supplies', kind);
  for (const [kind, list] of [
    ['a module const', consts],
    ['a resource', bindings],
    ['an override', overrides],
    ['a module variable', vars],
  ] as const) {
    for (const d of list) {
      const prev = kindOf.get(d.name);
      if (prev !== undefined && prev !== kind) report(d.name, prev, kind);
      else kindOf.set(d.name, kind);
    }
  }
}
