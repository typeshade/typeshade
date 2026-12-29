// Verifies: Rule 7.10, Rule 12.7 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import { bothHalves, bothRefuse } from '../../../testing/both-halves.js';
import { takesAsTypeScript, typescriptValue } from '../../../testing/typescript-value.js';

const INPUTS = [0.5, 0.75, 1.25, 2];

const program = (body: string, before = ''): string => `"use typeshade";
type BF = boolean | f32;
type Fn = () => f32;
function bf(x: f32): BF { if (x > 1.5) { return true; } return x; }
class H {
  r: BF = 1.;
  n: f32 = 2.;
  kill(): f32 { this.r = true; return 1.; }
  size(): f32 { return this.n; }
  get g(): f32 { this.r = true; return 1.; }
  get v(): f32 { return this.n; }
  set v(to: f32) { this.r = true; this.n = to; }
}
class Holder { a: H = new H(); b: H = new H(); }
class Runner { held: Fn = () => 1.; }
function killed(h: H): f32 { h.r = true; return 1.; }
function killedBelow(h: H): f32 { return killed(h); }
function run(g: Fn): f32 { return g(); }
${before}
export function f(x: f32): f32 {
  ${body}
}
`;

const R = 'let r = bf(x); const kill = (): f32 => { r = true; return 1.; };';
const H = 'const h = new H(); h.r = bf(x);';

const notTested = (name: string): string =>
  `"${name}" is "bool | f32" here, and the result here is an f32. ` +
  `Test it first, "if (typeof ${name} === "number")".`;

const SWAPPED =
  'class Swapped { a: H = new H(); swap(): f32 { this.a = new H(); this.a.r = true; return 1.; } }';

const refusesRead = (name: string, body: string, before = ''): void =>
  void bothRefuse(program(body, before), 'TS8003', notTested(name));

function takes(body: string, before = ''): void {
  const source = program(body, before);
  for (const x of INPUTS) takesAsTypeScript(source, 'f', [x], typescriptValue(source, 'f', [x]));
}

describe('a call after the test, in the condition, may write the tested place', () => {
  for (const [form, name, body] of [
    ['a closure', 'r', `${R} if (typeof r === 'number' && kill() > 0.) { return r; } return 9.;`],
    [
      'a function declared below',
      'r',
      `let r = bf(x); if (typeof r === 'number' && go() > 0.) { return r; } return 9.;
       function go(): f32 { r = true; return 1.; }`,
    ],
    [
      'an or that leaves',
      'r',
      `${R} if (typeof r !== 'number' || kill() < 0.) { return 7.; } return r;`,
    ],
    [
      'a negation',
      'r',
      `${R} if (!(typeof r !== 'number' || kill() < 0.)) { return r; } return 9.;`,
    ],
    [
      'a method',
      'h.r',
      `${H} if (typeof h.r === 'number' && h.kill() > 0.) { return h.r; } return 9.;`,
    ],
    ['a getter', 'h.r', `${H} if (typeof h.r === 'number' && h.g > 0.) { return h.r; } return 9.;`],
    [
      'a function',
      'h.r',
      `${H} if (typeof h.r === 'number' && killed(h) > 0.) { return h.r; } return 9.;`,
    ],
    [
      'a function that hands it on',
      'h.r',
      `${H} if (typeof h.r === 'number' && killedBelow(h) > 0.) { return h.r; } return 9.;`,
    ],
    [
      'a method that puts another object there',
      's.a.r',
      `const s = new Swapped(); s.a.r = bf(x);
       if (typeof s.a.r === 'number' && s.swap() > 0.) { return s.a.r; } return 9.;`,
    ],
  ] as const)
    it(form, () => refusesRead(name, body, SWAPPED));

  it('a conditional expression', () => {
    bothRefuse(
      program(`${R} return typeof r === 'number' && kill() > 0. ? r + 1. : 9.;`),
      'TS8003',
      'Type mismatch: cannot + bool and f32. Types must match, or cast with ' +
        'f32()/i32()/u32(). This is the case where "r" is a bool.',
    );
  });
});

describe('the arm of an early return that goes on may write the tested place', () => {
  it('through a call', () => {
    refusesRead(
      'r',
      `${R} let s = 0.; if (typeof r !== 'number') { return 7.; } else { s = kill(); } return r;`,
    );
    refusesRead(
      'h.r',
      `${H} let s = 0.; if (typeof h.r === 'number') { s = h.kill(); } else { return 7.; } return h.r;`,
    );
  });

  it('through an assignment', () => {
    const { compiler, editor } = bothHalves(
      program(
        `${R} if (typeof r === 'number') { if (x > 0.7) { r = true; } } else { return 7.; } return r;`,
      ),
    );
    expect(compiler).toEqual([`typeshade TS8003: ${notTested('r')}`]);
    expect(editor).toContain(`typeshade TS8003: ${notTested('r')}`);
  });

  it('is read by its last assignment, or keeps the test when it writes nothing', () => {
    takes(`${R} if (typeof r !== 'number') { return 7.; } else { r = 5.; } return r;`);
    takes(`${H} if (typeof h.r !== 'number') { return 7.; } else { h.r = 5.; } return h.r;`);
    takes(
      `${H} let s = 0.; if (typeof h.r !== 'number') { return 7.; } else { s = h.size(); } return h.r + s;`,
    );
  });
});

describe('a function under a second name may write the tested place', () => {
  const inside = (body: string): string => `${R} if (typeof r === 'number') { ${body} } return 9.;`;
  for (const [form, body] of [
    ['a second name', inside('const d = kill; d(); return r;')],
    ['a second name of a second name', inside('const d = kill; const e = d; e(); return r;')],
    ['a function it is handed to', inside('run(kill); return r;')],
    ['a function written in the call', inside('run(() => { r = true; return 1.; }); return r;')],
    ['a field that holds it', inside('const k = new Runner(); k.held = kill; k.held(); return r;')],
    ['an array that holds it', inside('const all = [kill, kill]; all[0](); return r;')],
    [
      'a callback of an array',
      `let r = bf(x); const kill = (v: f32): void => { r = true; }; const v = [1., 2.];
       if (typeof r === 'number') { v.forEach(kill); return r; } return 9.;`,
    ],
    ['a call after an assignment', `${R} const d = kill; r = 2.; d(); return r;`],
  ] as const)
    it(form, () => refusesRead('r', body));

  it('a later turn of a loop', () => {
    bothRefuse(
      program(
        inside(
          'let s = 0.; const d = kill; for (let i = 0; i < 2; i++) { s += r; d(); } return s;',
        ),
      ),
      'TS8003',
      'Type mismatch: cannot += f32 and bool | f32. Types must match.',
    );
  });
});

describe('an object under a second name may be written', () => {
  for (const [form, name, body] of [
    [
      'a getter',
      'h.r',
      `${H} if (typeof h.r === 'number') { const y = h.g; return h.r; } return 9.;`,
    ],
    ['a setter', 'h.r', `${H} if (typeof h.r === 'number') { h.v = 3.; return h.r; } return 9.;`],
    [
      'a second name',
      'h.r',
      `${H} const g = h; if (typeof h.r === 'number') { g.r = true; return h.r; } return 9.;`,
    ],
    [
      'the first name',
      'g.r',
      `${H} const g = h; if (typeof g.r === 'number') { h.r = true; return g.r; } return 9.;`,
    ],
    [
      'an element of an array',
      'h.r',
      `const all = [new H(), new H()]; const h = all[1]; h.r = bf(x); const i = i32(x);
       if (typeof h.r === 'number') { all[i].r = true; return h.r; } return 9.;`,
    ],
    [
      'each element of an array',
      'h.r',
      `const all = [new H(), new H()]; const h = all[1]; h.r = bf(x);
       if (typeof h.r === 'number') { for (const q of all) { q.kill(); } return h.r; } return 9.;`,
    ],
  ] as const)
    it(form, () => refusesRead(name, body));

  it('a getter beside the read', () => {
    bothRefuse(
      program(`${H} if (typeof h.r === 'number') { return h.g + h.r; } return 9.;`),
      'TS8003',
      'Type mismatch: cannot + f32 and bool. Types must match, or cast with ' +
        'f32()/i32()/u32(). This is the case where "h.r" is a bool.',
    );
  });
});

it('a closure that writes a key after the test drops the test', () => {
  bothRefuse(
    program(
      `let r: K | f32 = x; const go = (): f32 => { r = key(2.); return 1.; };
       if (typeof r !== 'string' && go() > 0.) { return r; } return 9.;`,
      `type K = 'a' | 'b'; function key(x: f32): K { return x > 1. ? 'b' : 'a'; }`,
    ),
    'TS8003',
    '"r" is ""a" | "b" | f32" here, and the result here is an f32. ' +
      'Test it first, "if (typeof r === "number")".',
  );
});

describe('what cannot write the tested place keeps the test', () => {
  const tested = (after: string, read = 'r'): string =>
    `if (typeof ${read} === 'number' && ${after} > -9.) { return ${read}; } return 9.;`;
  for (const [form, body] of [
    ['a builtin', `${R} ${tested('max(r, 0.)')}`],
    [
      'another closure',
      `${R} let n = 0.; const count = (): f32 => { n += 1.; return n; }; ${tested('count()')}`,
    ],
    [
      'another closure under a second name',
      `${R} const two = (): f32 => 2.; const d = two; ${tested('d()')}`,
    ],
    ['another closure handed on', `${R} const two = (): f32 => 2.; ${tested('run(two)')}`],
    ['a method that only reads', `${H} ${tested('h.size()', 'h.r')}`],
    ['a getter that only reads, with a setter that writes', `${H} ${tested('h.v', 'h.r')}`],
    ['a constructor', `${H} ${tested('new H().n', 'h.r')}`],
    ['a method of another object', `${H} const k = new H(); ${tested('k.kill()', 'h.r')}`],
    [
      'a function given another object',
      `${H} const k = new H(); ${tested('killedBelow(k)', 'h.r')}`,
    ],
    ['a function given the value', `${R} ${tested('byValue(r)')}`],
    ['a function with a local of the same name', `${R} ${tested('sameName(x)')}`],
    [
      'a call before the test',
      `${R} if (kill() > 0. && typeof r === 'number') { return r; } return 9.;`,
    ],
    [
      'a second test after the call',
      `${R} if (typeof r === 'number' && kill() > 0. && typeof r === 'number') { return r; } return 9.;`,
    ],
    [
      'a call under a second name after the read',
      `${R} const d = kill; if (typeof r === 'number') { const y = r; d(); return y; } return 9.;`,
    ],
    [
      'the field of another object',
      `${H} const k = new H(); if (typeof h.r === 'number') { k.r = true; return h.r; } return 9.;`,
    ],
    [
      'another field of the object',
      `${H} if (typeof h.r === 'number') { h.n = 4.; return h.r + h.n; } return 9.;`,
    ],
    [
      'the other object of a holder',
      `const s = new Holder(); s.a.r = bf(x); if (typeof s.a.r === 'number') { s.b.r = true; return s.a.r; } return 9.;`,
    ],
    [
      'another element of an array',
      `const all = [new H(), new H()]; const h = all[1]; h.r = bf(x); if (typeof h.r === 'number') { all[0].r = true; return h.r; } return 9.;`,
    ],
  ] as const)
    it(form, () =>
      takes(
        body,
        `function byValue(v: BF): f32 { return typeof v === 'number' ? v : 1.; }
function sameName(p: f32): f32 { let r = p; for (let i = 0; i < 3; i++) { r = r * 2.; } return r; }`,
      ),
    );

  for (const [form, body] of [
    [
      'an else-if that returns',
      `${H} if (typeof h.r !== 'number') { return 7.; } else if (x > 1.) { h.kill(); return 2.; } return h.r;`,
    ],
    [
      'an arm that returns before the read',
      `${H} if (typeof h.r === 'number') { if (x > 1.) { const y = h.g; return y; } return h.r; } return 9.;`,
    ],
    [
      'the arm beside the read',
      `${H} const g = h; let s = 0.; if (typeof h.r === 'number') { if (x > 1.) { g.r = true; } else { s = h.r; } } return s;`,
    ],
    [
      'the other arm of a conditional',
      `${H} if (typeof h.r === 'number') { return x > 1. ? h.g : h.r; } return 9.;`,
    ],
  ] as const)
    it(`a write on a path that misses the read: ${form}`, () => takes(body));

  it('an arm that goes on, and the arm beside the read in a loop, still count', () => {
    refusesRead(
      'h.r',
      `${H} if (typeof h.r === 'number') { if (x > 1.) { const y = h.g; } return h.r; } return 9.;`,
    );
    refusesRead(
      'h.r',
      `${H} const g = h; if (typeof h.r === 'number') {
       for (let i = 0; i < 2; i++) { if (i === 0) { g.r = true; } else { return h.r; } } } return 9.;`,
    );
  });

  for (const jump of ['break', 'continue'])
    it(`an arm that returns, and may ${jump} before that, still counts`, () => {
      const loop = `for (let i = 0; i < 1; i++) { if (x > 1.) { d(); if (x > 0.) { ${jump}; } return 2.; } }`;
      refusesRead(
        'r',
        `${R} const d = kill; if (typeof r === 'number') { ${loop} return r; } return 9.;`,
      );
    });

  it('the same for a union of three members that a function takes', () => {
    bothRefuse(
      program(
        `let r: boolean | f32 | undefined = x; const k = (): f32 => { r = undefined; return 1.; }; const d = k;
         if (r !== undefined) {
           for (let i = 0; i < 1; i++) { if (x > 1.) { d(); if (x > 0.) { break; } return 2.; } }
           return rd(r);
         } return 9.;`,
        `function rd(v: boolean | f32): f32 { return typeof v === 'number' ? v : 30.; }`,
      ),
      'TS8003',
      `Argument 1 of "rd" is bool | f32 | undefined, and "rd" takes bool | f32. A struct is its own type ` +
        `whatever its fields, so pass a value of type bool | f32.`,
    );
  });

  it('a read that no run reaches is read by its nearest test', () => {
    takes(
      `${R} if (typeof r === 'number') { if (typeof r === 'number') { return r; }
       return typeof r === 'number' ? r : f32(1); } return 9.;`,
    );
  });

  it('a union of three members keeps the two that the test left', () => {
    takes(
      `const r = three(x); if (r !== undefined && max(x, 1.) > 0.) { return typeof r === 'number' ? r : 3.; } return 9.;`,
      'function three(x: f32): BF | undefined { if (x > 1.) { return undefined; } return bf(x); }',
    );
  });
});
