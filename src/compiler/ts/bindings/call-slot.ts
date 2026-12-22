import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { bare } from '../object-reference/places.js';
import { GROUP_LARGEST } from './group-type.js';

export interface CallSlot {
  readonly group: number | undefined;
  readonly binding: number | undefined;
}

type SlotPart = keyof CallSlot;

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
  const [first, second] = call.arguments;
  if (first === undefined) return reading;
  const options = bare(first);
  if (second === undefined) {
    if (ts.isObjectLiteralExpression(options)) readOptions(reading, options);
    else if (ts.isNumericLiteral(options) || ts.isPrefixUnaryExpression(options))
      readPart(reading, 'binding', first);
    else if (!isUndefined(options)) reading.unreadable.push({ at: first, part: undefined });
    return reading;
  }
  if (isUndefined(bare(second)) && ts.isNumericLiteral(options)) {
    readPart(reading, 'binding', first);
    return reading;
  }
  if (ts.isObjectLiteralExpression(options) || isUndefined(options)) {
    reading.unreadable.push({ at: second, part: undefined });
    return reading;
  }
  readPart(reading, 'group', first);
  readPart(reading, 'binding', second);
  return reading;
}

function slotRefusal(
  name: string,
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
  { slot, unreadable }: SlotReading,
): string {
  const { part } = unreadable[0]!;
  const bad = (p: SlotPart): boolean =>
    unreadable.some((u) => u.part === p || u.part === undefined);
  const group = bad('group') ? 1 : slot.group;
  const binding = bad('binding') ? 0 : slot.binding;
  const options = [
    ...(group === undefined ? [] : [`group: ${group}`]),
    ...(binding === undefined ? [] : [`binding: ${binding}`]),
  ].join(', ');
  const types = (call.typeArguments ?? []).map((t) => t.getText(sourceFile)).join(', ');
  const range = `from 0 to ${GROUP_LARGEST}, the largest i32`;
  const mistake =
    part === undefined
      ? `The group and the binding of "${name}" must be whole-number literals ${range}.`
      : `The ${part} of "${name}" must be a whole-number literal ${range}.`;
  return (
    `${mistake} Write "const ${name} = ` +
    `${call.expression.getText(sourceFile)}<${types}>({ ${options} })".`
  );
}

export function readCallSlot(
  name: string,
  call: ts.CallExpression,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): CallSlot | 'refused' {
  const reading = readSlot(call);
  const first = reading.unreadable[0];
  if (first === undefined) return reading.slot;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      first.at,
      slotRefusal(name, call, sourceFile, reading),
      TS_CODES.ATTRIBUTE_NAME,
    ),
  );
  return 'refused';
}
