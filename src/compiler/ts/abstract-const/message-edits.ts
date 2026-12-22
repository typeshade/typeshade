import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import type { BatchItem, SourceChange } from '../remedies/contracts.js';
import { programFileOf, writtenText } from '../written-context.js';
import { floatPositionOperands, nodeAtOffset, nodeSpanning } from './syntax-lookup.js';
import { isTreeOperand } from './tree-operand.js';
import { skipParenNodes } from './written-syntax.js';

interface MessageEdit {
  readonly node: ts.Node;
  readonly build: () => BatchItem;
}

const SHIFT_EDIT = / Write "(?<edit>u32\([^"]*\) >> [^"]*)" for the u32 shift\.$/;
const VALUE_EDIT =
  / Write the (?:u32|i32) with the same bits, (?<edit>0x[0-9a-f]+|-?\d+)(?:, or declare a u32)?\.$/;

const FLOAT_MISMATCH =
  /(?:cannot \S+ (?:i32|u32) and f32|cannot \S+ f32 and (?:i32|u32)|cannot let\/const \S+ f32 and (?:i32|u32)|return type mismatch: declared f32, got (?:i32|u32)|Vector constructor element type mismatch: expected f32|takes an f32[^;]*; got (?:i32|u32)|the first is (?:i32|u32), this one f32|the first is f32, this one (?:i32|u32)|Argument \d+ of "[^"]+" type mismatch|(?:Ternary|select) arm type mismatch: (?:(?:i32|u32) vs f32|f32 vs (?:i32|u32)))/;

export function messageEdits(
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): MessageEdit[] {
  const batch: MessageEdit[] = [];
  for (let i = 0; i < diagnostics.length; i++) {
    const d = diagnostics[i]!;
    if (d.category !== 'error' || d.start === undefined || !FLOAT_MISMATCH.test(d.message))
      continue;
    if (d.code !== TS_CODES.TYPE_MISMATCH && d.code !== TS_CODES.MATH_ARGUMENT) continue;
    const at = nodeSpanning(sourceFile, d.start, d.start + d.length);
    if (at === undefined || programFileOf(at) !== 0) continue;
    const trees = floatPositionOperands(at, d.message).filter(isTreeOperand);
    if (trees.length !== 1) continue;
    const tree = skipParenNodes(trees[0]!);
    const text = writtenText(tree).replace(/\s+/g, ' ');
    const said = `"${text}" is an integer by its bit operator, and this position takes an f32.`;
    let current: TsCompilerDiagnostic = {
      ...d,
      message: `${said} Write "f32(${text})" for the float value.`,
    };
    diagnostics[i] = current;
    const restate = (message: string): void => {
      const next = { ...current, message };
      const j = diagnostics.indexOf(current);
      if (j >= 0) diagnostics[j] = next;
      current = next;
    };
    const change: SourceChange = {
      start: tree.getStart(sourceFile),
      end: tree.getEnd(),
      text: `f32(${text})`,
    };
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
      const next = { ...current, message };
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
