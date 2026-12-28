import type { Node, SourceFile, Statement } from 'typescript/ast';
import {
  isClassDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isVariableStatement,
} from 'typescript/ast/is';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { rangeForSpan } from '../positions.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeDocumentSymbol, TypeshadeSymbolKind } from '../types.js';
import { stageOf } from './entry-stage.js';

function symbolAt(
  sourceFile: SourceFile,
  node: Node,
  name: Node,
  text: string,
  kind: TypeshadeSymbolKind,
  extra: {
    detail?: string;
    children?: readonly TypeshadeDocumentSymbol[];
  } = {},
): TypeshadeDocumentSymbol {
  const span = (of: Node) => ({
    start: of.getStart(),
    length: of.getEnd() - of.getStart(),
  });
  return {
    name: text,
    kind,
    ...(extra.detail === undefined ? {} : { detail: extra.detail }),
    range: rangeForSpan(sourceFile.text, span(node)),
    selectionRange: rangeForSpan(sourceFile.text, span(name)),
    ...(extra.children?.length ? { children: extra.children } : {}),
  };
}

function fieldsOf(
  sourceFile: SourceFile,
  members: readonly Node[],
): readonly TypeshadeDocumentSymbol[] {
  return members.flatMap((member) => {
    return (isPropertyDeclaration(member) || isPropertySignatureDeclaration(member)) &&
      isIdentifier(member.name)
      ? [symbolAt(sourceFile, member, member.name, member.name.text, 'field')]
      : [];
  });
}

function structOutline(
  sourceFile: SourceFile,
  statement: Statement,
  structNames: ReadonlySet<string>,
): TypeshadeDocumentSymbol[] {
  if (isClassDeclaration(statement) && statement.name) {
    const kind = structNames.has(statement.name.text) ? 'struct' : 'variable';
    const children = fieldsOf(sourceFile, statement.members);
    return [
      symbolAt(sourceFile, statement, statement.name, statement.name.text, kind, { children }),
    ];
  }
  const shape = isInterfaceDeclaration(statement)
    ? statement.members
    : isTypeAliasDeclaration(statement) && isTypeLiteralNode(statement.type)
      ? statement.type.members
      : undefined;
  const name =
    isInterfaceDeclaration(statement) || isTypeAliasDeclaration(statement)
      ? statement.name
      : undefined;
  if (
    shape === undefined ||
    name === undefined ||
    !isIdentifier(name) ||
    !structNames.has(name.text)
  ) {
    return [];
  }
  const children = fieldsOf(sourceFile, shape);
  return [symbolAt(sourceFile, statement, name, name.text, 'struct', { children })];
}

function functionOutline(sourceFile: SourceFile, statement: Statement): TypeshadeDocumentSymbol[] {
  if (!isFunctionDeclaration(statement) || !statement.name) return [];
  const stage = stageOf(statement, sourceFile);
  const children = statement.parameters.flatMap((parameter) =>
    isIdentifier(parameter.name)
      ? [symbolAt(sourceFile, parameter, parameter.name, parameter.name.text, 'parameter')]
      : [],
  );
  return [
    symbolAt(
      sourceFile,
      statement,
      statement.name,
      statement.name.text,
      stage ? 'entry' : 'function',
      {
        ...(stage ? { detail: stage } : {}),
        children,
      },
    ),
  ];
}

function variableOutline(
  sourceFile: SourceFile,
  statement: Statement,
  analysis: CompileTsSourceResult,
): TypeshadeDocumentSymbol[] {
  if (!isVariableStatement(statement)) return [];
  const bindingNames = new Set(analysis.bindings.map((binding) => binding.name));
  const constNames = new Set(analysis.consts.map((constant) => constant.name));
  return statement.declarationList.declarations.flatMap((declaration) => {
    if (!isIdentifier(declaration.name)) return [];
    const { text } = declaration.name;
    const kind = bindingNames.has(text)
      ? 'resource'
      : constNames.has(text)
        ? 'constant'
        : 'variable';
    return [symbolAt(sourceFile, declaration, declaration.name, text, kind)];
  });
}

export function getDocumentSymbols(
  view: ProgramView,
  uri: string,
  analysis: CompileTsSourceResult,
): readonly TypeshadeDocumentSymbol[] {
  const sourceFile = view.sourceFile(uri);
  if (sourceFile === undefined) return [];
  const structNames = new Set([
    ...analysis.structs.map((struct) => struct.decl.name),
    ...analysis.symbols.flatMap((s) => (s.kind === 'struct' ? [s.name] : [])),
  ]);
  return sourceFile.statements.flatMap((statement) => [
    ...structOutline(sourceFile, statement, structNames),
    ...functionOutline(sourceFile, statement),
    ...variableOutline(sourceFile, statement, analysis),
  ]);
}
