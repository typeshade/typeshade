import { declaredFieldsOf } from '../../tagged/hierarchy.js';
import type { Written } from '../../union/ordered-operands.js';
import { literalStructMembersOf } from '../../union/coerce.js';
import type {
  Expression,
  Node,
  ObjectLiteralExpression,
  SourceFile,
  SpreadAssignment,
} from 'typescript/ast';
import {
  isComputedPropertyName,
  isIdentifier,
  isNumericLiteral,
  isPropertyAssignment,
  isSpreadAssignment,
  isStringLiteral,
} from 'typescript/ast/is';
import { logicalTypeKey as typeKey } from '../../optional.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import { structT, type ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { emittedMemberName } from '../../class-names/member-names.js';
import { numericMismatch } from '../../numeric.js';
import { reportIntLitRange, retargetIntLitCtx } from '../../lit-coerce.js';
import { keysOf, recordKeyText, recordOf, type RecordKeys } from '../../key-types.js';
import { inKeysOf } from '../../key-convert.js';
import { foldConstValue } from '../../loop-bound/fold-const.js';
import { placeOf } from '../place-of.js';
import { absentOf, isOmittableField, optionalInner } from '../../optional.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { pushDiag } from '../push-diag.js';
import { TS_CODES } from '../../codes.js';
import { unknownNameSentence } from '../../unknown-names.js';
import { hasLiteralMethod } from '../../object-classes/literal-struct.js';
import { lowerLiteralClass } from '../../object-classes/lower-literal.js';
import { isShorthandProperty, type ShorthandProperty } from '../../syntax/shorthand-property.js';
import { lowerIntoPlace } from '../counter-reading.js';
import { peekedType } from '../optional-arguments.js';
import { constructFields } from './field-order.js';
import { lowerFieldValue, placedObjectOf } from './plain-field.js';

export function lowerObjectLiteral(
  node: ObjectLiteralExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextualType?: ShaderType,
): Expr | undefined {
  if (hasLiteralMethod(node)) return lowerLiteralClass(node, sourceFile, scope, diagnostics);
  const fitting = literalStructMembersOf(
    contextualType,
    node,
    (n) => scope.structByName(n),
    (struct, field) => isOmittableField(sourceFile, struct, field),
    (value) => keysOf(peekedType(value, sourceFile, scope)),
  );
  if (fitting.length > 1) {
    const [names, first] = [fitting.map(authorTypeText), authorTypeText(fitting[0]!)];
    const message =
      `This object can be ${names.join(' or ')}, and its fields do not say which. ` +
      `Say which one it is, as in "{ … } as ${first}".`;
    pushDiag(diagnostics, sourceFile, node, message, TS_CODES.UNSUPPORTED);
    return undefined;
  }
  const contextual = fitting[0] ?? contextualType;
  const rec = recordOf(contextual);
  if (rec !== undefined) {
    return lowerRecordLiteral(node, contextual!, rec, sourceFile, scope, diagnostics);
  }
  const props: LiteralProp[] = [];
  for (const prop of node.properties) {
    if (isSpreadAssignment(prop)) {
      const spread = lowerSpreadInto(prop, sourceFile, scope, diagnostics);
      if (!spread) return undefined;
      props.push(...spread);
      continue;
    }
    if (isShorthandProperty(prop)) {
      if (prop.objectAssignmentInitializer) {
        pushDiag(
          diagnostics,
          sourceFile,
          prop,
          `"${prop.name.text} = ..." is a destructuring default, not a field value. Write "${prop.name.text}: ..." instead.`,
          TS_CODES.UNSUPPORTED,
        );
        return undefined;
      }
      props.push({ name: prop.name.text, value: prop.name, key: prop.name });
      continue;
    }
    if (!isPropertyAssignment(prop) || !isIdentifier(prop.name)) {
      pushDiag(
        diagnostics,
        sourceFile,
        prop,
        'Object literals must use identifier fields, e.g. { pos: vec4(...) }.',
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    props.push({ name: prop.name.text, value: prop.initializer, key: prop.name });
  }
  const names = props.map((p) => p.name);
  const declared = contextual?.kind === 'struct' ? scope.structByName(contextual.name) : undefined;
  const hidden = declared === undefined ? undefined : scope.hiddenFieldOf(declared.name);
  if (declared !== undefined && hidden !== undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `"${authorTypeText(structT(declared.name))}" has the ${hidden.access} field ` +
        `"${hidden.written}", which an object literal cannot set. Build it with ` +
        `"new ${authorTypeText(structT(declared.name))}(...)".`,
      TS_CODES.STRUCT_FIELD,
    );
    return undefined;
  }
  const match = declared ?? scope.matchStruct(names);
  if (!match) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `Object literal { ${names.join(', ')} } does not match a known struct.`,
      TS_CODES.UNKNOWN_NAME,
    );
    return undefined;
  }
  const written = authorTypeText(structT(match.name));
  const withheld = (p: LiteralProp): boolean =>
    declared !== undefined &&
    !('ready' in p) &&
    scope.isWithheld(match.name, emittedMemberName(p.name));
  if (declared) {
    for (const p of props) {
      if (match.fields.some((f) => f.name === p.name)) continue;
      if (withheld(p)) continue;
      if ('ready' in p) {
        pushDiag(
          diagnostics,
          sourceFile,
          p.at,
          `Struct ${written} has no field "${p.name}", which this spread brings in.`,
          TS_CODES.STRUCT_FIELD,
        );
        return undefined;
      }
      pushDiag(
        diagnostics,
        sourceFile,
        p.key,
        unknownNameSentence(`Struct ${written} has no field "${p.name}".`, p.name, [
          match.fields.map((f) => f.name),
        ]),
        TS_CODES.STRUCT_FIELD,
      );
      return undefined;
    }
  }
  const fieldType = new Map(match.fields.map((f) => [f.name, f.type]));
  const object = placedObjectOf(node, sourceFile);
  const given: { name: string; expr: Expr; node: Expression | undefined }[] = [];
  for (const p of props) {
    if ('ready' in p) {
      given.push({ name: p.name, expr: p.ready, node: undefined });
      continue;
    }
    if (withheld(p)) continue;
    const hint = fieldType.get(p.name);
    const expr = lowerFieldValue(p.value, hint, object, p.name, sourceFile, scope, diagnostics);
    if (!expr) return undefined;
    given.push({ name: p.name, expr, node: p.value });
  }
  const byName = new Map(given.map((g) => [g.name, g.expr]));
  const nodeByName = new Map(given.map((g) => [g.name, g.node]));
  const args: Expr[] = [];
  for (const field of match.fields) {
    const named = byName.get(field.name);
    const namedNode = nodeByName.get(field.name);
    const retargeted = named && namedNode ? retargetIntLitCtx(named, namedNode, field.type) : named;
    const expr =
      retargeted && namedNode
        ? (reportIntLitRange(retargeted, namedNode, field.type, sourceFile, diagnostics) ??
          retargeted)
        : retargeted;
    if (!expr) {
      const inner = optionalInner(field.type);
      if (inner !== undefined && isOmittableField(sourceFile, match.name, field.name)) {
        args.push(absentOf(field.type, inner, (n) => scope.structByName(n)));
        continue;
      }
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        `Missing field "${field.name}" for struct ${written}.`,
        TS_CODES.STRUCT_FIELD,
      );
      return undefined;
    }
    const placed = inKeysOf(expr, field.type, scope);
    if (placed === undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        numericMismatch(`field ${written}.${field.name}`, field.type, expr.type),
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    args.push(placed);
  }
  const at = new Map(match.fields.map((f, i) => [f.name, i]));
  const lastWritten = new Map(given.map((g, i) => [g.name, i]));
  const order = given.flatMap(({ name, expr, node: from }, i): Written[] => {
    if (lastWritten.get(name) === i) return [{ value: at.get(name)!, from }];
    return scope.runsCode(expr) ? [{ value: expr, from }] : [];
  });
  const made = { op: 'construct', type: structT(match.name), args } as const;
  return constructFields(made, order, node, sourceFile, scope, diagnostics);
}

type LiteralProp =
  | { readonly name: string; readonly value: Expression; readonly key: Node }
  | { readonly name: string; readonly ready: Expr; readonly at: Node };

function isPureRead(e: Expr): boolean {
  switch (e.op) {
    case 'varref':
    case 'param':
    case 'constref':
    case 'overrideref':
      return true;
    case 'member':
      return isPureRead(e.base);
    default:
      return false;
  }
}

function lowerSpreadInto(
  prop: SpreadAssignment,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): LiteralProp[] | undefined {
  const value = scope.lower.expression(prop.expression, sourceFile, scope, diagnostics);
  if (!value) return undefined;
  if (value.type.kind !== 'struct') {
    pushDiag(
      diagnostics,
      sourceFile,
      prop,
      `"..." spreads the fields of a struct, and ${authorTypeText(value.type)} has none. Write the ` +
        `components by name.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  if (!isPureRead(value)) {
    pushDiag(
      diagnostics,
      sourceFile,
      prop,
      `"..." reads its value once per field, so it takes a name or a field of one; this would ` +
        `run again for every field. Bind it to a const first.`,
      TS_CODES.UNSUPPORTED,
    );
    return undefined;
  }
  const struct = scope.structByName(value.type.name);
  if (!struct) {
    pushDiag(
      diagnostics,
      sourceFile,
      prop,
      `"${value.type.name}" is not a struct this module emits, so its fields cannot be spread.`,
      TS_CODES.UNKNOWN_NAME,
    );
    return undefined;
  }
  const origin = scope.classOrigins().find((s) => s.decl.name === struct.name);
  return (origin === undefined ? struct.fields : declaredFieldsOf(origin))
    .filter(
      (f) =>
        scope.privateField(struct.name, f.name) === undefined &&
        scope.restrictedField(struct.name, f.name) === undefined,
    )
    .map((f) => ({
      name: f.name,
      ready: { op: 'member', type: f.type, base: value, field: f.name } as Expr,
      at: prop,
    }));
}

function lowerRecordLiteral(
  node: ObjectLiteralExpression,
  t: ShaderType,
  rec: RecordKeys,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const elem = (t as { elem: ShaderType }).elem;
  const values = new Map<string, Expression>();
  for (const prop of node.properties) {
    let name =
      isPropertyAssignment(prop) &&
      (isIdentifier(prop.name) ||
        isStringLiteral(prop.name) ||
        (rec.numeric === true && isNumericLiteral(prop.name)))
        ? prop.name.text
        : isShorthandProperty(prop) && prop.objectAssignmentInitializer === undefined
          ? prop.name.text
          : undefined;
    if (rec.numeric === true && isPropertyAssignment(prop) && isComputedPropertyName(prop.name)) {
      const expr = scope.lower.expression(prop.name.expression, sourceFile, scope, diagnostics);
      if (expr === undefined) return undefined;
      const value = foldConstValue(expr, scope);
      if (typeof value === 'number' && Number.isInteger(value)) name = String(value);
    }
    if (name === undefined) {
      pushDiag(
        diagnostics,
        sourceFile,
        prop,
        `A Record is written as an object literal of its keys, { key: value, ... }.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (!rec.keys.includes(name)) {
      pushDiag(
        diagnostics,
        sourceFile,
        prop,
        `"${name}" is not a key of this Record, whose keys are ${recordKeyText(rec)}.`,
        TS_CODES.STRUCT_FIELD,
      );
      return undefined;
    }
    if (values.has(name)) {
      pushDiag(
        diagnostics,
        sourceFile,
        prop,
        `"${name}" is written twice in this Record.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    values.set(
      name,
      isPropertyAssignment(prop) ? prop.initializer : (prop as ShorthandProperty).name,
    );
  }
  const missing = rec.keys.filter((k) => !values.has(k));
  if (missing.length > 0) {
    pushDiag(
      diagnostics,
      sourceFile,
      placeOf(node),
      `This Record has no value for ${missing.map((k) => JSON.stringify(k)).join(', ')}: a ` +
        `Record holds one value for each of its keys.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const args: Expr[] = [];
  for (const k of rec.keys) {
    const v = values.get(k)!;
    const lowered = lowerIntoPlace(v, elem, sourceFile, scope, diagnostics);
    if (!lowered) return undefined;
    const fixed = retargetIntLitCtx(lowered, v, elem);
    if (typeKey(fixed.type) !== typeKey(elem)) {
      pushDiag(
        diagnostics,
        sourceFile,
        v,
        `The value for ${JSON.stringify(k)} is ${authorTypeText(fixed.type)}, and this Record ` +
          `holds ${authorTypeText(elem)}.`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    args.push(fixed);
  }
  const order = [...values].map(([k, from]) => ({ value: rec.keys.indexOf(k), from }));
  const made = { op: 'construct', type: t, args } as const;
  return constructFields(made, order, node, sourceFile, scope, diagnostics);
}
