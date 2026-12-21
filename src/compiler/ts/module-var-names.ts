import { ts } from './api/index.js';
import type { ModuleVarDecl } from '../../core/ir/nodes.js';
import { emittedMemberName, writtenMemberName } from './class-names/member-names.js';
import { staticFieldDeclarations } from './class-names/static-fields.js';
import { staticConstName } from './static-const-name.js';

const sourceNames = new WeakMap<ModuleVarDecl, string>();

export const moduleVarSourceName = (decl: ModuleVarDecl): string =>
  sourceNames.get(decl) ?? decl.name;

export function separateModuleVars(
  sourceFile: ts.SourceFile,
  vars: readonly ModuleVarDecl[],
  declarations: readonly { readonly name: string }[],
): ModuleVarDecl[] {
  if (vars.length === 0) return [];
  const parameters = new Set<string>();
  const statics = new Set(
    [...staticFieldDeclarations(sourceFile).keys()].map((field) => {
      const dot = field.indexOf('.');
      return staticConstName(field.slice(0, dot), emittedMemberName(field.slice(dot + 1)));
    }),
  );
  if (!vars.some((decl) => statics.has(decl.name))) return [...vars];
  const taken = new Set([...vars, ...declarations].map((d) => d.name));
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) taken.add(node.text);
    if (ts.isParameter(node) && ts.isIdentifier(node.name)) parameters.add(node.name.text);
    if (ts.isClassDeclaration(node) && node.name !== undefined) {
      for (const member of node.members) {
        const name = member.name === undefined ? undefined : writtenMemberName(member.name);
        if (name !== undefined) taken.add(staticConstName(node.name.text, emittedMemberName(name)));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return vars.map((decl) => {
    if (!statics.has(decl.name) || !parameters.has(decl.name)) return decl;
    let name = `${decl.name}_module`;
    for (let n = 1; taken.has(name); n++) name = `${decl.name}_module_${String(n)}`;
    taken.add(name);
    const renamed = { ...decl, name };
    sourceNames.set(renamed, decl.name);
    return renamed;
  });
}
