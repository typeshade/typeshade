// Verifies: Rule 12.7 (docs/language-design.md; traced in reqs/).

import { describe, expect, it } from 'bun:test';
import {
  DECLARATION_FAMILIES,
  declarationFamily,
  docOfDeclaration,
  functionDeclarations,
} from '../testing/ambient-function-docs.js';
import { FUNCTION_DOCS } from './docs.js';
import { FORM_TEXT_FAMILIES } from './docs/form-texts/index.js';

const declarations = functionDeclarations();

describe('each function declaration of the ambient library carries its TSDoc', () => {
  it('declares every documented name', () => {
    const names = new Set(declarations.map((d) => d.name!.text));
    expect(Object.keys(FUNCTION_DOCS).filter((n) => !names.has(n))).toEqual([]);
    expect(declarations.length).toBeGreaterThan(400);
  });

  it('has a summary, one @param for each parameter, @returns, and a @see with a link', () => {
    const problems: string[] = [];
    for (const node of declarations) {
      const doc = docOfDeclaration(node);
      const at = `${doc.name} (${node.parameters.map((p) => p.name.getText()).join(', ')})`;
      if (doc.summary === '') problems.push(`${at}: no summary`);
      const names = node.parameters.map((p) => p.name.getText());
      if (doc.params.map((p) => p.name).join() !== names.join())
        problems.push(`${at}: @param ${doc.params.map((p) => p.name).join()}`);
      if (doc.params.some((p) => p.text === '')) problems.push(`${at}: an empty @param`);
      const returnsValue = node.type?.getText() !== 'void';
      if (returnsValue && (doc.returns ?? '') === '') problems.push(`${at}: no @returns`);
      if (!returnsValue && doc.returns !== undefined) problems.push(`${at}: @returns of void`);
      if (doc.see.length === 0 || doc.see.some((l) => !l.url.startsWith('https://')))
        problems.push(`${at}: no @see with a link`);
      const typeParams = (node.typeParameters ?? []).map((p) => p.name.text);
      if (doc.typeParams.map((p) => p.name).join() !== typeParams.join())
        problems.push(`${at}: @typeParam ${doc.typeParams.map((p) => p.name).join()}`);
    }
    expect(problems).toEqual([]);
  });

  it('names no parameter aN and no type parameter PN', () => {
    const found = declarations.flatMap((node) => [
      ...node.parameters.map((p) => p.name.getText()),
      ...(node.typeParameters ?? []).map((p) => p.name.text),
    ]);
    expect(found.filter((n) => /^(a\d+|P\d+)$/.test(n))).toEqual([]);
  });

  it('writes no line of a signature longer than 100 columns', () => {
    const long = declarations.flatMap((node) =>
      node
        .getText()
        .split('\n')
        .filter((line) => line.length > 100)
        .map((line) => `${node.name!.text}: ${line.slice(0, 60)}`),
    );
    expect(long).toEqual([]);
  });
});

const MINIMAL_PARAM = /^The `\w+` argument\.$/;
const MINIMAL_TYPE_PARAM = /^(A type|The type of `\w+`)[.:]/;
const MINIMAL_RETURNS = /^The result(, of type `[^`]+`)?\.$/;

const MINIMAL_BEFORE_BATCH_3 = {
  atomic: { declarations: 13, params: 26, typeParams: 11, returns: 10 },
  constructor: { declarations: 358, params: 613, typeParams: 35, returns: 333 },
  extension: { declarations: 14, params: 20, typeParams: 11, returns: 11 },
  packing: { declarations: 32, params: 32, typeParams: 0, returns: 32 },
  'specification builtin': {
    declarations: 255,
    params: 384,
    typeParams: 202,
    returns: 256,
  },
  subgroup: { declarations: 38, params: 47, typeParams: 34, returns: 38 },
  texture: { declarations: 66, params: 230, typeParams: 29, returns: 63 },
};

describe('the minimal texts that batch 3 replaces', () => {
  const counts: Record<
    string,
    {
      declarations: number;
      params: number;
      typeParams: number;
      returns: number;
    }
  > = {};
  for (const family of DECLARATION_FAMILIES)
    counts[family] = { declarations: 0, params: 0, typeParams: 0, returns: 0 };
  for (const node of declarations) {
    const doc = docOfDeclaration(node);
    const count = counts[declarationFamily(doc.name)]!;
    count.declarations++;
    count.params += doc.params.filter((p) => MINIMAL_PARAM.test(p.text)).length;
    count.typeParams += doc.typeParams.filter((p) => MINIMAL_TYPE_PARAM.test(p.text)).length;
    count.returns += doc.returns !== undefined && MINIMAL_RETURNS.test(doc.returns) ? 1 : 0;
  }

  it('are counted by family, and a family with form texts has none', () => {
    const expected = Object.fromEntries(
      Object.entries(MINIMAL_BEFORE_BATCH_3).map(([family, before]) => [
        family,
        Object.keys(FORM_TEXT_FAMILIES[family] ?? {}).length > 0
          ? {
              declarations: before.declarations,
              params: 0,
              typeParams: 0,
              returns: 0,
            }
          : before,
      ]),
    );
    expect(counts).toEqual(expected);
  });
});

describe('the @remarks of a function declaration', () => {
  const withRemarks = declarations.map(docOfDeclaration).filter((d) => d.remarks !== undefined);

  it('are many, so the checks below are not vacuous', () => {
    expect(withRemarks.length).toBeGreaterThan(250);
  });

  it('start with their label, which names the function', () => {
    const wrong = withRemarks.filter(
      (d) =>
        !d.remarks!.startsWith(`WGSL specification, § \`${d.name}\`:`) &&
        !d.remarks!.startsWith(`WGSL specification, § \`${d.name}\`, adapted (parameter names):`),
    );
    expect(wrong.map((d) => d.name)).toEqual([]);
  });

  it('follow @returns, where the function returns a value', () => {
    const wrong = withRemarks.filter(
      (d) => d.returns !== undefined && d.tagOrder[d.tagOrder.indexOf('remarks') - 1] !== 'returns',
    );
    expect(wrong.map((d) => d.name)).toEqual([]);
  });

  it('come before every @see', () => {
    const wrong = withRemarks.filter(
      (d) => d.tagOrder.indexOf('remarks') > d.tagOrder.indexOf('see'),
    );
    expect(wrong.map((d) => d.name)).toEqual([]);
  });
});
