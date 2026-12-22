import ts from 'typescript';
import { AMBIENT_LIB_URI } from './host.js';
import { vecTypeName, type VecElem } from './ambient/vector-types.js';
import { gpuShapeKeysOfType, vectorOfShape } from './diagnostics/gpu-shape.js';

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

function libraryVectorOf(
  checker: ts.TypeChecker,
  type: ts.Type,
  location: ts.Node,
): ts.Symbol | undefined {
  const [shape, ...others] = gpuShapeKeysOfType(checker, type, location);
  const vector = shape === undefined || others.length > 0 ? undefined : vectorOfShape(shape);
  if (vector === undefined) return undefined;
  const name = vecTypeName(vector.elem as VecElem, Number(vector.width) as 2 | 3 | 4);
  return checker.resolveName(name, undefined, ts.SymbolFlags.Interface, false);
}

interface SwizzledPart {
  readonly type: ts.Type;
  readonly vector: ts.Symbol | undefined;
  readonly property: ts.Symbol | undefined;
}

function swizzledParts(checker: ts.TypeChecker, name: ts.Node): readonly SwizzledPart[] {
  if (!ts.isIdentifier(name) && !ts.isStringLiteralLike(name)) return [];
  if (name.parent === undefined || !MULTI_SWIZZLE.test(name.text)) return [];
  const receiver = receiverOf(checker, name);
  if (receiver === undefined) return [];
  const apparent = checker.getApparentType(receiver);
  const parts = (apparent.isUnion() ? apparent.types : [apparent]).map((type) => {
    const property = checker.getPropertyOfType(type, name.text);
    const vector = property === undefined ? undefined : libraryVectorOf(checker, type, name);
    return { type, vector, property };
  });
  return parts.some((part) => part.vector !== undefined) ? parts : [];
}

export function isSwizzleAt(checker: ts.TypeChecker, name: ts.Node): boolean {
  return swizzledParts(checker, name).length > 0;
}

export function swizzleDeclarationsAt(
  checker: ts.TypeChecker,
  name: ts.Node,
): readonly ts.Declaration[] {
  const parts = swizzledParts(checker, name);
  const interfaces = parts.flatMap((part) =>
    (part.vector?.declarations ?? []).filter(
      (d) => ts.isInterfaceDeclaration(d) && inAmbientLib(d),
    ),
  );
  const authored = parts.flatMap((part) =>
    (part.property?.declarations ?? []).filter((d) => !inAmbientLib(d)),
  );
  return [...new Set([...interfaces, ...authored])];
}

function isMapped(type: ts.Type): boolean {
  return ((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped) !== 0;
}

export function namesVectorInPropertyText(
  program: ts.Program | undefined,
  name: ts.Node,
  text: string,
): string {
  if (program === undefined || !ts.isIdentifier(name)) return text;
  const [part, ...others] = swizzledParts(program.getTypeChecker(), name);
  if (part?.vector === undefined || others.length > 0 || isMapped(part.type)) return text;
  const bare = `(property) ${name.text}:`;
  return text.startsWith(bare)
    ? `(property) ${part.vector.name}.${text.slice('(property) '.length)}`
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
