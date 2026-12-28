// Verifies: Rule 11.11 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import {
  loadModules,
  resolveSecondModule,
  secondModuleOf,
  secondModuleText,
} from './vite-second-modules.js';

const PATH = '/app/a.shade.ts';
const FACE = { diagnostics: [], files: [] };

describe('the second modules of a shader file', () => {
  it.each([
    ['typeshade-gl', 'gl'],
    ['typeshade-cpu', 'cpu'],
    ['typeshade-load', 'load'],
    ['typeshade-load-gl', 'loadGl'],
  ] as const)('resolves and names ?%s', (query, module) => {
    const id = resolveSecondModule(`./a.shade.ts?${query}`, '/app/a.shade.ts?typeshade-load');
    expect(id).toBe(`${PATH}?${query}`);
    expect(secondModuleOf(id!)).toBe(module);
    expect(secondModuleOf(PATH)).toBeUndefined();
  });

  it('names the two modules of the load form as it resolves them', () => {
    const { loadModule, loadGlModule } = loadModules(PATH);
    expect(secondModuleOf(resolveSecondModule(loadModule!, PATH)!)).toBe('load');
    expect(secondModuleOf(resolveSecondModule(loadGlModule!, PATH)!)).toBe('loadGl');
  });

  it('gives the whole manifest for the load form of a program with no GLSL', () => {
    expect(secondModuleText(FACE, 'load', PATH)).toBe('export { default } from "./a.shade.ts";\n');
  });
});
