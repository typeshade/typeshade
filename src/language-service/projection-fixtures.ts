import { createTypeshadeLanguageService } from './service.js';

export const SOURCE = `"use typeshade";
class Frame { time: f32; scale: f32; }
declare const frame: uniform<Frame>;
function tint(c: vec2): f32 { return c.x; }
@fragment export function fs(p: builtin<"position">): vec4 {
  const uv = p.xy * frame.scale; const bad: i32 = 1.5;
  const t = tint(uv) + uv.x;
  return vec4(uv.x, uv.y, t, 1);
}
`;

export const LINES = SOURCE.split('\n');

export const at = (line: number, text: string, plus = 0) => ({
  line,
  character: LINES[line]!.indexOf(text) + plus,
});

export function open(src = SOURCE) {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.shade.ts', src);
  return service;
}
