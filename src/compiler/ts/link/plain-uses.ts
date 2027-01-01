import type { Identifier, Node } from 'typescript/ast';
import {
  isElementAccessExpression,
  isExpressionWithTypeArguments,
  isNonNullExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isQualifiedName,
  isStringLiteral,
  isTypeQueryNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import { TS_CODES, type TsCode } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { diagnosticInFile } from './host-diagnostic.js';
import { sizeThatNames } from './array-sizes.js';
import type { PlainBinding, PlainBindings } from './plain-imports.js';
import { writtenKeyOf, type ByParts } from '../patterns/by-parts.js';
import { patternLiteral, type PlacedPart, type Reached } from './plain/pattern-literal.js';
import { withShorthandKey } from './patterns-over.js';
import { memberOf } from './plain/members.js';
import {
  computedKeySentence,
  notATypeSentence,
  valueSentence,
  wholeObjectSentence,
  writeSentence,
} from './plain/sentences.js';
import type { Read } from './plain/sentences.js';
import { listText, objectText, scalarText, structLike } from './plain/shader-text.js';
import { isCompound } from './plain/values.js';
import type { Value } from './plain/values.js';
import { isWrapper } from '../syntax/wrapper.js';
import { isWritten } from './plain/writes.js';
import type { Edit, ProgramFile } from './types.js';

export interface PlacedUse {
  readonly file: ProgramFile;
  readonly node: Node;
  readonly binding: PlainBinding;
  readonly pieces: readonly (string | PlacedPart)[];
}

export interface PlainUses {
  readonly edits: ReadonlyMap<ProgramFile, readonly Edit[]>;
  readonly placed: readonly PlacedUse[];
  readonly byParts: ByParts;
  use(file: ProgramFile, id: Identifier, symbol: Symbol | undefined, size: boolean): boolean;
}

const PLAIN_KEY = /^[\p{ID_Start}_$][\p{ID_Continue}$\u200c\u200d]*$/u;

function withKey(shown: string, key: string): string {
  if (shown === '') return key;
  return PLAIN_KEY.test(key) ? `${shown}.${key}` : `${shown}[${JSON.stringify(key)}]`;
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

export function createPlainUses(
  bindings: PlainBindings,
  diagnostics: TsCompilerDiagnostic[],
  silence: (file: ProgramFile, id: Identifier) => void,
  wanted: ByParts,
): PlainUses {
  const edits = new Map<ProgramFile, Edit[]>();
  const placed: PlacedUse[] = [];
  const byParts = new Set<string>();

  const replace = (file: ProgramFile, node: Node, text: string): void => {
    const list = edits.get(file) ?? [];
    list.push({ start: node.getStart(file.sf), end: node.getEnd(), text });
    edits.set(file, list);
  };

  const walk = (file: ProgramFile, id: Identifier, binding: PlainBinding, size: boolean): void => {
    let node: Node = id;
    let value: Value = binding.value;
    let shown = binding.namespace ? '' : binding.imported;
    let keys: readonly string[] = [];
    const read = (): Read => ({ shown: shown || binding.imported, file: binding.file });
    const step = (from: Reached, key: string): Reached => {
      const isTop = binding.namespace && from.keys.length === 0;
      const next = { ...from.read, shown: withKey(isTop ? '' : from.read.shown, key) };
      return { keys: [...from.keys, key], read: next, value: memberOf(from.value, key) };
    };
    const refuse = (at: Node, message: string, code: TsCode = TS_CODES.IMPORT): void => {
      diagnostics.push(diagnosticInFile(file, at, message, code));
      silence(file, id);
    };
    while (isCompound(value) && (value.of === 'object' || value.of === 'namespace')) {
      const access = accessOf(node);
      if (access === undefined) {
        const taken = patternLiteral(node, { keys, read: read(), value }, step, (decl) =>
          wanted.has(writtenKeyOf(file.name, decl)),
        );
        if (taken !== undefined && 'refusal' in taken)
          return refuse(taken.refusal.at, taken.refusal.message, taken.refusal.code);
        if (taken !== undefined) {
          byParts.add(writtenKeyOf(file.name, taken.decl));
          placed.push({ file, node, binding, pieces: taken.pieces });
          return;
        }
        if (structLike(value)) break;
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
      shown = withKey(shown, access.key);
      keys = [...keys, access.key];
      node = access.at;
    }
    node = withAssertions(node);
    if (isWritten(node)) return refuse(node, writeSentence(read()));
    const object = structLike(value);
    const list = isCompound(value) && value.of === 'array' ? value : undefined;
    if (object !== undefined || list !== undefined) {
      const written = object ? objectText(read(), object) : listText(read(), value);
      if ('refusal' in written) return refuse(node, written.refusal);
      const found = { text: written.text, read: read(), object: object !== undefined, value };
      placed.push({ file, node, binding, pieces: [{ keys, ...found }] });
      return;
    }
    const message = valueSentence(read(), value);
    if (message !== undefined) return refuse(node, message);
    let text = scalarText(value as number | boolean);
    if (!size && (text.startsWith('-') || isAccessed(node))) text = `(${text})`;
    const replaced = sizeThatNames(id) ?? node;
    replace(file, replaced, withShorthandKey(node, text));
  };

  return {
    edits,
    placed,
    byParts,
    use(file, id, symbol, size) {
      const binding = symbol === undefined ? undefined : bindings.get(symbol);
      if (binding === undefined) return false;
      if (binding.dead) silence(file, id);
      else if (sizeThatNames(id) !== undefined) walk(file, id, binding, true);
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
