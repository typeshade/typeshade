// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { bothTake } from '../../testing/both-halves.js';

const HEADER = `"use typeshade";
declare const st: storage<f32[]>;
`;
const POSITION = 'vec4(f32(i % 2) * 4. - 1., f32(i / 2) * 4. - 1., 0, 1)';
const INDEX = 'i: builtin<"vertex_index">';
const vertexPair = `interface O { p: builtin<"position">; }
@vertex export function vs(${INDEX}): O { return { p: ${POSITION} }; }\n`;
const varying = (
  n: string,
): string => `interface O { p: builtin<"position">; ${n}: location<0, f32>; }
@vertex export function vs(${INDEX}): O { return { p: ${POSITION}, ${n}: 0.25 }; }\n`;
const fragmentOf = (params: string, body: string): string =>
  `@fragment export function fs(${params}): vec4 { ${body} }\n`;

interface Helper {
  readonly name: string;
  readonly use: (n: string) => string;
}

const HELPERS: readonly Helper[] = [
  { name: '_smoothstep_f32', use: (n) => `smoothstep(st[0], st[1], ${n})` },
  {
    name: '_smoothstep_vec2',
    use: (n) => `smoothstep(vec2(st[0]), vec2(st[1]), vec2(${n})).x`,
  },
  { name: '_mod_f32', use: (n) => `mod(sin(${n}), 0.5)` },
];

const spin = (n: string, use: string): string =>
  `let acc = 0.; for (let j = 0; j < 3; j++) { acc += ${n} * f32(j) + ${use}; if (acc > 100.) { break; } } return acc;`;

const POSITIONS: readonly { where: string; source: (n: string, use: string) => string }[] = [
  {
    where: 'a local of a fragment entry',
    source: (n, use) =>
      HEADER +
      vertexPair +
      fragmentOf('', `let ${n} = st[2]; return vec4(${use} + ${n}, 0, 0, 1);`),
  },
  {
    where: 'a local of a helper function',
    source: (n, use) =>
      HEADER +
      `function h(x: f32): f32 { let ${n} = x * st[2]; ${spin(n, use)} }\n` +
      vertexPair +
      fragmentOf('', 'return vec4(h(0.25) + h(0.5), 0, 0, 1);'),
  },
  {
    where: 'a parameter of a helper function',
    source: (n, use) =>
      HEADER +
      `function h(${n}: f32): f32 { ${spin(n, use)} }\n` +
      vertexPair +
      fragmentOf('', 'return vec4(h(st[2]) + h(0.5), 0, 0, 1);'),
  },
  {
    where: 'an entry parameter',
    source: (n, use) =>
      HEADER +
      varying(n) +
      fragmentOf(`${n}: location<0, f32>`, `return vec4(${use} + ${n}, 0, 0, 1);`),
  },
  {
    where: 'a field of an entry struct',
    source: (n, use) =>
      HEADER +
      varying(n) +
      `interface S { ${n}: location<0, f32>; }\n` +
      fragmentOf('s: S', `return vec4(${use.replaceAll(n, `s.${n}`)} + s.${n}, 0, 0, 1);`),
  },
  {
    where: 'a module constant',
    source: (n, use) =>
      HEADER +
      `const ${n} = 0.25;\n` +
      vertexPair +
      fragmentOf('', `return vec4(${use} + ${n}, 0, 0, 1);`),
  },
];

const definedFunctions = (text: string, stem: string): string[] => [
  ...[...text.matchAll(new RegExp(`(?:^fn |^[a-z0-9]+ )(\\w*${stem}\\w*)\\(`, 'gmu'))].map(
    (m) => m[1]!,
  ),
];

describe('a helper that the compiler adds takes a name that no function of the module has (#2141)', () => {
  for (const helper of HELPERS) {
    for (const position of POSITIONS) {
      it(`${helper.name} beside ${position.where}`, () => {
        const both = bothTake(position.source(helper.name, helper.use(helper.name)));
        const texts = [
          both.result.wgsl ?? '',
          both.result.glsl?.fragment ?? '',
          both.result.glsl?.vertex ?? '',
        ];
        const stem = helper.name.replace(/^_/u, '');
        const defined = texts.flatMap((t) => definedFunctions(t, stem));
        expect(defined.length).toBeGreaterThan(0);
        for (const name of defined) expect(name).not.toBe(helper.name);
        for (const text of texts) {
          for (const name of definedFunctions(text, stem)) {
            expect(text).toContain(`${name}(`);
            expect(text).not.toMatch(new RegExp(`${helper.name}\\(`, 'u'));
          }
        }
      });
    }
  }
});
