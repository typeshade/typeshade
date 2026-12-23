import type { Identifier, Node } from 'typescript/ast';
import {
  isElementAccessExpression,
  isExpressionWithTypeArguments,
  isIdentifier,
  isNonNullExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isQualifiedName,
  isShorthandPropertyAssignment,
  isStringLiteral,
  isTypeQueryNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { PlainBinding, PlainBindings } from './plain-imports.js';
import { memberOf } from './plain/members.js';
import {
  computedKeySentence,
  notATypeSentence,
  valueSentence,
  wholeObjectSentence,
  writeSentence,
} from './plain/sentences.js';
import type { Read } from './plain/sentences.js';
import { listText, scalarText } from './plain/shader-text.js';
import { isCompound } from './plain/values.js';
import type { Value } from './plain/values.js';
import { isWrapper } from './plain/wrappers.js';
import { isWritten } from './plain/writes.js';
import type { Edit, ProgramFile } from './types.js';

export interface ListUse {
  readonly file: ProgramFile;
  readonly node: Node;
  readonly binding: PlainBinding;
  readonly path: string;
  readonly text: string;
}

export interface PlainUses {
  readonly edits: ReadonlyMap<ProgramFile, readonly Edit[]>;
  readonly lists: readonly ListUse[];
  use(file: ProgramFile, id: Identifier, symbol: Symbol | undefined, size: boolean): boolean;
}

function inTypePosition(id: Identifier): boolean {
  let node: Node = id;
  while (isQualifiedName(node.parent)) node = node.parent;
  return (
    isTypeReferenceNode(node.parent) ||
    isTypeQueryNode(node.parent) ||
    isExpressionWithTypeArguments(node.parent)
  );
}

function accessOf(node: Node): { readonly at: Node; readonly key: string | undefined } | undefined {
  let at = node;
  while (isWrapper(at.parent)) at = at.parent;
  const parent = at.parent;
  if (isPropertyAccessExpression(parent) && parent.expression === at) {
    return { at: parent, key: parent.name.text };
  }
  if (isQualifiedName(parent) && parent.left === at) return { at: parent, key: parent.right.text };
  if (isElementAccessExpression(parent) && parent.expression === at) {
    const argument = parent.argumentExpression;
    const literal = isStringLiteral(argument) || isNumericLiteral(argument);
    return { at: parent, key: literal ? argument.text : undefined };
  }
  return undefined;
}

function withAssertions(node: Node): Node {
  let top = node;
  for (let at = node.parent; isNonNullExpression(at) || isParenthesizedExpression(at);) {
    if (isNonNullExpression(at)) top = at;
    at = at.parent;
  }
  return top;
}

const isAccessed = (node: Node): boolean =>
  (isPropertyAccessExpression(node.parent) || isElementAccessExpression(node.parent)) &&
  node.parent.expression === node;

function isEnumSize(id: Identifier, value: Value): boolean {
  const name = id.parent;
  if (!isQualifiedName(name) || name.left !== id || !isTypeReferenceNode(name.parent)) return false;
  const size = name.parent;
  const list = size.parent;
  return (
    isCompound(value) &&
    value.of === 'object' &&
    value.enumeration === true &&
    isTypeReferenceNode(list) &&
    isIdentifier(list.typeName) &&
    list.typeName.text === 'array' &&
    list.typeArguments?.[1] === size
  );
}

export function createPlainUses(
  bindings: PlainBindings,
  diagnostics: TsCompilerDiagnostic[],
  silence: (file: ProgramFile, id: Identifier) => void,
): PlainUses {
  const edits = new Map<ProgramFile, Edit[]>();
  const lists: ListUse[] = [];

  const replace = (file: ProgramFile, node: Node, text: string): void => {
    const list = edits.get(file) ?? [];
    list.push({ start: node.getStart(file.sf), end: node.getEnd(), text });
    edits.set(file, list);
  };

  const walk = (file: ProgramFile, id: Identifier, binding: PlainBinding, size: boolean): void => {
    let node: Node = id;
    let value: Value = binding.value;
    let shown = binding.namespace ? '' : binding.imported;
    const read = (): Read => ({ shown: shown || binding.imported, file: binding.file });
    const refuse = (at: Node, message: string): void => {
      diagnostics.push(diagnosticInFile(file, at, message, TS_CODES.IMPORT));
      silence(file, id);
    };
    while (isCompound(value) && (value.of === 'object' || value.of === 'namespace')) {
      const access = accessOf(node);
      if (access === undefined) {
        const namespace = value.of === 'namespace' && shown === '';
        return refuse(
          node,
          namespace
            ? `"${binding.imported}" is a module namespace, read one name at a time ` +
                `(${binding.imported}.name). It is not a value.`
            : wholeObjectSentence(read()),
        );
      }
      if (access.key === undefined) return refuse(access.at, computedKeySentence(read()));
      value = memberOf(value, access.key);
      shown = shown === '' ? access.key : `${shown}.${access.key}`;
      node = access.at;
    }
    node = withAssertions(node);
    if (isWritten(node)) return refuse(node, writeSentence(read()));
    if (isCompound(value) && value.of === 'array') {
      const list = listText(read(), value);
      if ('refusal' in list) return refuse(node, list.refusal);
      lists.push({ file, node, binding, path: shown, text: list.text });
      return;
    }
    const message = valueSentence(read(), value);
    if (message !== undefined) return refuse(node, message);
    let text = scalarText(value as number | boolean);
    if (!size && (text.startsWith('-') || isAccessed(node))) text = `(${text})`;
    replace(file, node, isShorthandPropertyAssignment(node.parent) ? `${id.text}: ${text}` : text);
  };

  return {
    edits,
    lists,
    use(file, id, symbol, size) {
      const binding = symbol === undefined ? undefined : bindings.get(symbol);
      if (binding === undefined) return false;
      if (binding.dead) silence(file, id);
      else if (isEnumSize(id, binding.value)) walk(file, id, binding, true);
      else if (!size && inTypePosition(id)) {
        diagnostics.push(
          diagnosticInFile(
            file,
            id,
            notATypeSentence({ shown: binding.imported, file: binding.file }),
            TS_CODES.IMPORT,
          ),
        );
        silence(file, id);
      } else walk(file, id, binding, size);
      return true;
    },
  };
}
