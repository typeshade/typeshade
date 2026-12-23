import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import { isLiteralTypeNode } from 'typescript/ast/is';
import { arrayT, type ShaderType } from '../../../core/ir/types.js';
import { lengthNameOf } from '../array-limits/length-name.js';
import { namedLength } from '../array-limits/named-length.js';
import { refuseArrayLength, writtenLength } from '../array-limits/written-length.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { recordLengthName } from '../symbols/lowered-expressions.js';
import { writtenText } from '../written-context.js';

export type SizeOverrides = ReadonlyMap<string, SizeOverride>;

type SizeOverride = { readonly type: ShaderType; readonly default: number | boolean };

const isPositiveInteger = (size: SizeOverride): size is SizeOverride & { default: number } =>
  size.type.kind === 'scalar' &&
  (size.type.scalar === 'u32' || size.type.scalar === 'i32') &&
  typeof size.default === 'number' &&
  Number.isInteger(size.default) &&
  size.default >= 1;

const overrideWithNoCount = (name: Node): string =>
  `The outer size of a workgroup array must name an integer override with a positive ` +
  `default; "${writtenText(name)}" does not.`;

const overrideOutsideWorkgroup = (name: Node): string =>
  `"${writtenText(name)}" is not the length of this array: it is an override, which the host ` +
  `can change. An override sizes only the outer list of a workgroup array.`;

export function arrayOfArguments(
  args: readonly TypeNode[],
  site: Node,
  mapElement: (element: TypeNode | undefined) => ShaderType | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
  sizeOverrides?: SizeOverrides,
): ShaderType | undefined {
  const elem = mapElement(args[0]);
  const nNode = args[1];
  const refuse = (node: Node, message: string): undefined => {
    diagnostics?.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNKNOWN_TYPE));
    return undefined;
  };
  const named = lengthNameOf(nNode);
  const length = named && namedLength(named, sourceFile);
  if (named !== undefined && (length?.kind === 'override' || length?.ofConstant === true))
    recordLengthName(named.name, length.kind === 'length' ? length.value : undefined);
  if (named !== undefined && length?.kind === 'refused') return refuse(named.name, length.sentence);
  if (named !== undefined && length?.kind === 'override') {
    const size = sizeOverrides?.get(length.name);
    if (size === undefined) return refuse(named.name, overrideOutsideWorkgroup(named.name));
    if (!isPositiveInteger(size)) return refuse(named.name, overrideWithNoCount(named.name));
    return elem && { kind: 'array', elem, size: size.default, sizeOverride: length.name };
  }
  const written = writtenLength(nNode);
  const bool = nNode && isLiteralTypeNode(nNode) ? nNode.literal.kind : undefined;
  if (nNode && (bool === SyntaxKind.TrueKeyword || bool === SyntaxKind.FalseKeyword))
    return refuse(nNode, `"${writtenText(nNode)}" is not the length of an array: it is a bool.`);
  if (nNode !== undefined && written !== undefined) recordLengthName(nNode, written);
  const n = length?.kind === 'length' ? length.value : written;
  if (refuseArrayLength(n, elem, nNode, site, sourceFile, diagnostics)) return undefined;
  return elem === undefined ? undefined : arrayT(elem, n);
}
