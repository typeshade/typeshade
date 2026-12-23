import type { Expression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { boolT, u32T, voidT } from '../../../core/ir/types.js';
import { CHECK_FN, checkLabels } from '../../../core/check-message.js';
import type { LoweringScope } from '../context.js';
import { spanOf } from '../span.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { lowerFromTagged } from './convert.js';
import { isUnprovedDowncast } from './narrow.js';
import { hierarchyOf, TAG_FIELD } from './hierarchy.js';
import { castDownFrom, classTested, stepToUntagged } from './lost-classes.js';

const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });

const sitesOf = new WeakMap<object, Map<string, number>>();

function siteIndex(scope: LoweringScope, key: string): number {
  const table = sitesOf.get(scope.classOrigins()) ?? new Map<string, number>();
  sitesOf.set(scope.classOrigins(), table);
  const known = table.get(key);
  if (known !== undefined) return known;
  table.set(key, table.size);
  return table.size - 1;
}

export function lowerCheckedCast(
  value: Expr,
  base: string,
  cls: string,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  classTested(cls, sourceFile, scope);
  stepToUntagged(
    { from: base, to: cls, down: true, fresh: false, node, use: node },
    sourceFile,
    scope,
  );
  const names = hierarchyOf(base, scope.classOrigins());
  const accepted = names
    .map((n, i) => (n === cls || scope.extendsStruct(n, cls) ? i : -1))
    .filter((i) => i >= 0);
  const from = value.type;
  const param: Expr = { op: 'param', name: 'value', type: from };
  const inside = lowerFromTagged(param, base, cls, scope);
  if (inside === undefined) return undefined;
  const tag: Expr = { op: 'member', type: u32T, field: TAG_FIELD, base: param };
  const fail = accepted
    .map<Expr>((i) => ({ op: 'compare', type: boolT, cop: '!=', a: tag, b: lit(i) }))
    .reduce((a, b) => ({ op: 'logical', type: boolT, lop: '&&', a, b }));
  const span = spanOf(sourceFile, node);
  const site = siteIndex(scope, `${sourceFile.fileName}:${span.start}`);
  const helper = scope.buildFunction(
    `tag-checked:${base}:${cls}:${site}`,
    `${base}_as_${cls}`,
    `${base} as ${cls}`,
    [],
    (name) => ({
      name,
      params: [{ name: 'value', type: from }],
      ret: inside.type,
      body: [
        {
          s: 'call',
          expr: {
            op: 'call',
            type: voidT,
            fn: CHECK_FN,
            args: [fail, tag],
            labels: checkLabels({ code: 2, site, expected: cls, classes: names }),
            span,
          },
        },
        { s: 'return', expr: inside },
      ],
    }),
  );
  return helper === undefined
    ? undefined
    : { op: 'call', type: inside.type, fn: helper.name, declRef: helper, args: [value] };
}

export function lowerClaimedDowncast(
  keyword: 'as' | 'satisfies',
  lowered: Expr,
  claimed: ShaderType,
  node: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  if (keyword !== 'as' || claimed.kind !== 'struct' || lowered.type.kind !== 'struct')
    return undefined;
  if (scope.extendsStruct(claimed.name, lowered.type.name))
    castDownFrom(lowered.type.name, sourceFile, scope);
  if (!isUnprovedDowncast(lowered, claimed.name, sourceFile, scope)) return undefined;
  return lowerCheckedCast(lowered, lowered.type.name, claimed.name, node, sourceFile, scope);
}
