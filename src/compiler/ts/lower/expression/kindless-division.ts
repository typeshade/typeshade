import { noteCheckedRefusal } from '../../abstract-const.js';
import { editKeepsValue, offeredTypes, type Role } from '../../abstract-const/division-choice.js';
import { floatComparisonEdit } from '../../abstract-const/float-comparison-edit.js';
import type { EditType } from '../../abstract-const/edited-quotient.js';
import { ALL_SCALARS, genericDivisionRemedy } from '../../abstract-const/division-remedy.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import ts from 'typescript';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { i32T, u32T } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import {
  isIntegerLiteralTree,
  foldKindless,
  noteKindlessRefusal,
  replaceRefusal,
  type RefusalCell,
  retractOperandRefusals,
  intLiteralRangeMessage,
} from '../../lit-coerce.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { skipParens } from './parentheses.js';

export function foldKindlessOrRefuse(
  tree: Expr,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const verdict = foldKindless(tree);
  if (verdict === undefined) return tree;
  retractOperandRefusals(tree);
  let cell: RefusalCell | undefined;
  const pending = (
    diagnostic: TsCompilerDiagnostic,
    at?: (peer: ShaderType) => TsCompilerDiagnostic,
  ): Expr => {
    cell = noteKindlessRefusal(verdict.lit, {
      diagnostic,
      into: diagnostics,
      kind: verdict.kind,
      value: 'value' in verdict ? verdict.value : 0,
      ...(at !== undefined ? { at } : {}),
    });
    return verdict.lit;
  };
  switch (verdict.kind) {
    case 'int':
      return verdict.lit;
    case 'readings': {
      const bin = node as ts.BinaryExpression;
      const left = bin.left.getText(sourceFile);
      const right = bin.right.getText(sourceFile);
      return pending(
        makeDiagnostic(
          sourceFile,
          node,
          `Bitwise ">>" over ${left}, which only a u32 holds, gives ${String(verdict.u32)} on ` +
            `its u32 bits and ${String(verdict.ts)} in TypeScript, so it does not say which it ` +
            `means. Write "u32(${left}) >> ${right}" for the u32 shift.`,
          TS_CODES.TYPE_MISMATCH,
        ),
      );
    }
    case 'outside':
      return pending(
        makeDiagnostic(
          sourceFile,
          node,
          intLiteralRangeMessage(verdict.value, verdict.value < 0 ? i32T : u32T),
          TS_CODES.TYPE_MISMATCH,
        ),
        (peer) =>
          makeDiagnostic(
            sourceFile,
            node,
            intLiteralRangeMessage(verdict.value, peer),
            TS_CODES.TYPE_MISMATCH,
          ),
      );
    case 'quotient': {
      const root = node as ts.Expression;
      const state: {
        peer?: ShaderType | undefined;
        edit?: string | null | undefined;
        allowed?: readonly string[] | undefined;
      } = {};
      const known = new Map<string, string>();
      const editIn = (type: ShaderType | undefined): string => {
        const key = type === undefined ? '' : typeKey(type);
        let edit = known.get(key);
        if (edit === undefined) known.set(key, (edit = treeQuotientEdit(root, sourceFile, type)));
        return edit;
      };
      const kept = (type: EditType, role: Role): boolean =>
        editKeepsValue(
          root,
          editIn(type === 'f32' ? undefined : { kind: 'scalar', scalar: type }),
          role,
        );
      const comparison = (): string | undefined =>
        floatComparisonEdit(root, editIn(undefined), state.peer && typeKey(state.peer))?.text;
      const diagnostic = (): TsCompilerDiagnostic => {
        const preferred = editIn(state.peer);
        const keeps = editKeepsValue(root, preferred);
        const named = state.edit !== undefined ? state.edit : keeps ? preferred : null;
        const compared = named === null && state.edit === undefined ? comparison() : undefined;
        return quotientDiagnostic(
          root,
          sourceFile,
          named,
          state.peer,
          treeQuotientEdit(root, sourceFile, state.peer, false),
          state.edit === undefined && named === null
            ? offeredTypes(ALL_SCALARS, kept)
            : state.allowed,
          compared,
        );
      };
      const lit = pending(diagnostic(), (peer) => {
        state.peer = peer;
        state.edit = undefined;
        return diagnostic();
      });
      const held = cell!;
      noteCheckedRefusal(sourceFile, {
        node: root,
        peer: () => (state.peer === undefined ? undefined : typeKey(state.peer)),
        edit: (type) => editIn(type === 'f32' ? undefined : { kind: 'scalar', scalar: type }),
        current: () => held.diagnostic,
        restate: (edit, allowed) => {
          state.edit = edit;
          state.allowed = allowed;
          replaceRefusal(held, diagnostic());
        },
      });
      return lit;
    }
  }
}

export interface KindlessDivision {
  readonly node: ts.BinaryExpression;
  readonly sourceFile: ts.SourceFile;
  readonly left: boolean;
  readonly right: boolean;
}

function treeQuotientEdit(
  root: ts.Expression,
  sourceFile: ts.SourceFile,
  peer?: ShaderType,
  value = true,
  subjects?: { text: string; value?: number; readings?: boolean }[],
): string {
  const type = peer === undefined ? 'f32' : typeKey(peer);
  const written = (n: ts.Expression): boolean => {
    const inner = skipParens(n);
    return isIntegerLiteralTree(inner) || (ts.isNumericLiteral(inner) && peer === undefined);
  };
  const valueOf = (n: ts.Expression): number | undefined => {
    if (ts.isParenthesizedExpression(n)) return valueOf(n.expression);
    if (ts.isNumericLiteral(n)) return Number(n.text);
    if (ts.isPrefixUnaryExpression(n)) {
      const a = valueOf(n.operand);
      if (a === undefined) return undefined;
      return n.operator === ts.SyntaxKind.MinusToken
        ? -a
        : n.operator === ts.SyntaxKind.TildeToken
          ? ~a
          : undefined;
    }
    if (!ts.isBinaryExpression(n)) return undefined;
    const a = valueOf(n.left);
    const b = valueOf(n.right);
    if (a === undefined || b === undefined) return undefined;
    switch (n.operatorToken.kind) {
      case ts.SyntaxKind.PlusToken:
        return a + b;
      case ts.SyntaxKind.MinusToken:
        return a - b;
      case ts.SyntaxKind.AsteriskToken:
        return a * b;
      case ts.SyntaxKind.SlashToken:
        return a / b;
      case ts.SyntaxKind.PercentToken:
        return a % b;
      case ts.SyntaxKind.BarToken:
        return a | b;
      case ts.SyntaxKind.AmpersandToken:
        return a & b;
      case ts.SyntaxKind.CaretToken:
        return a ^ b;
      case ts.SyntaxKind.LessThanLessThanToken:
        return a << b;
      case ts.SyntaxKind.GreaterThanGreaterThanToken:
        return a >> b;
      default:
        return undefined;
    }
  };
  let byValue = false;
  const twoReadings = (n: ts.Expression): boolean => {
    const inner = skipParens(n);
    const big = (k: ts.Expression) => {
      const x = skipParens(k);
      return ts.isNumericLiteral(x) && Number(x.text) > 2147483647;
    };
    const bits =
      (ts.isBinaryExpression(inner) &&
        [
          ts.SyntaxKind.BarToken,
          ts.SyntaxKind.AmpersandToken,
          ts.SyntaxKind.CaretToken,
          ts.SyntaxKind.LessThanLessThanToken,
          ts.SyntaxKind.GreaterThanGreaterThanToken,
        ].includes(inner.operatorToken.kind) &&
        (big(inner.left) || big(inner.right))) ||
      (ts.isPrefixUnaryExpression(inner) &&
        inner.operator === ts.SyntaxKind.TildeToken &&
        big(inner.operand));
    const v = valueOf(n);
    return bits && v !== undefined && v < 0;
  };
  const convert = (n: ts.Expression): string => {
    const text = skipParens(n).getText(sourceFile).replace(/\s+/g, ' ');
    const reads = type === 'f32' && twoReadings(n);
    if (subjects !== undefined && !byValue) {
      const at = valueOf(n);
      subjects.push(
        at !== undefined && Number.isInteger(at) && (at < -(2 ** 31) || at > 2 ** 32 - 1)
          ? { text, value: at }
          : twoReadings(n)
            ? { text, readings: true }
            : { text },
      );
    }
    const v = byValue ? valueOf(n) : undefined;
    return v !== undefined && Number.isInteger(v) && (v < -(2 ** 31) || v > 2 ** 32 - 1)
      ? `${type}(${String(v)})`
      : reads
        ? `f32(i32(${text}))`
        : `${type}(${text})`;
  };
  const edit = (both: boolean): string => {
    const walk = (n: ts.Expression): { text: string; typed: boolean } => {
      if (ts.isParenthesizedExpression(n)) {
        const r = walk(n.expression);
        return { text: `(${r.text})`, typed: r.typed };
      }
      if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken) {
        const r = walk(n.operand);
        return { text: `-${r.text}`, typed: r.typed };
      }
      if (ts.isBinaryExpression(n)) {
        const k = n.operatorToken.kind;
        const arith =
          k === ts.SyntaxKind.PlusToken ||
          k === ts.SyntaxKind.MinusToken ||
          k === ts.SyntaxKind.AsteriskToken ||
          k === ts.SyntaxKind.PercentToken;
        const between = sourceFile.text.slice(n.left.getEnd(), n.right.getStart(sourceFile));
        if (k === ts.SyntaxKind.SlashToken) {
          let l = walk(n.left);
          let r = walk(n.right);
          if (!l.typed && !r.typed) {
            if (written(n.left) && written(n.right) && peer === undefined) {
              return { text: `${l.text}${between}${r.text}`, typed: true };
            }
            if (both || !written(n.left)) l = { text: convert(n.left), typed: true };
            if (both || !written(n.right) || !l.typed) r = { text: convert(n.right), typed: true };
          } else if (l.typed !== r.typed) {
            if (!r.typed && !written(n.right)) r = { text: convert(n.right), typed: true };
            if (!l.typed && !written(n.left)) l = { text: convert(n.left), typed: true };
          }
          return { text: `${l.text}${between}${r.text}`, typed: true };
        }
        if (arith) {
          let l = walk(n.left);
          let r = walk(n.right);
          if (l.typed && !r.typed && !written(n.right)) r = { text: convert(n.right), typed: true };
          if (r.typed && !l.typed && !written(n.left)) l = { text: convert(n.left), typed: true };
          return { text: `${l.text}${between}${r.text}`, typed: l.typed || r.typed };
        }
      }
      return { text: n.getText(sourceFile), typed: false };
    };
    return walk(root).text.replace(/\s+/g, ' ');
  };
  const first = edit(false);
  if (!value) return first;
  byValue = true;
  return edit(false) === first ? first : edit(false);
}

function quotientDiagnostic(
  root: ts.Expression,
  sourceFile: ts.SourceFile,
  edit: string | null,
  peer: ShaderType | undefined,
  written0: string,
  allowed?: readonly string[],
  compared?: string,
): TsCompilerDiagnostic {
  const written = root.getText(sourceFile).replace(/\s+/g, ' ');
  const type = peer === undefined ? 'f32' : typeKey(peer);
  const subject = (new RegExp(`${type}\\((.*)$`).exec(written0)?.[1] ?? written).replace(
    /^i32\(/,
    '',
  );
  let depth = 0;
  let end = subject.length;
  for (let i = 0; i < subject.length; i++) {
    if (subject[i] === '(') depth++;
    else if (subject[i] === ')') {
      if (depth === 0) {
        end = i;
        break;
      }
      depth--;
    }
  }
  let remedy: string;
  if (edit !== null) {
    remedy = `Write "${edit}" for the ${edit.includes('f32(') ? 'float' : 'integer'} division.`;
  } else if (compared !== undefined) {
    remedy = `Write "${compared}" for the float comparison.`;
  } else {
    const subjects: { text: string; value?: number; readings?: boolean }[] = [];
    treeQuotientEdit(root, sourceFile, undefined, false, subjects);
    const big = subjects.find((s) => s.value !== undefined);
    const float = allowed === undefined || allowed.includes('f32');
    remedy =
      big === undefined
        ? genericDivisionRemedy(
            subjects.map((s) => s.text),
            subjects.some((s) => s.readings === true)
              ? (allowed ?? ['i32', 'u32', 'f32']).map((t) => (t === 'f32' ? 'f32(i32' : t))
              : allowed,
            { node: root },
          )
        : float
          ? `No integer type holds "${big.text}" (${String(big.value)}), so only the float ` +
            `division chooses it: write "${treeQuotientEdit(root, sourceFile)}".`
          : `No integer type holds "${big.text}" (${String(big.value)}), and the quotient is ` +
            `read as an integer here, so no division of it computes this value.`;
  }
  return makeDiagnostic(
    sourceFile,
    root,
    `"${subject.slice(0, end)}" is an integer by its bit operator, and no operand of "${written}" ` +
      `has a declared type, so the "/" does not say which division it is. ${remedy}`,
    TS_CODES.TYPE_MISMATCH,
  );
}
