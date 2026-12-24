import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isElementAccessExpression,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { AN_ELEMENT, ANYTHING, storesAt } from '../../narrowing/clearing.js';
import { optionalInner } from '../../optional.js';
import { pushDiag } from './diagnostic.js';
import { underAssertions } from './operands.js';

const namesTheSame = (up: Node): boolean =>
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
      (reached.components && /^[xyzwrgba]+$/.test(w)),
  );
}

function memberOf(
  type: ShaderType | undefined,
  name: string,
  scope: LoweringScope,
): ShaderType | undefined {
  if (type?.kind !== 'struct') return undefined;
  const field = scope.structByName(type.name)?.fields.find((f) => f.name === name)?.type;
  return field && (optionalInner(field) ?? field);
}

function writerOf(
  node: BinaryExpression,
  inner: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expression | undefined {
  const reached = reachedFrom(inner, scope);
  const writes = (e: Expression): boolean => mayReach(storesAt(e, sourceFile).inside, reached);
  let type: ShaderType | undefined = inner;
  let indexed = false;
  let at: Node = node;
  for (let up = at.parent; ; at = up, up = up.parent) {
    if (namesTheSame(up)) continue;
    if (isPropertyAccessExpression(up)) {
      const call = up.parent;
      if (isCallExpression(call) && call.expression === up) return call.arguments.find(writes);
      type = memberOf(type, up.name.text, scope);
    } else if (isElementAccessExpression(up) && up.expression === at) {
      if (writes(up.argumentExpression)) return up.argumentExpression;
      type = type?.kind === 'array' ? type.elem : undefined;
      indexed = true;
    } else if (isCallExpression(up) && up.expression !== at) {
      const held = type?.kind === 'struct' || type?.kind === 'array';
      const place = up.arguments.findIndex((a) => a === at);
      return indexed && held ? up.arguments.slice(place + 1).find(writes) : undefined;
    } else return undefined;
  }
}

export function refuseWrittenChoice(
  node: BinaryExpression,
  inner: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const writer = writerOf(node, inner, sourceFile, scope);
  if (writer === undefined) return false;
  const field = underAssertions(node.left).getText(sourceFile);
  pushDiag(
    diagnostics,
    sourceFile,
    writer,
    `"${writer.getText(sourceFile)}" may write into the value that "${node.getText(sourceFile)}" ` +
      `gives, and a call may have cleared "${field}" since it was tested or assigned. That is not ` +
      `supported yet: test it again first, "if (${field} !== undefined)", and read "${field}" there.`,
    TS_CODES.UNSUPPORTED,
  );
  return true;
}
