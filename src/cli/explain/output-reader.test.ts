import { describe, expect, it } from 'bun:test';
import { outputReader } from './output-reader.js';

describe('the fragment shader that reads each output (change 0232, rule 15)', () => {
  it('refuses to leave an output out', () => {
    const vertex = 'out vec2 uv;\nsmooth centroid out vec3 n;\nnoperspective out vec4 c;\n';
    expect(outputReader(vertex.replace('noperspective ', ''), 3)).toContain('in vec4 c;');
    expect(() => outputReader(vertex, 3)).toThrow('1 of its outputs cannot be read');
  });
});
