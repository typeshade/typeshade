// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { ParameterDeclaration, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { CollectedStruct } from '../struct-model.js';
import type { ClassFunction } from '../lower/class-methods/model.js';
import type { LocalFunction } from '../lower/local-functions/model.js';
import { withWidths, type WidthCopy } from '../lower/function/implicit-copies.js';
import { parseParams } from '../lower/function-signature/parameters.js';
import { ownParameters } from '../structs/field-function.js';

interface Site {
  readonly sf: SourceFile;
  readonly diags: TsCompilerDiagnostic[];
  readonly structs: readonly CollectedStruct[];
}

function ownParametersOf(
  stubParams: FuncDecl['params'],
  functionAt: ReadonlySet<number> | undefined,
  copiedAt: ReadonlySet<number>,
  parameters: readonly ParameterDeclaration[],
  widths: WidthCopy | undefined,
  site: Site,
  owner: string,
  forbidSelf: boolean,
): FuncDecl['params'] {
  const written = parameters.filter((_, i) => !copiedAt.has(i));
  const own =
    functionAt === undefined || copiedAt.size === functionAt.size
      ? stubParams
      : (parseParams(written, site.sf, site.diags, site.structs, undefined, {
          owner,
          forbidSelf,
          references: true,
        }) ?? stubParams);
  return widths === undefined ? own.map((p) => ({ ...p })) : withWidths(own, written, widths.bound);
}

export function ownMemberParameters(
  cf: ClassFunction,
  copiedAt: ReadonlySet<number>,
  widths: WidthCopy | undefined,
  site: Site,
): FuncDecl['params'] {
  const receivers = cf.kind === 'method' ? 1 : 0;
  return ownParametersOf(
    cf.stub.params.slice(receivers),
    cf.takesFunctions,
    copiedAt,
    ownParameters(cf.node!),
    widths,
    site,
    cf.shown,
    cf.kind !== 'static',
  );
}

export function ownLocalParameters(
  fn: LocalFunction,
  copiedAt: ReadonlySet<number>,
  widths: WidthCopy | undefined,
  site: Site,
): FuncDecl['params'] {
  return ownParametersOf(
    fn.stub.params,
    fn.takesFunctions,
    copiedAt,
    fn.node.parameters,
    widths,
    site,
    fn.localName,
    false,
  );
}
