// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../oracle.js';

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
  { name: '_mod_f32', use: (n) => `mod(sin(f32(${n})), 0.5)` },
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
            expect(text.split(`${name}(`).length - 1).toBeGreaterThanOrEqual(2);
            expect(text).not.toMatch(new RegExp(`${helper.name}\\(`, 'u'));
          }
        }
      });
    }
  }
});

describe('a helper that the compiler adds is not added for written numbers', () => {
  it('writes the value of mod over a module constant of no fixed type', () => {
    const { result } = bothTake(
      HEADER +
        'const _mod_f32 = 0.25;\n' +
        vertexPair +
        fragmentOf('', 'return vec4(mod(sin(_mod_f32), 0.5), 0, 0, 1);'),
    );
    expect(result.wgsl).toContain('0.24740395925452294');
    expect(result.glsl?.fragment).toContain('0.24740395925452294');
    expect(definedFunctions(result.wgsl ?? '', 'mod_f32')).toEqual([]);
  });
});

describe('a helper name is never a name of the module nor a name with two underscores (#2141)', () => {
  const COLLIDING = (n: string): string =>
    HEADER +
    vertexPair +
    fragmentOf(
      '',
      `let ${n} = st[2]; let ${n}_ = st[3]; return vec4(smoothstep(st[0], st[1], ${n} + ${n}_), 0, 0, 1);`,
    );

  it('takes a numbered name when the name and the name with one underscore are taken', () => {
    const both = bothTake(COLLIDING('_smoothstep_f32'));
    for (const text of [both.result.wgsl ?? '', both.result.glsl?.fragment ?? '']) {
      const defined = definedFunctions(text, 'smoothstep_f32');
      expect(defined).toEqual(['_smoothstep_f32_1']);
      expect(text).not.toContain('__');
    }
  });
});

describe('a call of an added helper computes the value of the authored call (#2141)', () => {
  const run = (source: string, x: number): unknown => {
    const cpu = compileModule(bothTake(source).result.module);
    cpu.setBinding('st', [0, 4, 0.5, 0.75]);
    return (cpu.fns as Record<string, (...a: unknown[]) => unknown>)['h']!(x);
  };

  it('smoothstep beside a local of its helper name', () => {
    const source =
      HEADER +
      `function h(x: f32): f32 { let _smoothstep_f32 = x * 2.; return smoothstep(st[0], st[1], _smoothstep_f32); }\n` +
      vertexPair +
      fragmentOf('', 'return vec4(h(0.25), 0, 0, 1);');
    expect(run(source, 1)).toBeCloseTo(0.5);
  });

  it('mod beside a local of its helper name', () => {
    const source =
      HEADER +
      `function h(x: f32): f32 { let _mod_f32 = x; return mod(sin(_mod_f32), 0.5); }\n` +
      vertexPair +
      fragmentOf('', 'return vec4(h(0.25), 0, 0, 1);');
    expect(run(source, 0.5)).toBeCloseTo(Math.sin(0.5));
  });
});
