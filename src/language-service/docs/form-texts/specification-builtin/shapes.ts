import { takesDouble } from '../../../builtin-signatures.js';
import type { FormText, FormTexts } from '../types.js';

export type Kind = 'vec' | 'scalar' | 'generic' | 'plain';
export type Domain = 'f32_f16' | 'fiu32_f16' | 'fi32_f16' | 'iu32';

const VECTORS: Readonly<Record<Domain, string>> = {
  f32_f16: '`vec2`, `vec3` or `vec4`',
  fiu32_f16: '`vec2`, `vec3`, `vec4`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` or `vec4u`',
  fi32_f16: '`vec2`, `vec3`, `vec4`, `vec2i`, `vec3i` or `vec4i`',
  iu32: '`vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` or `vec4u`',
};

const SCALARS: Readonly<Record<Domain, readonly string[]>> = {
  f32_f16: ['f32'],
  fiu32_f16: ['f32', 'i32', 'u32'],
  fi32_f16: ['f32', 'i32'],
  iu32: ['i32', 'u32'],
};

export const quoted = (names: readonly string[]): string => {
  const marked = names.map((n) => `\`${n}\``);
  if (marked.length < 2) return marked.join('');
  return `${marked.slice(0, -1).join(', ')} and ${marked.at(-1)!}`;
};

const scalarsOf = (s: Shaping): string => {
  const marked = [...SCALARS[s.domain], ...(s.f64 === true ? ['f64'] : [])].map((n) => `\`${n}\``);
  if (marked.length < 2) return marked.join('');
  return `${marked.slice(0, -1).join(', ')} or ${marked.at(-1)!}`;
};

const vectorsOf = (s: Shaping): string =>
  s.f64 === true ? `${VECTORS[s.domain]}, or a vector of \`f64\`` : VECTORS[s.domain];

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

function argumentSuffix(s: Shaping, rank: number, first: string): string {
  if (s.kind === 'plain') return ` Its type is ${scalarsOf(s)}.`;
  if (s.kind === 'scalar') return ` Its type is ${scalarsOf(s)}.`;
  if (rank > 0) return ` Its type is that of \`${first}\`.`;
  if (s.kind === 'vec' || s.vectorOnly === true) return ` Its type is ${vectorsOf(s)}.`;
  return ` Its type is ${scalarsOf(s)}, or ${vectorsOf(s)}.`;
}

function resultSuffix(s: Shaping, first: string): string {
  if (s.kind === 'plain' || (s.kind === 'scalar' && s.domain === 'f32_f16'))
    return s.f64 === true ? ` It has the type of \`${first}\`.` : ' It is an `f32`.';
  if (s.kind === 'scalar') return ` Its type is the scalar type of \`${first}\`.`;
  if (s.kind === 'vec')
    return ` Its type is that of \`${first}\`. The call works on each component.`;
  return ` Its type is that of \`${first}\`. A vector gives one result for each component.`;
}

function typeParamTexts(s: Shaping, live: readonly string[]): Record<string, string> | undefined {
  if (s.kind === 'plain')
    return s.f64 === true
      ? Object.fromEntries(
          live.map((n) => [capitalized(n), `The scalar type of \`${n}\`: ${scalarsOf(s)}.`]),
        )
      : undefined;
  if (s.kind === 'vec')
    return {
      V: `The vector type of ${quoted(live)}: ${vectorsOf(s)}. ${live.length > 1 ? 'They have one type.' : ''}`.trim(),
    };
  if (s.kind === 'generic') {
    if (s.vectorOnly === true) return { T: `The vector type of ${quoted(live)}: ${vectorsOf(s)}.` };
    return {
      T: `The scalar or vector type of ${quoted(live)}: ${scalarsOf(s)}, or ${vectorsOf(s)}.`,
    };
  }
  return Object.fromEntries(
    live.map((n) => [capitalized(n), `The scalar type of \`${n}\`: ${scalarsOf(s)}.`]),
  );
}

export function shaped(s: Shaping, texts: OpTexts): FormText {
  const fixed = new Set(s.fixed ?? []);
  const live = s.names.filter((_, i) => !fixed.has(i));
  const first = live[0] ?? s.names[0]!;
  const params = texts.params.map((text, i) =>
    fixed.has(i) ? text : `${text}${argumentSuffix(s, live.indexOf(s.names[i]!), first)}`,
  );
  const returns =
    typeof texts.returns === 'string'
      ? `${texts.returns}${resultSuffix(s, first)}`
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
