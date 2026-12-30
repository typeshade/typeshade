export const UNCALLED = 'return vec4(uv, 1., 1.);';

export const shader = (declarations: string, body: string): string =>
  `"use typeshade";\n${declarations}\n@fragment export function fs(uv: location<0, vec2>): vec4 {\n${body}\n}\n`;
