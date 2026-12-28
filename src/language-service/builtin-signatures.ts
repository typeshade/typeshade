import { COREDEF } from '../core/builtins/coredef.js';
import { F64_BUILTINS, F64_DERIVATIVES, F64_VECTOR_BUILTINS } from '../core/fp64/twins.js';
import type { CoreDefRow } from '../core/builtins/coredef-types.js';
import { claimOf, OVERLAID_COREDEF } from '../core/builtins/overlay.js';
import { parameterName } from './docs/parameter-names/index.js';
import {
  isValueType,
  namesOf,
  rowTypes,
  scalarDomain,
  valueRowTypes,
  type RowType,
  type TypeshadeScalar,
  type ValueType,
} from '../core/builtins/row-types.js';

type Element = TypeshadeScalar | 'f64';

const SUFFIX: Readonly<Record<Element, string>> = {
  f32: '',
  i32: 'i',
  u32: 'u',
  bool: 'b',
  f64: 'f64',
};
const vecName = (s: Element, n: string): string => `vec${n}${SUFFIX[s]}`;

export const takesDouble = (name: string): boolean =>
  F64_BUILTINS.has(name) || F64_VECTOR_BUILTINS.has(name) || F64_DERIVATIVES.has(name);
const LENGTHS = ['2', '3', '4'] as const;

const BRANDS = [
  ['f32', 'f32Tag'],
  ['i32', 'i32Tag'],
  ['u32', 'u32Tag'],
  ['f64', 'f64Tag'],
] as const;

const SCALAR_OF_PARAMS = ['A', 'B', 'C'] as const;

export const SCALAR_OF_ARITY = SCALAR_OF_PARAMS.length;

export function scalarOfDeclaration(): string {
  const [first, ...rest] = SCALAR_OF_PARAMS;
  const params = [first, ...rest.map((p) => `${p} = unknown`)].join(', ');
  const anyIsDouble = `typeof f64Tag extends ${SCALAR_OF_PARAMS.map((p) => `keyof ${p}`).join(' | ')}`;
  const arms: [string, string][] = [
    [anyIsDouble, 'f64'],
    ['unknown extends A', 'number'],
    ['[A] extends [boolean]', 'bool'],
    ...BRANDS.map(([s, tag]): [string, string] => [`typeof ${tag} extends keyof A`, s]),
  ];
  let body = `ScalarOf<${rest.join(', ')}>`;
  for (let i = arms.length - 1; i >= 0; i--) {
    const [test, then] = arms[i]!;
    const pad = '  '.repeat(i + 1);
    body = `${test}\n${pad}? ${then}\n${pad}: ${body}`;
  }
  return `type ScalarOf<${params}> = ${body}`;
}

function scalarOf(row: CoreDefRow, params: readonly string[]): string {
  if (params.length === 0) return 'number';
  if (params.length > SCALAR_OF_ARITY) {
    throw new Error(
      `builtin-signatures: ${row.signature} reads its result from ${String(params.length)} ` +
        `arguments, and ScalarOf takes ${String(SCALAR_OF_ARITY)}: widen SCALAR_OF_PARAMS (change 0063)`,
    );
  }
  return `ScalarOf<${params.join(', ')}>`;
}

function elementOf(elems: readonly Element[]): string {
  let out: string = elems[elems.length - 1]!;
  for (let i = elems.length - 2; i >= 0; i--) {
    const s = elems[i]!;
    out = `V extends { readonly [vecTag]: readonly ['${s}', number] } ? ${s} : ${out}`;
  }
  return `(${out})`;
}

const sameLength = (s: Element): string =>
  `(V extends { readonly [vecTag]: readonly [unknown, 2] } ? ${vecName(s, '2')} : ` +
  `V extends { readonly [vecTag]: readonly [unknown, 3] } ? ${vecName(s, '3')} : ${vecName(s, '4')})`;

export const paramName = (row: CoreDefRow, i: number): string => {
  const name = row.params[i]?.name ?? '';
  if (name !== '' && !/^p\d+$/.test(name)) return name;
  return parameterName(row.signature, i);
};

const withoutOuterParentheses = (type: string): string => {
  if (!type.startsWith('(') || !type.endsWith(')')) return type;
  let depth = 0;
  for (let i = 0; i < type.length - 1; i++) {
    if (type[i] === '(') depth++;
    if (type[i] === ')') depth--;
    if (depth === 0) return type;
  }
  return type.slice(1, -1);
};

const capitalized = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

function locationOverloadOf(
  row: CoreDefRow,
  types: { readonly params: readonly RowType[]; readonly ret: RowType },
  matchers: Readonly<Record<string, readonly string[]>>,
): string | undefined {
  const used = [...new Set([...types.params, types.ret].flatMap(namesOf))].filter(
    (n) => n in row.implicit,
  );
  const typeParams = used.map((n) => {
    if (row.implicit[n] === '') return n;
    const domain = scalarDomain(row.implicit[n]!, matchers);
    return `${n} extends ${[...domain].reverse().join(' | ')}`;
  });
  const spell = (t: RowType): string | undefined => {
    switch (t.k) {
      case 'void':
        return 'void';
      case 'scalar':
        return t.s;
      case 'atomic':
        return `atomic<${t.s}>`;
      case 'runtimeArray':
        return `array<${t.s}>`;
      case 'casResult':
        return `{ old_value: ${t.s}; exchanged: bool }`;
      case 'vec':
        return /^[234]$/.test(t.n) && t.s === 'u32' ? `vec${t.n}u` : undefined;
    }
  };
  const params = types.params.map((t, i) => {
    const spelled = spell(t);
    return spelled === undefined ? undefined : `${paramName(row, i)}: ${spelled}`;
  });
  const ret = spell(types.ret);
  if (ret === undefined || params.some((p) => p === undefined)) return undefined;
  const template = typeParams.length === 0 ? '' : `<${typeParams.join(', ')}>`;
  return `declare function ${row.name}${template}(${params.join(', ')}): ${ret}`;
}

export function overloadOf(
  row: CoreDefRow,
  matchers: Readonly<Record<string, readonly string[]>> = COREDEF.matchers,
): string | undefined {
  const parsed = rowTypes(row);
  if (parsed === undefined) return undefined;
  if (![...parsed.params, parsed.ret].every(isValueType))
    return locationOverloadOf(row, parsed, matchers);
  const types = valueRowTypes(row)!;
  const declared = (s: string): TypeshadeScalar[] =>
    s in row.implicit
      ? scalarDomain(row.implicit[s]!, matchers)
      : s in matchers
        ? scalarDomain(s, matchers)
        : [s as TypeshadeScalar];
  const domain = (s: string): Element[] => {
    const elems = declared(s);
    return takesDouble(row.name) && elems.includes('f32') ? [...elems, 'f64'] : elems;
  };
  const all = [...types.params, types.ret];
  const anchor = all.find((t) => t.k === 'vec' && (t.n in row.implicit || t.s in row.implicit));

  if (anchor !== undefined && anchor.k === 'vec') {
    const elems = domain(anchor.s);
    if (elems.length === 0) return undefined;
    const lengths = anchor.n in row.implicit ? LENGTHS : [anchor.n];
    const bound = elems.flatMap((s) => lengths.map((n) => vecName(s, n))).join(' | ');
    const union = (xs: readonly string[]): string =>
      xs.length === 1 ? xs[0]! : `(${xs.join(' | ')})`;
    const spell = (t: ValueType): string => {
      if (t.k === 'vec') {
        if (t.n === anchor.n && t.s === anchor.s) return 'V';
        if (t.s === anchor.s) return union(elems.map((s) => vecName(s, t.n)));
        const others = domain(t.s);
        return t.n === anchor.n
          ? union(others.map(sameLength))
          : union(others.map((s) => vecName(s, t.n)));
      }
      if (t.s === anchor.s) return elementOf(elems);
      return union(domain(t.s));
    };
    const params = types.params
      .map((t, i) => `${paramName(row, i)}: ${withoutOuterParentheses(spell(t))}`)
      .join(', ');
    return `declare function ${row.name}<V extends ${bound}>(${params}): ${withoutOuterParentheses(spell(types.ret))}`;
  }

  const isGenericScalar = (s: string): boolean =>
    s in row.implicit || (!(s in matchers) && domain(s).length > 1);
  const typeParams: string[] = [];
  const generic: { readonly p: string; readonly of: string }[] = [];
  const params = types.params.map((t, i) => {
    const name = paramName(row, i);
    if (t.k === 'vec') return `${name}: ${vecName(t.s as Element, t.n)}`;
    const elems = domain(t.s);
    if (!isGenericScalar(t.s)) return `${name}: ${t.s in matchers ? elems.join(' | ') : t.s}`;
    const bound =
      elems.length === 1 && elems[0] === 'bool'
        ? 'boolean'
        : elems.includes('bool')
          ? 'number | boolean'
          : 'number';
    const p = capitalized(name);
    typeParams.push(`${p} extends ${bound}`);
    generic.push({ p, of: t.s });
    return `${name}: ${p}`;
  });
  const ret = types.ret;
  const result =
    ret.k === 'vec'
      ? vecName(ret.s as Element, ret.n)
      : isGenericScalar(ret.s)
        ? scalarOf(
            row,
            generic.filter((g) => g.of === ret.s).map((g) => g.p),
          )
        : ret.s;
  const template = typeParams.length === 0 ? '' : `<${typeParams.join(', ')}>`;
  return `declare function ${row.name}${template}(${params.join(', ')}): ${result}`;
}

export interface GeneratedForm {
  readonly row: CoreDefRow;
  readonly declaration: string;
}

export function generatedForms(): ReadonlyMap<string, readonly GeneratedForm[]> {
  const out = new Map<string, GeneratedForm[]>();
  for (const row of OVERLAID_COREDEF.rows) {
    if (row.kind !== 'fn' || claimOf(row, COREDEF.matchers)?.status !== 'SUPPORTED') continue;
    const declaration = overloadOf(row);
    if (declaration !== undefined)
      out.set(row.name, [...(out.get(row.name) ?? []), { row, declaration }]);
  }
  return out;
}

export function generatedOverloads(): ReadonlyMap<string, readonly string[]> {
  return new Map(
    [...generatedForms()].map(([name, forms]) => [name, forms.map((f) => f.declaration)]),
  );
}
