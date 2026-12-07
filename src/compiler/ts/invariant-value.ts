import ts from 'typescript';
import { attributeArgumentsOf, isAttributeType } from './attribute-types.js';
import { TS_CODES } from './codes.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { pushDiag } from './lower/push-diag.js';
import { optionValueOf } from './option-value.js';
import { optionMemberOf } from './options-object/read.js';
import type { OptionMember } from './options-object/types.js';
import { writtenText } from './written-context.js';

export function invariantValueOf(options: ts.TypeNode | undefined): OptionMember | undefined {
  return optionMemberOf(options, 'invariant');
}

export function isInvariantTrue(options: ts.TypeNode | undefined): boolean {
  const member = invariantValueOf(options);
  return member?.type !== undefined && optionValueOf(member.type, member.bindings) === 'true';
}

const TAIL =
  'It reads the literal true or false, or an alias of one: write { invariant: true }, or write no option.';

function refusalOf(value: ts.TypeNode, member: OptionMember): string | undefined {
  const kind = optionValueOf(value, member.bindings);
  if (kind === 'true' || kind === 'false' || kind === 'foreign') return undefined;
  const written = writtenText(value);
  if (kind === 'boolean') {
    const resolved = written === 'boolean' ? '' : ', which is boolean';
    return (
      `invariant is written "${written}"${resolved}: it takes the literal true or false, as ` +
      '{ invariant: true }. A type that is both does not say which one the program means. ' +
      'Write { invariant: true } for the promise, or write no option.'
    );
  }
  if (kind === 'unsupported') {
    return (
      `invariant is written "${written}", which is not supported yet. Write the literal true ` +
      'or false, or an alias of one: { invariant: true }, or write no option.'
    );
  }
  return `invariant is written "${written}", which the compiler does not read as true or false. ${TAIL}`;
}

export function refuseInvariantValue(
  type: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  let at = type;
  while (isAttributeType(at)) {
    const { value, options } = attributeArgumentsOf(at);
    const member = invariantValueOf(options);
    const written = member?.type;
    const message =
      member === undefined || written === undefined ? undefined : refusalOf(written, member);
    if (written !== undefined && message !== undefined) {
      pushDiag(diagnostics, sourceFile, written, message, TS_CODES.ATTRIBUTE_NAME);
      return true;
    }
    at = value;
  }
  return false;
}
