import type { Node, SourceFile } from 'typescript/ast';
import { isClassDeclaration, isIdentifier, isParameterDeclaration } from 'typescript/ast/is';
import type { ModuleVarDecl } from '../../core/ir/nodes.js';
import { emittedMemberName, writtenMemberName } from './class-names/member-names.js';
import { staticFieldDeclarations } from './class-names/static-fields.js';
import { staticConstName } from './static-const-name.js';
import { constantNamesWritten } from './joined-names/constants.js';
import { declaredNameOf } from './syntax/declared-name.js';

const sourceNames = new WeakMap<ModuleVarDecl, string>();

export const moduleVarSourceName = (decl: ModuleVarDecl): string =>
  sourceNames.get(decl) ?? decl.name;

export function renamedModuleVar(decl: ModuleVarDecl, taken: Set<string>): ModuleVarDecl {
  let name = `${decl.name}_module`;
  for (let n = 1; taken.has(name); n++) name = `${decl.name}_module_${String(n)}`;
  taken.add(name);
  const renamed = { ...decl, name };
  sourceNames.set(renamed, moduleVarSourceName(decl));
  return renamed;
}

export function separateModuleVars(
  sourceFile: SourceFile,
  vars: readonly ModuleVarDecl[],
  declarations: readonly { readonly name: string }[],
): ModuleVarDecl[] {
  if (vars.length === 0) return [];
  const parameters = new Set<string>();
  const statics = new Set(
    [...staticFieldDeclarations(sourceFile).keys()].flatMap((field) =>
      constantNamesWritten(sourceFile, field),
    ),
  );
  if (!vars.some((decl) => statics.has(decl.name))) return [...vars];
  const taken = new Set([...vars, ...declarations].map((d) => d.name));
  const visit = (node: Node): void => {
    if (isIdentifier(node)) taken.add(node.text);
    if (isParameterDeclaration(node) && isIdentifier(node.name)) parameters.add(node.name.text);
    if (isClassDeclaration(node) && node.name !== undefined) {
      for (const member of node.members) {
        const written = declaredNameOf(member);
        const name = written === undefined ? undefined : writtenMemberName(written);
        if (name !== undefined) taken.add(staticConstName(node.name.text, emittedMemberName(name)));
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return vars.map((decl) => {
    if (!statics.has(decl.name) || !parameters.has(decl.name)) return decl;
    return renamedModuleVar(decl, taken);
  });
}
