import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { bare } from '../object-reference/places.js';
import { accessOption } from './call-options.js';
import { GROUP_LARGEST } from './group-type.js';
import { isStorageBufferAccess } from './storage-access-mode.js';

export interface CallSlot {
  readonly group: number | undefined;
  readonly binding: number | undefined;
}

type SlotPart = keyof CallSlot;
type NextBinding = (group: number) => number;

interface Unreadable {
  readonly at: ts.Node;
  readonly part: SlotPart | undefined;
}

interface SlotReading {
  readonly slot: { group: number | undefined; binding: number | undefined };
  readonly unreadable: Unreadable[];
}

const isUndefined = (e: ts.Expression): boolean => ts.isIdentifier(e) && e.text === 'undefined';

function slotNumber(e: ts.Expression): number | undefined {
  const written = bare(e);
  if (!ts.isNumericLiteral(written) || !/^\d+$/.test(written.text)) return undefined;
  const value = Number(written.text);
  return value <= GROUP_LARGEST ? value : undefined;
}

function readPart(reading: SlotReading, part: SlotPart, value: ts.Expression): void {
  if (isUndefined(bare(value))) return;
  const read = slotNumber(value);
  reading.slot[part] = read;
  if (read === undefined) reading.unreadable.push({ at: value, part });
}

function writtenKey(name: ts.PropertyName | undefined): string | undefined {
  if (name === undefined) return undefined;
  if (!ts.isComputedPropertyName(name)) return name.text;
  const key = bare(name.expression);
  return ts.isStringLiteralLike(key) ? key.text : undefined;
}

function readOptions(reading: SlotReading, options: ts.ObjectLiteralExpression): void {
  for (const prop of options.properties) {
    const part = writtenKey(prop.name);
    if (part === undefined) {
      reading.unreadable.push({ at: prop, part: undefined });
      continue;
    }
    if (part !== 'group' && part !== 'binding') continue;
    if (ts.isPropertyAssignment(prop)) readPart(reading, part, prop.initializer);
    else reading.unreadable.push({ at: prop, part });
  }
}

function readSlot(call: ts.CallExpression): SlotReading {
  const reading: SlotReading = {
    slot: { group: undefined, binding: undefined },
    unreadable: [],
  };
  const [first, last] = call.arguments;
  if (first === undefined) return reading;
  const second = last === undefined || isUndefined(bare(last)) ? undefined : last;
  const options = bare(first);
  if (ts.isObjectLiteralExpression(options)) {
    readOptions(reading, options);
    if (second === undefined) return reading;
    reading.slot.binding ??= slotNumber(second);
    reading.unreadable.push({ at: second, part: undefined });
  } else if (second !== undefined) {
    if (isUndefined(options)) reading.unreadable.push({ at: first, part: 'group' });
    else readPart(reading, 'group', first);
    readPart(reading, 'binding', second);
  } else if (ts.isNumericLiteral(options) || ts.isPrefixUnaryExpression(options)) {
    readPart(reading, 'binding', first);
  } else if (!isUndefined(options)) {
    reading.unreadable.push({ at: first, part: undefined });
  }
  return reading;
}

function freeGroup(binding: number | undefined, nextBindingIn: NextBinding): number {
  let group = 1;
  while (binding !== undefined && binding < nextBindingIn(group)) group++;
  return group;
}

function accessWritten(call: ts.CallExpression): string | undefined {
  const typed = call.typeArguments?.[1];
  if (typed !== undefined)
    return ts.isLiteralTypeNode(typed) && ts.isStringLiteral(typed.literal)
      ? typed.literal.text
      : 'read_write';
  const options = call.arguments[0] === undefined ? undefined : bare(call.arguments[0]);
  return options !== undefined && ts.isObjectLiteralExpression(options)
    ? accessOption(options).accessWord
    : undefined;
}

function typesText(call: ts.CallExpression, sourceFile: ts.SourceFile): string {
  const value = call.typeArguments?.[0]?.getText(sourceFile) ?? '';
  const word = accessWritten(call);
  if (call.expression.getText(sourceFile) !== 'storage' || word === undefined) return value;
  return `${value}, "${isStorageBufferAccess(word) ? word : 'read_write'}"`;
}

function slotRefusal(
  name: string,
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
  { slot, unreadable }: SlotReading,
  nextBindingIn: NextBinding,
): string {
  const { part } = unreadable[0]!;
  const { binding } = slot;
  const needsGroup =
    slot.group === undefined && unreadable.some((u) => u.part === 'group' || u.part === undefined);
  const group = needsGroup ? freeGroup(binding, nextBindingIn) : slot.group;
  const options = [
    ...(group === undefined ? [] : [`group: ${group}`]),
    ...(binding === undefined ? [] : [`binding: ${binding}`]),
  ].join(', ');
  const args = options === '' ? '' : `{ ${options} }`;
  const range = `from 0 to ${GROUP_LARGEST}, the largest i32`;
  const mistake =
    part === undefined
      ? `The group and the binding of "${name}" must be whole-number literals ${range}.`
      : `The ${part} of "${name}" must be a whole-number literal ${range}.`;
  return (
    `${mistake} Write "const ${name} = ` +
    `${call.expression.getText(sourceFile)}<${typesText(call, sourceFile)}>(${args})".`
  );
}

export function readCallSlot(
  name: string,
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  nextBindingIn: NextBinding,
): CallSlot | 'refused' {
  const reading = readSlot(call);
  const first = reading.unreadable[0];
  if (first === undefined) return reading.slot;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      first.at,
      slotRefusal(name, call, sourceFile, reading, nextBindingIn),
      TS_CODES.ATTRIBUTE_NAME,
    ),
  );
  return 'refused';
}
