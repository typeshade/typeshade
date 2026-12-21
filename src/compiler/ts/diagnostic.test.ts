import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../testing/both-halves.js';
import { TS_CODES } from './codes.js';

const HEAD = '"use typeshade";\nexport function f(x: f32): f32 {\n  return x;\n}\n';

const HOSTILE = '"a }; globalThis.__X = 1; export { __ts_x0 as b"';

const refusal = (written: string): string =>
  `An export under a string name, ${written}, is not supported yet: name the export with an identifier, as in "export { f as g }".`;

describe('an export under a string name is refused, never written into generated text', () => {
  it.each([
    ['text that is no identifier', '"any text"'],
    ['text that closes the export list', HOSTILE],
    ['text that is an identifier', '"g"'],
  ])('refuses %s in both halves', (_, name) => {
    const halves = bothRefuse(
      `${HEAD}export { f as ${name} };\n`,
      TS_CODES.UNSUPPORTED,
      refusal(name),
    );
    expect(halves.result.wgsl).toBeUndefined();
  });

  it('takes an identifier and a keyword as the name of an export', () => {
    const halves = bothTake(`${HEAD}export { f as g, f as class };\n`);
    expect(halves.compiler).toEqual([]);
  });
});
