import ts from 'typescript';
import { MATH_OBJECT_DTS } from '../language-service/ambient/math-object.js';
import { declarationForm } from '../language-service/docs/parameter-names/index.js';
import { docOfDeclaration, parseDts } from './ambient-function-docs.js';
import type { DeclaredForm } from './declared-forms.js';

export function mathForms(): DeclaredForm[] {
  const members = parseDts(MATH_OBJECT_DTS).statements.find(ts.isInterfaceDeclaration)!.members;
  return members.filter(ts.isMethodSignature).map((node) => {
    const name = (node.name as ts.Identifier).text;
    const constraints = new Map(
      node.typeParameters?.map((t) => [t.name.text, t.constraint!.getText()]),
    );
    const types = node.parameters.map((p) => {
      const written = p.type!.getText();
      return constraints.get(written) ?? written;
    });
    return {
      key: declarationForm(name, types),
      family: 'math',
      name,
      node,
      doc: docOfDeclaration(node),
      parameterTypes: types,
      resultType: node.type!.getText(),
      typeParameters: [],
      row: undefined,
    };
  });
}
