import type { CpuValue } from './cpu-runtime.js';
import { cloneValue } from './cpu-runtime.js';
import { authoredOf } from './host-spelling.js';
import { eachExpr } from './ir/visit.js';
import { noHostValue } from './host-value-error.js';
import { convertIn, Misfit, type HostNumber, type HostType } from './host-values.js';
import type { Expr, ExternFnDecl, ModuleDecl, ShaderType } from './ir/index.js';
import { hostSymbolsUsed, isExternFn, type ExternDecl } from './ir/host-functions.js';

export type HostImplementations = Readonly<
  Record<
    string,
    number | boolean | ArrayLike<number> | ArrayLike<boolean> | ((...args: never[]) => unknown)
  >
>;

export interface HostRun {
  call(name: string, args: readonly CpuValue[]): CpuValue;
  read(name: string): CpuValue;
  check(entry: string): void;
  expect(label: string, e: Expr): void;
}

type Externs = NonNullable<ModuleDecl['externs']>;

const DROPPED: unique symbol = Symbol('typeshade.droppedHosts');

type Carrying = Externs & { readonly [DROPPED]?: readonly string[] };

export function carryDroppedHosts(
  externs: ModuleDecl['externs'],
  declared: readonly string[],
): ModuleDecl['externs'] {
  const kept = new Set((externs ?? []).map((x) => authoredOf(x.name)));
  const dropped = declared.filter((name) => !kept.has(name));
  if (dropped.length === 0) return externs;
  return Object.assign([...(externs ?? [])], { [DROPPED]: dropped });
}

export const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

const quoted = (names: readonly string[]): string => listed(names.map((n) => `"${n}"`));

function scalarSuffix(e: HostNumber | 'bool'): string {
  return e === 'f32' ? '' : e === 'f64' ? 'f64' : e[0]!;
}

function hostTypeOf(t: ShaderType, name: string): HostType {
  switch (t.kind) {
    case 'scalar':
      return t.scalar === 'bool'
        ? { k: 'bool', s: 'bool' }
        : { k: 'num', t: t.scalar, s: t.scalar };
    case 'f64':
      return { k: 'num', t: 'f64', s: 'f64' };
    case 'vec':
      return {
        k: 'vec',
        n: t.n,
        e: t.elem,
        s: `vec${t.n}${scalarSuffix(t.elem)}`,
      };
    case 'vec64':
      return { k: 'vec', n: t.n, e: 'f64', s: `vec${t.n}f64` };
    case 'mat':
      return {
        k: 'mat',
        c: t.cols,
        r: t.rows,
        e: t.elem === 'f64' ? 'f64' : 'f32',
        s: `mat${t.cols}x${t.rows}${t.elem === 'f64' ? 'f64' : ''}`,
      };
    default:
      throw new TypeError(
        `The host symbol "${name}" has the type kind "${t.kind}", which is not supported yet ` +
          'on the CPU.',
      );
  }
}

const isWhole = (t: HostType): boolean => {
  const kind = t.k === 'num' ? t.t : t.k === 'vec' ? t.e : undefined;
  return kind === 'i32' || kind === 'u32';
};

const withoutNegativeZero = (v: CpuValue): CpuValue =>
  Array.isArray(v) ? (v as number[]).map((x) => x + 0) : (v as number) + 0;

function checked(t: ShaderType, v: unknown, name: string, must: string): CpuValue {
  const type = hostTypeOf(t, name);
  try {
    const value = convertIn(type, v, '');
    return isWhole(type) ? withoutNegativeZero(value) : value;
  } catch (e) {
    if (!(e instanceof Misfit)) throw e;
    const at = e.path === '' ? '' : `at ${e.path}, `;
    throw new TypeError(`${must} ${type.s}: ${at}${e.problem}.`);
  }
}

const declaredIn = (m: ModuleDecl): ReadonlyMap<string, ExternDecl> =>
  new Map((m.externs ?? []).map((x) => [authoredOf(x.name), x]));

function what(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'an array';
  return typeof v === 'object' ? 'an object' : `a ${typeof v}`;
}

export function bindExterns(
  m: ModuleDecl,
  externs: HostImplementations | undefined,
): HostImplementations {
  const declared = declaredIn(m);
  const elsewhere = new Set((m.externs as Carrying | undefined)?.[DROPPED]);
  const bound: [string, HostImplementations[string]][] = [];
  for (const [name, given] of Object.entries(externs ?? {})) {
    const x = declared.get(name);
    if (x === undefined) {
      if (elsewhere.has(name)) continue;
      const all = [...new Set([...declared.keys(), ...elsewhere])].sort();
      const known = all.length === 0 ? 'no host symbol' : quoted(all);
      throw new TypeError(`externs names "${name}", and the module declares ${known}.`);
    }
    if (given === undefined) continue;
    if (isExternFn(x)) {
      if (typeof given !== 'function') {
        throw new TypeError(
          `"${name}" is a function the host supplies: externs takes a function for it, ` +
            `not ${what(given)}.`,
        );
      }
      bound.push([name, given]);
    } else {
      if (typeof given === 'function') {
        throw new TypeError(
          `"${name}" is a global the host supplies: externs takes its value, not a function.`,
        );
      }
      const must = `The value of "${name}" in externs must be`;
      bound.push([name, checked(x.type, given, name, must) as number]);
    }
  }
  return Object.fromEntries(bound);
}

function missingText(
  entry: string,
  missing: readonly string[],
  declared: ReadonlyMap<string, ExternDecl>,
  call: string,
): string {
  const entries = missing.map((n) => {
    const x = declared.get(n)!;
    if (!isExternFn(x)) return `${n}: …`;
    return `${n}: (${x.params.map((p) => p.name).join(', ')}) => …`;
  });
  const [first] = missing;
  const ask =
    missing.length > 1
      ? 'Pass them'
      : isExternFn(declared.get(first!)!)
        ? 'Pass an implementation'
        : 'Pass a value';
  return (
    `Cannot evaluate "${entry}": it uses ${quoted(missing)}, which the host supplies. ` +
    `${ask}: ${call}, { externs: { ${entries.join(', ')} } }).`
  );
}

export function hostRun(
  m: ModuleDecl,
  externs: HostImplementations | undefined,
  call: string,
): HostRun | undefined {
  const bound = bindExterns(m, externs);
  if ((m.externs ?? []).length === 0) return undefined;
  const declared = declaredIn(m);
  const given = (name: string): HostImplementations[string] | undefined =>
    Object.hasOwn(bound, name) ? bound[name] : undefined;
  const reached = new Map<string, readonly string[]>();
  const require = (label: string, used: Iterable<string>): void => {
    const missing = [...used].filter((n) => given(n) === undefined).sort();
    if (missing.length > 0) throw new Error(missingText(label, missing, declared, call));
  };
  return {
    call(name, args) {
      const authored = authoredOf(name);
      const implementation = given(authored);
      if (typeof implementation !== 'function')
        throw new Error(noHostValue('cpu', 'function', name));
      const result: unknown = implementation(...(args.map(cloneValue) as never[]));
      const { ret } = declared.get(authored) as ExternFnDecl;
      if (ret.kind === 'void') return undefined as unknown as CpuValue;
      return checked(ret, result, authored, `The implementation of "${authored}" must return`);
    },
    read(name) {
      const value = given(authoredOf(name));
      if (value === undefined) throw new Error(noHostValue('cpu', 'global', name));
      return cloneValue(value as CpuValue);
    },
    check(entry) {
      let used = reached.get(entry);
      if (used === undefined)
        reached.set(entry, (used = hostSymbolsUsed(m, entry).map(authoredOf)));
      require(entry, used);
    },
    expect(label, e) {
      const used = new Set<string>();
      eachExpr(e, (x) => {
        if (x.op === 'externref' && declared.has(authoredOf(x.name))) used.add(authoredOf(x.name));
        if (x.op === 'call') for (const n of hostSymbolsUsed(m, x.fn)) used.add(authoredOf(n));
      });
      require(label, used);
    },
  };
}

export function guardEntries<F extends (...args: never[]) => unknown>(
  fns: Record<string, F>,
  host: HostRun | undefined,
): Record<string, F> {
  if (host === undefined) return fns;
  return Object.fromEntries(
    Object.entries(fns).map(([name, run]) => [
      name,
      ((...args: never[]) => {
        host.check(name);
        return run(...args);
      }) as F,
    ]),
  );
}
