import type { Node, TypeAliasDeclaration, TypeParameterDeclaration } from 'typescript/ast';
import { isTypeAliasDeclaration } from 'typescript/ast/is';
import { directiveStatementOf } from '../../compiler/ts/directive-statement.js';
import { isAmbientDeclaration } from '../hover/ambient-declarations.js';
import { spellShaderType } from '../hover/spell-type.js';
import type { ProgramView } from '../session/program-view.js';
import { doubleQuoted } from './printed-text.js';

const STRING_OR = (rest: string): RegExp =>
  new RegExp(`("(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*')|${rest}`, 'g');

const COMMENT = STRING_OR(String.raw`\/\*[\s\S]*?\*\/|\/\/[^\n]*`);

const SPELLED = STRING_OR(
  String.raw`\bvec([234])(?:(f)\b|<(f32|i32|u32|bool)>|\b)` +
    String.raw`|\bmat([234])x([234])(?:f\b|<f32>|\b)` +
    String.raw`|\b(number|boolean)\b(?!\??\s*:)`,
);

function spelled(text: string): string {
  return text.replace(
    SPELLED,
    (
      whole,
      quoted?: string,
      size?: string,
      _float?: string,
      element?: 'f32' | 'i32' | 'u32' | 'bool',
      columns?: string,
      rows?: string,
      primitive?: string,
    ) => {
      if (quoted !== undefined) return quoted;
      if (primitive !== undefined) return primitive === 'number' ? 'f32' : 'bool';
      if (size !== undefined)
        return spellShaderType({
          kind: 'vec',
          n: Number(size) as 2 | 3 | 4,
          elem: element ?? 'f32',
        });
      if (columns === undefined) return whole;
      return spellShaderType({
        kind: 'mat',
        cols: Number(columns) as 2 | 3 | 4,
        rows: Number(rows) as 2 | 3 | 4,
        elem: 'f32',
      });
    },
  );
}

function oneLine(view: ProgramView, node: Node): string {
  const text = view.api.printer
    .printNode(node)
    .replace(COMMENT, (_whole, quoted?: string) => quoted ?? ' ')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/  +/g, ' ')
    .replace(/([<([]) | ([>)\]])/g, '$1$2')
    .replace(/[;,]? *\}/g, ' }')
    .replace(/\{ +\}/g, '{}')
    .trim();
  return spelled(doubleQuoted(text));
}

const isShaderAlias = (declaration: Node): declaration is TypeAliasDeclaration =>
  isTypeAliasDeclaration(declaration) &&
  !isAmbientDeclaration(declaration) &&
  directiveStatementOf(declaration.getSourceFile()) !== undefined;

export function writtenAliasLine(
  view: ProgramView,
  head: string,
  declaration: Node | undefined,
): string | undefined {
  if (declaration === undefined || !isShaderAlias(declaration)) return undefined;
  const parameters: readonly TypeParameterDeclaration[] = declaration.typeParameters ?? [];
  const generics =
    parameters.length === 0 ? '' : `<${parameters.map((p) => oneLine(view, p)).join(', ')}>`;
  return `${head}${generics} = ${oneLine(view, declaration.type)}`;
}
