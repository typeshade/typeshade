import { ScriptTarget } from 'typescript/ast';
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../../testing/both-halves.js';
import type { Expr, ModuleDecl, Stmt } from '../../ir/index.js';
import { mapStmtExpr } from '../../ir/visit.js';
import { compileModule } from '../../oracle.js';
import { mapExpr } from '../opt/ir-transform.js';
import { optimizeAt, type OptLevel } from '../opt/optimize.js';
import { withSharedApi } from '../../../compiler/ts/program/session.js';

const HEAD = `interface VsOut { pos: builtin<"position">; uv: location<0, vec2>; }
@vertex export function vs(): VsOut {
  return { pos: vec4(0., 0., 0., 1.), uv: vec2(0., 0.) };
}
`;

const program = (body: string, extra = ''): string =>
  `"use typeshade";\n${HEAD}${extra}@fragment export function fs(v: VsOut): vec4 {\n${body}\n}`;

const operandForDerivative = (m: ModuleDecl): ModuleDecl => {
  const operand = (e: Expr): Expr =>
    mapExpr(e, (x) => (x.op === 'call' && x.fn === 'dpdx' ? x.args[0]! : x));
  const inStmt = (s: Stmt): Stmt => mapStmtExpr(s, operand, inStmt);
  return { ...m, funcs: m.funcs.map((f) => ({ ...f, body: f.body.map(inStmt) })) };
};

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];
const POINTS: readonly (readonly [number, number])[] = [
  [0.25, 0.5],
  [0.75, 0.5],
  [0.5, -2],
  [0.75, -2],
];

function valueInTypeScript(body: string, extra: string, uv: readonly number[]): unknown {
  const { outputText } = withSharedApi((api) =>
    api.transpileModule(`${extra}function fs(v: VsOut): vec4 {\n${body}\n}`, {
      compilerOptions: { target: ScriptTarget.ES2022, verbatimModuleSyntax: true },
    }),
  );
  const fs = new Function(
    'vec4',
    'dpdx',
    'i32',
    `${outputText.replace('export {};', '')}\nreturn fs;`,
  )(
    (...c: number[]) => (c.length === 1 ? [c[0], c[0], c[0], c[0]] : c),
    (x: number) => x,
    Math.trunc,
  ) as (v: unknown) => unknown;
  return fs({ uv: { x: uv[0], y: uv[1] } });
}

const RETURNS = 'if (v.uv.x > 0.6) { return vec4(k); }\n';

const PROGRAMS: readonly (readonly [string, string, string])[] = [
  [
    'a variable declared before the return and assigned in a branch',
    `let k = 1.;
${RETURNS}if (v.uv.y > 0.2) { k = 4.; const b = v.uv.y * k; return vec4(dpdx(b), b, k, 1.); }
return vec4(k);`,
    '',
  ],
  [
    'a variable declared after the return',
    `if (v.uv.x > 0.6) { return vec4(0.); }
let k = 1.;
if (v.uv.y > 0.2) { k = 4.; const b = v.uv.y * k; return vec4(dpdx(b), b, k, 1.); }
return vec4(k);`,
    '',
  ],
  [
    'an assignment on each side of a branch',
    `let k = 1.;
${RETURNS}if (v.uv.y > 0.2) { k = 4.; } else { k = 0.5; }
return vec4(dpdx(k * v.uv.x), k, v.uv.y, 1.);`,
    '',
  ],
  [
    'an assignment on one side of a branch, so the first value is read',
    `let k = 2.;
${RETURNS}if (v.uv.y > 0.2) { k = 4.; }
return vec4(dpdx(k * v.uv.x), k, v.uv.y, 1.);`,
    '',
  ],
  [
    'an assignment in each trip of a loop',
    `let k = 1.;
${RETURNS}let sum = 0.;
for (let i = 0; i < 3; i++) { k = v.uv.y * 2.; sum += k; }
return vec4(dpdx(sum), sum, k, 1.);`,
    '',
  ],
  [
    'two variables, one assigned from the other',
    `let k = 1.;
let j = 3.;
${RETURNS}j = v.uv.y;
k = j * 2.;
return vec4(dpdx(k), k, j, 1.);`,
    '',
  ],
  [
    'a switch whose cases end in a break',
    `let k = 1.;
${RETURNS}switch (i32(v.uv.y)) { case 0: { k = 2.; k = k * 3.; break; } default: { k = 5.; } }
return vec4(dpdx(k * v.uv.y), k, v.uv.x, 1.);`,
    '',
  ],
  [
    'a switch that an if leaves where no later statement writes the operand',
    `let k = 1.;
let j = 0.;
${RETURNS}switch (i32(v.uv.y)) {
  case 0: { k = k + 5.; if (v.uv.x > 0.3) { k = k * 2.; break; } j = 1.; break; }
  default: { if (v.uv.x > 0.3) { break; } j = 2.; }
}
return vec4(dpdx(k * v.uv.y), k, j, 1.);`,
    '',
  ],
  [
    'a variable of a helper',
    `const k = 1.;
${RETURNS}return vec4(slope(v.uv.y), v.uv.x, k, 1.);`,
    'function slope(y: f32): f32 { let k = 1.; k = y * 3.; const d = dpdx(k); k = 7.; return d + k; }\n',
  ],
];

describe('the replay of a statement writes no variable of the author (issue 2569)', () => {
  it.each(PROGRAMS)('%s: the value of TypeScript at O0, O1 and O2', (_label, body, extra) => {
    const m = operandForDerivative(bothTake(program(body, extra)).result.module);
    for (const uv of POINTS)
      for (const level of LEVELS) {
        const cpu = compileModule(optimizeAt(m, level), { precision: 'f32' });
        const value: unknown = cpu.fns['fs']!({ pos: [0, 0, 0, 1], uv: [...uv] });
        expect(value).toEqual(valueInTypeScript(body, extra, uv));
      }
  });

  it.each(PROGRAMS)('%s: the WGSL declares each name before its first use', (_l, body, extra) => {
    const wgsl = bothTake(program(body, extra)).result.wgsl!;
    const entry = wgsl.slice(wgsl.indexOf('fn fs('));
    for (const [, name] of entry.matchAll(/(?:var|let) (\w+)/g)) {
      const first = entry.search(new RegExp(`\\b${name!}\\b`));
      expect(entry.slice(0, first)).toMatch(/(?:var|let) $/);
    }
  });
});

describe('an operand that the place of the derivative changes is refused (issue 2569)', () => {
  const refusals = (body: string, extra: string): string[] => {
    const { compiler, editor } = bothHalves(program(body, extra));
    const said = compiler.filter((d) => d.startsWith('typeshade TS8052'));
    expect(editor.filter((d) => d.startsWith('typeshade TS8052'))).toEqual(said);
    return said;
  };
  const ACC = 'declare const acc: texture_storage_2d<"r32float", "read_write">;\n';
  const STORE = `if (v.uv.x > 0.6) { return vec4(0.); }
textureStore(acc, vec2i(0, 0), vec4(v.uv.y, 0., 0., 1.));
`;

  it.each([
    ['in the entry', 'const c = textureLoad(acc, vec2i(0, 0)).x;', ''],
    [
      'in a helper',
      'const c = get();',
      'function get(): f32 { return textureLoad(acc, vec2i(0, 0)).x; }\n',
    ],
    [
      'behind the derivative of a helper',
      'const c = slope(acc);',
      `function slope(q: texture_storage_2d<"r32float", "read_write">): f32 { const x = textureLoad(q, vec2i(0, 0)).x; return dpdx(x) + x; }\n`,
    ],
    [
      'in a helper that takes the texture from another helper',
      'const c = get();',
      `function load(q: texture_storage_2d<"r32float", "read_write">): f32 { return textureLoad(q, vec2i(0, 0)).x; }
function get(): f32 { return load(acc); }
`,
    ],
  ])('a load %s of a storage texture that the module writes', (_label, line, extra) => {
    const said = refusals(`${STORE}${line}\nreturn vec4(dpdx(c), c, 0., 1.);`, `${ACC}${extra}`);
    expect(said.length).toBeGreaterThan(0);
    for (const d of said) expect(d).toContain('its operand reads "acc", which the branch writes.');
  });

  it('takes the size of a storage texture that the module writes', () => {
    const extra = `${ACC}function size(): f32 { return f32(textureDimensions(acc).x); }\n`;
    expect(
      refusals(`${STORE}const c = size() * v.uv.x;\nreturn vec4(dpdx(c), c, 0., 1.);`, extra),
    ).toEqual([]);
    expect(
      refusals(
        `${STORE}const c = f32(textureDimensions(acc).x) * v.uv.x;\nreturn vec4(dpdx(c), c, 0., 1.);`,
        ACC,
      ),
    ).toEqual([]);
  });

  it('takes the size of a 3D storage texture that the module writes (change 0226)', () => {
    const volume = 'declare const vol: texture_storage_3d<"r32float", "read_write">;\n';
    const written = `if (v.uv.x > 0.6) { return vec4(0.); }
textureStore(vol, vec3i(0), vec4(v.uv.y, 0., 0., 1.));
`;
    expect(
      refusals(
        `${written}const c = f32(textureDimensions(vol).z) * v.uv.x;\nreturn vec4(dpdx(c), c, 0., 1.);`,
        volume,
      ),
    ).toEqual([]);
  });

  it('a load behind the only derivative, which a helper takes', () => {
    const slope =
      'function slope(q: texture_storage_2d<"r32float", "read_write">, x: f32): f32 { return dpdx(textureLoad(q, vec2i(0, 0)).x * x); }\n';
    const said = refusals(`${STORE}return vec4(slope(acc, v.uv.x));`, `${ACC}${slope}`);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('its operand reads "acc", which the branch writes.');
  });

  it('takes the layer count of a written storage array', () => {
    const layers = 'declare const pile: texture_storage_2d_array<"r32float", "read_write">;\n';
    expect(
      refusals(
        `if (v.uv.x > 0.6) { return vec4(0.); }
textureStore(pile, vec2i(0, 0), 0, vec4(1.));
const c = f32(textureNumLayers(pile)) * v.uv.x;
return vec4(dpdx(c), c, 0., 1.);`,
        layers,
      ),
    ).toEqual([]);
  });

  const SIZES: readonly (readonly [string, string])[] = [
    ['a helper that takes the texture', 'const c = size(acc) * v.uv.x;'],
    ['two helpers', 'const c = sizeOfAcc() * v.uv.x;'],
    ['a helper that takes the derivative', 'const c = slope(acc, v.uv.x);'],
  ];

  it.each(SIZES)('takes the size of a written storage texture through %s', (_label, line) => {
    const helpers = `function size(q: texture_storage_2d<"r32float", "read_write">): f32 { return f32(textureDimensions(q).x); }
function sizeOfAcc(): f32 { return size(acc); }
function slope(q: texture_storage_2d<"r32float", "read_write">, y: f32): f32 { const s = f32(textureDimensions(q).x) * y; return dpdx(s) + s; }
`;
    const source = program(`${STORE}${line}\nreturn vec4(dpdx(c), c, 0., 1.);`, `${ACC}${helpers}`);
    const { result } = bothTake(source, { allowedWarnings: ['Backend emit failed: '] });
    const entry = result.wgsl!.slice(result.wgsl!.indexOf('fn fs('));
    expect(entry).not.toMatch(/textureDimensions\(q\)/);
  });

  const LOOK = `class Look {
  height: f32 = 0.;
  up(): f32 { this.height += 1.; return this.height; }
}
`;
  const MADE = `const p = new Look(); p.height = v.uv.x;
if (v.uv.x > 0.6) { return vec4(0.); }
`;

  it.each([
    ['a declaration', 'const r = p.up(); return vec4(dpdx(p.height * 2.), r, 0., 1.);'],
    ['an assignment', 'let r = 0.; r = p.up(); return vec4(dpdx(p.height * 2.), r, 0., 1.);'],
    [
      'a condition',
      'let r = 0.; if (p.up() > 1.3) { r = 1.; } return vec4(dpdx(p.height * 2.), r, 0., 1.);',
    ],
    [
      'the condition of the branch that holds the derivative',
      'if (p.up() > 1.3) { const b = p.height * 2.; return vec4(dpdx(b), b, 0., 1.); } return vec4(0.);',
    ],
    ['the statement of the derivative', 'return vec4(p.up(), dpdx(p.height * 2.), 0., 1.);'],
  ])('a call in %s that writes the object of the operand', (_label, body) => {
    const said = refusals(`${MADE}${body}`, LOOK);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain(
      'its operand depends on a value the compiler cannot recompute there.',
    );
  });

  it.each([
    ['in the case', 'k = 2.; if (v.uv.x > 0.3) { break; } k = 3.; break;'],
    [
      'inside another if',
      'k = 2.; if (v.uv.x > 0.1) { if (v.uv.x > 0.3) { break; } k = 3.; } break;',
    ],
  ])('a switch that an if leaves before a later assignment %s', (_label, clause) => {
    const said = refusals(
      `let k = 1.;
if (v.uv.x > 0.6) { return vec4(0.); }
switch (i32(v.uv.y)) { case 0: { ${clause} } default: { k = 5.; } }
return vec4(dpdx(k * v.uv.y), k, 0., 1.);`,
      '',
    );
    expect(said).toHaveLength(1);
  });

  it('a subgroup operation, with a sentence of its own', () => {
    const said = refusals(
      `if (v.uv.x > 0.6) { return vec4(0.); }
const c = subgroupAdd(v.uv.x);
return vec4(dpdx(c), c, 1., 1.);`,
      '',
    );
    expect(said).toHaveLength(2);
    expect(said.find((d) => d.includes('dpdx() is reached'))).toContain(
      'its operand depends on a subgroup operation, whose value depends on which invocations run it.',
    );
  });
});
