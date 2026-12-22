import type { Expr } from '../../../core/ir/nodes.js';
import { structT, u32T, boolT } from '../../../core/ir/types.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { LoweringScope } from '../context.js';
import { zeroExprOf } from '../lower/class-methods/construct.js';
import { hierarchyOf, TAG_FIELD, unionFieldName } from './hierarchy.js';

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

export function liftToTagged(
  expr: Expr,
  derived: string,
  base: string,
  scope: LoweringScope,
): Expr | undefined {
  const from = expr.type;
  const want = structT(base);
  const unionFields = scope.structByName(base)?.fields;
  if (unionFields === undefined) return undefined;
  const held = new Set(scope.structByName(derived)?.fields.map((f) => f.name));
  const args: Expr[] = [];
  for (const f of unionFields) {
    const value: Expr = { op: 'param', name: 'value', type: from };
    const extra = extraOf(f.name, base, scope);
    if (f.name === TAG_FIELD)
      args.push(
        held.has(TAG_FIELD) ? tagIn(base, value, derived, scope) : lit(tagOf(base, derived, scope)),
      );
    else if (extra === undefined || held.has(f.name))
      args.push({ op: 'member', type: f.type, field: f.name, base: value });
    else if (
      held.has(extra.field) &&
      (extra.cls === derived || scope.extendsStruct(extra.cls, derived))
    )
      args.push({ op: 'member', type: f.type, field: extra.field, base: value });
    else {
      const z = zeroExprOf(f.type, scope);
      if (z === undefined) return undefined;
      args.push(z);
    }
  }
  const helper = scope.buildFunction(
    `tag-upcast:${derived}:${base}`,
    `${derived}_as_${base}`,
    `${derived} as ${base}`,
    [],
    (name) => ({
      name,
      params: [{ name: 'value', type: from }],
      ret: want,
      body: [{ s: 'return', expr: { op: 'construct', type: want, args } }],
    }),
  );
  return helper === undefined
    ? undefined
    : { op: 'call', type: want, fn: helper.name, declRef: helper, args: [expr] };
}

export function isContract(name: string, scope: LoweringScope): boolean {
  return scope.classOrigins().find((s) => s.decl.name === name)?.contract !== undefined;
}

export function liftContract(
  expr: Expr,
  derived: string,
  base: string,
  scope: LoweringScope,
): Expr | undefined {
  const from = expr.type;
  const want = structT(base);
  const unionFields = scope.structByName(base)?.fields;
  const held = new Set(scope.structByName(derived)?.fields.map((f) => f.name));
  if (unionFields === undefined) return undefined;
  const value: Expr = { op: 'param', name: 'value', type: from };
  const tag = tagIn(base, value, derived, scope);
  const args: Expr[] = [];
  for (const f of unionFields) {
    if (f.name === TAG_FIELD) args.push(tag);
    else if (held.has(f.name))
      args.push({ op: 'member', type: f.type, field: f.name, base: value });
    else {
      const z = zeroExprOf(f.type, scope);
      if (z === undefined) return undefined;
      args.push(z);
    }
  }
  const helper = scope.buildFunction(
    `tag-contract-upcast:${derived}:${base}`,
    `${derived}_as_${base}`,
    `${derived} as ${base}`,
    [],
    (name) => ({
      name,
      params: [{ name: 'value', type: from }],
      ret: want,
      body: [{ s: 'return', expr: { op: 'construct', type: want, args } }],
    }),
  );
  return helper === undefined
    ? undefined
    : { op: 'call', type: want, fn: helper.name, declRef: helper, args: [expr] };
}

export function extraOf(
  field: string,
  base: string,
  scope: LoweringScope,
): { cls: string; field: string } | undefined {
  for (const c of hierarchyOf(base, scope.classOrigins()).slice(1)) {
    const hit = scope.structByName(c)?.fields.find((g) => unionFieldName(c, g.name) === field);
    if (hit !== undefined) return { cls: c, field: hit.name };
  }
  return undefined;
}

export function lowerFromTagged(
  value: Expr,
  base: string,
  cls: string,
  scope: LoweringScope,
): Expr | undefined {
  const target = scope.structByName(cls);
  if (target === undefined) return undefined;
  const baseNames = new Set(scope.structByName(base)?.fields.map((f) => f.name));
  const to = structT(cls);
  const from = value.type;
  const names = hierarchyOf(base, scope.classOrigins());
  const subtree = names.filter((n) => n === cls || scope.extendsStruct(n, cls));
  const tagValue: Expr = { op: 'member', type: u32T, field: TAG_FIELD, base: value };
  const read = (field: string, type: ShaderType, from_: ShaderType): Expr => ({
    op: 'member',
    type,
    field,
    base: { op: 'param', name: 'value', type: from_ },
  });
  const arg = (name: string, type: ShaderType): Expr => {
    if (name === TAG_FIELD)
      return tagIn(cls, { op: 'param', name: 'value', type: from }, base, scope);
    if (baseNames.has(name)) return read(name, type, from);
    return subtree.slice(1).reduceRight<Expr>(
      (rest, c) => ({
        op: 'select',
        type,
        cond: {
          op: 'compare',
          type: boolT,
          cop: '==',
          a: { ...tagValue, base: { op: 'param', name: 'value', type: from } },
          b: lit(names.indexOf(c)),
        },
        ifTrue: read(unionFieldName(c, name), type, from),
        ifFalse: rest,
      }),
      read(unionFieldName(cls, name), type, from),
    );
  };
  const helper = scope.buildFunction(
    `tag-downcast:${base}:${cls}`,
    `${base}_to_${cls}`,
    `${base} to ${cls}`,
    [],
    (name) => ({
      name,
      params: [{ name: 'value', type: from }],
      ret: to,
      body: [
        {
          s: 'return',
          expr: { op: 'construct', type: to, args: target.fields.map((f) => arg(f.name, f.type)) },
        },
      ],
    }),
  );
  return helper === undefined
    ? undefined
    : { op: 'call', type: to, fn: helper.name, declRef: helper, args: [value] };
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
