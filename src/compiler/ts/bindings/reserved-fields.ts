import { SyntaxKind } from 'typescript/ast';
import type { Node, PropertyDeclaration, SourceFile } from 'typescript/ast';
import { isIdentifier, isPropertyDeclaration } from 'typescript/ast/is';
import type { BindingDecl, StructDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { authorTypeText } from '../context.js';
import { TS_CODES } from '../codes.js';
import { classDeclarationIn, classInFile, hostResourceOf } from '../host-resource.js';
import { heritageTarget } from '../syntax/heritage-target.js';

const ACCESSOR_OWN = ['set'];
const UNIFORM_OWN = ['set', 'needsUpdate', 'dispose'];

function fieldDeclaration(
  sourceFile: SourceFile,
  struct: string,
  field: string,
): { readonly cls: string; readonly node: Node } | undefined {
  const seen = new Set<string>();
  for (let name: string | undefined = struct; name !== undefined && !seen.has(name);) {
    seen.add(name);
    const decl = classDeclarationIn(sourceFile, name);
    if (decl === undefined) return undefined;
    const m = decl.members.find(
      (x): x is PropertyDeclaration =>
        isPropertyDeclaration(x) && x.name.getText(sourceFile) === field,
    );
    if (m !== undefined) return { cls: name, node: m.name };
    const first = decl.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)
      ?.types[0];
    const base = first === undefined ? undefined : heritageTarget(first);
    name = base !== undefined && isIdentifier(base) ? base.text : undefined;
  }
  return undefined;
}

export function refuseReservedFields(
  exported: readonly (readonly [BindingDecl, string])[],
  structs: ReadonlyMap<string, StructDecl>,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (exported.length === 0) return;
  const classOf = classInFile(sourceFile, structs);
  const reported = new Set<string>();
  for (const [binding, as] of exported) {
    const r = hostResourceOf(binding, classOf);
    if (r.kind !== 'resource') continue;
    const host = `${r.resource}<${r.cls}>`;
    const seen = new Set<string>();
    const walk = (s: ShaderType, own: readonly string[]): void => {
      if (s.kind === 'array') return walk(s.elem, ACCESSOR_OWN);
      if (s.kind !== 'struct' || seen.has(s.name)) return;
      seen.add(s.name);
      const decl = structs.get(s.name);
      if (decl === undefined) return;
      for (const f of decl.fields) {
        if (!own.includes(f.name)) {
          walk(f.type, ACCESSOR_OWN);
          continue;
        }
        const at = fieldDeclaration(sourceFile, s.name, f.name);
        const shown = at?.cls ?? authorTypeText(s);
        const key = `${shown}.${f.name}`;
        if (reported.has(key)) continue;
        reported.add(key);
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            at?.node,
            `"${key}" is named like the host accessor's own ${f.name === 'needsUpdate' ? 'property' : 'method'} "${f.name}": "${as}" is a binding the module exports, a ${host} in the host, whose fields are properties of that accessor. Rename the field (Rule 6.1).`,
            TS_CODES.HOST_RESERVED_FIELD,
          ),
        );
      }
    };
    walk(r.struct, r.resource === 'Uniform' ? UNIFORM_OWN : ACCESSOR_OWN);
  }
}
