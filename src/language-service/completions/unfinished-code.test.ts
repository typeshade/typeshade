import { describe, expect, it } from 'bun:test';
import { createTypeshadeLanguageService } from '../service.js';

const URI = '/w/a.shade.ts';

function labelsAt(marked: string): string[] {
  const source = `"use typeshade";\n${marked}`;
  const offset = source.indexOf('@@');
  const service = createTypeshadeLanguageService();
  service.openDocument(URI, source.replace('@@', ''));
  return service.getCompletions(URI, service.positionAt(URI, offset)).map((i) => i.label);
}

const inSwitch = (body: string): string =>
  `function f(v: "x" | "y", k: f32): f32 { switch (v) { ${body} } return 1.; }`;

describe('completions in a switch over a union of literals', () => {
  it.each([
    ['an empty body', inSwitch('@@'), ['case', 'default']],
    ['the first letter of a case', inSwitch('c@@'), ['case', 'default']],
    ['after a case', inSwitch('case "x": return 1.; @@'), ['case', 'default', 'return']],
    ['a value in a case', inSwitch('case "x": return @@'), ['k', 'v', 'sin']],
    ['an argument in a case', inSwitch('case "x": return sin(@@);'), ['k', 'v', 'sin']],
    ['a local of the case', inSwitch('case "x": const q = 1.; return q + @@;'), ['q', 'k']],
    ['a block in a case', inSwitch('case "x": { const q = 1.; @@ break; }'), ['q', 'k']],
    [
      'after the switch',
      `function f(v: "x" | "y", k: f32): f32 { switch (v) { case "x": return 1.; } @@ }`,
      ['return', 'k'],
    ],
    [
      'a switch in a case of another',
      inSwitch('case "x": switch (v) { case "x": @@ }'),
      ['k', 'break'],
    ],
    [
      'an enum',
      'enum M { A, B }\nfunction f(v: M, k: f32): f32 { switch (v) { case M.A: return @@ } return 1.; }',
      ['k', 'M'],
    ],
    [
      'the key of a union of objects',
      `type S = { kind: "a"; r: f32 } | { kind: "b"; s: f32 };
function f(v: S, k: f32): f32 { switch (v.kind) { case "a": return @@ } return 1.; }`,
      ['k', 'v'],
    ],
    [
      'whole numbers',
      'function f(v: 1 | 2, k: f32): f32 { switch (v) { case 1: return @@ } return 1.; }',
      ['k', 'v'],
    ],
  ])('%s', (_, source, wanted) => {
    expect(labelsAt(source)).toEqual(expect.arrayContaining(wanted));
  });

  it('a case offers the literals that no case has yet', () => {
    const labels = labelsAt(inSwitch('case "x": return 1.; case @@: return 2.;'));
    expect(labels).toContain('"y"');
    expect(labels).not.toContain('"x"');
  });

  it('a member after a dot keeps the member that the case names', () => {
    const labels = labelsAt(`type S = { kind: "a"; r: f32 } | { kind: "b"; s: f32 };
function f(v: S): f32 { switch (v.kind) { case "a": return v.@@ } return 1.; }`);
    expect(labels).toContain('r');
    expect(labels).not.toContain('s');
  });

  it('leaves the document as it was', () => {
    const source = `"use typeshade";\n${inSwitch('case "x": return ')}`;
    const service = createTypeshadeLanguageService();
    service.openDocument(URI, source);
    const before = service.getDiagnostics(URI);
    const offset = source.indexOf('return ') + 'return '.length;
    service.getCompletions(URI, service.positionAt(URI, offset));
    expect(service.getDiagnostics(URI)).toEqual(before);
  });
});

describe('completions in an import that is not finished', () => {
  it.each(['import @@', 'import f@@', 'import { @@', 'const x = 1.;\nimport @@'])(
    '%s',
    (source) => {
      expect(labelsAt(source).length).toBeGreaterThan(0);
    },
  );
});

describe('completions in a word at the end of the file', () => {
  it.each(['expo@@rt', 'expo@@rt ', 'const x = 1.;\nexpo@@rt '])('%s', (source) => {
    expect(labelsAt(source)).toContain('export');
  });
});
