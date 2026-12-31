import type {
  CallExpression,
  Expression,
  Node,
  ObjectLiteralExpression,
  PropertyName,
  SourceFile,
} from 'typescript/ast';
import {
  isComputedPropertyName,
  isIdentifier,
  isLiteralTypeNode,
  isNumericLiteral,
  isObjectLiteralExpression,
  isPrefixUnaryExpression,
  isPropertyAssignment,
  isStringLiteral,
  isNoSubstitutionTemplateLiteral,
  isSpreadAssignment,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { bare } from '../object-reference/places.js';
import { accessOption } from './call-options.js';
import {
  optionMistake,
  SLOT_PARTS,
  type OptionMistake,
  type SlotPart,
} from './call-option-names.js';
import { GROUP_LARGEST } from './group-type.js';
import { isStorageBufferAccess } from './storage-access-mode.js';

export interface CallSlot {
  readonly group: number | undefined;
  readonly binding: number | undefined;
}

type NextBinding = (group: number) => number;

interface Unreadable {
  readonly at: Node;
  readonly part: SlotPart | undefined;
  readonly option?: OptionMistake;
}

interface SlotReading {
  readonly slot: { group: number | undefined; binding: number | undefined };
  readonly unreadable: Unreadable[];
}

const isUndefined = (e: Expression): boolean => isIdentifier(e) && e.text === 'undefined';

function slotNumber(e: Expression): number | undefined {
  const written = bare(e);
  if (!isNumericLiteral(written) || !/^\d+$/.test(written.text)) return undefined;
  const value = Number(written.text);
  return value <= GROUP_LARGEST ? value : undefined;
}

function readPart(reading: SlotReading, part: SlotPart, value: Expression): void {
  if (isUndefined(bare(value))) return;
  const read = slotNumber(value);
  reading.slot[part] = read;
  if (read === undefined) reading.unreadable.push({ at: value, part });
}

function writtenKey(name: PropertyName | undefined): string | undefined {
  if (name === undefined) return undefined;
  if (!isComputedPropertyName(name)) return name.text;
  const key = bare(name.expression);
  return isStringLiteral(key) || isNoSubstitutionTemplateLiteral(key) ? key.text : undefined;
}

function readOptions(reading: SlotReading, options: ObjectLiteralExpression): void {
  const written = options.properties.map((prop) =>
    isSpreadAssignment(prop) ? undefined : writtenKey(prop.name),
  );
  const { access } = accessOption(options);
  for (const [i, prop] of options.properties.entries()) {
    if (prop === access) continue;
    const key = written[i];
    if (key === undefined) {
      reading.unreadable.push({ at: prop, part: undefined });
      continue;
    }
    const option = optionMistake(key, written.slice(0, i), written);
    if (option !== undefined) {
      reading.unreadable.push({ at: prop, part: undefined, option });
      if (option.meant !== undefined && isPropertyAssignment(prop))
        reading.slot[option.meant] = slotNumber(prop.initializer);
      continue;
    }
    const part = SLOT_PARTS.find((p) => p === key)!;
    if (isPropertyAssignment(prop)) readPart(reading, part, prop.initializer);
    else reading.unreadable.push({ at: prop, part });
  }
}

function readSlot(call: CallExpression): SlotReading {
  const reading: SlotReading = {
    slot: { group: undefined, binding: undefined },
    unreadable: [],
  };
  const [first, last] = call.arguments;
  if (first === undefined) return reading;
  const second = last === undefined || isUndefined(bare(last)) ? undefined : last;
  const options = bare(first);
  if (isObjectLiteralExpression(options)) {
    readOptions(reading, options);
    if (second === undefined) return reading;
    reading.slot.binding ??= slotNumber(second);
    reading.unreadable.push({ at: second, part: undefined });
  } else if (second !== undefined) {
    if (isUndefined(options)) reading.unreadable.push({ at: first, part: 'group' });
    else readPart(reading, 'group', first);
    readPart(reading, 'binding', second);
  } else if (isNumericLiteral(options) || isPrefixUnaryExpression(options)) {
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

function accessWritten(call: CallExpression): string | undefined {
  const typed = call.typeArguments?.[1];
  if (typed !== undefined)
    return isLiteralTypeNode(typed) && isStringLiteral(typed.literal)
      ? typed.literal.text
      : 'read_write';
  const options = call.arguments[0] === undefined ? undefined : bare(call.arguments[0]);
  return options !== undefined && isObjectLiteralExpression(options)
    ? accessOption(options).accessWord
    : undefined;
}

function typesText(call: CallExpression, sourceFile: SourceFile): string {
  const value = call.typeArguments?.[0]?.getText(sourceFile) ?? '';
  const word = accessWritten(call);
  if (call.expression.getText(sourceFile) !== 'storage' || word === undefined) return value;
  return `${value}, "${isStorageBufferAccess(word) ? word : 'read_write'}"`;
}

function slotRefusal(
  name: string,
  call: CallExpression,
  sourceFile: SourceFile,
  { slot, unreadable }: SlotReading,
  nextBindingIn: NextBinding,
): string {
  const { part, option } = unreadable[0]!;
  const kind = call.expression.getText(sourceFile);
  const { binding } = slot;
  const needsGroup =
    slot.group === undefined &&
    unreadable.some(({ part: at, option: mistake }) =>
      mistake === undefined ? at !== 'binding' : mistake.meant === 'group',
    );
  const group = needsGroup ? freeGroup(binding, nextBindingIn) : slot.group;
  const options = [
    ...(group === undefined ? [] : [`group: ${group}`]),
    ...(binding === undefined ? [] : [`binding: ${binding}`]),
  ].join(', ');
  const args = options === '' ? '' : `{ ${options} }`;
  const range = `from 0 to ${GROUP_LARGEST}, the largest i32`;
  const mistake =
    option !== undefined
      ? option.sentence(kind, name)
      : part === undefined
        ? `The group and the binding of "${name}" must be whole-number literals ${range}.`
        : `The ${part} of "${name}" must be a whole-number literal ${range}.`;
  const types = typesText(call, sourceFile);
  return `${mistake} Write "const ${name} = ${kind}<${types}>(${args})".`;
}

export function readCallSlot(
  name: string,
  call: CallExpression,
  sourceFile: SourceFile,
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
