import { describe, expect, it } from 'bun:test';
import { bothHalves, bothTake } from '../../testing/both-halves.js';

const message = (
  written: string,
  writer: string,
  binding: string,
  kind = 'a top-level let',
): string =>
  `${written} is written in ${writer}, which no entry calls, and an entry reads it: ${kind} is ` +
  `per invocation, so the write never reaches fs or a later call. Pass the value from the host ` +
  `instead: declare const ${written.slice(written.lastIndexOf('.') + 1)}: ${binding}, and give ` +
  `it at the call.`;

const program = (body: string): string => `"use typeshade";\n${body}\n`;

const readsTime = `@fragment export function fs(p: builtin<"position">): vec4 {
  return vec4(sin(time), 0., 0., 1.);
}`;

const issue = program(`let time: f32 = 0;
export function setTime(v: f32) { time = v; }
export function getTime(): f32 { return time; }
${readsTime}`);

function warnsBoth(source: string, sentences: readonly string[], written: readonly string[]) {
  const halves = bothHalves(source);
  expect(halves.result.diagnostics.map((d) => [d.category, d.code, d.message])).toEqual(
    sentences.map((s) => ['warning', 'TS8082', s]),
  );
  expect(halves.editor).toEqual(sentences.map((s) => `typeshade TS8082: ${s}`));
  const lines = source.split('\n');
  expect(
    halves.result.diagnostics.map((d) =>
      lines[d.line - 1]!.slice(d.character - 1, d.endCharacter - 1),
    ),
  ).toEqual([...written]);
  return halves;
}

describe('TS8082: a write of a top-level let that no entry calls, to a variable an entry reads', () => {
  it('warns the program of issue #453 in both halves and leaves the emit as it was', () => {
    const halves = warnsBoth(issue, [message('time', 'setTime', 'uniform<f32>')], ['time = v']);
    expect(halves.result.wgsl).toBe(
      `var<private> time: f32 = 0.0;

fn setTime(v: f32) {
  time = v;
}

fn getTime() -> f32 {
  return time;
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  return vec4<f32>(sin(time), 0.0, 0.0, 1.0);
}
`,
    );
    expect(halves.result.glsl?.fragment).toContain('_ret = vec4(sin(time), 0.0, 0.0, 1.0);');
  });

  it('warns each compound assignment, increment and decrement', () => {
    const sentence = message('time', 'setTime', 'uniform<f32>');
    warnsBoth(
      program(`let time: f32 = 0;
export function setTime(v: f32) { time += v; time++; --time; }
${readsTime}`),
      [sentence, sentence, sentence],
      ['time += v', 'time++', '--time'],
    );
  });

  it('warns a write through an array parameter, at the call', () => {
    warnsBoth(
      program(`let a: array<f32, 4> = [0., 0., 0., 0.];
function fill(x: array<f32, 4>) { x[0] = 1.; }
export function set() { fill(a); }
@fragment export function fs(): vec4 { return vec4(a[0]); }`),
      [message('a', 'set', 'storage<array<f32, 4>>')],
      ['fill(a)'],
    );
  });

  it('warns a write of a static field, naming it as written', () => {
    warnsBoth(
      program(`class C {
  static n: f32 = 0;
  static bump(): void { C.n += 1; }
}
@fragment export function fs(): vec4 { return vec4(C.n); }`),
      [message('C.n', 'C.bump', 'uniform<f32>', 'a static field')],
      ['C.n += 1'],
    );
  });

  it('spells a bool vector as the unsigned vector a uniform takes', () => {
    warnsBoth(
      program(`let b: vec3b = vec3b(false);
export function set() { b.x = true; }
@fragment export function fs(): vec4 { return vec4(select(0., 1., b.x)); }`),
      [message('b', 'set', 'uniform<vec3u>')],
      ['b.x = true'],
    );
  });

  it('suggests a spelling that both halves take', () => {
    bothTake(
      program(`declare const time: uniform<f32>;
declare const a: storage<array<f32, 4>>;
declare const b: uniform<vec3u>;
@fragment export function fs(): vec4 { return vec4(sin(time), a[0], f32(b.x), 1.); }`),
    );
  });
});

describe('TS8082 stays silent', () => {
  it('when an entry reaches the write', () => {
    bothTake(
      program(`let seed: u32 = 1;
function next(): u32 { seed = seed * 48271; return seed; }
export function reseed() { seed = 7; }
@fragment export function fs(): vec4 { return vec4(f32(next())); }`),
    );
  });

  it('when an entry reaches the write through a function value or an array parameter', () => {
    bothTake(
      program(`let t: f32 = 0;
let a: array<f32, 4> = [0., 0., 0., 0.];
function apply(f: () => void): void { f(); }
function bump() { t += 1.; }
function fill(x: array<f32, 4>) { x[0] = 1.; }
@fragment export function fs(): vec4 { apply(bump); fill(a); return vec4(t + a[0]); }`),
    );
  });

  it('when only a function of the host reads the variable', () => {
    bothTake(
      program(`let time: f32 = 0;
export function setTime(v: f32) { time = v; }
export function getTime(): f32 { return time; }
@fragment export function fs(): vec4 { return vec4(1.); }`),
    );
  });

  it('on workgroup memory', () => {
    bothTake(
      program(`let shared: workgroup<f32>;
declare const out: storage<array<f32>, "read_write">;
export function set() { shared = 1.; }
@compute([1]) export function cs() { out[0] = shared; }`),
    );
  });

  it('on a variable that nothing writes, and on a local of the same name', () => {
    bothTake(
      program(`let time: f32 = 2;
export function local(): f32 { let time = 0.; time = 1.; return time; }
${readsTime}`),
    );
  });
});
