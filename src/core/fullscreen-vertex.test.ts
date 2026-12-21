import { describe, expect, it } from 'bun:test';
import {
  FULLSCREEN_VERTEX_GLSL,
  FULLSCREEN_VERTEX_NAME,
  FULLSCREEN_VERTEX_WGSL,
} from './fullscreen-vertex.js';

describe('the fullscreen vertex the runtime supplies', () => {
  it('is a WGSL vertex entry of the stated name that writes the position only', () => {
    expect(FULLSCREEN_VERTEX_WGSL).toContain(`@vertex fn ${FULLSCREEN_VERTEX_NAME}(`);
    expect(FULLSCREEN_VERTEX_WGSL).toContain('-> @builtin(position) vec4<f32>');
    expect(FULLSCREEN_VERTEX_WGSL).not.toContain('@location');
  });

  it('is a GLSL ES 3.00 vertex stage that writes gl_Position only', () => {
    expect(FULLSCREEN_VERTEX_GLSL.startsWith('#version 300 es')).toBe(true);
    expect(FULLSCREEN_VERTEX_GLSL).toContain('gl_Position');
    expect(FULLSCREEN_VERTEX_GLSL).not.toMatch(/\bout\b/);
  });
});
