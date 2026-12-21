import type {
  Decorator,
  Identifier,
  Node,
  PropertyDeclaration,
  PropertySignatureDeclaration,
  SourceFile,
} from 'typescript/ast';
import { isCallExpression, isIdentifier, isNumericLiteral } from 'typescript/ast/is';
import { attributeChainOf, attributeDecoratorsOf } from '../attribute-types.js';
import type { StructField } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { structT } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { declaredTypeNamesOf } from '../type-map.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic } from '../diagnostic.js';
import {
  readIoAttributes,
  checkBuiltinName,
  checkBuiltinType,
  hasInvariantDecorator,
  interpolateDecoratorArg,
} from '../builtin-check.js';
import { checkLocationType } from '../builtin-check/location-type.js';
import { authorTypeText } from '../context.js';
import { diag } from './diagnostics.js';
import { eachTypeName } from './type-names.js';
import { refuseOptionValues } from '../option-values.js';
import {
  BLEND_SRC_ON_BUILTIN,
  INTERPOLATE_PLACE,
  INVARIANT_SENTENCE,
} from './io-place-messages.js';

const refusedIoFields = new WeakSet<StructField>();

const refusedBlendFields = new WeakSet<StructField>();

export function hasRefusedIoAttribute(field: StructField): boolean {
  return refusedIoFields.has(field);
}

export function checkUncollectedIo(
  member: PropertyDeclaration | PropertySignatureDeclaration,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  parameters: ReadonlySet<string> = new Set(),
): void {
  for (const ref of attributeChainOf(member.type)) {
    const name = (ref.typeName as Identifier).text;
    if (declaredTypeNamesOf(sourceFile).has(name) || parameters.has(name)) return;
    const argument = ref.typeArguments?.[0];
    if ((name === 'builtin' || name === 'location') && argument !== undefined) {
      let dependent = false;
      eachTypeName(argument, (name) => {
        if (parameters.has(name)) dependent = true;
      });
      if (dependent) return;
    }
  }
  const decos = attributeDecoratorsOf(member);
  const io = readIoAttributes(diagnostics, sourceFile, decos);
  if (
    io.invalid ||
    (io.builtin !== undefined &&
      !checkBuiltinName(diagnostics, sourceFile, io.builtin.argNode, io.builtin.name))
  ) {
    readFieldOptions(member, decos, sourceFile, diagnostics);
  }
}

function readFieldOptions(
  member: PropertyDeclaration | PropertySignatureDeclaration,
  decos: readonly Decorator[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): { interpolate: string | undefined; blendSrc: number | undefined } {
  const interpolate = interpolateDecoratorArg(diagnostics, sourceFile, decos);
  const blendSrc = numberDecorator(member, 'blend_src');
  if (blendSrc !== undefined && blendSrc !== 0 && blendSrc !== 1) {
    diagnostics.push(
      diag(
        sourceFile,
        member,
        `blend_src takes 0 or 1 — the two sources a dual-source blend mixes — not ${String(blendSrc)}.`,
      ),
    );
  }
  return { interpolate, blendSrc };
}

export function setEntryAttributes(
  field: StructField,
  member: PropertyDeclaration | PropertySignatureDeclaration,
  type: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  unknownAttribute: boolean,
): void {
  const decos = attributeDecoratorsOf(member);
  const io = readIoAttributes(diagnostics, sourceFile, decos);
  if (refuseOptionValues(member.type, sourceFile, diagnostics).blend) refusedBlendFields.add(field);
  const { interpolate, blendSrc } = readFieldOptions(member, decos, sourceFile, diagnostics);
  if (io.invalid) {
    refusedIoFields.add(field);
    return;
  }
  const loc = io.location;
  const builtinArg = io.builtin;
  const builtin =
    builtinArg && checkBuiltinName(diagnostics, sourceFile, builtinArg.argNode, builtinArg.name)
      ? builtinArg.name
      : undefined;
  if (loc === undefined && !builtin && (builtinArg !== undefined || unknownAttribute))
    refusedIoFields.add(field);
  if (builtin) {
    checkBuiltinType(diagnostics, sourceFile, builtinArg!.argNode, builtin, type);
  }
  const invariant = hasInvariantDecorator(decos);
  if (interpolate !== undefined && loc === undefined && !hasRefusedIoAttribute(field)) {
    diagnostics.push(
      diag(
        sourceFile,
        member,
        `${INTERPOLATE_PLACE} it says how a VARYING is ` +
          `interpolated, and a builtin<…> carries its own rule.`,
      ),
    );
  }
  if (
    blendSrc !== undefined &&
    builtin !== undefined &&
    !refusedBlendFields.has(field) &&
    !hasRefusedIoAttribute(field)
  ) {
    diagnostics.push(diag(sourceFile, member, BLEND_SRC_ON_BUILTIN));
  }
  if (invariant && builtin !== 'position' && !hasRefusedIoAttribute(field)) {
    diagnostics.push(diag(sourceFile, member, INVARIANT_SENTENCE));
  }
  if (loc !== undefined) (field as { location?: number }).location = loc;
  if (builtin) (field as { builtin?: string }).builtin = builtin;
  if (interpolate !== undefined && loc !== undefined) {
    (field as { interpolate?: string }).interpolate = interpolate.slice('@interpolate('.length, -1);
  }
  const extra =
    (invariant && builtin === 'position' ? '@invariant ' : '') +
    (blendSrc !== undefined ? `@blend_src(${String(blendSrc)}) ` : '') +
    (interpolate !== undefined && loc !== undefined ? `${interpolate} ` : '');
  if (builtin) (field as { attr?: string }).attr = `${extra}@builtin(${builtin})`.trim();
  else if (loc !== undefined)
    (field as { attr?: string }).attr = `@location(${loc}) ${extra}`.trim();
  if (blendSrc !== undefined) (field as { blendSrc?: number }).blendSrc = blendSrc;
}

function numberDecorator(node: Node, name: string): number | undefined {
  for (const d of attributeDecoratorsOf(node)) {
    if (!isCallExpression(d.expression)) continue;
    if (!isIdentifier(d.expression.expression) || d.expression.expression.text !== name) continue;
    const a = d.expression.arguments[0];
    if (a && isNumericLiteral(a)) return Number(a.text);
  }
  return undefined;
}

// Why: WGSL refuses two members at one `@location` ("must not contain two entries with the same
// location value"); a dual-source pair at one location with `@blend_src` 0 and 1 is the one
// shape it allows.
export function checkLocationSlots(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node | undefined,
  structName: string,
  fields: readonly StructField[],
): void {
  const at = node ?? sourceFile;
  const shown = authorTypeText(structT(structName));
  const atLocation = new Map<string, string>();
  const blendSources = new Set<number>();
  for (const field of fields) {
    if (field.location === undefined) continue;
    if (field.blendSrc !== undefined) blendSources.add(field.blendSrc);
    const slot = `${String(field.location)}:${String(field.blendSrc ?? -1)}`;
    const refused = refusedBlendFields.has(field);
    const prev = refused ? undefined : atLocation.get(slot);
    if (prev !== undefined) {
      diagnostics.push(
        makeDiagnostic(
          sourceFile,
          at,
          `Struct "${shown}" puts "${prev}" and "${field.name}" both at ` +
            `location<${String(field.location)}, …` +
            `${field.blendSrc !== undefined ? `, { blend_src: ${String(field.blendSrc)} }` : ''}>; ` +
            `each slot carries one value.`,
          TS_CODES.STRUCT_FIELD,
        ),
      );
    } else if (!refused) atLocation.set(slot, field.name);
    checkLocationType(
      diagnostics,
      sourceFile,
      at,
      `${shown}.${field.name}`,
      field.type,
      field.interpolate,
    );
  }
  // Why: WGSL requires a struct that declares one `@blend_src` to declare both. This is stated
  // from the specification: the gate's adapter has no `dual-source-blending` feature, so Tint
  // refuses the extension before it reaches the rule.
  if (blendSources.size === 1 && !fields.some((field) => refusedBlendFields.has(field))) {
    const only = [...blendSources][0]!;
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        at,
        `Struct "${shown}" declares { blend_src: ${String(only)} } and not ` +
          `{ blend_src: ${String(1 - only)} }; a dual-source blend mixes two colours, so both sit ` +
          `at the same location<…>.`,
        TS_CODES.STRUCT_FIELD,
      ),
    );
  }
}
