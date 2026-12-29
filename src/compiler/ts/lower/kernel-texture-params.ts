import type { ParameterDeclaration, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { pushDiag } from './push-diag.js';

type StorageDim = Extract<ShaderType, { kind: 'storage-texture' }>['dim'];

const STORAGE_REFUSED: Readonly<Record<StorageDim, string | undefined>> = {
  '2d': undefined,
  '2d-array': 'is a texture_storage_2d_array, and a storage texture array',
  '3d': 'is a texture_storage_3d, and a 3D storage texture',
};

const refusedAs = (type: ShaderType): string | undefined => {
  if (type.kind === 'storage-texture') return STORAGE_REFUSED[type.dim];
  return type.kind === 'texture' && type.dim === '1d'
    ? 'is a texture_1d, and a 1D texture'
    : undefined;
};

export function refuseKernelTextures(
  fn: string,
  params: FuncDecl['params'],
  written: readonly ParameterDeclaration[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  let refused = false;
  for (const param of params) {
    const what = refusedAs(param.type);
    if (what === undefined) continue;
    refused = true;
    const at = written.find((p) => isIdentifier(p.name) && p.name.text === param.name);
    pushDiag(
      diagnostics,
      sourceFile,
      at!,
      `"${param.name}" ${what} as a parameter of the kernel function "${fn}" is not supported ` +
        `yet (Rule 8.23): a call of it can run on the CPU, which holds 2D textures only. ` +
        `Use it in a @compute entry, through a "declare const" binding.`,
      TS_CODES.UNSUPPORTED,
    );
  }
  return refused;
}
