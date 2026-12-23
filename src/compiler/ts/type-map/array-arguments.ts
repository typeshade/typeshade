import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import { arrayT, type ShaderType } from '../../../core/ir/types.js';
import { refuseArrayLength, writtenLength } from '../array-limits/written-length.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { writtenName } from '../written-context.js';
import { declaresHostGlobal } from '../host-functions/global-declaration.js';
import { sizedByHost } from '../host-functions/refusals.js';

export type SizeOverrides = ReadonlyMap<
  string,
  { readonly type: ShaderType; readonly default: number | boolean }
>;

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
  const n = writtenLength(nNode);
  if (refuseArrayLength(n, elem, nNode, site, sourceFile, diagnostics)) return undefined;
  if (nNode === undefined || !isTypeReferenceNode(nNode) || !isIdentifier(nNode.typeName)) {
    return elem === undefined ? undefined : arrayT(elem, n);
  }
  const sizeName = nNode.typeName.text;
  if (declaresHostGlobal(sourceFile, sizeName)) {
    diagnostics?.push(
      makeDiagnostic(
        sourceFile,
        nNode,
        sizedByHost(writtenName(nNode.typeName)),
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
    return undefined;
  }
  const size = sizeOverrides?.get(sizeName);
  if (
    size === undefined ||
    size.type.kind !== 'scalar' ||
    (size.type.scalar !== 'u32' && size.type.scalar !== 'i32') ||
    typeof size.default !== 'number' ||
    !Number.isInteger(size.default) ||
    size.default < 1
  ) {
    diagnostics?.push(
      makeDiagnostic(
        sourceFile,
        nNode,
        `The outer size of a workgroup array must name an integer override with a positive ` +
          `default; "${writtenName(nNode.typeName)}" does not.`,
        TS_CODES.UNKNOWN_TYPE,
      ),
    );
    return undefined;
  }
  return elem === undefined
    ? undefined
    : { kind: 'array', elem, size: size.default, sizeOverride: sizeName };
}
