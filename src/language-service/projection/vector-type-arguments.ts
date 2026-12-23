import type { Node } from 'typescript/ast';
import {
  isClassDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../compiler/ts/program/source-file.js';
import { isModule } from '../../compiler/ts/type-map/builtin-declarations.js';

const VECTOR_NAME = /^vec[234]$/;
const SUFFIX_OF_ELEMENT: Readonly<Record<string, string>> = {
  f32: '',
  i32: 'i',
  u32: 'u',
  f64: 'f64',
};

export function vectorTypeArgumentsAsShortNames(text: string): string {
  if (!/\bvec[234]\s*</.test(text)) return text;
  const syntax = parseSourceFile('a.ts', text);
  const edits: { readonly from: number; readonly to: number; readonly suffix: string }[] = [];
  const generic = new Set(
    (isModule(syntax) ? syntax.statements : []).flatMap((s) =>
      (isClassDeclaration(s) || isInterfaceDeclaration(s) || isTypeAliasDeclaration(s)) &&
      s.name !== undefined &&
      (s.typeParameters?.length ?? 0) > 0
        ? [s.name.text]
        : [],
    ),
  );
  const visit = (node: Node): void => {
    if (
      isTypeReferenceNode(node) &&
      isIdentifier(node.typeName) &&
      VECTOR_NAME.test(node.typeName.text) &&
      !generic.has(node.typeName.text) &&
      node.typeArguments?.length === 1
    ) {
      const argument = node.typeArguments[0]!;
      const written =
        isTypeReferenceNode(argument) &&
        isIdentifier(argument.typeName) &&
        argument.typeArguments === undefined
          ? argument.typeName.text
          : undefined;
      const suffix = written === undefined ? undefined : SUFFIX_OF_ELEMENT[written];
      if (suffix !== undefined) edits.push({ from: node.typeName.end, to: node.end, suffix });
    }
    node.forEachChild(visit);
  };
  visit(syntax);
  let out = text;
  for (const { from, to, suffix } of edits) {
    const blank = ' '.repeat(to - from - suffix.length);
    out = out.slice(0, from) + suffix + blank + out.slice(to);
  }
  return out;
}
