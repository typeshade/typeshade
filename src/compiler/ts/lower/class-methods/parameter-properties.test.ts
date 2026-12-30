// Verifies: Rule 8.14
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { steppedToEnd } from '../../../../testing/stepped-run.js';
import { agreesWithJavaScript, textureKernel } from '../../../../testing/texture-programs.js';
import { typescriptModule } from '../../../../testing/typescript-value.js';
import { compileModuleJs } from '../../../../core/cpu-codegen.js';
import { compileModule } from '../../../../core/oracle.js';

const FUNCTION = '(x: f32) => f32';
const program = (classes: string, body: string): string =>
  `"use typeshade";\n${classes}\nexport function run(n: f32): f32 { ${body} }\n`;
const HELD = `class F { constructor(readonly f: ${FUNCTION}) {} }`;
const MADE = 'const o = new F((x: f32): f32 => x + 1.);';

function agrees(classes: string, body: string): void {
  const source = program(classes, body);
  const { result } = bothTake(source);
  const want = [1, 3].map((n) => Number(typescriptModule(source)['run']!(n)));
  for (const engine of [compileModule, compileModuleJs])
    expect(
      [1, 3].map((n) => engine(result.module).fns['run']!(n)),
      engine.name,
    ).toEqual(want);
  expect([1, 3].map((n) => steppedToEnd(source, 'run', [n]).result)).toEqual(want);
}

const A = 'class A { z = 1.; }';

describe('a parameter property that takes a function', () => {
  it.each([
    ['is read from the object', HELD, `${MADE} return o.f(n);`],
    ['is read from the new object', HELD, 'return new F((x: f32): f32 => x + 1.).f(n);'],
    [
      'is read in a method',
      `class F { constructor(private readonly f: ${FUNCTION}) {} go(x: f32): f32 { return this.f(x); } }`,
      `${MADE} return o.go(n);`,
    ],
    [
      'is read in the constructor',
      `class F { r: f32; constructor(readonly f: ${FUNCTION}) { this.r = this.f(2.); } }`,
      `${MADE} return o.r + o.f(n);`,
    ],
    [
      'stands beside a number',
      `class F { constructor(readonly f: ${FUNCTION}, readonly k: f32) {} }`,
      'const o = new F((x: f32): f32 => x * 5., 3.); return o.f(n) + o.k;',
    ],
    [
      'is set after super',
      `class A { constructor(readonly k: f32) {} } class F extends A { constructor(readonly f: ${FUNCTION}, k: f32) { super(k); } }`,
      'const o = new F((x: f32): f32 => x * 5., 3.); return o.f(n) + o.k;',
    ],
    [
      'is inherited',
      `class A { constructor(readonly f: ${FUNCTION}) {} } class F extends A { go(): f32 { return this.f(3.); } }`,
      `${MADE} return o.go();`,
    ],
    [
      'is chosen at run time',
      HELD,
      'const g = (x: f32): f32 => x + 1.; const h = (x: f32): f32 => x * 5.; return new F(n > 1. ? h : g).f(n);',
    ],
    [
      'reads a variable that changes after the call',
      HELD,
      'let k = n; const o = new F((x: f32): f32 => x + k); k = 9.; return o.f(n);',
    ],
    [
      'is written later',
      `class F { constructor(public f: ${FUNCTION}) {} }`,
      `${MADE} o.f = (x: f32): f32 => x * 7.; return o.f(n);`,
    ],
  ])('%s', (_, classes, body) => {
    agrees(classes, body);
  });
});

describe('a parameter property beside the other parts of a constructor', () => {
  it.each([
    [
      'its parameter is written after super, and the base has a constructor',
      'class A { z: f32; constructor() { this.z = 1.; } } class F extends A { constructor(readonly k: f32) { super(); k += 1.; } }',
      'const o = new F(n); return o.k * 10. + o.z;',
    ],
    [
      'its parameter is written before super, and the base has no constructor',
      `${A} class F extends A { constructor(readonly k: f32) { k = k * 2.; super(); } }`,
      'const o = new F(n); return o.k * 10. + o.z;',
    ],
    [
      'it is handed to super after a write',
      'class A { constructor(readonly z: f32) {} } class F extends A { constructor(readonly k: f32) { k = k * 2.; super(k); } }',
      'const o = new F(n); return o.k * 10. + o.z;',
    ],
    [
      'its type is that of its default',
      'class F { constructor(readonly k = 4.) {} }',
      'return new F().k * 10. + new F(n).k;',
    ],
  ])('%s', (_, classes, body) => {
    agrees(classes, body);
  });
});

it.each([
  ['a parameter property', 'constructor(readonly k: f32) { lg(0.); super(); lg(this.w); }'],
  ['an assigned field', 'k: f32; constructor(k: f32) { lg(0.); super(); this.k = k; lg(this.w); }'],
])('the fields of a base with no constructor are set at super: %s', (_, members) => {
  agreesWithJavaScript(
    textureKernel(
      'const o = new F(3.); out[0] = o.k; out[1] = o.z * 10. + o.w;',
      'function lg(x: f32): f32 { console.log(x); return x; }\n' +
        `class A { z: f32 = lg(1.); } class F extends A { w: f32 = this.z + lg(8.); ${members} }`,
    ),
  );
});

it('a parameter property of a type that the compiler does not read says so', () => {
  bothRefuse(
    program('class F { constructor(readonly s: string) {} } class G extends F {}', 'return n;'),
    'TS8002',
    [
      'A string has no GPU representation: there is nothing for it to be at run time. Text that ' +
        'picks between cases is a key type, a union of string literals such as "a" | "b", whose ' +
        'values the GPU holds as ids.',
    ],
  );
});

it('a parameter property whose uses need two number types says so, as an assignment does', () => {
  const uses = 'let s: i32 = 0; for (let i: i32 = 0; i < k; i++) { s += 1; }';
  const refusals = [
    'Cannot infer "k": its uses require i32 and f32. Write an explicit type ' +
      'annotation on "k" and cast the uses that need another type.',
    'Type mismatch: cannot compare i32 and f32 — no implicit int/float ' +
      'conversion. Cast explicitly: f32(intVal) or i32(floatVal) / u32(floatVal).',
  ];
  const body = 'return f32(new F(3).k) + n;';
  bothRefuse(
    program(`class F { constructor(readonly k: number) { ${uses} } }`, body),
    'TS8003',
    refusals,
  );
  bothRefuse(
    program(`class F { k: number; constructor(k: number) { this.k = k; ${uses} } }`, body),
    'TS8003',
    refusals,
  );
});
