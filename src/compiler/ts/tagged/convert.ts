import type { Expr } from '../../../core/ir/nodes.js';
import { structT, u32T, boolT } from '../../../core/ir/types.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { zeroExprOf } from '../lower/class-methods/construct.js';
import type { CollectedStruct } from '../struct-model.js';
import { declaredFieldsOf, hierarchyOf, TAG_FIELD } from './hierarchy.js';

const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });

export function tagOf(base: string, cls: string, scope: LoweringScope): number {
  return hierarchyOf(base, scope.classOrigins()).indexOf(cls);
}

function tagIn(target: string, value: Expr, source: string, scope: LoweringScope): Expr {
  const sourceNames = hierarchyOf(source, scope.classOrigins());
  const targetNames = hierarchyOf(target, scope.classOrigins());
  const shared = sourceNames.filter((c) => c !== source && c !== target && targetNames.includes(c));
  return shared.reduceRight<Expr>(
    (rest, c) => ({
      op: 'select',
      type: u32T,
      cond: {
        op: 'compare',
        type: boolT,
        cop: '==',
        a: { op: 'member', type: u32T, field: TAG_FIELD, base: value },
        b: lit(sourceNames.indexOf(c)),
      },
      ifTrue: lit(targetNames.indexOf(c)),
      ifFalse: rest,
    }),
    lit(Math.max(0, targetNames.indexOf(source))),
  );
}

const param = (type: ShaderType): Expr => ({ op: 'param', name: 'value', type });

const structOf = (name: string, scope: LoweringScope): CollectedStruct | undefined =>
  scope.classOrigins().find((s) => s.decl.name === name);

function readFieldOf(
  source: string,
  cls: string,
  field: string,
  type: ShaderType,
  scope: LoweringScope,
): Expr | undefined {
  const struct = structOf(source, scope);
  if (struct === undefined) return undefined;
  const held = declaredFieldsOf(struct).some((f) => f.name === field)
    ? field
    : struct.unionFields?.find((u) => u.cls === cls && u.field === field)?.name;
  return held === undefined
    ? undefined
    : { op: 'member', type, field: held, base: param(structT(source)) };
}

function convertedBy(
  expr: Expr,
  to: string,
  key: string,
  helperName: string,
  shown: string,
  valueOf: (field: string, type: ShaderType) => Expr | undefined,
  scope: LoweringScope,
): Expr | undefined {
  const want = structT(to);
  const args: Expr[] = [];
  for (const f of scope.structByName(to)?.fields ?? []) {
    const value = valueOf(f.name, f.type) ?? zeroExprOf(f.type, scope);
    if (value === undefined) return undefined;
    args.push(value);
  }
  const helper = scope.buildFunction(key, helperName, shown, [], (name) => ({
    name,
    params: [{ name: 'value', type: expr.type }],
    ret: want,
    body: [{ s: 'return', expr: { op: 'construct', type: want, args } }],
  }));
  return helper === undefined
    ? undefined
    : { op: 'call', type: want, fn: helper.name, declRef: helper, args: [expr] };
}

export function liftToTagged(
  expr: Expr,
  derived: string,
  base: string,
  scope: LoweringScope,
): Expr | undefined {
  const target = structOf(base, scope);
  const source = structOf(derived, scope);
  if (target === undefined || source === undefined) return undefined;
  const possible = hierarchyOf(derived, scope.classOrigins());
  const valueOf = (name: string, type: ShaderType): Expr | undefined => {
    if (name === TAG_FIELD)
      return source.unionFields === undefined
        ? lit(tagOf(base, derived, scope))
        : tagIn(base, param(expr.type), derived, scope);
    const extra = target.unionFields?.find((u) => u.name === name);
    if (extra === undefined) return readFieldOf(derived, derived, name, type, scope);
    return possible.includes(extra.cls)
      ? readFieldOf(derived, extra.cls, extra.field, type, scope)
      : undefined;
  };
  return convertedBy(
    expr,
    base,
    `tag-upcast:${derived}:${base}`,
    `${derived}_as_${base}`,
    `${derived} as ${base}`,
    valueOf,
    scope,
  );
}

export function lowerFromTagged(
  value: Expr,
  base: string,
  cls: string,
  scope: LoweringScope,
): Expr | undefined {
  const target = structOf(cls, scope);
  if (target === undefined) return undefined;
  const names = hierarchyOf(base, scope.classOrigins());
  const possible = hierarchyOf(cls, scope.classOrigins());
  const tag: Expr = { op: 'member', type: u32T, field: TAG_FIELD, base: param(value.type) };
  const valueOf = (name: string, type: ShaderType): Expr | undefined => {
    if (name === TAG_FIELD) return tagIn(cls, param(value.type), base, scope);
    const extra = target.unionFields?.find((u) => u.name === name);
    if (extra !== undefined) return readFieldOf(base, extra.cls, extra.field, type, scope);
    const reads = possible.flatMap((c) => {
      const read = readFieldOf(base, c, name, type, scope);
      return read === undefined ? [] : [{ c, read }];
    });
    if (reads.length === 0) return undefined;
    if (reads[0]!.read.op === 'member' && reads[0]!.read.field === name) return reads[0]!.read;
    return reads.slice(1).reduceRight<Expr>(
      (rest, { c, read }) => ({
        op: 'select',
        type,
        cond: { op: 'compare', type: boolT, cop: '==', a: tag, b: lit(names.indexOf(c)) },
        ifTrue: read,
        ifFalse: rest,
      }),
      reads[0]!.read,
    );
  };
  return convertedBy(
    value,
    cls,
    `tag-downcast:${base}:${cls}`,
    `${base}_to_${cls}`,
    `${base} to ${cls}`,
    valueOf,
    scope,
  );
}

export function tagTest(value: Expr, base: string, tested: string, scope: LoweringScope): Expr {
  const names = hierarchyOf(base, scope.classOrigins());
  const ids = names
    .map((n, i) => (n === tested || scope.extendsStruct(n, tested) ? i : -1))
    .filter((i) => i >= 0);
  const tag: Expr = { op: 'member', type: u32T, field: TAG_FIELD, base: value };
  const tests: Expr[] = ids.map((i) => ({
    op: 'compare',
    type: boolT,
    cop: '==',
    a: tag,
    b: lit(i),
  }));
  return tests
    .slice(1)
    .reduce<Expr>((a, b) => ({ op: 'logical', type: boolT, lop: '||', a, b }), tests[0]!);
}
