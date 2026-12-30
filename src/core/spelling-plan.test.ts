// The spelling plan of Proposal 0070 (C1): which names each target cannot spell, the fresh
// spelling of each, the collision and determinism rules, and the host-owned names.

import { describe, expect, it } from 'bun:test';
import type { ConstDecl, FuncDecl, ModuleDecl, StructDecl } from './ir/index.js';
import { f32T } from './ir/index.js';
import { fromPortable, toPortable } from './ir/portable.js';
import { freshSpelling } from './passes/variable-names.js';
import { bothTake } from '../testing/both-halves.js';
import { UnsupportedFeatureError } from './backend.js';
import {
  assertHostOwnedSpellable,
  emittedName,
  inheritSpellings,
  planSpellings,
  spellingsOf,
  spellsNothing,
  unspellable,
  type SpellingPlan,
  type TargetSpellings,
} from './spelling-plan.js';
import {
  GLSL_ES300_RESERVED,
  GLSL_WRITER_RESERVED,
  WGSL_PREDECLARED,
  WGSL_RESERVED,
} from './reserved-words.js';

/** A module with the given parts and nothing else. IR literals only: any string is a valid name. */
function moduleOf(parts: Partial<ModuleDecl>): ModuleDecl {
  return { consts: [], structs: [], bindings: [], funcs: [], ...parts };
}

const constOf = (name: string): ConstDecl => ({ name, type: f32T, wgslValue: 0, cpuValue: 0 });

const helper = (name: string, params: string[] = [], body: FuncDecl['body'] = []): FuncDecl => ({
  name,
  params: params.map((p) => ({ name: p, type: f32T })),
  ret: { kind: 'void' },
  body,
});

const planAll = (name: string, kind: 'const' | 'helper'): SpellingPlan => {
  const m =
    kind === 'const' ? moduleOf({ consts: [constOf(name)] }) : moduleOf({ funcs: [helper(name)] });
  return planSpellings(m);
};

const valuesOf = (t: TargetSpellings): string[] =>
  [t.funcs, t.entries, t.consts, t.vars, t.bindings, t.overrides, t.structs, t.members].flatMap(
    (map) => [...map.values()],
  );

describe('unspellable: the names each target cannot spell as an identifier', () => {
  it('refuses every WGSL reserved word on WGSL and every GLSL ES 3.00 word on GLSL', () => {
    for (const word of WGSL_RESERVED) expect(unspellable('wgsl', word), word).toBe(true);
    for (const word of GLSL_ES300_RESERVED) expect(unspellable('glsl', word), word).toBe(true);
  });

  it('refuses the six GLSL writer words on GLSL and spells them on WGSL unless WGSL reserves them', () => {
    for (const word of GLSL_WRITER_RESERVED) expect(unspellable('glsl', word), word).toBe(true);
    expect(unspellable('wgsl', 'buffer')).toBe(false);
    expect(unspellable('wgsl', 'texture')).toBe(false);
    expect(unspellable('wgsl', 'main')).toBe(false);
  });

  it('refuses the shapes each target cannot spell', () => {
    for (const name of ['$a', 'a$', '_', '__a']) expect(unspellable('wgsl', name), name).toBe(true);
    for (const name of ['$a', 'a$', 'gl_a', 'a__b', 'café', 'class'])
      expect(unspellable('glsl', name), name).toBe(true);
  });

  it('spells the controls: a word only one target reserves, and the predeclared names', () => {
    expect(unspellable('wgsl', 'half')).toBe(false);
    expect(unspellable('glsl', 'half')).toBe(true);
    expect(unspellable('glsl', '_')).toBe(false);
    expect(unspellable('wgsl', 'fract')).toBe(false);
    expect(unspellable('wgsl', 'vec3f')).toBe(false);
    for (const name of WGSL_PREDECLARED) expect(unspellable('wgsl', name), name).toBe(false);
  });
});

describe('freshSpelling: the sequence of the writers', () => {
  it('keeps the spellings that the variable pass gave before the extraction', () => {
    const none = () => false;
    const pins: [string, string][] = [
      ['class', 'class_'],
      ['$x', '_x_'],
      ['_', 'value_'],
      ['gl_x', 'ts_gl_x_'],
      ['café', 'cafue9_'],
      ['a__b', 'a_b_'],
    ];
    for (const [name, spelled] of pins) expect(freshSpelling(name, none, none), name).toBe(spelled);
  });

  it('numbers the candidates past every taken name and every bad one', () => {
    const taken = new Set(['shared_', 'shared_1']);
    expect(
      freshSpelling(
        'shared',
        (c) => taken.has(c),
        () => false,
      ),
    ).toBe('shared_2');
    expect(
      freshSpelling(
        'shared',
        () => false,
        (c) => c === 'shared_',
      ),
    ).toBe('shared_1');
  });
});

describe('planSpellings: a clean module and the literal pins', () => {
  it('renames nothing in a module whose names every target spells', () => {
    const m = moduleOf({ consts: [constOf('x')], funcs: [helper('f', ['a'])] });
    const plan = planSpellings(m);
    expect(spellsNothing(plan.wgsl)).toBe(true);
    expect(spellsNothing(plan.glsl)).toBe(true);
    expect(spellingsOf(m)).toBe(spellingsOf(m));
  });

  it('spells each literal of the pins from the code that the writers use today', () => {
    expect(planAll('class', 'const').wgsl.consts.get('class')).toBe('class_');
    expect(planAll('$x', 'const').wgsl.consts.get('$x')).toBe('_x_');
    expect(planAll('_', 'const').wgsl.consts.get('_')).toBe('value_');
    expect(planAll('gl_x', 'const').glsl.consts.get('gl_x')).toBe('ts_gl_x_');
    expect(planAll('café', 'const').glsl.consts.get('café')).toBe('cafue9_');
    expect(planAll('a__b', 'const').glsl.consts.get('a__b')).toBe('a_b_');
    // A helper named like a WGSL builtin renames (Rule 9.5). A constant named like one renames
    // too: Tint refuses `const max` as a call target (Proposal 0070, Q1b, measured in C10).
    expect(planAll('fract', 'helper').wgsl.funcs.get('fract')).toBe('fract_');
    expect(planAll('fract', 'const').wgsl.consts.get('fract')).toBe('fract_');
    expect(planAll('fract', 'const').glsl.consts.get('fract')).toBe('fract_');
    expect(planAll('notABuiltin', 'const').glsl.consts.size).toBe(0);
  });
});

describe('planSpellings: collisions, one spelling per target, and determinism', () => {
  // Authored names: consts `shared_` and `shared_1`, a local `shared_2`, a parameter `shared_3`,
  // and struct fields `half_` and `half`. The binding `shared` and the field `half` must avoid
  // all of them.
  const collisionModule = (extra: Partial<ModuleDecl> = {}): ModuleDecl =>
    moduleOf({
      consts: [constOf('shared_'), constOf('shared_1')],
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'shared',
          space: 'storage',
          access: 'read',
          type: { kind: 'array', elem: f32T },
        },
      ],
      structs: [
        {
          name: 'Pack',
          fields: [
            { name: 'half_', type: f32T },
            { name: 'half', type: f32T },
          ],
        } satisfies StructDecl,
      ],
      funcs: [
        helper(
          'use',
          ['shared_3'],
          [{ s: 'let', name: 'shared_2', expr: { op: 'param', type: f32T, name: 'shared_3' } }],
        ),
      ],
      ...extra,
    });

  it('spells a binding and a field past every authored name of the module', () => {
    const plan = planSpellings(collisionModule());
    expect(plan.glsl.bindings.get('shared')).toBe('shared_4');
    expect(plan.glsl.members.get('half')).toBe('half_1');
    expect(plan.wgsl.bindings.get('shared')).toBe('shared_4');
    expect(plan.wgsl.consts.size).toBe(0);
  });

  it('gives each emitted name one spelling, distinct from every other name and every authored name', () => {
    const plan = planSpellings(collisionModule());
    for (const t of [plan.wgsl, plan.glsl]) {
      const values = valuesOf(t);
      expect(new Set(values).size).toBe(values.length);
      for (const value of values)
        expect(['shared_', 'shared_1', 'shared_2', 'shared_3', 'half_']).not.toContain(value);
    }
  });

  it('avoids the spelling an extern takes on the target', () => {
    const plan = planSpellings(
      collisionModule({
        externs: [{ name: 'host', type: f32T, spelling: { wgsl: 'shared_4', glsl: 'shared_4' } }],
      }),
    );
    expect(plan.glsl.bindings.get('shared')).toBe('shared_5');
  });

  it('is the same for a module after a portable round trip', () => {
    const m = collisionModule();
    const again = fromPortable(toPortable(m, 'test'));
    expect(planSpellings(again)).toEqual(planSpellings(m));
  });
});

describe('planSpellings: a constant an entry reads under the name of one of its parameters (#1009)', () => {
  // The source reads such a constant as `Voice.OFFSET`, and the module emits it as `Voice_OFFSET`
  // (Rule 3.2). An entry's parameters are the plan's and the host's, so the constant is respelled.
  const read = (name: string): FuncDecl['body'] => [
    { s: 'return', expr: { op: 'constref', type: f32T, name } },
  ];
  const entry = (name: string, params: string[], body: FuncDecl['body'], stage = 'fragment') =>
    ({
      ...helper(name, params, body),
      stage,
      attrs: [`@${stage}`],
    }) as FuncDecl;

  it('gives the constant a fresh spelling on both targets, and the parameter keeps its name', () => {
    const m = moduleOf({
      consts: [constOf('K')],
      funcs: [entry('fs', ['K'], read('K'))],
    });
    const plan = planSpellings(m);
    for (const t of [plan.wgsl, plan.glsl]) {
      expect(t.consts.get('K')).toBe('K_');
      expect(t.members.size).toBe(0);
    }
  });

  it('leaves the constant alone when the entry does not read it, and when a helper has the parameter', () => {
    const idle = moduleOf({ consts: [constOf('K')], funcs: [entry('fs', ['K'], [])] });
    expect(spellsNothing(planSpellings(idle).wgsl)).toBe(true);
    // A helper's parameter is the late pass's (`sanitizeVariableNames`), not the plan's.
    const helped = moduleOf({
      consts: [constOf('K')],
      funcs: [helper('g', ['K'], read('K'))],
    });
    expect(spellsNothing(planSpellings(helped).wgsl)).toBe(true);
    // Another name: the parameter hides nothing the entry reads.
    const other = moduleOf({
      consts: [constOf('K'), constOf('L')],
      funcs: [entry('fs', ['K'], read('L'))],
    });
    expect(spellsNothing(planSpellings(other).wgsl)).toBe(true);
  });

  it('respells the constant once for any number of entries, past every authored name', () => {
    const m = moduleOf({
      consts: [constOf('K'), constOf('K_')],
      funcs: [
        entry('vs', ['K'], read('K'), 'vertex'),
        entry('fs', ['K'], read('K')),
        entry('cs', ['K', 'K_1'], read('K'), 'compute'),
      ],
    });
    const plan = planSpellings(m);
    expect(plan.wgsl.consts.get('K')).toBe('K_2');
    expect([...plan.wgsl.consts.keys()]).toEqual(['K']);
    for (const t of [plan.wgsl, plan.glsl]) {
      const values = valuesOf(t);
      expect(new Set(values).size).toBe(values.length);
      for (const value of values) expect(['K', 'K_', 'K_1']).not.toContain(value);
    }
  });

  it('reads the constant wherever the entry body holds it, and no other entry is affected', () => {
    const m = moduleOf({
      consts: [constOf('K'), constOf('L')],
      funcs: [
        entry(
          'fs',
          ['K', 'L'],
          [
            {
              s: 'if',
              arms: [
                {
                  cond: { op: 'lit', type: { kind: 'scalar', scalar: 'bool' }, value: true },
                  body: [
                    {
                      s: 'let',
                      name: 'v',
                      expr: {
                        op: 'binop',
                        type: f32T,
                        bop: '+',
                        a: { op: 'param', type: f32T, name: 'L' },
                        b: { op: 'constref', type: f32T, name: 'K' },
                      },
                    },
                  ],
                },
              ],
            },
          ],
        ),
        entry('other', ['K'], [], 'compute'),
      ],
    });
    const plan = planSpellings(m);
    expect([...plan.wgsl.consts]).toEqual([['K', 'K_']]);
    expect(planSpellings(fromPortable(toPortable(m, 'test')))).toEqual(plan);
  });

  it('respells a constant that a target already renames only once, and not for the parameter', () => {
    // `class` is a reserved word on both targets, so its constant is respelled for its own sake
    // and the fresh spelling collides with no parameter.
    const m = moduleOf({
      consts: [constOf('class')],
      funcs: [entry('fs', ['class'], read('class'))],
    });
    const plan = planSpellings(m);
    expect(plan.wgsl.consts.get('class')).toBe('class_');
    expect(plan.wgsl.members.get('class')).toBe('class_1');
  });
});

describe('planSpellings: host-owned names and their structs', () => {
  const hostModule = (): ModuleDecl =>
    moduleOf({
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'buffer',
          space: 'uniform',
          type: { kind: 'struct', name: 'Host' },
          owner: 'host',
        },
        {
          group: 0,
          binding: 1,
          name: 'scale',
          space: 'uniform',
          type: { kind: 'struct', name: 'Settings' },
        },
      ],
      structs: [
        { name: 'Host', fields: [{ name: 'half', type: f32T }] },
        { name: 'Settings', fields: [{ name: 'half', type: f32T }] },
      ],
    });

  it('keeps a host-owned binding and its struct out of the maps', () => {
    const plan = planSpellings(hostModule());
    expect(plan.glsl.bindings.has('buffer')).toBe(false);
    expect(plan.glsl.structs.has('Host')).toBe(false);
    expect(plan.glsl.hostStructs.has('Host')).toBe(true);
    expect(plan.glsl.hostStructs.has('Settings')).toBe(false);
  });

  it('keeps the host struct fields out of the members, while a module struct field still follows the plan', () => {
    const plan = planSpellings(hostModule());
    expect(plan.glsl.members.get('half')).toBe('half_');
    expect(emittedName(plan.glsl.members, 'half')).toBe('half_');
  });

  it('refuses a host-owned name the target cannot spell, and only on that target', () => {
    expect(() => assertHostOwnedSpellable(hostModule(), 'glsl')).toThrow(UnsupportedFeatureError);
    expect(() => assertHostOwnedSpellable(hostModule(), 'wgsl')).not.toThrow();
  });

  it('reaches the structs of a host struct through its fields', () => {
    const m = moduleOf({
      bindings: [
        {
          group: 0,
          binding: 0,
          name: 'u',
          space: 'uniform',
          type: { kind: 'struct', name: 'Outer' },
          owner: 'host',
        },
      ],
      structs: [
        { name: 'Outer', fields: [{ name: 'inner', type: { kind: 'struct', name: 'Inner' } }] },
        { name: 'Inner', fields: [{ name: 'half', type: f32T }] },
      ],
    });
    const plan = planSpellings(m);
    expect([...plan.glsl.hostStructs].sort()).toEqual(['Inner', 'Outer']);
    expect(plan.glsl.members.size).toBe(0);
  });
});

describe('inheritSpellings: a derived module takes the parent plan', () => {
  it('gives the child the parent plan, and returns the child', () => {
    const parent = moduleOf({
      bindings: [{ group: 0, binding: 0, name: 'shared', space: 'uniform', type: f32T }],
    });
    const child = moduleOf({ consts: [constOf('shared_')] });
    expect(inheritSpellings(child, parent)).toBe(child);
    expect(spellingsOf(child)).toBe(spellingsOf(parent));
    expect(spellingsOf(child).glsl.bindings.get('shared')).toBe('shared_');
  });
});

describe('an entry parameter named like a helper function (#1010)', () => {
  // The parameter of an entry is a member of the plan. In WGSL it hides a function of its name in
  // the entry, and in GLSL it is a global `in`, which a function of its name defines a second time.
  // The varying a vertex entry returns under that name is spelled the same (one table, Q3).
  const entry = (name: string, params: string[]): FuncDecl => ({
    ...helper(name, params),
    attrs: ['@fragment'],
    stage: 'fragment',
  });

  it('gives the parameter a fresh spelling on both targets', () => {
    const plan = planSpellings(
      moduleOf({ funcs: [helper('shift'), entry('fs', ['shift', 'uv'])] }),
    );
    for (const t of [plan.wgsl, plan.glsl]) {
      expect(t.members.get('shift')).toBe('shift_');
      expect(t.members.has('uv')).toBe(false);
      expect(t.funcs.has('shift')).toBe(false);
    }
  });

  it('keeps the name when no helper function has it', () => {
    const plan = planSpellings(moduleOf({ funcs: [helper('other'), entry('fs', ['shift'])] }));
    expect(plan.wgsl.members.size).toBe(0);
    expect(plan.glsl.members.size).toBe(0);
  });

  it('keeps the name of a helper parameter, which the pass of the locals spells', () => {
    const plan = planSpellings(moduleOf({ funcs: [helper('shift'), helper('g', ['shift'])] }));
    expect(plan.wgsl.members.size).toBe(0);
    expect(plan.glsl.members.size).toBe(0);
  });

  it('spells the parameter past the names of the module', () => {
    const plan = planSpellings(
      moduleOf({ funcs: [helper('shift'), helper('shift_'), entry('fs', ['shift'])] }),
    );
    expect(plan.wgsl.members.get('shift')).toBe('shift_1');
  });
});

describe('a name that two kinds of declaration share (issue #2577)', () => {
  const struct: StructDecl = { name: 'A_K', fields: [{ name: 'a', type: f32T }] };

  it('respells the constant and the function beside a struct that the host names', () => {
    const plan = planSpellings(
      moduleOf({
        structs: [struct],
        consts: [constOf('A_K')],
        funcs: [helper('A_K')],
        bindings: [
          {
            name: 'u',
            group: 0,
            binding: 0,
            space: 'uniform',
            owner: 'host',
            type: { kind: 'struct', name: 'A_K' },
          },
        ],
      }),
    );
    for (const target of [plan.wgsl, plan.glsl]) {
      expect(target.structs.size).toBe(0);
      const names = ['A_K', target.consts.get('A_K'), target.funcs.get('A_K')];
      expect(new Set(names).size).toBe(3);
      expect(names).not.toContain(undefined);
    }
  });

  it('respells the constant beside a binding that the host names', () => {
    const plan = planSpellings(
      moduleOf({
        consts: [constOf('A_K')],
        bindings: [
          { name: 'A_K', group: 0, binding: 0, space: 'uniform', owner: 'host', type: f32T },
        ],
      }),
    );
    for (const target of [plan.wgsl, plan.glsl]) {
      expect([...target.consts]).toEqual([['A_K', 'A_K_']]);
      expect(valuesOf(target)).toEqual(['A_K_']);
    }
  });

  it('respells the function and the struct beside a binding that the host names', () => {
    const plan = planSpellings(
      moduleOf({
        structs: [struct],
        funcs: [helper('A_K')],
        bindings: [
          { name: 'A_K', group: 0, binding: 0, space: 'uniform', owner: 'host', type: f32T },
        ],
      }),
    );
    for (const target of [plan.wgsl, plan.glsl]) {
      const names = ['A_K', target.structs.get('A_K'), target.funcs.get('A_K')];
      expect(new Set(names).size).toBe(3);
      expect(names).not.toContain(undefined);
    }
  });

  it('respells the constant beside an entry point on WGSL, and not on GLSL', () => {
    const plan = planSpellings(
      moduleOf({
        consts: [constOf('A_K')],
        funcs: [{ ...helper('A_K'), attrs: ['@fragment'], stage: 'fragment' }],
      }),
    );
    expect([...plan.wgsl.consts]).toEqual([['A_K', 'A_K_']]);
    expect(plan.glsl.consts.size).toBe(0);
  });

  it('respells the function alone beside a constant', () => {
    const plan = planSpellings(moduleOf({ consts: [constOf('A_K')], funcs: [helper('A_K')] }));
    for (const target of [plan.wgsl, plan.glsl]) {
      expect([...target.funcs]).toEqual([['A_K', 'A_K_']]);
      expect(valuesOf(target)).toEqual(['A_K_']);
    }
  });
});

describe('a pass after the plan takes no name that the plan emits (#3108)', () => {
  it('unrolls a loop beside a function and a parameter that are both named a_', () => {
    const { result } = bothTake(`"use typeshade";
function a_(x: f32): f32 { return x * 2.; }
@fragment export function fs(a_: location<0, f32>): vec4 {
  let a = a_;
  for (let i = 0; i < 3; i++) { a += sin(a); }
  return vec4(a + a_);
}
`);
    expect(result.wgsl).toContain('a_1');
    expect(result.glsl!.fragment).toContain('a_1');
  });
});

describe('the match lowering takes no name that the plan emits (#3108)', () => {
  it('lowers a match beside a function and an entry parameter that are both named _mr_', () => {
    const { result } = bothTake(`"use typeshade";
class U { k: f32; }
declare const u: uniform<U>;
function A(x: f32): f32 { return x * 2.; }
function C(x: f32): f32 { return x + 3.; }
function E(x: f32): f32 { return dpdx(x); }
function G(x: f32): f32 { return x; }
@fragment export function fs(_mr_: location<0, vec2>): location<0, vec4> {
  const h = _mr_.x > 0.5 ? A : C;
  const d = u.k > 0.5 ? E : G;
  let n = _mr_.x; if (u.k > 3.) { n = 2.; }
  n = h(d(n));
  return vec4(n);
}
function _mr_(zq: f32): f32 { return zq; }
`);
    expect(result.wgsl).toContain('_mr_1');
  });
});
