import { describe, expect, it } from 'bun:test';
import { shadeExamples } from '../../../examples/_shade.js';
import { examples } from '../../../examples/index.js';
import { bothTake } from '../../testing/both-halves.js';
import { emitGlslModule } from '../backends/glsl.js';
import { emitModule } from '../backends/wgsl.js';
import { BARRIER_INTRINSICS, DERIVATIVE_INTRINSICS, SUBGROUP_INTRINSICS } from '../intrinsics.js';
import type { Expr, FuncDecl, ModuleDecl } from '../ir/index.js';
import {
  bodyHasEffectfulCall,
  changesSomething,
  fnWrites,
  writeFacts,
  type FnWrites,
} from './effects.js';
import { familyIndices, type IndexCounter } from './fresh-names.js';
import { bodyCost, settledFn, whatSettlingSees } from './inline-small-cost.js';
import { inlineFacts } from './inline-small-facts.js';
import {
  SMALL_BODY_COST,
  isEntry,
  isStraightLine,
  shadows,
  shapeOf,
  type Plan,
} from './inline-small-plan.js';
import { INLINE_NAME } from './inline-small-rename.js';
import { inlineSmall, rewriteBlock } from './inline-small.js';
import { declaredNames } from './kernel-lower-ir/names.js';
import { lowerModule } from './match-lower.js';
import { autoVars } from './opt/index.js';
import { bodyHasRaw } from './opt/expr-utils.js';
import { eachBlockStmt, eachBodyExpr } from './opt/sroa/blocks.js';
import { specializeCalls } from './specialize-calls.js';

const SENSITIVE = new Set([
  ...DERIVATIVE_INTRINSICS,
  ...BARRIER_INTRINSICS,
  ...SUBGROUP_INTRINSICS,
]);

function sensitiveOf(m: ModuleDecl): ReadonlySet<string> {
  const declared = new Set(m.funcs.map((f) => f.name));
  const direct = new Set<string>();
  const callees = new Map<string, Set<string>>();
  for (const f of m.funcs) {
    const out = new Set<string>();
    eachBodyExpr(f.body, (e) => {
      if (e.op !== 'call') return;
      if (declared.has(e.fn)) out.add(e.fn);
      else if (SENSITIVE.has(e.fn)) direct.add(f.name);
    });
    callees.set(f.name, out);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of m.funcs)
      if (!direct.has(f.name) && [...callees.get(f.name)!].some((c) => direct.has(c))) {
        direct.add(f.name);
        changed = true;
      }
  }
  return direct;
}

function sitesOf(funcs: readonly FuncDecl[], name: string): number {
  let n = 0;
  for (const f of funcs)
    eachBodyExpr(f.body, (e) => {
      if (e.op === 'call' && e.fn === name) n++;
    });
  return n;
}

function planFrom(
  f: FuncDecl,
  funcs: readonly FuncDecl[],
  writes: FnWrites,
  sensitive: ReadonlySet<string>,
): Plan | undefined {
  if (isEntry(f) || f.opaque === true || f.kernel === true || f.ret.kind === 'void')
    return undefined;
  if (f.params.some((p) => p.mode === 'inout')) return undefined;
  if (changesSomething(f.name, writes) || sensitive.has(f.name)) return undefined;
  if (bodyHasEffectfulCall(f.body, writes) || bodyHasRaw(f.body)) return undefined;
  if (!isStraightLine(f) || sitesOf(funcs, f.name) === 0 || sitesOf([f], f.name) > 0)
    return undefined;
  return shapeOf(f);
}

function referenceInlineSmall(m: ModuleDecl): ModuleDecl {
  if (!m.funcs.some(isEntry) || m.funcs.some((f) => bodyHasRaw(f.body))) return m;
  let next = 0;
  for (const f of m.funcs)
    eachBlockStmt(f.body, (s) => {
      if (s.s !== 'let' && s.s !== 'var') return;
      if (INLINE_NAME.test(s.name)) next = Math.max(next, Number(/\d+/.exec(s.name)![0]) + 1);
    });
  const counter: IndexCounter = {
    n: next,
    used: familyIndices(/^_i(\d+)(?:_|[adr])/, declaredNames(m)),
  };
  let cur = m;
  const tried = new Set<string>();
  for (let i = 0; i < m.funcs.length; i++) {
    const writes = fnWrites(cur);
    const sensitive = sensitiveOf(cur);
    let plan: Plan | undefined;
    for (const f of cur.funcs) {
      if (tried.has(f.name)) continue;
      let p = planFrom(f, cur.funcs, writes, sensitive);
      if (
        p !== undefined &&
        sitesOf(cur.funcs, p.fn.name) !== 1 &&
        bodyCost(p.fn.body) > SMALL_BODY_COST
      ) {
        const fn = settledFn(p.fn, cur);
        p =
          bodyCost(fn.body) <= SMALL_BODY_COST
            ? planFrom(fn, cur.funcs, writes, sensitive)
            : undefined;
      }
      if (p !== undefined) {
        plan = p;
        break;
      }
    }
    if (plan === undefined) break;
    tried.add(plan.fn.name);
    const chosen = plan;
    const r = { plan: chosen, writes, counter, changed: false };
    const funcs = cur.funcs.map((f) =>
      f === chosen.fn || shadows(chosen, f) ? f : { ...f, body: rewriteBlock(r, f.body) },
    );
    if (!r.changed) continue;
    const others = funcs.filter((f) => f.name !== chosen.fn.name);
    cur = { ...cur, funcs: sitesOf(others, chosen.fn.name) > 0 ? funcs : others };
  }
  return cur;
}

const PRELUDE = `"use typeshade";
const gain: f32 = 3;
interface Color { color: vec4; }`;

function moduleOf(source: string): ModuleDecl {
  return bothTake(`${PRELUDE}\n${source}`).result.module;
}

const entry = (body: string): string => `
@fragment
export function fs(uv: location<0, vec2>): Color { ${body} }`;

function helper(i: number, seed: number): string {
  const callee = (k: number): string => (i === 0 ? 'x' : `h${(seed * 7 + k) % i}(x + ${k}, y)`);
  const bodies = [
    `return x * gain + y;`,
    `return ${callee(1)} + y;`,
    `return ${callee(1)} * ${callee(2)};`,
    `const a = ${callee(1)}; const b = a * a + y; let r = b; if (r > 1) { r = r - a; } return r;`,
    `if (x > y) { return ${callee(3)}; } return y * gain;`,
    `const gain = x + 1; return gain * y;`,
  ];
  return `function h${i}(x: f32, y: f32): f32 { ${bodies[(seed + i * 5) % bodies.length]} }`;
}

function generated(seed: number): ModuleDecl {
  const size = 4 + (seed % 7);
  const helpers = Array.from({ length: size }, (_, i) => helper(i, seed));
  const calls = Array.from({ length: size }, (_, i) => `h${i}(uv.x, uv.y)`);
  const shadow = seed % 3 === 0 ? `const gain = uv.x; ` : '';
  const sum = `${calls.join(' + ')}${seed % 3 === 0 ? ' + gain' : ''}`;
  const through = `function through(v: f32): f32 { ${shadow.replace('uv.x', 'v')}return h0(v, ${size}) + h${size - 1}(v, v); }`;
  return moduleOf(
    `${helpers.join('\n')}\n${through}${entry(`${shadow}return { color: vec4(${sum} + through(uv.x), 0, 0, 1) };`)}`,
  );
}

const LARGE_HELPER_IN_AN_UNUSED_LOCAL = `
function p(x: f32): f32 {
  const a = x * x + 1; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}
function s(x: f32): f32 { return x * 2 + 1; }
function q(x: f32): f32 { const t = p(x); return x * x + x; }${entry(
  `return { color: vec4(p(uv.x), p(uv.y), q(uv.x) + q(uv.y), s(uv.x)) };`,
)}`;

const CALLER_BEFORE_ITS_CALLEE = `
function h(x: f32): f32 { return g(x); }
function g(x: f32): f32 {
  const a = x * x + 1; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}${entry(`return { color: vec4(h(uv.x), h(uv.y), 0, 1) };`)}`;

const LARGE_HELPER_KEPT_BESIDE_ITS_UNUSED_CALL = `
function g(x: f32): f32 {
  const a = x * x + 1; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}
function h(x: f32): f32 { const t = g(x) * 2 + g(x + 1); return x * 3; }${entry(
  `return { color: vec4(uv.x, g(uv.x) + g(uv.y), h(uv.x), h(uv.y)) };`,
)}`;

const LARGE_HELPER_DROPPED_ONLY_IN_A_LATER_ROUND = `
function z(x: f32): f32 {
  const a = x * x + 2; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}
function p(x: f32): f32 {
  const a = x * x + 1; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}
function q(x: f32): f32 { const u = p(x) * 2 + x * 3 + 1; return x * 5; }
function t(x: f32): f32 { const u = z(x) * 2 + x * 3 + 1; return x * 3; }${entry(
  `return { color: vec4(z(uv.x) + p(uv.x) + p(uv.y), q(uv.x) + q(uv.y), t(uv.x), t(uv.y)) };`,
)}`;

const CORPUS: readonly (readonly [string, ModuleDecl])[] = [
  ...[...examples, ...shadeExamples].map((e) => [e.id, e.module] as const),
  ['a caller before its callee', moduleOf(CALLER_BEFORE_ITS_CALLEE)],
  ['a large helper in an unused local', moduleOf(LARGE_HELPER_IN_AN_UNUSED_LOCAL)],
  ['a large helper dropped later', moduleOf(LARGE_HELPER_DROPPED_ONLY_IN_A_LATER_ROUND)],
  ['a large helper kept', moduleOf(LARGE_HELPER_KEPT_BESIDE_ITS_UNUSED_CALL)],
  ...Array.from({ length: 48 }, (_, i) => [`generated ${i}`, generated(i)] as const),
];

const lowerings: readonly (readonly [string, (m: ModuleDecl) => ModuleDecl])[] = [
  ['lowered', (m) => lowerModule(autoVars(m))],
  ['specialized', (m) => specializeCalls(lowerModule(autoVars(m)))],
];

const separate = (m: ModuleDecl): ModuleDecl => ({ ...m, funcs: m.funcs.map((f) => ({ ...f })) });

describe('inlineSmall with facts kept per function object', () => {
  it('moves the corpus, so the comparison has something to compare', () => {
    const moved = CORPUS.filter(([, m]) => {
      const lowered = lowerModule(autoVars(m));
      return JSON.stringify(inlineSmall(lowered)) !== JSON.stringify(lowered);
    });
    expect(moved.filter(([id]) => id.startsWith('generated'))).toHaveLength(48);
    expect(moved.length).toBeGreaterThan(55);
  });

  for (const [shape, lower] of lowerings)
    it(`equals the reference that recomputes everything, ${shape}`, () => {
      for (const [id, m] of CORPUS) {
        const actual = inlineSmall(separate(lower(m)));
        const expected = referenceInlineSmall(separate(lower(m)));
        expect([id, actual]).toEqual([id, expected]);
        expect(JSON.stringify(actual)).toBe(JSON.stringify(expected));
      }
    });

  it('gives fnWrites the same sets in the same order from kept facts', () => {
    const listed = (w: FnWrites) =>
      [...w].map(([name, { outside, params }]) => [name, [...outside], [...params]]);
    const kept = new WeakMap<FuncDecl, ReturnType<typeof writeFacts>>();
    const factsOf = (f: FuncDecl) => {
      if (!kept.has(f)) kept.set(f, writeFacts(f));
      return kept.get(f)!;
    };
    for (const [, m] of CORPUS) {
      fnWrites({ ...m }, factsOf);
      expect(listed(fnWrites({ ...m }, factsOf))).toEqual(listed(fnWrites({ ...m })));
    }
  });
});

describe('a module that is emitted more than once', () => {
  const authored = CORPUS.slice(examples.length + shadeExamples.length);

  it('gives the texts of a module that is emitted for the first time', () => {
    expect(authored.map(([id]) => id)).toContain('a large helper kept');
    for (const [id, m] of authored) {
      const reused = separate(m);
      const first = emitModule(reused);
      expect([id, emitModule(reused)]).toEqual([id, first]);
      expect([id, emitGlslModule(reused, 'fragment')]).toEqual([
        id,
        emitGlslModule(separate(m), 'fragment'),
      ]);
    }
  });
});

function readsOfOther(n: number, run: (m: ModuleDecl) => ModuleDecl): number {
  const helpers = Array.from(
    { length: n },
    (_, i) => `function f${i}(x: f32): f32 { return x * ${i} + 1; }`,
  );
  const calls = Array.from({ length: n }, (_, i) => `f${i}(uv.x)`);
  const m = lowerModule(
    moduleOf(
      `function other(x: f32): f32 { let r = x; for (let i = 0; i < 3; i++) { r = r * 77; } return r; }
${helpers.join('\n')}${entry(`return { color: vec4(other(uv.y) + ${calls.join(' + ')}, 0, 0, 1) };`)}`,
    ),
  );
  let reads = 0;
  let counted = 0;
  const other = m.funcs.find((f) => f.name === 'other')!;
  eachBodyExpr(other.body, (e) => {
    if (e.op !== 'lit' || Number(e.value) !== 77) return;
    counted++;
    Object.defineProperty(e, 'op', {
      enumerable: true,
      get: () => {
        reads++;
        return 'lit';
      },
    });
  });
  expect(counted).toBe(1);
  expect(run(m).funcs.map((f) => f.name)).toEqual(['other', 'fs']);
  return reads;
}

describe('inlineSmall and a function that it does not change', () => {
  it('reads it as often for 40 inlined functions as for 10', () => {
    expect(readsOfOther(40, inlineSmall)).toBe(readsOfOther(10, inlineSmall));
  });

  it('is a count that sees the reference read it again for each inlined function', () => {
    const [small, large] = [10, 40].map((n) => readsOfOther(n, referenceInlineSmall));
    expect(large!).toBeGreaterThan(small! * 3);
  });
});

const LARGE = (name: string, factor: number): string => `function ${name}(x: f32): f32 {
  const a = x * x + ${factor}; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}`;

function settlingsOf(n: number, run: (m: ModuleDecl) => ModuleDecl): number {
  const range = Array.from({ length: n }, (_, i) => i);
  const m = lowerModule(
    moduleOf(`${LARGE('first', 55)}
${LARGE('kept', 77)}
${range.map((i) => `function f${i}(x: f32): f32 { return x * ${i} + 1; }`).join('\n')}${entry(
      `return { color: vec4(first(uv.x) + first(uv.y), kept(uv.x), kept(uv.y), ${range
        .map((i) => `f${i}(uv.x)`)
        .join(' + ')}) };`,
    )}`),
  );
  let reads = 0;
  let counted = 0;
  eachBodyExpr(m.funcs.find((f) => f.name === 'kept')!.body, (e) => {
    if (e.op !== 'lit' || Number(e.value) !== 77) return;
    counted++;
    Object.defineProperty(e, 'op', {
      enumerable: true,
      get: () => {
        reads++;
        return 'lit';
      },
    });
  });
  expect(counted).toBe(1);
  expect(run(m).funcs.map((f) => f.name)).toEqual(['first', 'kept', 'fs']);
  return reads;
}

describe('inlineSmall and a large function that it keeps', () => {
  it('settles it as often for 40 inlined functions as for 10', () => {
    expect(settlingsOf(40, inlineSmall)).toBe(settlingsOf(10, inlineSmall));
  });

  it('is a count that sees the reference settle it again for each inlined function', () => {
    const [small, large] = [10, 40].map((n) => settlingsOf(n, referenceInlineSmall));
    expect(large!).toBeGreaterThan(small! * 3);
  });
});

const DROPS_ITS_CALL_OF_P = `
function p(x: f32): f32 {
  const a = x * x + 1; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}
function q(x: f32): f32 { const u = p(x) * 2 + x * 3 + 1; return x * 5; }${entry(
  `return { color: vec4(p(uv.x) + p(uv.y), q(uv.x), q(uv.y), 1) };`,
)}`;

const HIDES_THE_FREE_NAME_OF_A_PLAN = `
function w(x: f32): f32 {
  const a = x * x + gain; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}
function p(x: f32): f32 {
  const a = x * x + 1; const b = a * x + a; const c = b * b + a * x; return b * a * c + b + x;
}
function q(x: f32): f32 { const hides = p(x) * 2 + x * 3 + 1; return x * 5; }
function z(x: f32): f32 { const u = w(x) * 2 + x * 3 + 1; return x * gain; }${entry(
  `return { color: vec4(w(uv.x) + p(uv.x) + p(uv.y), q(uv.x) + q(uv.y), z(uv.x), z(uv.y)) };`,
)}`;

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const renamed = <T>(value: T, from: string, to: string): T =>
  JSON.parse(JSON.stringify(value).replaceAll(`"${from}"`, `"${to}"`)) as T;

const namesOf = (m: ModuleDecl): readonly string[] => m.funcs.map((f) => f.name);

describe('a settled function', () => {
  it('is settled again where a function that it calls writes what it reads', () => {
    const pure = lowerModule(
      moduleOf(`let state: f32 = 1;
function g(x: f32): f32 { return x * 2; }
function f(x: f32): f32 { const a = state; const b = g(x); return a + b; }${entry(
        `state = uv.x; return { color: vec4(f(uv.x), f(uv.y), 0, 1) };`,
      )}`),
    );
    const f = pure.funcs.find((fn) => fn.name === 'f')!;
    const state: Expr = { op: 'varref', type: f.ret, name: 'state' };
    const writing: ModuleDecl = {
      ...pure,
      funcs: pure.funcs.map((fn) =>
        fn.name === 'g'
          ? { ...fn, body: [{ s: 'assign', target: state, expr: state }, ...fn.body] }
          : fn,
      ),
    };
    const facts = inlineFacts();
    const settled = [pure, writing, pure].map((m) => facts.settled(f, m));
    expect(settled).toEqual([pure, writing, pure].map((m) => settledFn(f, { ...m })));
    expect(settled[1]).not.toEqual(settled[0]);
    expect(settled[2]).toBe(settled[0]!);
  });

  it('has another key where a function that it calls logs', () => {
    const seen = ['', 'console.log(x); '].map((log) =>
      whatSettlingSees(
        ['g'],
        moduleOf(
          `function g(x: f32): f32 { ${log}return x * 2; }${entry(
            `return { color: vec4(g(uv.x), 0, 0, 1) };`,
          )}`,
        ),
        new Set(),
      ),
    );
    expect(seen[1]).not.toBe(seen[0]);
  });

  it('is settled again in another module that holds the same function objects', () => {
    const first = lowerModule(moduleOf(DROPS_ITS_CALL_OF_P));
    const [p, fs] = ['p', 'fs'].map((name) => first.funcs.find((f) => f.name === name)!);
    const second: ModuleDecl = {
      ...first,
      funcs: [
        renamed(p!, 'p', 'p0'),
        ...first.funcs,
        renamed(renamed(fs!, 'p', 'p0'), 'fs', 'other'),
      ],
    };
    const alone = namesOf(inlineSmall(clone(second)));
    expect(namesOf(inlineSmall(first))).toEqual(['p', 'fs']);
    expect(namesOf(inlineSmall(second))).toEqual(alone);
  });

  it('is settled again where the function keeps its object through a round', () => {
    const lowered = lowerModule(moduleOf(HIDES_THE_FREE_NAME_OF_A_PLAN));
    const hiding = { ...lowered, funcs: renamed(lowered.funcs, 'hides', 'gain') };
    const out = inlineSmall(hiding);
    expect(namesOf(out)).not.toContain('q');
    expect(out).toEqual(referenceInlineSmall(clone(hiding)));
  });
});
