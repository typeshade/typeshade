import type { Node } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isParameterDeclaration,
  isTypeParameterDeclaration,
} from 'typescript/ast/is';
import { parseSourceFile } from '../../../compiler/ts/program/source-file.js';
import { describe, expect, it } from 'bun:test';
import { COREDEF } from '../../../core/builtins/coredef.js';
import { claimOf, OVERLAID_COREDEF } from '../../../core/builtins/overlay.js';
import { SHADE_DTS } from '../../ambient.js';
import { flatSignature, parseFunctionSignature } from '../../ambient/declared-function.js';
import { generatedOverloads, overloadOf } from '../../builtin-signatures.js';
import { FUNCTION_DOCS } from '../../docs.js';
import { MATH_DECLARATION_NAMES } from './math-declarations.js';
import { MATH_ROW_NAMES } from './math-rows.js';
import { MATRIX_CONSTRUCTOR_NAMES } from './matrix-constructors.js';
import { SCALAR_CAST_DECLARATION_NAMES } from './scalar-casts.js';
import { TEXTURE_DECLARATION_NAMES } from './texture-declarations.js';
import { VECTOR_CONSTRUCTOR_NAMES } from './vector-constructors.js';
import { declarationForm, PARAMETER_NAMES, parameterList, parameterName } from './index.js';

interface Declaration {
  readonly name: string;
  readonly text: string;
  readonly form: string;
  readonly names: readonly string[];
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').replace(/^\|\s*/, '');
const flat = (text: string): string => flatSignature(parseFunctionSignature(text));

function declarationsOf(text: string): Declaration[] {
  const file = parseSourceFile('a.d.ts', text);
  const out: Declaration[] = [];
  file.forEachChild((node) => {
    if (!isFunctionDeclaration(node) || node.name === undefined) return;
    out.push({
      name: node.name.text,
      text: flat(node.getText()),
      form: declarationForm(
        node.name.text,
        node.parameters.map((p) => collapse(p.type?.getText() ?? '')),
      ),
      names: node.parameters.map((p) => p.name.getText()),
    });
  });
  return out;
}

const ROW_FORM = /^fn /;
const NOT_IN_TABLE = /^(array|fill|uniform|storage)$/;
const LONGEST_FORM = 200;

const generated = new Set(
  [...generatedOverloads().values()].flat().map((overload) => flat(overload)),
);
const everyDeclaration = declarationsOf(SHADE_DTS);
const handWritten = everyDeclaration.filter(
  (d) => !generated.has(d.text) && d.name in FUNCTION_DOCS && !NOT_IN_TABLE.test(d.name),
);

describe('the table of parameter names', () => {
  it('has no form twice across its files', () => {
    const files = [
      MATH_ROW_NAMES,
      MATH_DECLARATION_NAMES,
      TEXTURE_DECLARATION_NAMES,
      VECTOR_CONSTRUCTOR_NAMES,
      MATRIX_CONSTRUCTOR_NAMES,
      SCALAR_CAST_DECLARATION_NAMES,
    ];
    expect(Object.keys(PARAMETER_NAMES)).toHaveLength(
      files.reduce((sum, file) => sum + Object.keys(file).length, 0),
    );
  });

  it('holds no placeholder name p0, a0 or the like', () => {
    const placeholders = Object.entries(PARAMETER_NAMES).filter(([, names]) =>
      names.some((name) => /^[ap]\d+$/.test(name)),
    );
    expect(placeholders).toEqual([]);
  });

  it('leaves no placeholder name a0 or P0 in a parameter or a type parameter of SHADE_DTS', () => {
    const file = parseSourceFile('a.d.ts', SHADE_DTS);
    const found: string[] = [];
    const visit = (node: Node): void => {
      if (
        (isParameterDeclaration(node) && /^[ap]\d+$/i.test(node.name.getText())) ||
        (isTypeParameterDeclaration(node) && /^[ap]\d+$/i.test(node.name.text))
      )
        found.push(collapse(node.parent.getText()).slice(0, 80));
      node.forEachChild(visit);
    };
    visit(file);
    expect(found).toEqual([]);
  });

  it('names a constructor and a cast by the lanes it takes, the columns or the value', () => {
    expect(PARAMETER_NAMES['vec3(vec2, number)']).toEqual(['xy', 'z']);
    expect(PARAMETER_NAMES['vec3(number, vec2)']).toEqual(['x', 'yz']);
    expect(PARAMETER_NAMES['vec4(number, vec3)']).toEqual(['x', 'yzw']);
    expect(PARAMETER_NAMES['vec4(vec2, vec2)']).toEqual(['xy', 'zw']);
    expect(PARAMETER_NAMES['vec3f64(vec3)']).toEqual(['value']);
    expect(PARAMETER_NAMES['vec3(vec3f64)']).toEqual(['value']);
    expect(PARAMETER_NAMES['mat2x2(VecFor2<T>, VecFor2<T>)']).toEqual(['column0', 'column1']);
    expect(PARAMETER_NAMES['mat2x2(number, number, number, number)']).toEqual([
      'c0r0',
      'c0r1',
      'c1r0',
      'c1r1',
    ]);
    expect(PARAMETER_NAMES['f64(number | bool)']).toEqual(['value']);
    expect(PARAMETER_NAMES['f32(number | bool)']).toEqual(['value']);
  });

  it('throws for a form it does not hold and for an index past the last parameter', () => {
    expect(() => parameterName('nothing(f32)', 0)).toThrow('no entry for the form nothing(f32)');
    expect(() => parameterName('abs(T)', 1)).toThrow('names 1 parameters, not 2');
    expect(() => parameterList('nothing', ['f32'])).toThrow('no entry');
  });
});

describe('the table of parameter names, by COREDEF row', () => {
  const supported = OVERLAID_COREDEF.rows.filter(
    (row) => row.kind === 'fn' && claimOf(row, COREDEF.matchers)?.status === 'SUPPORTED',
  );
  const needing = supported.filter(
    (row) => overloadOf(row) !== undefined && row.params.some((p) => /^p\d+$/.test(p.name)),
  );

  it('holds a form for each SUPPORTED row that has a declaration and a parameter named pN', () => {
    expect(needing.length).toBeGreaterThan(100);
    expect(needing.filter((row) => !(row.signature in PARAMETER_NAMES))).toEqual([]);
  });

  it('holds a form of the row kind only for such a row, with one name for each parameter', () => {
    const keys = Object.keys(PARAMETER_NAMES).filter((key) => ROW_FORM.test(key));
    expect(keys.sort()).toEqual(needing.map((row) => row.signature).sort());
    for (const row of needing)
      expect(PARAMETER_NAMES[row.signature]).toHaveLength(row.params.length);
  });

  it('writes in each generated declaration the name of the row, or else the name of the table', () => {
    for (const row of supported) {
      const overload = overloadOf(row);
      if (overload === undefined) continue;
      const [declaration] = declarationsOf(overload);
      const expected = row.params.map((p, i) =>
        /^p\d+$/.test(p.name) ? PARAMETER_NAMES[row.signature]![i]! : p.name,
      );
      expect(declaration?.names, row.signature).toEqual(expected);
    }
  });
});

describe('the table of parameter names, by ambient declaration', () => {
  const keyed = handWritten.filter((d) => d.names.length > 0 && d.form.length <= LONGEST_FORM);

  it('leaves out of the table only the second overload of select, whose parameter types are long', () => {
    const long = handWritten.filter((d) => d.form.length > LONGEST_FORM);
    expect(long.map((d) => d.name)).toEqual(['select']);
  });

  it('writes in each hand-written declaration the names that the table holds for its form', () => {
    expect(keyed.length).toBeGreaterThan(150);
    const differing = everyDeclaration.filter(
      (d) =>
        d.form in PARAMETER_NAMES &&
        JSON.stringify(PARAMETER_NAMES[d.form]) !== JSON.stringify(d.names),
    );
    const missing = keyed.filter((d) => !(d.form in PARAMETER_NAMES));
    expect(missing.map((d) => d.form)).toEqual([]);
    expect(differing.map((d) => `${d.form} -> ${d.names.join(', ')}`)).toEqual([]);
  });

  it('has a declaration for each form of the table that is not a row', () => {
    const declared = new Set(everyDeclaration.map((d) => d.form));
    const orphans = Object.keys(PARAMETER_NAMES).filter(
      (key) => !ROW_FORM.test(key) && !declared.has(key),
    );
    expect(orphans).toEqual([]);
  });
});
