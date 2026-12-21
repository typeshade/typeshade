import type { Node, SourceFile } from 'typescript/ast';
import {
  isExportSpecifier,
  isIdentifier,
  isImportSpecifier,
  isNamespaceImport,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Checker } from 'typescript/sync';
import { abstractConstTableOf } from '../../compiler/ts/symbols.js';
import { spellShaderType } from './spell-type.js';

export function abstractConstLine(
  node: Node,
  defs: readonly ts.DefinitionInfo[],
  uri: string,
  sourceFile: SourceFile,
  tree: SourceFile,
  checker: () => Checker | undefined,
  declaring: SourceFile | undefined,
): string | undefined {
  if (!isIdentifier(node) || defs.length === 0) return undefined;
  const declaredIn = (declaringTree: SourceFile | undefined) =>
    (declaringTree === undefined ? undefined : abstractConstTableOf(declaringTree))?.decls.find(
      (d) => defs.some((def) => def.fileName === d.fileName && def.textSpan.start === d.start),
    );
  const table = abstractConstTableOf(tree);
  const decl = declaredIn(tree) ?? declaredIn(declaring);
  if (decl === undefined) return undefined;
  const name = node.text;
  const start = node.getStart(sourceFile);
  const access =
    isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : undefined;
  if (decl.fileName !== uri || start !== decl.start) {
    const spans = [node, ...(access !== undefined ? [access] : [])].map((n) => {
      const at = n.getStart(sourceFile);
      return { start: at, length: n.getEnd() - at };
    });
    const read = table?.reads.find((r) =>
      spans.some((s) => s.start === r.start && s.length === r.length),
    );
    if (read?.type != null) {
      const type = spellShaderType(read.type);
      const left = access?.expression;
      const viaImport =
        left !== undefined &&
        (checker()
          ?.getSymbolAtLocation(left)
          ?.declarations?.some((d) => isNamespaceImport(d)) ??
          false);
      const owner =
        left === undefined || viaImport
          ? undefined
          : isPropertyAccessExpression(left)
            ? left.name.text
            : left.getText(sourceFile);
      if (decl.keyword === 'const')
        return owner === undefined ? `const ${name}: ${type}` : `const ${owner}.${name}: ${type}`;
      return owner === undefined
        ? `(property) ${name}: ${type}`
        : `(property) ${owner}.${name}: ${type}`;
    }
  }
  const types = decl.integerWritten ? 'i32, u32, f32 or f64' : 'f32 or f64';
  const parent = node.parent;
  const alias = (isImportSpecifier(parent) || isExportSpecifier(parent)) && parent.name === node;
  return `${alias ? '(alias) ' : ''}${decl.keyword} ${name} = ${decl.written} (${types} where it is read)`;
}
