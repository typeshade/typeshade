// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 3.4 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'vitest';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';

const HEADER = '"use typeshade";\n';
const FRAGMENT = `@fragment export function fs(a_x: location<0, f32>): vec4 { return vec4(a_x, 0., 0., 1.); }\n`;

const interfaceDeclarations = (text: string): { name: string; line: string }[] =>
  [...text.matchAll(/^((?:layout\(.*?\) |flat )*(?:in|out) \w+ (\w+));$/gmu)].map((m) => ({
    name: m[2]!,
    line: m[1]!,
  }));

const names = (text: string): string[] => interfaceDeclarations(text).map((d) => d.name);

describe('a GLSL vertex input and a vertex output of one emitted name (#2103)', () => {
  it('an output field a_x beside an input x: the input takes a fresh name, the varying keeps its own', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; a_x: location<0, f32>; }
@vertex export function vs(x: location<0, f32>): VO { return { pos: vec4(x, 0., 0., 1.), a_x: x }; }
${FRAGMENT}`);
    const { vertex, fragment } = result.glsl!;
    expect(vertex).toContain('layout(location = 0) in float a_x0;');
    expect(vertex).toContain('out float a_x;');
    expect(vertex).toContain('float x = a_x0;');
    expect(vertex).toContain('a_x = x;');
    expect(fragment).toContain('in float a_x;');
    expect(new Set(names(vertex)).size).toBe(names(vertex).length);
    expect(result.wgsl).toContain('fn vs(@location(0) x: f32)');
    expect(result.eval('fs', [5])).toEqual([5, 0, 0, 1]);
  });

  it('an input _x beside an output field a0_x', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; a0_x: location<0, f32>; }
@vertex export function vs(_x: location<0, f32>): VO { return { pos: vec4(_x, 0., 0., 1.), a0_x: _x }; }
@fragment export function fs(a0_x: location<0, f32>): vec4 { return vec4(a0_x, 0., 0., 1.); }
`);
    const { vertex, fragment } = result.glsl!;
    expect(vertex).toContain('layout(location = 0) in float a0_x0;');
    expect(vertex).toContain('out float a0_x;');
    expect(fragment).toContain('in float a0_x;');
    expect(new Set(names(vertex)).size).toBe(names(vertex).length);
  });

  it('a fresh input name does not take the default name of another input', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; a_x: location<0, f32>; }
@vertex export function vs(x: location<0, f32>, x0: location<1, f32>): VO { return { pos: vec4(x + x0, 0., 0., 1.), a_x: x }; }
${FRAGMENT}`);
    const { vertex } = result.glsl!;
    expect(vertex).toContain('layout(location = 0) in float a_x1;');
    expect(vertex).toContain('layout(location = 1) in float a_x0;');
    expect(new Set(names(vertex)).size).toBe(names(vertex).length);
  });

  it('the host still finds each attribute by its location', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; a_x: location<0, f32>; }
@vertex export function vs(x: location<0, f32>, y: location<1, f32>): VO { return { pos: vec4(x, y, 0., 1.), a_x: x }; }
${FRAGMENT}`);
    const declared = interfaceDeclarations(result.glsl!.vertex).filter((d) =>
      /\bin /u.test(d.line),
    );
    expect(declared.map((d) => d.line)).toEqual([
      'layout(location = 0) in float a_x0',
      'layout(location = 1) in float a_y',
    ]);
  });

  it('a valid program keeps its bytes: no clash, no new name', () => {
    const { result } =
      bothTake(`${HEADER}interface VO { pos: builtin<"position">; v: location<0, f32>; }
@vertex export function vs(x: location<0, f32>): VO { return { pos: vec4(x, 0., 0., 1.), v: x }; }
@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    expect(result.glsl!.vertex).toContain('layout(location = 0) in float a_x;\nout float v;');
  });
});

describe('two inputs of one authored name in one stage (#2103)', () => {
  it('a vertex parameter and a field of a struct parameter', () => {
    const { result } = bothTake(`${HEADER}interface S { x: location<1, f32>; }
interface VO { pos: builtin<"position">; v: location<0, f32>; }
@vertex export function vs(x: location<0, f32>, s: S): VO { return { pos: vec4(x + s.x, 0., 0., 1.), v: x }; }
@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    const { vertex } = result.glsl!;
    expect(vertex).toContain('layout(location = 0) in float a_x;');
    expect(vertex).toContain('layout(location = 1) in float a_x0;');
    expect(vertex).toContain('float x = a_x;');
    expect(vertex).toContain('(x + a_x0)');
    expect(new Set(names(vertex)).size).toBe(names(vertex).length);
  });

  it('the fields of two struct parameters', () => {
    const { result } = bothTake(`${HEADER}interface S { x: location<0, f32>; }
interface T { x: location<1, f32>; }
interface VO { pos: builtin<"position">; v: location<0, f32>; }
@vertex export function vs(s: S, t: T): VO { return { pos: vec4(s.x + t.x, 0., 0., 1.), v: s.x }; }
@fragment export function fs(v: location<0, f32>): vec4 { return vec4(v, 0., 0., 1.); }
`);
    const { vertex } = result.glsl!;
    expect(vertex).toContain('layout(location = 0) in float a_x;');
    expect(vertex).toContain('layout(location = 1) in float a_x0;');
    expect(vertex).toContain('(a_x + a_x0)');
  });
});

const VS1 = `interface O { p: builtin<"position">; x: location<0, f32>; x0: location<1, f32>; }
@vertex export function va(i: builtin<"vertex_index">): O { return { p: vec4(0.), x: 0.25, x0: 0.75 }; }
`;
const VS2 = `${VS1}@vertex export function vb(i: builtin<"vertex_index">): builtin<"position"> { return vec4(0.); }
`;
const TWICE = (at: string, other: string): string =>
  `"x" names two inputs of "fs", at locations ${at} and ${other}: a value between stages is linked by its name, so one fragment entry has one input of a name. Rename one of them.`;

describe('two fragment inputs of one authored name (#2103, Rule 6.6)', () => {
  it('refuses a parameter and a field of a struct parameter', () => {
    bothRefuse(
      `${HEADER}${VS2}interface S { x: location<0, f32>; }
@fragment export function fs(x: location<1, f32>, s: S): vec4 { return vec4(x, s.x, 0., 1.); }
`,
      'TS8010',
      TWICE('1', '0'),
    );
  });

  it('refuses the fields of two struct parameters, in a module with no vertex entry', () => {
    bothRefuse(
      `${HEADER}interface S1 { x: location<1, f32>; }
interface S2 { x: location<0, f32>; }
@fragment export function fs(a: S1, b: S2): vec4 { return vec4(a.x, b.x, 0., 1.); }
`,
      'TS8010',
      TWICE('1', '0'),
    );
  });

  it('takes two inputs of two names', () => {
    const { result } = bothTake(`${HEADER}${VS1}interface S { x: location<0, f32>; }
@fragment export function fs(x0: location<1, f32>, s: S): vec4 { return vec4(x0, s.x, 0., 1.); }
`);
    expect(result.glsl!.fragment).toContain('in float x0;');
  });

  it('takes one name used once', () => {
    bothTake(`${HEADER}${VS1}@fragment export function fs(x: location<0, f32>): vec4 { return vec4(x, 0., 0., 1.); }
`);
  });

  it('takes a builtin parameter beside a location field of the same name', () => {
    const { result } = bothTake(`${HEADER}${VS1}interface S { x: location<0, f32>; }
@fragment export function fs(x: builtin<"position">, s: S): vec4 { return vec4(x.x, s.x, 0., 1.); }
`);
    expect(result.glsl!.fragment).toContain('in float x;');
  });
});
