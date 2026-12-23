import { takesDouble } from '../../../builtin-signatures.js';
import { ENGLISH } from '../../text/en/index.js';
import type { Domain, Kind } from '../../text/form-types/facts.js';
import type { FormText, FormTexts } from '../types.js';

const t = ENGLISH.forms.specificationBuiltin.shaping;

const capitalized = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

export interface OpTexts {
  readonly params: readonly string[];
  readonly returns: string | Partial<Record<Kind, string>>;
  readonly summary?: string;
}

export interface Shaping {
  readonly kind: Kind;
  readonly domain: Domain;
  readonly names: readonly string[];
  readonly fixed?: readonly number[];
  readonly f64?: boolean;
  readonly vectorOnly?: boolean;
}

function typeParamTexts(s: Shaping, live: readonly string[]): Record<string, string> | undefined {
  const f64 = s.f64 === true;
  if (s.kind === 'plain' && !f64) return undefined;
  if (s.kind === 'vec') return { V: t.vectorTypeParameter(live, s.domain, f64) };
  if (s.kind === 'generic')
    return s.vectorOnly === true
      ? { T: t.genericVectorTypeParameter(live, s.domain, f64) }
      : { T: t.genericTypeParameter(live, s.domain, f64) };
  return Object.fromEntries(
    live.map((n) => [capitalized(n), t.scalarTypeParameter(n, s.domain, f64)]),
  );
}

function argumentText(s: Shaping, text: string, rank: number, first: string): string {
  return t.argument(text, {
    kind: s.kind,
    domain: s.domain,
    sameTypeAs: rank > 0 ? first : undefined,
    f64: s.f64 === true,
    vectorOnly: s.vectorOnly === true,
  });
}

export function shaped(s: Shaping, texts: OpTexts): FormText {
  const fixed = new Set(s.fixed ?? []);
  const live = s.names.filter((_, i) => !fixed.has(i));
  const first = live[0] ?? s.names[0]!;
  const params = texts.params.map((text, i) =>
    fixed.has(i) ? text : argumentText(s, text, live.indexOf(s.names[i]!), first),
  );
  const returns =
    typeof texts.returns === 'string'
      ? t.result(texts.returns, { kind: s.kind, domain: s.domain, first, f64: s.f64 === true })
      : (texts.returns[s.kind] ?? '');
  const typeParams = typeParamTexts(s, live);
  return {
    ...(typeParams === undefined ? {} : { typeParams }),
    params,
    returns,
    ...(texts.summary === undefined ? {} : { summary: texts.summary }),
  };
}

export interface TripleOptions {
  readonly tFirst?: boolean;
  readonly fixed?: Partial<Record<Kind, readonly number[]>>;
}

export function tripleKeys(
  name: string,
  domain: Domain,
  arity: number,
  tFirst = false,
): Record<'vec' | 'scalar' | 'generic', string> {
  const same = (type: string): string => Array.from({ length: arity }, () => type).join(', ');
  const head = tFirst ? `T: ${domain}, N: num` : `N: num, T: ${domain}`;
  return {
    vec: `fn ${name}<${head}>(${same('vec<N, T>')}) -> vec<N, T>`,
    scalar: `fn ${name}<T: ${domain}>(${same('T')}) -> T`,
    generic: `${name}(${same('T')})`,
  };
}

export function triple(
  name: string,
  domain: Domain,
  names: readonly string[],
  texts: OpTexts,
  options: TripleOptions = {},
): FormTexts {
  const keys = tripleKeys(name, domain, names.length, options.tFirst);
  const entry = (kind: 'vec' | 'scalar' | 'generic'): FormText =>
    shaped(
      {
        kind,
        domain,
        names,
        ...(options.fixed?.[kind] === undefined ? {} : { fixed: options.fixed[kind] }),
        f64: takesDouble(name),
      },
      texts,
    );
  return {
    [keys.vec]: entry('vec'),
    [keys.scalar]: entry('scalar'),
    [keys.generic]: entry('generic'),
  };
}

export const merged = (...parts: readonly FormTexts[]): FormTexts => Object.assign({}, ...parts);
