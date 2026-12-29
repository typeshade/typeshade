import type { IssueCase } from '../issue-cases.js';

export default {
  forms: {
    component: {
      source: `"use typeshade";
class Ray { static DIR = vec3(1.) * 2.; reach: f32 = 1.; }
export function f(): f32 { return Ray.DIR.x; }`,
      call: { fn: 'f', args: [] },
      want: 2,
      now: { compiler: [], editor: ['typescript 2339'] },
      wantByReading: 'TypeScript has no vec3: each component of vec3(1.) * 2. is 2.',
    },
    dotArgument: {
      source: `"use typeshade";
class Ray { static DIR = vec3(1.) * 2.; reach: f32 = 1.; }
export function f(): f32 { return dot(Ray.DIR, vec3(1.)); }`,
      call: { fn: 'f', args: [] },
      want: 6,
      now: { compiler: [], editor: ['typescript 2769'] },
      wantByReading: 'TypeScript has no vec3: the dot of (2,2,2) and (1,1,1) is 6.',
    },
    vec4Argument: {
      source: `"use typeshade";
class Ray { static DIR = vec3(1.) * 2.; reach: f32 = 1.; }
export function f(): f32 { return vec4(Ray.DIR, 1.).y; }`,
      call: { fn: 'f', args: [] },
      want: 2,
      now: { compiler: [], editor: ['typescript 2769'] },
      wantByReading: 'TypeScript has no vec4: the second component is that of DIR, which is 2.',
    },
  },
} satisfies IssueCase;
