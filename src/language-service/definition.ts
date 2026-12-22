import ts from 'typescript';
import { nodeAtPosition, touchingNodeAtPosition } from './positions.js';
import { swizzleDeclarationsAt } from './swizzle.js';

type DefinitionEntry = { fileName: string; textSpan: ts.TextSpan };

function declarationAt(program: ts.Program, entry: DefinitionEntry): ts.Node | undefined {
  const sourceFile = program.getSourceFile(entry.fileName);
  return sourceFile === undefined
    ? undefined
    : nodeAtPosition(sourceFile, entry.textSpan.start).parent;
}

function isTypeOnlyDeclaration(node: ts.Node | undefined): boolean {
  return (
    node !== undefined &&
    (ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isTypeParameterDeclaration(node))
  );
}

function declaresType(node: ts.Node | undefined): boolean {
  return (
    isTypeOnlyDeclaration(node) ||
    (node !== undefined && (ts.isClassLike(node) || ts.isEnumDeclaration(node)))
  );
}

export function guardedDecoratorAt(
  sourceFile: ts.SourceFile,
  offset: number,
): ts.Decorator | undefined {
  const onDecorator = (pos: number): ts.Decorator | undefined => {
    let node: ts.Node | undefined = nodeAtPosition(sourceFile, pos);
    while (node !== undefined) {
      if (ts.isDecorator(node)) {
        const decorated = node.parent;
        if (ts.isFunctionDeclaration(decorated)) {
          return ts.isCallExpression(node.expression) ? undefined : node;
        }
        const onFunctionParameter =
          ts.isParameter(decorated) &&
          (ts.isFunctionDeclaration(decorated.parent) ||
            ts.isFunctionExpression(decorated.parent) ||
            ts.isArrowFunction(decorated.parent));
        return onFunctionParameter ? node : undefined;
      }
      node = node.parent;
    }
    return undefined;
  };
  return onDecorator(offset) ?? (offset > 0 ? onDecorator(offset - 1) : undefined);
}

function entryOfDeclaration(declaration: ts.Declaration): DefinitionEntry {
  const name = ts.getNameOfDeclaration(declaration) ?? declaration;
  return {
    fileName: declaration.getSourceFile().fileName,
    textSpan: { start: name.getStart(), length: name.getEnd() - name.getStart() },
  };
}

function takesTargetFirst(declaration: ts.Declaration): boolean {
  if (!ts.isFunctionDeclaration(declaration)) return false;
  const first = declaration.parameters[0];
  return first !== undefined && ts.isIdentifier(first.name) && first.name.text === 'target';
}

function decoratorEntries(
  checker: ts.TypeChecker,
  decorator: ts.Decorator,
  offset: number,
): DefinitionEntry[] {
  const call = ts.isCallExpression(decorator.expression) ? decorator.expression : undefined;
  const callee = call === undefined ? decorator.expression : call.expression;
  if (call !== undefined && offset > callee.getEnd()) return [];
  const identifier = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
  let symbol = checker.getSymbolAtLocation(identifier);
  if (symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias) {
    symbol = checker.getAliasedSymbol(symbol);
  }
  const declarations = (symbol?.declarations ?? []).filter((d) => !isTypeOnlyDeclaration(d));
  const byForm = declarations.filter((d) => takesTargetFirst(d) === (call === undefined));
  return (byForm.length > 0 ? byForm : declarations).map(entryOfDeclaration);
}

function builtinValueTypeReference(sourceFile: ts.SourceFile, offset: number) {
  const node = nodeAtPosition(sourceFile, offset);
  if (!ts.isStringLiteral(node) || !ts.isLiteralTypeNode(node.parent)) return undefined;
  const reference = node.parent.parent;
  const isTypeArgument =
    ts.isTypeReferenceNode(reference) && reference.typeArguments?.includes(node.parent) === true;
  return isTypeArgument &&
    ts.isIdentifier(reference.typeName) &&
    reference.typeName.text === 'builtin'
    ? reference
    : undefined;
}

function isTypePosition(node: ts.Node): boolean {
  let current: ts.Node = node;
  while (ts.isQualifiedName(current.parent) && current.parent.right === current) {
    current = current.parent;
  }
  return ts.isTypeReferenceNode(current.parent) && current.parent.typeName === current;
}

function callAt(node: ts.Node): ts.CallExpression | undefined {
  const callee =
    ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node;
  const call = callee.parent;
  return ts.isCallExpression(call) && call.expression === callee ? call : undefined;
}

export function swizzleEntriesAt(
  program: ts.Program,
  uri: string,
  offset: number,
): DefinitionEntry[] {
  const sourceFile = program.getSourceFile(uri);
  if (sourceFile === undefined) return [];
  const node = touchingNodeAtPosition(sourceFile, offset);
  return swizzleDeclarationsAt(program.getTypeChecker(), node).map(entryOfDeclaration);
}

export function definitionEntriesAt(
  languageService: ts.LanguageService,
  program: ts.Program,
  uri: string,
  offset: number,
): readonly DefinitionEntry[] {
  const sourceFile = program.getSourceFile(uri);
  if (sourceFile === undefined) return languageService.getDefinitionAtPosition(uri, offset) ?? [];
  const checker = program.getTypeChecker();
  const decorator = guardedDecoratorAt(sourceFile, offset);
  if (decorator !== undefined) return decoratorEntries(checker, decorator, offset);
  const builtinReference = builtinValueTypeReference(sourceFile, offset);
  if (builtinReference !== undefined) {
    const declarations = checker.getSymbolAtLocation(builtinReference.typeName)?.declarations;
    return (declarations ?? []).filter(isTypeOnlyDeclaration).map(entryOfDeclaration);
  }
  const vectors = swizzleEntriesAt(program, uri, offset);
  if (vectors.length > 0) return vectors;
  const definitions = languageService.getDefinitionAtPosition(uri, offset) ?? [];
  const node = touchingNodeAtPosition(sourceFile, offset);
  if (!ts.isIdentifier(node)) return definitions;
  if (isTypePosition(node))
    return definitions.filter((d) => declaresType(declarationAt(program, d)));
  const valueDefinitions = definitions.filter(
    (d) => !isTypeOnlyDeclaration(declarationAt(program, d)),
  );
  const call = callAt(node);
  const resolved = call === undefined ? undefined : checker.getResolvedSignature(call)?.declaration;
  if (resolved === undefined || !ts.isFunctionLike(resolved)) return valueDefinitions;
  const target = entryOfDeclaration(resolved);
  const chosen = valueDefinitions.filter(
    (d) => d.fileName === target.fileName && d.textSpan.start === target.textSpan.start,
  );
  return chosen.length > 0 ? chosen : valueDefinitions;
}
