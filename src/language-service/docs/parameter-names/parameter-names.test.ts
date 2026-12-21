import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { COREDEF } from '../../../core/builtins/coredef.js';
import { claimOf, OVERLAID_COREDEF } from '../../../core/builtins/overlay.js';
import { SHADE_DTS } from '../../ambient.js';
import { generatedOverloads, overloadOf } from '../../builtin-signatures.js';
import { FUNCTION_DOCS } from '../../docs.js';
import { MATH_DECLARATION_NAMES } from './math-declarations.js';
import { MATH_ROW_NAMES } from './math-rows.js';
import { TEXTURE_DECLARATION_NAMES } from './texture-declarations.js';
import { declarationForm, PARAMETER_NAMES, parameterList, parameterName } from './index.js';

interface Declaration {
  readonly name: string;
  readonly text: string;
  readonly form: string;
  readonly names: readonly string[];
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').replace(/^\|\s*/, '');

function declarationsOf(text: string): Declaration[] {
  const file = ts.createSourceFile('a.d.ts', text, ts.ScriptTarget.Latest, true);
  const out: Declaration[] = [];
  file.forEachChild((node) => {
    if (!ts.isFunctionDeclaration(node) || node.name === undefined) return;
    out.push({
      name: node.name.text,
      text: collapse(node.getText()),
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
const NOT_IN_TABLE = /^(vec|mat)|^(f32|i32|u32|bool|f64)$|^(array|fill|uniform|storage)$/;
const LONGEST_FORM = 200;

const generated = new Set(
  [...generatedOverloads().values()].flat().map((overload) => collapse(overload)),
);
const everyDeclaration = declarationsOf(SHADE_DTS);
const handWritten = everyDeclaration.filter(
  (d) => !generated.has(d.text) && d.name in FUNCTION_DOCS && !NOT_IN_TABLE.test(d.name),
);

describe('the table of parameter names', () => {
  it('has no form twice across its files', () => {
    const files = [MATH_ROW_NAMES, MATH_DECLARATION_NAMES, TEXTURE_DECLARATION_NAMES];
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
  const keyed = handWritten.filter((d) => d.form.length <= LONGEST_FORM);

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
