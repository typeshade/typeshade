// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import {
  GLSL_BIT_FORMAT_HELPERS,
  GLSL_BIT_HELPERS,
  GLSL_INT_HELPERS,
  GLSL_KERNEL_AND_STAGE_GLOBALS,
  GLSL_STORAGE_FETCH_HELPERS,
  GLSL_WRITER_DECLARED,
} from './glsl-writer-names.js';
import { floatToIntHelper, intDivHelper } from './backends/glsl-int.js';
import { BIT_HELPER_OF } from './backends/glsl-bits.js';
import { f32T, i32T, u32T, type Expr } from './ir/index.js';
import { INTRINSIC_HELPERS } from './intrinsics.js';
import { GLSL_WRITER_GLOBALS } from './reserved-words.js';

const HEADER = `"use typeshade";
declare const st: storage<f32[]>;
declare const su: storage<u32[]>;
declare const si: storage<i32[]>;
`;
const POSITION = 'vec4(f32(i % 2) * 4. - 1., f32(i / 2) * 4. - 1., 0, 1)';
const INDEX = 'i: builtin<"vertex_index">';
const A = 'i32(st[0])';
const B = 'i32(st[1])';
const UA = 'u32(st[0])';
const UB = 'u32(st[1])';

const USES: Readonly<Record<string, string>> = {
  _idiv: `f32(${A} / ${B})`,
  _irem: `f32(${A} % ${B})`,
  _udiv: `f32(${UA} / ${UB})`,
  _urem: `f32(${UA} % ${UB})`,
  _f2i: `f32(${A})`,
  _f2u: `f32(${UA})`,
  _popcnt: `f32(countOneBits(${UA}))`,
  _brev: `f32(reverseBits(${UA}))`,
  _msb: `f32(firstLeadingBit(${UA}))`,
  _lsb: `f32(firstTrailingBit(${UA}))`,
  _clz: `f32(countLeadingZeros(${UA}))`,
  _ctz: `f32(countTrailingZeros(${UA}))`,
  _xbits: `f32(extractBits(${UA}, ${UB}, 2))`,
  _ibits: `f32(insertBits(${UA}, ${UB}, 1, 2))`,
  _idot: `f32(dot(vec3<i32>(${A}, ${B}, 1), vec3<i32>(${B}, ${A}, 2)))`,
  _sfetch: 'st[0]',
  _sfetchU: 'f32(su[0])',
  _sfetchI: 'f32(si[0])',
  _pack4x8unorm: 'f32(pack4x8unorm(vec4(st[0])))',
  _pack4x8snorm: 'f32(pack4x8snorm(vec4(st[0])))',
  _unpack4x8unorm: `unpack4x8unorm(${UA}).x`,
  _unpack4x8snorm: `unpack4x8snorm(${UA}).x`,
  _ldexp: `ldexp(st[0], ${A})`,
  _quantizeF16: 'quantizeToF16(vec2(st[0])).x',
};

const loop = (name: string, use: string): string =>
  `let acc = 0.; for (let j = 0; j < 3; j++) { acc += ${name} * f32(j) + (${use}); if (acc > 100.) { break; } }`;
const fragmentOf = (params: string, body: string): string =>
  `@fragment export function fs(${params}): vec4 { ${body} }\n`;
const fragment = (body: string): string => fragmentOf('', body);
const vertexPair = `interface O { p: builtin<"position">; }
@vertex export function vs(${INDEX}): O { return { p: ${POSITION} }; }\n`;
const varying = (
  n: string,
): string => `interface O { p: builtin<"position">; ${n}: location<0, f32>; }
@vertex export function vs(${INDEX}): O { return { p: ${POSITION}, ${n}: 0.25 }; }\n`;

const POSITIONS: readonly { where: string; source: (n: string, use: string) => string }[] = [
  {
    where: 'a local of a fragment entry',
    source: (n, use) =>
      HEADER + vertexPair + fragment(`let ${n} = 0.25; return vec4(${n} + (${use}), 0, 0, 1);`),
  },
  {
    where: 'a local of a vertex entry',
    source: (n, use) =>
      HEADER +
      `interface O { p: builtin<"position">; }
@vertex export function vs(${INDEX}): O { let ${n} = 0.25; return { p: ${POSITION} * (${n} + (${use})) }; }\n` +
      fragment('return vec4(0.5);'),
  },
  {
    where: 'a local of a helper',
    source: (n, use) =>
      HEADER +
      `function h(x: f32): f32 { let ${n} = x * 2.; ${loop(n, use)} return acc; }\n` +
      vertexPair +
      fragment('return vec4(h(0.25) + h(0.5), 0, 0, 1);'),
  },
  {
    where: 'a parameter of a helper',
    source: (n, use) =>
      HEADER +
      `function h(${n}: f32): f32 { ${loop(n, use)} return acc; }\n` +
      vertexPair +
      fragment('return vec4(h(0.25) + h(0.5), 0, 0, 1);'),
  },
  {
    where: 'a parameter of a helper that a vertex entry calls',
    source: (n, use) =>
      HEADER +
      `function h(${n}: f32): f32 { ${loop(n, use)} return acc; }\n` +
      `interface O { p: builtin<"position">; }
@vertex export function vs(${INDEX}): O { return { p: ${POSITION} * (h(0.25) + h(0.5)) }; }\n` +
      fragment('return vec4(0.5);'),
  },
  {
    where: 'a module const',
    source: (n, use) =>
      HEADER +
      `const ${n} = 0.25;\n` +
      vertexPair +
      fragment(`return vec4(${n} + (${use}), 0, 0, 1);`),
  },
  {
    where: 'an entry parameter',
    source: (n, use) =>
      HEADER +
      varying(n) +
      fragmentOf(`${n}: location<0, f32>`, `return vec4(${n} + (${use}), 0, 0, 1);`),
  },
  {
    where: 'a field of an entry struct',
    source: (n, use) =>
      HEADER +
      varying(n) +
      `interface S { ${n}: location<0, f32>; }\n` +
      fragmentOf('s: S', `return vec4(s.${n} + (${use}), 0, 0, 1);`),
  },
];

const stagesOf = (source: string): string[] => {
  const glsl = bothTake(source).result.glsl;
  return [glsl?.vertex ?? '', glsl?.fragment ?? ''];
};

const declaresVariable = (glsl: string, name: string): boolean =>
  new RegExp(`\\b(float|int|uint|bool|[iub]?vec[234]) ${name}\\b(?!\\()`, 'u').test(glsl);
const definesFunction = (glsl: string, name: string): boolean =>
  new RegExp(`^(?:highp )?[a-z0-9]+ ${name}\\(`, 'mu').test(glsl);

describe('a name that the GLSL writer declares as a helper is not the name of a variable (#2134)', () => {
  for (const [name, use] of Object.entries(USES)) {
    for (const position of POSITIONS) {
      it(`${name} as ${position.where}: the helper stays callable, WGSL keeps the name`, () => {
        const source = position.source(name, use);
        const both = bothTake(source);
        const stages = stagesOf(source);
        expect(stages.some((text) => definesFunction(text, name))).toBe(true);
        for (const text of stages) expect(declaresVariable(text, name)).toBe(false);
        expect(both.result.wgsl).toContain(name);
      });
    }
  }

  it('leaves a program that names no helper as it was', () => {
    const [, text] = stagesOf(
      HEADER + vertexPair + fragment(`let a = 0.25; return vec4(a + (${USES._idiv}), 0, 0, 1);`),
    );
    expect(text).toContain('float a = 0.25;');
    expect(text).toContain('_idiv(');
  });
});

describe('the list of the names that the GLSL writer declares (#2134)', () => {
  const sorted = (names: Iterable<string>): string[] => [...new Set(names)].sort();

  it('lists the bit helpers that the table of glsl-bits.ts names', () => {
    expect(sorted(GLSL_BIT_HELPERS)).toEqual(sorted(Object.values(BIT_HELPER_OF)));
  });

  it('lists the integer helpers that glsl-int.ts can choose', () => {
    const chosen: string[] = [];
    const zero: Expr = { op: 'lit', type: i32T, value: 0 };
    for (const type of [i32T, u32T]) {
      for (const bop of ['/', '%'] as const) {
        const helper = intDivHelper(bop, zero, type);
        if (helper !== undefined) chosen.push(helper);
      }
      const converted = floatToIntHelper(type, f32T);
      if (converted !== undefined) chosen.push(converted);
    }
    expect(sorted(GLSL_INT_HELPERS)).toEqual(sorted(chosen));
  });

  it('lists the storage fetch and bit format helpers that the intrinsics declare', () => {
    expect(sorted([...GLSL_STORAGE_FETCH_HELPERS, ...GLSL_BIT_FORMAT_HELPERS])).toEqual(
      sorted(Object.values(INTRINSIC_HELPERS).map((h) => h.fn)),
    );
  });

  it('holds every function that a stage of one program using each helper declares', () => {
    const corpus = `${HEADER}${vertexPair}${fragment(`return vec4(${Object.values(USES).join(' + ')}, 0, 0, 1);`)}`;
    const declared = new Set<string>();
    for (const text of stagesOf(corpus))
      for (const m of text.matchAll(/^(?:highp )?[a-z0-9]+ (_[A-Za-z0-9]+)\(/gmu))
        declared.add(m[1]!);
    expect(sorted(declared)).toEqual(
      sorted([
        ...GLSL_INT_HELPERS,
        ...GLSL_BIT_HELPERS,
        ...GLSL_STORAGE_FETCH_HELPERS,
        ...GLSL_BIT_FORMAT_HELPERS,
      ]),
    );
  });

  it('is what the set of reserved globals reads', () => {
    expect(sorted(GLSL_WRITER_GLOBALS)).toEqual(sorted(GLSL_WRITER_DECLARED));
    expect(GLSL_KERNEL_AND_STAGE_GLOBALS.every((n) => GLSL_WRITER_GLOBALS.has(n))).toBe(true);
  });
});
