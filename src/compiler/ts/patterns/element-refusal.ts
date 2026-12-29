import type { BindingElement, Node, SourceFile, TypeNode } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';

export interface PatternRefusal {
  readonly at: Node;
  readonly message: string;
  readonly code: TsCode;
}

export const refusalDiagnostic = (
  sourceFile: SourceFile,
  { at, message, code }: PatternRefusal,
): TsCompilerDiagnostic => makeDiagnostic(sourceFile, at, message, code);

const unsupported = (at: Node, message: string): PatternRefusal => ({
  at,
  message,
  code: TS_CODES.UNSUPPORTED,
});

export const annotationRefusal = (type: TypeNode): PatternRefusal =>
  unsupported(
    type,
    'A destructuring declaration takes no type annotation; each name takes the type of the ' +
      'field it reads.',
  );

export function elementRefusal(
  element: BindingElement,
  inArray: boolean,
): PatternRefusal | undefined {
  if (element.name === undefined) return undefined;
  if (element.dotDotDotToken !== undefined) {
    return unsupported(
      element,
      inArray
        ? 'An array binding rest is not supported. Read the elements you need by index.'
        : 'A rest element has no shader form: a struct is exactly its fields, so there is no ' +
            'remainder to name. Read the fields you need.',
    );
  }
  if (element.initializer !== undefined) {
    return unsupported(
      element,
      inArray
        ? 'An array binding default is not supported: every element of a fixed-length array is present.'
        : 'A default in a pattern has no shader form: every field of a struct is present, so ' +
            'there is nothing for it to stand in for.',
    );
  }
  const key = element.propertyName ?? element.name;
  return inArray || isIdentifier(key)
    ? undefined
    : unsupported(
        key,
        'A field is named by a plain identifier here; a computed name would choose a field at ' +
          'run time, which no shader type does.',
      );
}

export const positionsRefusal = (at: Node, taken: number, held: number): PatternRefusal => ({
  at,
  message: `An array pattern takes ${taken} positions, but its source has ${held} elements. Omitted positions also count.`,
  code: TS_CODES.ARITY_MISMATCH,
});

export const notAListRefusal = (at: Node): PatternRefusal =>
  unsupported(
    at,
    'An array pattern needs a fixed-length array. Read a vector by component, e.g. const x = v.x.',
  );
