import type { Node, SourceFile } from 'typescript/ast';
import { analyzedTreeOf } from '../../compiler/ts/source-file/analyzed-tree.js';
import {
  isExportSpecifier,
  isIdentifier,
  isImportSpecifier,
  isNamespaceImport,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Checker } from 'typescript/sync';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { abstractConstTableOf } from '../../compiler/ts/symbols.js';
import { spellShaderType } from './spell-type.js';

export function abstractConstLine(
  node: Node,
  defs: readonly ts.DefinitionInfo[],
  uri: string,
  sourceFile: SourceFile,
  analysis: CompileTsSourceResult,
  checker: () => Checker | undefined,
  declaring: CompileTsSourceResult | undefined,
): string | undefined {
  if (!isIdentifier(node) || defs.length === 0) return undefined;
  const declaredIn = (result: CompileTsSourceResult | undefined) =>
    (result === undefined ? undefined : abstractConstTableOf(analyzedTreeOf(result)))?.decls.find((d) =>
      defs.some((def) => def.fileName === d.fileName && def.textSpan.start === d.start),
    );
  const table = abstractConstTableOf(analyzedTreeOf(analysis));
  const decl = declaredIn(analysis) ?? declaredIn(declaring);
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
