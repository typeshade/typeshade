import ts from 'typescript';
import { AMBIENT_LIB_URI } from './host.js';
import { VEC_TYPE_ELEM } from './ambient/vector-types.js';

const MULTI_SWIZZLE = /^(?:[xyzw]{2,4}|[rgba]{2,4})$/;
const SWIZZLE_HELPER = 'VecSwizzles';

function receiverOf(checker: ts.TypeChecker, name: ts.Node): ts.Type | undefined {
  const parent = name.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.name === name)
    return checker.getTypeAtLocation(parent.expression);
  if (ts.isElementAccessExpression(parent) && parent.argumentExpression === name)
    return checker.getTypeAtLocation(parent.expression);
  if (
    ts.isBindingElement(parent) &&
    ts.isObjectBindingPattern(parent.parent) &&
    (parent.propertyName ?? parent.name) === name
  )
    return checker.getTypeAtLocation(parent.parent);
  return undefined;
}

function inAmbientLib(declaration: ts.Declaration): boolean {
  return declaration.getSourceFile().fileName === AMBIENT_LIB_URI;
}

export function swizzleVectorsAt(checker: ts.TypeChecker, name: ts.Node): readonly ts.Symbol[] {
  if (!ts.isIdentifier(name) && !ts.isStringLiteralLike(name)) return [];
  if (name.parent === undefined || !MULTI_SWIZZLE.test(name.text)) return [];
  const receiver = receiverOf(checker, name);
  if (receiver === undefined) return [];
  const apparent = checker.getApparentType(receiver);
  return (apparent.isUnion() ? apparent.types : [apparent]).flatMap((part) => {
    const vector = part.getSymbol();
    const isVector =
      vector !== undefined &&
      VEC_TYPE_ELEM.has(vector.name) &&
      (vector.declarations ?? []).every(inAmbientLib) &&
      checker.getPropertyOfType(part, name.text) !== undefined;
    return isVector ? [vector] : [];
  });
}

export function swizzleDeclarationsAt(
  checker: ts.TypeChecker,
  name: ts.Node,
): readonly ts.InterfaceDeclaration[] {
  return swizzleVectorsAt(checker, name).flatMap((vector) =>
    (vector.declarations ?? []).filter(ts.isInterfaceDeclaration),
  );
}

export function namesVectorInPropertyText(
  program: ts.Program | undefined,
  name: ts.Node,
  text: string,
): string {
  const vectors = program === undefined ? [] : swizzleVectorsAt(program.getTypeChecker(), name);
  return vectors.length === 1
    ? text.replace(/^\(property\) /, `(property) ${vectors[0]!.name}.`)
    : text;
}

export function isAmbientSwizzleHelper(
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  name: string,
): boolean {
  if (name !== SWIZZLE_HELPER) return false;
  const symbol = checker.resolveName(name, sourceFile, ts.SymbolFlags.Type, false);
  return (symbol?.declarations ?? []).every(inAmbientLib);
}
