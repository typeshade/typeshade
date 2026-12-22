import { isIdentifier, isInterfaceDeclaration } from 'typescript/ast/is';
import type { Declaration } from 'typescript/ast';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { describe, it, expect } from 'bun:test';
import { SHADE_DTS } from './ambient.js';
import {
  FUNCTION_DOCS,
  CONSTANT_DOCS,
  ATTRIBUTE_DOCS,
  MATH_MEMBER_DOCS,
  DOCUMENTED_FUNCTION_NAMES,
  DOCUMENTED_CONSTANT_NAMES,
  DOCUMENTED_MATH_MEMBER_NAMES,
  TYPE_DOCS,
  DOCUMENTED_TYPE_NAMES,
} from './docs.js';
import { SUPPORTED_TYPE_NAMES } from '../compiler/ts/type-map.js';

describe('ambient lib JSDoc', () => {
  it('every declare function line in SHADE_DTS is preceded by a JSDoc line ending in */', () => {
    const lines = SHADE_DTS.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (
        line.startsWith('declare const') &&
        (line.includes('Tag: unique symbol') || line === 'declare const Math: MathObject')
      ) {
        continue;
      }
      if (
        line.startsWith('declare function') ||
        (line.startsWith('declare const') && !line.includes('Tag'))
      ) {
        expect(
          i > 0 && lines[i - 1].trim().endsWith('*/'),
          `Line ${i + 1} ("${line}") should be preceded by JSDoc block ending with */`,
        ).toBe(true);
      }
    }
  });

  it('every member line inside interface MathObject is preceded by a JSDoc line', () => {
    const lines = SHADE_DTS.split('\n');
    let inMathObject = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes('interface MathObject')) {
        inMathObject = true;
        continue;
      }
      if (inMathObject && line === '}') {
        break;
      }
      if (inMathObject) {
        const trimmed = line.trim();
        if (trimmed && trimmed !== '{' && !trimmed.startsWith('*') && !trimmed.startsWith('/**')) {
          let foundJSDocEnd = false;
          for (let j = i - 1; j >= 0; j--) {
            const prevLine = lines[j].trim();
            if (prevLine.endsWith('*/')) {
              foundJSDocEnd = true;
              break;
            }
            if (!prevLine.startsWith('*') && !prevLine.startsWith('/**')) {
              break;
            }
          }
          expect(
            foundJSDocEnd,
            `Line ${i + 1} ("${trimmed}") in MathObject should be preceded by JSDoc block`,
          ).toBe(true);
        }
      }
    }
  });

  it('MATH_MEMBER_DOCS has a row for every member of MathObject, and for no name it lacks', () => {
    const source = parseSourceFile('shade.d.ts', SHADE_DTS);
    const members = new Set<string>();
    for (const statement of source.statements) {
      if (!isInterfaceDeclaration(statement) || statement.name.text !== 'MathObject') continue;
      for (const member of statement.members) {
        const name = getNameOfDeclaration(member as Declaration);
        if (name !== undefined && isIdentifier(name)) members.add(name.text);
      }
    }
    expect(members.size).toBeGreaterThan(30);
    expect([...members].sort()).toEqual([...DOCUMENTED_MATH_MEMBER_NAMES].sort());
  });

  it('FUNCTION_DOCS keys match declare function names in SHADE_DTS', () => {
    const functionNameRegex = /declare function (\w+)[\(<]/g;
    const declaredNames = new Set<string>();
    let match;
    while ((match = functionNameRegex.exec(SHADE_DTS)) !== null) {
      declaredNames.add(match[1]);
    }

    for (const name of DOCUMENTED_FUNCTION_NAMES) {
      expect(
        declaredNames.has(name),
        `Function ${name} in FUNCTION_DOCS but not declared in SHADE_DTS`,
      ).toBe(true);
    }

    const attributeDecorators = new Set(Object.keys(ATTRIBUTE_DOCS));
    for (const name of declaredNames) {
      if (!attributeDecorators.has(name)) {
        expect(
          DOCUMENTED_FUNCTION_NAMES.includes(name),
          `Function ${name} is declared in SHADE_DTS but not in FUNCTION_DOCS`,
        ).toBe(true);
      }
    }
  });

  it('CONSTANT_DOCS covers every language constant', () => {
    const expectedConstants = ['TAU'];
    for (const name of expectedConstants) {
      expect(
        DOCUMENTED_CONSTANT_NAMES.includes(name),
        `Constant ${name} should be in CONSTANT_DOCS`,
      ).toBe(true);
    }
  });

  const hasQuestionMarkOutsideCode = (doc: string): boolean =>
    doc.replace(/`[^`]*`/g, '').includes('?');

  it('a question mark counts outside a code span only', () => {
    expect(hasQuestionMarkOutsideCode('Is it set?')).toBe(true);
    expect(hasQuestionMarkOutsideCode('Write `a ? b : c` to pick one.')).toBe(false);
    expect(hasQuestionMarkOutsideCode('Write `a ? b : c` to pick one?')).toBe(true);
  });

  it('JSDoc text ends with a period, is at most three sentences, has no em/en dash', () => {
    const allDocs = [
      ...Object.values(FUNCTION_DOCS),
      ...Object.values(CONSTANT_DOCS),
      ...Object.values(ATTRIBUTE_DOCS),
      ...Object.values(MATH_MEMBER_DOCS),
    ];

    for (const doc of allDocs) {
      if (!doc) continue;
      expect(doc.endsWith('.'), `Doc should end with period: "${doc}"`).toBe(true);

      expect(
        !doc.includes('—') && !doc.includes('–'),
        `Doc should not contain em or en dash: "${doc}"`,
      ).toBe(true);

      expect(!doc.includes('*/'), `Doc should not contain '*/': "${doc}"`).toBe(true);

      expect(
        !hasQuestionMarkOutsideCode(doc),
        `Doc should not contain question mark: "${doc}"`,
      ).toBe(true);

      const sentenceCount = doc.split('. ').length;
      expect(sentenceCount <= 3, `Doc should have at most 3 sentences: "${doc}"`).toBe(true);
    }
  });
});

describe('TYPE_DOCS: every matrix name the compiler takes has a row', () => {
  const MATRIX_NAMES = SUPPORTED_TYPE_NAMES.filter((n) => /^mat\d/.test(n));

  it('the compiler takes all twenty-one, so the check below is not vacuous', () => {
    expect([...MATRIX_NAMES].sort()).toEqual(
      [
        ...[2, 3, 4].flatMap((c) => [2, 3, 4].map((r) => `mat${c}x${r}f`)),
        'mat2',
        'mat2x2',
        'mat2x3',
        'mat2x4',
        'mat3',
        'mat3x2',
        'mat3x3',
        'mat3x4',
        'mat4',
        'mat4x2',
        'mat4x3',
        'mat4x4',
      ].sort(),
    );
  });

  it('each one has a documented row naming its shape', () => {
    const missing = MATRIX_NAMES.filter((n) => TYPE_DOCS[n] === undefined);
    expect(missing).toEqual([]);
    for (const n of MATRIX_NAMES) {
      const [, c, r] = /^mat(\d)(?:x(\d)f?)?$/.exec(n)!;
      expect(TYPE_DOCS[n], n).toContain(`${c}x${r ?? c} matrix`);
    }
  });

  it('each row reads like the rest of the table', () => {
    for (const n of MATRIX_NAMES) {
      const doc = TYPE_DOCS[n]!;
      expect(doc.endsWith('.'), n).toBe(true);
      expect(doc.includes('\u2014') || doc.includes('\u2013'), n).toBe(false);
    }
  });
});

describe('TYPE_DOCS: every type name the compiler takes has a row', () => {
  it('the compiler list includes the handle types, so the check below is not vacuous', () => {
    expect(SUPPORTED_TYPE_NAMES).toContain('sampler');
    expect(SUPPORTED_TYPE_NAMES).toContain('texture_2d');
    expect(SUPPORTED_TYPE_NAMES).toContain('texture_storage_2d');
  });

  it('no supported type name is missing a row', () => {
    const missing = SUPPORTED_TYPE_NAMES.filter((n) => TYPE_DOCS[n] === undefined);
    expect(missing).toEqual([]);
  });

  it('DOCUMENTED_TYPE_NAMES is the set of rows, and covers the compiler list', () => {
    expect([...DOCUMENTED_TYPE_NAMES].sort()).toEqual(Object.keys(TYPE_DOCS).sort());
    for (const n of SUPPORTED_TYPE_NAMES) expect(DOCUMENTED_TYPE_NAMES, n).toContain(n);
  });

  it('each row reads like the rest of the table', () => {
    for (const [n, doc] of Object.entries(TYPE_DOCS)) {
      expect(doc.endsWith('.'), n).toBe(true);
      expect(doc.includes('—') || doc.includes('–'), n).toBe(false);
      expect(doc.includes('*/'), n).toBe(false);
    }
  });
});
