// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).

import type { Token } from '../shader-lex.js';

type Toks = ReadonlyArray<Pick<Token, 'kind' | 'text'>>;

interface Kind {
  readonly float: boolean;
  readonly runtime: boolean;
}

interface Value extends Kind {
  readonly lits: readonly number[];
}

const NOTHING: Value = { float: false, runtime: false, lits: [] };
const RUNTIME: Value = { float: true, runtime: true, lits: [] };

const PRECEDENCE: ReadonlyMap<string, number> = new Map(
  ['||', '&&', '|', '^', '&', '== !=', '< > <= >=', '<< >>', '+ - --', '* / %'].flatMap(
    (ops, level) => ops.split(' ').map((op): [string, number] => [op, level + 1]),
  ),
);

const DEEPEST = 1000;
const SHORT_CIRCUIT = new Set(['||', '&&']);
const BOOLEAN = new Set(['||', '&&', '==', '!=', '<', '>', '<=', '>=']);
export const STATEMENT: ReadonlySet<string> = new Set(
  (
    'return if else while for loop switch case default break continue continuing discard ' +
    'let var const override fn struct alias const_assert'
  ).split(' '),
);
const PREFIX = new Set(['-', '--', '!', '~', '&', '*']);
const CONSTANT_CALLS = new Set(
  (
    'abs acos acosh addSat all any asin asinh atan atan2 atanh ceil clamp cos cosh ' +
    'countLeadingZeros countOneBits countTrailingZeros cross degrees determinant distance dot ' +
    'dot4I8Packed dot4U8Packed exp exp2 extractBits faceForward firstLeadingBit firstTrailingBit ' +
    'floor fma fract frexp insertBits inverseSqrt ldexp length log log2 max min mix modf mulSat ' +
    'normalize pack2x16float pack2x16snorm pack2x16unorm pack4x8snorm pack4x8unorm pack4xI8 ' +
    'pack4xI8Clamp pack4xU8 pack4xU8Clamp pow quantizeToF16 radians reflect refract reverseBits ' +
    'round saturate select sign sin sinh smoothstep sqrt step tan tanh transpose trunc ' +
    'unpack2x16float unpack2x16snorm unpack2x16unorm unpack4x8snorm unpack4x8unorm unpack4xI8 ' +
    'unpack4xU8 array i32 u32 bool vec2 vec3 vec4 vec2i vec3i vec4i vec2u vec3u vec4u ' +
    'mat2x2 mat2x3 mat2x4 mat3x2 mat3x3 mat3x4 mat4x2 mat4x3 mat4x4'
  ).split(' '),
);
const RUNTIME_CALL =
  /^(texture|atomic|dpd|fwidth|subgroup|quad|workgroup|storageBarrier|arrayLength|buffer|inputAttachmentLoad|getResource|hasResource)/;
const TEMPLATED = /^(vec[234]|mat[234]x[234]|array|bitcast|ptr|atomic)$/;
const FLOAT_TYPE = /^(f32|f16|vec[234][fh]|mat[234]x[234][fh])$/;
const NOT_FLOAT_RESULT = /^(i32|u32|bool|vec[234][iu]|any|all|pack.*|dot4.*)$/;

interface Names {
  readonly floats: Set<string>;
  readonly converts: Set<string>;
  readonly functions: Set<string>;
  readonly values: Map<string, Kind>;
}

function namesOf(toks: Toks): Names {
  const names: Names = {
    floats: new Set(),
    converts: new Set(),
    functions: new Set(),
    values: new Map(),
  };
  const text = (i: number): string => toks[i]?.text ?? '';
  const holdsFloat = (from: number): boolean => {
    for (let i = from; i < toks.length && !/=$|^[;{]$/.test(text(i)); i++)
      if (FLOAT_TYPE.test(text(i)) || names.floats.has(text(i))) return true;
    return false;
  };
  const declare = (name: string, kind: Kind): void => {
    const before = names.values.get(name);
    const same =
      before === undefined || (before.float === kind.float && before.runtime === kind.runtime);
    names.values.set(name, same ? kind : NOTHING);
  };
  const declareParams = (from: number): void => {
    for (let i = from, depth = 0; i < toks.length; i++) {
      if (text(i) === '(') depth++;
      else if (text(i) === ')' && --depth === 0) return;
      else if (text(i + 1) === ':') declare(text(i), RUNTIME);
    }
  };
  toks.forEach((_, i) => {
    const word = text(i);
    const name = text(i + 1);
    if (word === 'fn') {
      names.functions.add(name);
      declareParams(i + 2);
    } else if (word === 'struct') names.floats.add(name);
    else if (word === 'alias') (holdsFloat(i + 3) ? names.floats : names.converts).add(name);
    else if (word === 'const') {
      declare(name, { float: text(i + 2) === ':' && holdsFloat(i + 3), runtime: false });
    } else if (word === 'let' || word === 'override') declare(name, RUNTIME);
    else if (word === 'var') {
      let after = i + 1;
      if (name === '<') while (after < toks.length && text(after++) !== '>');
      declare(text(after), RUNTIME);
    }
  });
  return names;
}

class TooDeep extends Error {}

function marked(toks: Toks): ReadonlySet<number> {
  const names = namesOf(toks);
  const exact = new Set<number>();
  let at = 0;
  let depth = 0;
  const text = (i = at): string => toks[i]?.text ?? '';
  const keep = (v: Value): void => v.lits.forEach((i) => exact.add(i));

  function operate(
    parts: readonly Value[],
    float: boolean | undefined,
    forcing: readonly Value[] = parts,
  ): Value {
    const runtime = parts.some((p) => p.runtime);
    const typed = forcing.some((p) => p.float);
    if (!runtime && !typed) parts.forEach(keep);
    return { float: float ?? typed, runtime, lits: [] };
  }

  function template(): boolean {
    let open = 0;
    let nested = 0;
    let float = false;
    do {
      const t = text();
      if (t === '(' || t === '[') nested++;
      else if (t === ')' || t === ']') nested--;
      else if (nested === 0 && t === '<') open++;
      else if (nested === 0 && t[0] === '>') open -= t[1] === '>' ? 2 : 1;
      else if (toks[at]?.kind === 'number') exact.add(at);
      else float ||= FLOAT_TYPE.test(t) || names.floats.has(t);
      at++;
    } while (open > 0 && at < toks.length);
    return float;
  }

  function element(): Value {
    if (STATEMENT.has(text())) {
      at++;
      return NOTHING;
    }
    if (text() !== '=' || text(at - 2) !== 'const') return expression(1);
    at++;
    const value = expression(1);
    keep(value);
    return value;
  }

  function list(close: string): Value[] {
    const out: Value[] = [];
    at++;
    while (at < toks.length && text() !== close) {
      const before = at;
      out.push(element());
      if (text() === ',' || at === before) at++;
    }
    at++;
    return out;
  }

  function call(callee: string, typeFloat: boolean | undefined): Value {
    const args = list(')');
    const type = names.floats.has(callee) || names.converts.has(callee);
    if (names.functions.has(callee) || (!type && RUNTIME_CALL.test(callee))) return RUNTIME;
    const float = typeFloat ?? (FLOAT_TYPE.test(callee) || names.floats.has(callee));
    const runtime = args.some((a) => a.runtime);
    if (callee === 'bitcast' || float) return { float, runtime, lits: [] };
    if (!CONSTANT_CALLS.has(callee) && !names.converts.has(callee)) return NOTHING;
    const integer =
      names.converts.has(callee) || NOT_FLOAT_RESULT.test(callee) || typeFloat === false;
    const forcing =
      callee === 'select' ? args.slice(0, 2) : callee === 'ldexp' ? args.slice(0, 1) : args;
    return operate(args, integer ? false : undefined, forcing);
  }

  function name(word: string): Value {
    at++;
    const templated = TEMPLATED.test(word) && !names.values.has(word) && text() === '<';
    const typeFloat = templated ? template() : undefined;
    if (text() === '(') return call(word, typeFloat);
    return { ...(names.values.get(word) ?? NOTHING), lits: [] };
  }

  function primary(): Value {
    while (PREFIX.has(text())) at++;
    const t = toks[at];
    if (t === undefined) return NOTHING;
    if (t.kind === 'number') {
      const float = /^(?!0[xX]).*[fh]$/.test(t.text);
      const literal = at++;
      return { float, runtime: false, lits: float ? [] : [literal] };
    }
    if (t.text === '(') return list(')')[0] ?? NOTHING;
    if (t.kind !== 'word' || STATEMENT.has(t.text)) return NOTHING;
    return name(t.text);
  }

  function postfix(): Value {
    let value = primary();
    for (;;) {
      if (text() === '.') at += 2;
      else if (text() === '[') {
        const index = list(']')[0] ?? NOTHING;
        value = { ...value, runtime: value.runtime || index.runtime };
      } else return value;
    }
  }

  function expression(min: number): Value {
    if (++depth > DEEPEST) throw new TooDeep();
    let left = postfix();
    for (;;) {
      const op = text();
      const level = PRECEDENCE.get(op);
      if (level === undefined || level < min) break;
      at++;
      const value = operate([left, expression(level + 1)], BOOLEAN.has(op) ? false : undefined);
      left = SHORT_CIRCUIT.has(op) ? { ...value, runtime: left.runtime } : value;
    }
    depth--;
    return left;
  }

  while (at < toks.length) {
    const before = at;
    element();
    if (at === before) at++;
  }
  return exact;
}

export function abstractLiterals(toks: Toks): ReadonlySet<number> {
  try {
    return marked(toks);
  } catch (error) {
    if (!(error instanceof TooDeep)) throw error;
    return new Set(toks.keys());
  }
}
