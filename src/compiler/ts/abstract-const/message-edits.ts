import type { Node, SourceFile } from 'typescript/ast';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { withMessage } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import type { BatchItem, SourceChange } from '../remedies/contracts.js';
import { programFileOf, writtenText } from '../written-context.js';
import { conversionAt } from './declaration-change.js';
import { SHIFT_EDIT, VALUE_EDIT } from './edit-patterns.js';
import { floatTaken } from './float-taken.js';
import { floatPositionOperands, nodeAtOffset, nodeSpanning } from './syntax-lookup.js';
import { isTreeOperand } from './tree-operand.js';
import { skipParenNodes } from './written-syntax.js';

interface MessageEdit {
  readonly node: Node;
  readonly build: () => BatchItem;
}

export function messageEdits(
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): MessageEdit[] {
  const batch: MessageEdit[] = [];
  for (let i = 0; i < diagnostics.length; i++) {
    const d = diagnostics[i]!;
    if (d.category !== 'error' || d.start === undefined) continue;
    if (d.code !== TS_CODES.TYPE_MISMATCH && d.code !== TS_CODES.MATH_ARGUMENT) continue;
    const at = nodeSpanning(sourceFile, d.start, d.start + d.length);
    if (at === undefined) continue;
    const trees = floatPositionOperands(at, d.message).filter(isTreeOperand);
    const float = floatTaken(at, d.message);
    if (trees.length !== 1 || float === undefined) continue;
    const tree = skipParenNodes(trees[0]!);
    const text = writtenText(tree).replace(/\s+/g, ' ');
    const said = `"${text}" is an integer by its bit operator, and this position takes an ${float}.`;
    if (programFileOf(at) !== 0) {
      diagnostics[i] = withMessage(d, said);
      continue;
    }
    let current = withMessage(d, `${said} Write "${float}(${text})" for the float value.`);
    diagnostics[i] = current;
    const restate = (message: string): void => {
      const next = withMessage(current, message);
      const j = diagnostics.indexOf(current);
      if (j >= 0) diagnostics[j] = next;
      current = next;
    };
    const change = conversionAt(tree, float);
    batch.push({
      node: tree,
      build: () => ({
        diagnostic: () => current,
        sets: [change, change],
        conflict: false,
        name: () => undefined,
        generic: () => restate(said),
        bare: () => restate(said),
      }),
    });
  }
  for (const d of diagnostics) {
    const named = SHIFT_EDIT.exec(d.message) ?? VALUE_EDIT.exec(d.message);
    if (d.category !== 'error' || named === null || d.start === undefined) continue;
    let current = d;
    const edit = named.groups!['edit']!;
    const restate = (message: string): void => {
      const next = withMessage(current, message);
      const i = diagnostics.indexOf(current);
      if (i >= 0) diagnostics[i] = next;
      current = next;
    };
    const bare = (): void => restate(d.message.slice(0, named.index).trimEnd());
    const change: SourceChange | undefined =
      programFileOf(nodeAtOffset(sourceFile, d.start) ?? sourceFile) === 0
        ? { start: d.start, end: d.start + d.length, text: edit }
        : undefined;
    batch.push({
      node: nodeAtOffset(sourceFile, d.start) ?? sourceFile,
      build: () => ({
        diagnostic: () => current,
        sets: [change, change],
        conflict: false,
        name: () => undefined,
        generic: bare,
        bare,
      }),
    });
  }
  return batch;
}
