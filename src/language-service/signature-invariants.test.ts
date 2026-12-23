import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../testing/both-halves.js';
import { createTypeshadeLanguageService } from './service.js';

const STAGE_CALL =
  '"use typeshade";\nexport const vs = vertex(function vs(i: u32): vec4 {\n' +
  '  return vec4(1., 0., 0., 1.)\n});\n';

const OWN_FUNCTION =
  '"use typeshade";\nfunction fragment(x: f32): f32 {\n  return x\n}\n' +
  'export function f(): f32 {\n  return fragment(1.)\n}\n';

function helpAt(source: string, needle: string, shift: number) {
  const service = createTypeshadeLanguageService();
  service.openDocument('a.ts', source);
  return service.getSignatureHelp(
    'a.ts',
    service.positionAt('a.ts', source.indexOf(needle) + shift),
  );
}

describe('getSignatureHelp for a stage call', () => {
  it('offers no signature inside a stage call, which both halves refuse', () => {
    bothRefuse(
      STAGE_CALL,
      'TS8028',
      'a stage is an attribute on the function declaration: write "@vertex export function vs(…)", or run "typeshade migrate" (change 0130)',
    );
    expect(helpAt(STAGE_CALL, 'function vs', 0)).toBeUndefined();
    expect(helpAt(STAGE_CALL, 'vertex(', 'vertex('.length)).toBeUndefined();
  });

  it('shows the signature of a function of the file that has the name of a stage', () => {
    bothTake(OWN_FUNCTION);
    const help = helpAt(OWN_FUNCTION, '(1.)', 1);
    expect(help?.signatures.map((s) => s.label)).toEqual(['fragment(x: f32): f32']);
    expect(help?.activeParameter).toBe(0);
  });

  it('shows a signature inside an ordinary call that is no stage call', () => {
    const source = '"use typeshade";\nexport function f(): f32 {\n  return max(1., 2.)\n}\n';
    expect(helpAt(source, '1., 2.', 0)?.signatures.length).toBeGreaterThan(0);
  });

  it('shows the signature of a stage attribute written as a call', () => {
    const source =
      '"use typeshade";\n@compute([8])\nexport function cs(g: builtin<"global_invocation_id">) {\n}\n';
    const help = helpAt(source, '[8]', 1);
    expect(help?.signatures.length).toBeGreaterThan(0);
  });
});
