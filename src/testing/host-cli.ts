import { runCommand, shader, type Files, type Ran } from './results-cli.js';

export const LINE = shader(`declare function hostProject(position: vec2): vec4;
interface VsOut {
  position: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex
export function vs(corner: location<0, vec2>): VsOut {
  return { position: hostProject(corner), uv: corner };
}
@fragment
export function fs(input: VsOut): location<0, vec4> {
  return vec4(input.uv, 0, 1);
}
`);

export const HOST = shader(`export function hostProject(position: vec2): vec4 {
  return vec4(position * 0.01, 0, 1);
}
`);

export const at = (files: Files): Files =>
  Object.fromEntries(Object.entries(files).map(([name, text]) => [`/p/${name}`, text]));

export const results = (files: Files, ...argv: readonly string[]): Ran =>
  runCommand(['results', ...argv], at(files));

export const hosted = (host: string, source: string, ...more: readonly string[]): Ran =>
  results(
    { 'a.shade.ts': shader(source), 'host.shade.ts': shader(host) },
    '--host',
    'host.shade.ts',
    ...more,
    'a.shade.ts',
  );
