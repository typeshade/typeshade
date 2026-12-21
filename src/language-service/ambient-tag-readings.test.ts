// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { SHADE_DTS } from './ambient.js';
import { docOfDeclaration } from './ambient-function-docs.js';
import { TypeshadeHost } from './host.js';

const FILE = '/readings.shade.ts';
const CALLS = ['mix', 'normalize', 'clamp', 'dot', 'abs', 'vec3', 'select', 'atomicAdd'] as const;
const SOURCE = [
  '"use typeshade";',
  'declare const counter: storage<atomic<u32>, "read_write">;',
  'function f(n: vec3, k: f32): vec3 {',
  '  const a = mix(n, n, 0.5)',
  '  const b = normalize(a)',
  '  const c = clamp(k, 0., 1.)',
  '  const d = dot(n, n)',
  '  const e = abs(k)',
  '  const g = vec3(c, d, e)',
  '  const h = select(g, b, true)',
  '  atomicAdd(counter, 1)',
  '  return h',
  '}',
  '',
].join('\n');

const host = new TypeshadeHost({ ambientLib: SHADE_DTS });
host.openDocument(FILE, SOURCE);
const languageService = ts.createLanguageService(host, ts.createDocumentRegistry());
const projection = host.projectionOf(FILE)!;
const checker = languageService.getProgram()!.getTypeChecker();
const projected = (needle: string, plus: number): number =>
  projection.toProjected(SOURCE.indexOf(needle) + plus);

const callOf = (name: string): ts.CallExpression => {
  const file = languageService.getProgram()!.getSourceFile(FILE)!;
  const found: ts.CallExpression[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === name) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found[0]!;
};

const textOf = (parts: readonly ts.SymbolDisplayPart[] | undefined): string =>
  (parts ?? []).map((p) => p.text).join('');

const afterName = (tag: ts.JSDocTagInfo): string => {
  const parts = tag.text ?? [];
  const at = parts.findIndex((p) => p.kind === 'parameterName');
  return textOf(at < 0 ? parts : parts.slice(at + 1)).trim();
};

const linksOf = (tags: readonly ts.JSDocTagInfo[]): { url: string; text: string }[] =>
  tags
    .filter((t) => t.name === 'see')
    .map((t) => {
      const linkText = (t.text ?? []).find((p) => p.kind === 'linkText')!.text;
      const [url = '', ...text] = linkText.split(/\s+/);
      return { url, text: text.join(' ') };
    });

describe("TypeScript's readings of the tags of a function declaration", () => {
  for (const name of CALLS) {
    describe(name, () => {
      const call = callOf(name);
      const signature = checker.getResolvedSignature(call)!;
      const declared = docOfDeclaration(signature.declaration as ts.FunctionDeclaration);
      const quick = languageService.getQuickInfoAtPosition(FILE, projected(`${name}(`, 1))!;
      const help = languageService.getSignatureHelpItems(
        FILE,
        projected(`${name}(`, name.length + 1),
        {
          triggerReason: undefined,
        } as never,
      )!;
      const readings: [string, readonly ts.JSDocTagInfo[]][] = [
        ['getQuickInfoAtPosition', quick.tags ?? []],
        ['getSignatureHelpItems', help.items[help.selectedItemIndex]!.tags],
        ['getJsDocTags', signature.getJsDocTags(checker)],
      ];

      it.each(readings)('%s reads no text that starts with a dash', (_, tags) => {
        expect(tags.length).toBeGreaterThan(0);
        for (const tag of tags) {
          expect(tag.name === 'param' ? afterName(tag) : textOf(tag.text).trim()).not.toMatch(/^-/);
        }
      });

      it.each(readings)('%s gives each @see the url and the text of its link node', (_, tags) => {
        expect(declared.see.length).toBeGreaterThan(0);
        expect(linksOf(tags)).toEqual(declared.see);
      });
    });
  }
});
