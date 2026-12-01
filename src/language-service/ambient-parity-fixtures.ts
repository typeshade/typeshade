import { compileTsSource } from '../compiler/ts/source-file.js';

export const compilerRefusal = (source: string): string | null => {
  const d = compileTsSource(source).diagnostics.filter((x) => x.category === 'error');
  return d.length === 0 ? null : `${d[0]!.code}: ${d[0]!.message}`;
};

export const FS = (decl: string, body: string): string => `"use typeshade"
${decl}
@fragment export function fs(uv: location<0, vec2>): vec4 {
${body}
}
`;

export const OPT = (body: string): string =>
  FS(`function run(v: f32 | undefined): f32 { ${body} }`, '  return vec4(run(uv.x), 0., 0., 1.)');
