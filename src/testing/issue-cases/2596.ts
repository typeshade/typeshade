import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    otherField: {
      source: `"use typeshade";
class C { n: f32 = 1.; hits: f32 = 0.; tick(): f32 { this.hits += 1.; return this.hits; } }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  const c = new C();
  if (uv.x > 0.6) { return vec4(0.); }
  if (c.tick() > 0.) { const b = c.n * uv.y; return vec4(dpdx(b), b, 0., 1.); }
  return vec4(0.);
}`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8052'], editor: ['typeshade TS8052'] },
    },
    otherElement: {
      source: `"use typeshade";
class C { n: f32 = 1.; hits: f32 = 0.; tick(): f32 { this.hits += 1.; return this.hits; } }
@fragment export function fs(uv: location<0, vec2>): location<0, vec4> {
  const a: array<C, 2> = [new C(), new C()];
  if (uv.x > 0.6) { return vec4(0.); }
  if (a[0].tick() > 0.) { const b = a[1].n * uv.y; return vec4(dpdx(b), b, 0., 1.); }
  return vec4(0.);
}`,
      want: { refused: [] },
      now: { compiler: ['typeshade TS8052'], editor: ['typeshade TS8052'] },
    },
  },
} satisfies IssueCase;
