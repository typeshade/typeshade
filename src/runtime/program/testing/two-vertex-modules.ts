export const POSITION = 'vec4(f32(i % 2) * 4. - 1., f32(i / 2) * 4. - 1., 0, 1)';
const HEAD = `"use typeshade";
@vertex export function vb(i: builtin<"vertex_index">): builtin<"position"> { return ${POSITION}; }
`;

export const ISSUE = `${HEAD}interface O { p: builtin<"position">; z: location<0, f32>; y: location<1, f32>; }
@vertex export function va(i: builtin<"vertex_index">): O { return { p: ${POSITION}, z: 0.25, y: 0.75 }; }
@fragment export function fs(y: location<0, f32>): vec4 { return vec4(y, 0., 0., 1.); }
`;

export const SECOND = `${HEAD}interface O { p: builtin<"position">; x: location<0, f32>; x0: location<1, f32>; }
@vertex export function va(i: builtin<"vertex_index">): O { return { p: ${POSITION}, x: 0.25, x0: 0.75 }; }
interface S { x: builtin<"position">; }
@fragment export function fs(s: S, x: location<1, f32>): vec4 { return vec4(x, s.x.w, 0., 1.); }
`;

export const LEGIT = `"use typeshade";
interface A { p: builtin<"position">; a: location<0, f32>; }
interface B { p: builtin<"position">; b: location<0, f32>; }
@vertex export function va(i: builtin<"vertex_index">): A { return { p: ${POSITION}, a: 0.25 }; }
@vertex export function vb(i: builtin<"vertex_index">): B { return { p: ${POSITION}, b: 0.75 }; }
@fragment export function fa(a: location<0, f32>): vec4 { return vec4(a, 0., 0., 1.); }
@fragment export function fb(b: location<0, f32>): vec4 { return vec4(b, 0., 0., 1.); }
`;

export const TYPED = `"use typeshade";
interface A { p: builtin<"position">; a: location<0, f32>; }
interface B { p: builtin<"position">; a: location<0, vec2>; }
@vertex export function va(i: builtin<"vertex_index">): A { return { p: ${POSITION}, a: 0.25 }; }
@vertex export function vb(i: builtin<"vertex_index">): B { return { p: ${POSITION}, a: vec2(0.5) }; }
@fragment export function fa(a: location<0, f32>): vec4 { return vec4(a, 0., 0., 1.); }
`;

export function sampled(vs: string, fs: string, type = 'f32', vertices: 1 | 2 = 2): string {
  const slot = (options: string): string =>
    `location<0, ${type}${options === '' ? '' : `, { interpolate: ${options} }`}>`;
  const other =
    vertices === 1
      ? ''
      : `@vertex export function vb(i: builtin<"vertex_index">): builtin<"position"> { return ${POSITION}; }\n`;
  return `"use typeshade";
interface O { p: builtin<"position">; a: ${slot(vs)}; }
${other}@vertex export function va(i: builtin<"vertex_index">): O { return { p: ${POSITION}, a: ${type}(1) }; }
@fragment export function fs(a: ${slot(fs)}): vec4 { return vec4(f32(a), 0., 0., 1.); }
`;
}

export function retyped(out: string, into: string): string {
  return `${HEAD}interface O { p: builtin<"position">; a: location<0, ${out}>; }
@vertex export function va(i: builtin<"vertex_index">): O { return { p: ${POSITION}, a: ${out}(1) }; }
@fragment export function fs(a: location<0, ${into}>): vec4 { return vec4(f32(a), 0., 0., 1.); }
`;
}
