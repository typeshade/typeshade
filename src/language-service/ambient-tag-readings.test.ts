// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import type { CallExpression, FunctionDeclaration, Node } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import type { JSDocTagInfo } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { seeLinksOf } from '../testing/ambient-function-docs.js';
import { inAmbientProgram } from '../testing/ambient-program.js';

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

interface Reading {
  readonly seeOfDeclarations: readonly { url: string; text: string }[];
  readonly tagsOf: Record<string, readonly JSDocTagInfo[]>;
}

const readings = inAmbientProgram(SOURCE, FILE, (view) => {
  const file = view.sourceFile(FILE)!;
  const found: CallExpression[] = [];
  const visit = (node: Node): void => {
    if (isCallExpression(node)) found.push(node);
    node.forEachChild(visit);
  };
  visit(file);
  return new Map(
    CALLS.map((name): [string, Reading] => {
      const call = found.find((c) => c.expression.getText(file) === name)!;
      const declaration = view.checker
        .getResolvedSignature(call)!
        .declaration!.resolve(view.project) as FunctionDeclaration;
      const symbol = view.checker.getSymbolOfDeclaration(declaration);
      const seeOfDeclarations = symbol.declarations
        .flatMap((handle) => handle.resolve(view.project) ?? [])
        .flatMap(seeLinksOf);
      return [
        name,
        {
          seeOfDeclarations,
          tagsOf: {
            getJsDocTagsOfSymbol: view.checker.getJsDocTagsOfSymbol(symbol),
            'Symbol.getJsDocTags': symbol.getJsDocTags(view.checker),
          },
        },
      ];
    }),
  );
});

const afterName = (tag: JSDocTagInfo): string => (tag.text ?? '').replace(/^\S+\s*/, '').trim();

const LINK = /^\{@link\s+(\S+)\s*\|?\s*([^}]*)\}$/;

const linksOf = (tags: readonly JSDocTagInfo[]): { url: string; text: string }[] =>
  tags
    .filter((t) => t.name === 'see')
    .map((t) => {
      const [, url = '', text = ''] = LINK.exec(t.text ?? '') ?? [];
      return { url, text: text.trim() };
    });

describe("TypeScript's readings of the tags of a function declaration", () => {
  for (const name of CALLS) {
    describe(name, () => {
      const reading = readings.get(name)!;

      it.each(Object.entries(reading.tagsOf))(
        '%s reads no text that starts with a dash',
        (_, tags) => {
          expect(tags.length).toBeGreaterThan(0);
          for (const tag of tags) {
            expect(tag.name === 'param' ? afterName(tag) : (tag.text ?? '').trim()).not.toMatch(
              /^-/,
            );
          }
        },
      );

      it.each(Object.entries(reading.tagsOf))(
        '%s gives the @see of every declaration the url and the text of its link node, in order',
        (_, tags) => {
          expect(reading.seeOfDeclarations.length).toBeGreaterThan(0);
          expect<unknown>(linksOf(tags)).toEqual(reading.seeOfDeclarations);
        },
      );
    });
  }
});
