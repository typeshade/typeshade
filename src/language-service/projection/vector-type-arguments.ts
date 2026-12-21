import { ts } from '../../compiler/ts/api/index.js';

const VECTOR_NAME = /^vec[234]$/;
const SUFFIX_OF_ELEMENT: Readonly<Record<string, string>> = {
  f32: '',
  i32: 'i',
  u32: 'u',
  f64: 'f64',
};

export function vectorTypeArgumentsAsShortNames(text: string): string {
  if (!/\bvec[234]\s*</.test(text)) return text;
  const syntax = ts.createSourceFile('a.ts', text, ts.ScriptTarget.Latest);
  const edits: { readonly from: number; readonly to: number; readonly suffix: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      VECTOR_NAME.test(node.typeName.text) &&
      node.typeArguments?.length === 1
    ) {
      const argument = node.typeArguments[0]!;
      const written =
        ts.isTypeReferenceNode(argument) &&
        ts.isIdentifier(argument.typeName) &&
        argument.typeArguments === undefined
          ? argument.typeName.text
          : undefined;
      const suffix = written === undefined ? undefined : SUFFIX_OF_ELEMENT[written];
      if (suffix !== undefined) edits.push({ from: node.typeName.end, to: node.end, suffix });
    }
    ts.forEachChild(node, visit);
  };
  visit(syntax);
  let out = text;
  for (const { from, to, suffix } of edits) {
    const blank = ' '.repeat(to - from - suffix.length);
    out = out.slice(0, from) + suffix + blank + out.slice(to);
  }
  return out;
}
