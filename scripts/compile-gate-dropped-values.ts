// The programs of issues 2855 and 2973 for the compile gate: a call whose value is dropped, in the
// body of a void arrow function and under the length of a sized array.

const program = (top: string, body: string): string => `"use typeshade";
let n: f32 = 0.;
class A { n: f32 = 0.; bump(): f32 { this.n += 1.; return this.n; } }
class U { v: f32; xs: array<f32, 3> = [1., 2., 3.]; constructor(k: f32) { this.v = k; } }
interface O { k: f32; ys: array<f32, 4>; }
function g(k: f32): f32 { n = n * 10. + k; return k; }
function at(): i32 { n += 1.; return 1; }
function go(f: () => void): void { f(); }
${top}
export function f(x: f32): f32 { const a = new A(); ${body} return a.n + n; }
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i), 0., 0., 1.);
}
@fragment export function fs(p: builtin<"position">): vec4 { return vec4(f(p.x)); }
`;

export const DROPPED_VALUE_SOURCES: readonly {
  readonly id: string;
  readonly source: string;
}[] = [
  { id: 'dropped-value/a void arrow', source: program('', 'go(() => a.bump() * g(x));') },
  {
    id: 'dropped-value/the length of a new object',
    source: program('', 'a.n += f32(new U(g(1.)).xs.length);'),
  },
  {
    id: 'dropped-value/the length of a uniform element',
    source: program('declare const us: uniform<array<O, 2>>;', 'a.n += f32(us[at()].ys.length);'),
  },
  {
    id: 'dropped-value/the length of an element with atomics',
    source: program(
      'declare const cs: storage<array<array<atomic<u32>, 4>, 2>, "read_write">;',
      'a.n += f32(cs[at()].length);',
    ),
  },
  {
    id: 'dropped-value/the length of a storage element',
    source: program('declare const os: storage<O[]>;', 'a.n += f32(os[at()].ys.length);'),
  },
];
