import { fieldLanes } from '../../../../core/ir/lanes.js';
import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isSpreadElement,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isNewExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import { isObjectOrList, isObjectType } from '../../object-type.js';
import { TS_CODES } from '../../codes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { AN_ELEMENT, ANYTHING, storesAt } from '../../narrowing/clearing.js';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { callsOfOwner, isResult } from '../../narrowing/result-calls.js';
import { pathText, rootOf } from '../../narrowing/paths.js';
import { mayGiveAnObject } from '../../narrowing/value-functions.js';
import { optionalInner } from '../../optional.js';
import { pushDiag } from './diagnostic.js';

const namesTheSame = (up: Node, at: Node): boolean =>
  (isConditionalExpression(up) && up.condition !== at) ||
  isParenthesizedExpression(up) ||
  isNonNullExpression(up) ||
  isAsExpression(up) ||
  isSatisfiesExpression(up) ||
  (isBinaryExpression(up) && up.operatorToken.kind === SyntaxKind.QuestionQuestionToken);

const plainName = (name: string): string => name.replace(/^[#_]+|_+$/g, '');

interface Reached {
  readonly fields: Set<string>;
  elements: boolean;
  components: boolean;
  unknown: boolean;
}

function reachedFrom(inner: ShaderType, scope: LoweringScope): Reached {
  const out: Reached = { fields: new Set(), elements: false, components: false, unknown: false };
  const seen = new Set<string>();
  const visit = (type: ShaderType): void => {
    const held = optionalInner(type) ?? type;
    if (held.kind === 'array') {
      out.elements = true;
      visit(held.elem);
    } else if (held.kind === 'struct') {
      if (seen.has(held.name)) return;
      seen.add(held.name);
      const decl = scope.structByName(held.name);
      if (decl === undefined) out.unknown = true;
      for (const f of decl?.fields ?? []) {
        out.fields.add(plainName(f.name));
        visit(f.type);
      }
    } else if (held.kind !== 'scalar' && held.kind !== 'f64') {
      out.elements = true;
      out.components = true;
    }
  };
  visit(inner);
  return out;
}

function mayReach(writes: ReadonlySet<string>, reached: Reached): boolean {
  if (writes.size > 0 && (reached.unknown || writes.has(ANYTHING))) return true;
  return [...writes].some(
    (w) =>
      reached.fields.has(plainName(w)) ||
      (w === AN_ELEMENT && reached.elements) ||
      (reached.components && w !== '' && fieldLanes(w).every((lane) => lane >= 0)),
  );
}

const holdsAnObject = (up: Node): boolean =>
  isArrayLiteralExpression(up) ||
  isObjectLiteralExpression(up) ||
  isPropertyAssignment(up) ||
  isSpreadElement(up);

type Reading = ShaderType | 'an object' | undefined;

const isObject = (type: Reading): boolean =>
  type === 'an object' || (type !== undefined && isObjectOrList(type));

function memberOf(type: Reading, name: string, scope: LoweringScope): Reading {
  if (type === 'an object') return type;
  if (type?.kind !== 'struct') return undefined;
  const field = scope.structByName(type.name)?.fields.find((f) => f.name === name)?.type;
  return field === undefined ? 'an object' : (optionalInner(field) ?? field);
}

type Reaches = (e: Node, read: Reading) => boolean;

function writerAfter(
  from: Node,
  held: Reading,
  isCopied: boolean,
  writes: Reaches,
  sourceFile: SourceFile,
  scope: LoweringScope,
  seen: Set<string>,
): Expression | undefined {
  let type = held;
  let copied = isCopied;
  let at = from;
  for (let up = at.parent; ; at = up, up = up.parent) {
    if (namesTheSame(up, at)) continue;
    if (isPropertyAccessExpression(up)) {
      const call = up.parent;
      if (!isCallExpression(call) || call.expression !== up)
        type = memberOf(type, up.name.text, scope);
    } else if (isElementAccessExpression(up) && up.expression === at) {
      if (writes(up.argumentExpression, type)) return up.argumentExpression;
      if (type !== 'an object') type = type?.kind === 'array' ? type.elem : undefined;
      copied = true;
    } else if (isCallExpression(up) || isNewExpression(up)) {
      const given = up.arguments ?? [];
      const receives = up.expression === at;
      const later = given.slice(receives ? 0 : given.findIndex((a) => a === at) + 1);
      const writer =
        receives || (copied && isObject(type)) ? later.find((a) => writes(a, type)) : undefined;
      if (writer !== undefined) return writer;
      if (!isObject(type) || !mayGiveAnObject(up.expression, sourceFile)) return undefined;
      type = 'an object';
      copied = true;
    } else if (isObject(type) && holdsAnObject(up)) {
      let after = false;
      let writer: Expression | undefined;
      up.forEachChild((child) => {
        if (after && writer === undefined && writes(child, type)) writer = child as Expression;
        after ||= child === at;
      });
      if (writer !== undefined) return writer;
      type = 'an object';
      copied = true;
    } else if (isObject(type) && isResult(up, at)) {
      for (const call of callsOfOwner(up, sourceFile, seen)) {
        const writer = writerAfter(call, 'an object', true, writes, sourceFile, scope, seen);
        if (writer !== undefined) return writer;
      }
      return undefined;
    } else return undefined;
  }
}

function writerOf(
  node: BinaryExpression,
  inner: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  isCleared: boolean,
): Expression | undefined {
  const whole = reachedFrom(inner, scope);
  const isValue = (read: Reading): boolean =>
    read !== undefined && read !== 'an object' && !isObjectType(read);
  const writes: Reaches = (e, read) =>
    (isCleared || !isValue(read)) &&
    mayReach(
      storesAt(e, sourceFile).inside,
      read === undefined || read === 'an object' ? whole : reachedFrom(read, scope),
    );
  return writerAfter(node, inner, false, writes, sourceFile, scope, new Set());
}

export function isReplacedLater(
  node: BinaryExpression,
  inner: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  const place = underAssertions(node.left);
  const root = rootOf(place);
  if (root === undefined) return false;
  const path = (pathText(place) ?? '').split('.');
  const replaces: Reaches = (e) => {
    const stores = storesAt(e, sourceFile);
    return stores.locals.has(root.text) || path.some((n) => stores.names.has(n));
  };
  return writerAfter(node, inner, false, replaces, sourceFile, scope, new Set()) !== undefined;
}

export function refuseWrittenChoice(
  node: BinaryExpression,
  inner: ShaderType,
  isCleared: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const writer = writerOf(node, inner, sourceFile, scope, isCleared);
  if (writer === undefined) return false;
  const field = underAssertions(node.left).getText(sourceFile);
  pushDiag(
    diagnostics,
    sourceFile,
    writer,
    `"${writer.getText(sourceFile)}" may write into the value that "${node.getText(sourceFile)}" ` +
      (isCleared
        ? `gives, and a call may have cleared "${field}" since it was tested or assigned. That is ` +
          `not supported yet: test it again first, `
        : `gives, and "${field}" may be absent. That is not supported yet: test it first, `) +
      `"if (${field} !== undefined)", and read "${field}" there.`,
    TS_CODES.UNSUPPORTED,
  );
  return true;
}
