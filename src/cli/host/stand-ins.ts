import { authoredOf, hostSpelling } from '../../core/host-spelling.js';
import { hostSymbolsUsed, isExternFn, type ExternDecl } from '../../core/ir/host-functions.js';
import { laneLetter } from '../../core/ir/lanes.js';
import type { ModuleDecl, ShaderType } from '../../core/ir/index.js';
import { glslType } from '../../core/backends/glsl/spelling.js';
import type { HostDefinitions } from '../../core/host-definitions.js';
import type { StandIn } from '../../compiler/explain/report.js';

export interface StandInText {
  readonly text: string;
  readonly names: readonly StandIn[];
}

type Element = 'f32' | 'i32' | 'u32' | 'bool';

const NUMBER: Readonly<Record<Element, string>> = {
  f32: 'float',
  i32: 'int',
  u32: 'uint',
  bool: 'float',
};

const lanesOf = (n: number): string[] =>
  Array.from({ length: n }, (_, lane) => `.${laneLetter(lane)}`);

function shapeOf(type: ShaderType): {
  readonly element: Element;
  readonly parts: string[];
} {
  if (type.kind === 'scalar') return { element: type.scalar, parts: [''] };
  if (type.kind === 'vec') return { element: type.elem, parts: lanesOf(type.n) };
  if (type.kind === 'mat' && type.elem === 'f32')
    return {
      element: 'f32',
      parts: Array.from({ length: type.cols }, (_, column) =>
        lanesOf(type.rows).map((lane) => `[${String(column)}]${lane}`),
      ).flat(),
    };
  throw new Error(`a stand-in has no form for the type ${type.kind}`);
}

function componentsOf(name: string, type: ShaderType, into: Element): readonly string[] {
  const { element, parts } = shapeOf(type);
  return parts.map((part) =>
    NUMBER[into] === glslType({ kind: 'scalar', scalar: element })
      ? `${name}${part}`
      : `${NUMBER[into]}(${name}${part})`,
  );
}

const weighed = (terms: readonly string[], weight: string): string =>
  terms.reduce((all, term, i) => `${i === 1 ? all : `(${all})`} * ${weight} + ${term}`);

function resultOf(uniform: string, ret: ShaderType, all: string): string {
  const { element } = shapeOf(ret);
  if (element !== 'bool') return `${uniform} + (${all})`;
  const some = `${all} != 0.0`;
  return ret.kind === 'vec'
    ? `equal(${uniform}, ${glslType(ret)}(${some}))`
    : `${uniform} == (${some})`;
}

function definitionOf(x: ExternDecl, made: string): string {
  const name = hostSpelling(x, 'glsl');
  if (!isExternFn(x)) return `uniform ${glslType(x.type)} ${name};\n`;
  const { ret } = x;
  const params = x.params.map((p, i) => ({ type: p.type, name: `${made}_${String(i)}` }));
  const taken = params.map((p) => `${glslType(p.type)} ${p.name}`).join(', ');
  if (ret.kind === 'void') return `void ${name}(${taken}) {}\n`;
  const { element } = shapeOf(ret);
  const terms = params.flatMap((p) => componentsOf(p.name, p.type, element));
  const result = glslType(ret);
  const weight = `${made}_k`;
  const given = terms.length === 0 ? made : resultOf(made, ret, weighed(terms, weight));
  return (
    `uniform ${result} ${made};\n` +
    (terms.length > 1 ? `uniform ${NUMBER[element]} ${weight};\n` : '') +
    `${result} ${name}(${taken}) { return ${given}; }\n`
  );
}

const kindOf = (x: ExternDecl): StandIn['kind'] =>
  !isExternFn(x) ? 'value' : x.ret.kind === 'void' ? 'void function' : 'function';

export function standInStem(taken: string): string {
  let stem = 'standin';
  while (new RegExp(String.raw`\b${stem}\d`).test(taken)) stem = `${stem}x`;
  return stem;
}

export function standIns(
  m: ModuleDecl,
  entry: string,
  given: HostDefinitions | undefined,
  stem: string,
): StandInText {
  const used = new Set(hostSymbolsUsed(m, entry));
  const needed = (m.externs ?? []).flatMap((x, i) => {
    const name = authoredOf(x.name);
    const defined = given?.functions.has(name) || given?.values.has(name);
    return used.has(x.name) && !defined ? [{ x, name, made: `${stem}${String(i)}` }] : [];
  });
  return {
    text: needed.map(({ x, made }) => definitionOf(x, made)).join(''),
    names: needed.map(({ x, name }) => ({ name, kind: kindOf(x) })),
  };
}
