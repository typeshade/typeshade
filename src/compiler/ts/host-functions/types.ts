import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText } from '../context.js';
import { isOptional } from '../optional.js';
import { functionTypeOf } from '../lower/function-types.js';
import { isUnionType } from './union-type.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { mapTsTypeToShaderType } from '../type-map.js';

export interface TypeSite {
  readonly param?: string;
  readonly fn?: string;
  readonly global?: string;
  readonly sourceFile: SourceFile;
  readonly diagnostics: TsCompilerDiagnostic[];
}

const subject = (site: TypeSite): string =>
  site.global !== undefined
    ? `Host global "${site.global}"`
    : site.param === undefined
      ? `The result of host function "${site.fn}"`
      : `Parameter "${site.param}" of host function "${site.fn}"`;

const isResult = (site: TypeSite): boolean => site.fn !== undefined && site.param === undefined;

function refusalOf(type: ShaderType, site: TypeSite): { text: string; code: TsCode } | undefined {
  const is = `${subject(site)} is`;
  const result = isResult(site);
  const insteadOf = (param: string, global: string): string =>
    site.global === undefined ? (result ? '' : param) : global;
  const notYet = (what: string, instead: string) => ({
    text: `${is} ${what}, which is not supported yet${instead}.`,
    code: TS_CODES.UNSUPPORTED,
  });
  if (isOptional(type))
    return notYet(
      `optional (${authorTypeText(type)})`,
      site.global === undefined
        ? ': pass a flag and a value'
        : ': declare one global for the flag and one for the value',
    );
  switch (type.kind) {
    case 'scalar':
    case 'vec':
    case 'mat':
      return undefined;
    case 'void':
      return result
        ? undefined
        : {
            text: `${is} void, which holds no value.`,
            code: TS_CODES.UNKNOWN_TYPE,
          };
    case 'f64':
    case 'vec64':
      return {
        text:
          `${is} ${authorTypeText(type)}, which the compiler stores as a pair that the host's ` +
          `text cannot name: declare it in f32 and convert with f32(x).`,
        code: TS_CODES.UNKNOWN_TYPE,
      };
    case 'struct':
      return notYet(
        'a struct',
        insteadOf(': pass its fields', ': declare one global for each field'),
      );
    case 'array':
      return notYet(
        'an array',
        insteadOf(': pass its elements', ': declare one global for each element'),
      );
    case 'texture':
    case 'storage-texture':
    case 'depth-texture':
    case 'sampler':
    case 'sampler-comparison': {
      const what = type.kind.startsWith('sampler') ? 'a sampler' : 'a texture';
      return result
        ? {
            text: `${is} ${what}, which no WGSL function returns.`,
            code: TS_CODES.UNKNOWN_TYPE,
          }
        : notYet(what, '');
    }
    default:
      return notYet(authorTypeText(type), '');
  }
}

export function hostType(node: TypeNode, site: TypeSite, name: Node): ShaderType | undefined {
  const at = isResult(site) ? name : node;
  if (functionTypeOf(node) !== undefined) {
    pushDiag(
      site.diagnostics,
      site.sourceFile,
      at,
      `${subject(site)} is a function, which the host's text cannot take: use values.`,
      TS_CODES.UNKNOWN_TYPE,
    );
    return undefined;
  }
  const said = site.diagnostics.length;
  const type =
    node.kind === SyntaxKind.VoidKeyword
      ? ({ kind: 'void' } as const)
      : mapTsTypeToShaderType(node, site.sourceFile, site.diagnostics);
  const silent = type === undefined && site.diagnostics.length === said;
  if ((silent || type?.kind === 'struct') && isUnionType(node)) {
    const instead = site.global !== undefined || isResult(site) ? '' : ': pass one type';
    pushDiag(
      site.diagnostics,
      site.sourceFile,
      node,
      `${subject(site)} is a union, which is not supported yet${instead}.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (type === undefined) return undefined;
  const refused = refusalOf(type, site);
  if (refused === undefined) return type;
  pushDiag(site.diagnostics, site.sourceFile, node, refused.text, refused.code);
  return undefined;
}
