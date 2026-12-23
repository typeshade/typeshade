import { isFunctionDeclaration } from 'typescript/ast/is';
import { parseSourceFile } from '../../../compiler/ts/program/source-file.js';
import { describe, expect, it } from 'bun:test';
import { SHADE_DTS } from '../../ambient.js';
import { flatSignature, parseFunctionSignature } from '../../ambient/declared-function.js';
import { generatedOverloads } from '../../builtin-signatures.js';
import { FUNCTION_DOCS } from '../../docs.js';
import { WGSL_SPEC_DESCRIPTIONS } from '../../wgsl-spec/descriptions.js';
import { isAddedByTypeShade } from './added-forms.js';
import { matchOverload } from './match-overload.js';
import { remarksOfForms } from './remarks.js';
import { identifiersInCode } from './rename.js';
import { parseSpecSignature } from './spec-signature.js';
import { supportedRemarksForms } from './supported-forms.js';

const FORMS = supportedRemarksForms();
const NAMES = [...new Set(FORMS.map((f) => f.row.name))];
const formsOf = (name: string) => FORMS.filter((f) => f.row.name === name);

const collapse = (text: string): string => text.replace(/\s+/g, ' ').replace(/^\|\s*/, '');
const flat = (text: string): string => flatSignature(parseFunctionSignature(text));

function addedDeclarationCounts(): Record<string, number> {
  const generated = new Set(
    [...generatedOverloads().values()].flat().map((overload) => flat(overload)),
  );
  const file = parseSourceFile('a.d.ts', SHADE_DTS);
  const counts: Record<string, number> = {};
  file.forEachChild((node) => {
    if (!isFunctionDeclaration(node) || node.name === undefined) return;
    if (generated.has(flat(node.getText())) || !(node.name.text in FUNCTION_DOCS)) return;
    const types = node.parameters.map((p) => collapse(p.type?.getText() ?? ''));
    if (isAddedByTypeShade(node.name.text, types))
      counts[node.name.text] = (counts[node.name.text] ?? 0) + 1;
  });
  return counts;
}

describe('the forms with no description', () => {
  it('pins each SUPPORTED form that matches no overload or more than one, with its reason', () => {
    const none = FORMS.flatMap((f) => {
      const verdict = matchOverload(f.row, WGSL_SPEC_DESCRIPTIONS.functions[f.row.name]);
      return verdict.kind === 'none' ? [`${f.row.signature} | ${verdict.reason}`] : [];
    });
    expect(none).toEqual([
      'fn extractBits<N: num, T: iu32>(vec<N, T>, u32, u32) -> vec<N, T> | more than one overload',
      'fn extractBits<T: iu32>(T, u32, u32) -> T | more than one overload',
      'fn firstLeadingBit<N: num, T: iu32>(vec<N, T>) -> vec<N, T> | more than one overload',
      'fn firstLeadingBit<T: iu32>(T) -> T | more than one overload',
    ]);
  });

  it('holds each SUPPORTED form to at most one overload', () => {
    const matched = FORMS.filter(
      (f) => matchOverload(f.row, WGSL_SPEC_DESCRIPTIONS.functions[f.row.name]).kind === 'match',
    );
    expect(matched).toHaveLength(FORMS.length - 4);
    for (const form of matched) {
      const overloads = WGSL_SPEC_DESCRIPTIONS.functions[form.row.name]!;
      const hits = overloads.filter((_, i) => {
        const verdict = matchOverload(form.row, [overloads[i]!]);
        return verdict.kind === 'match';
      });
      expect(hits, form.row.signature).toHaveLength(1);
    }
  });

  it('pins the declarations that TypeShade adds, by name, with the reason "added by TypeShade"', () => {
    expect(addedDeclarationCounts()).toEqual({
      determinant: 3,
      atan: 1,
      bool: 3,
      f32: 2,
      f64: 2,
      fill: 1,
      i32: 2,
      mat2: 12,
      mat2x2: 12,
      mat2x2f: 12,
      mat2x3: 9,
      mat2x3f: 9,
      mat2x4: 6,
      mat2x4f: 6,
      mat3: 7,
      mat3x2: 9,
      mat3x2f: 9,
      mat3x3: 7,
      mat3x3f: 7,
      mat3x4: 5,
      mat3x4f: 5,
      mat4: 4,
      mat4x2: 6,
      mat4x2f: 6,
      mat4x3: 5,
      mat4x3f: 5,
      mat4x4: 4,
      mat4x4f: 4,
      max: 13,
      min: 13,
      mix: 3,
      mod: 8,
      random: 1,
      storage: 1,
      structuredClone: 1,
      transpose: 3,
      u32: 2,
      uniform: 1,
      vec2: 10,
      vec2b: 8,
      vec2f: 8,
      vec2f64: 8,
      vec2i: 8,
      vec2u: 8,
      vec3: 12,
      vec3b: 10,
      vec3f: 10,
      vec3f64: 10,
      vec3i: 10,
      vec3u: 10,
      vec4: 16,
      vec4b: 14,
      vec4f: 14,
      vec4f64: 14,
      vec4i: 14,
      vec4u: 14,
      zip: 1,
    });
  });
});

describe('the forms whose rename was refused', () => {
  it('pins each form that keeps the names of the specification, with the colliding names', () => {
    const refused = FORMS.flatMap((f) => {
      const remarks = remarksOfForms([f]);
      return remarks.kind === 'text' && remarks.refused.length > 0
        ? [`${f.row.signature} | ${remarks.refused.join(', ')}`]
        : [];
    });
    expect(refused).toEqual([
      'fn acos<N: num, T: f32_f16>(vec<N, T>) -> vec<N, T> | x',
      'fn acos<T: f32_f16>(T) -> T | x',
      'fn asin<N: num, T: f32_f16>(vec<N, T>) -> vec<N, T> | x',
      'fn asin<T: f32_f16>(T) -> T | x',
      'fn atan<N: num, T: f32_f16>(vec<N, T>) -> vec<N, T> | x',
      'fn atan<T: f32_f16>(T) -> T | x',
      'fn ldexp<N: num, T: f32_f16, U: i32>(vec<N, T>, vec<N, U>) -> vec<N, T> | x',
      'fn ldexp<T: f32_f16, U: i32>(T, U) -> T | x',
    ]);
  });
});

describe('an adapted text', () => {
  it('holds no parameter name of the specification in a code span', () => {
    const left: string[] = [];
    for (const name of NAMES) {
      const remarks = remarksOfForms(formsOf(name));
      if (remarks.kind !== 'text' || !remarks.adapted) continue;
      const overloads = WGSL_SPEC_DESCRIPTIONS.functions[name]!;
      const declared = new Set(formsOf(name).flatMap((f) => f.names));
      for (const index of remarks.overloads) {
        const specNames = parseSpecSignature(overloads[index]!.signature).parameters.map(
          (p) => p.name,
        );
        const present = identifiersInCode(remarks.text);
        for (const specName of specNames)
          if (!declared.has(specName) && present.has(specName)) left.push(`${name}: ${specName}`);
      }
    }
    expect(left).toEqual([]);
  });
});
