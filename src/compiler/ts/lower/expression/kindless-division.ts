import { noteCheckedRefusal } from '../../abstract-const.js';
import { editKeepsValue, offeredTypes, type Role } from '../../abstract-const/division-choice.js';
import { floatComparisonEdit } from '../../abstract-const/float-comparison-edit.js';
import type { EditType } from '../../abstract-const/edited-quotient.js';
import { ALL_SCALARS, genericDivisionRemedy } from '../../abstract-const/division-remedy.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type { BinaryExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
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
  node: Node,
  sourceFile: SourceFile,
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
      const bin = node as BinaryExpression;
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
      const root = node as Expression;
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
  readonly node: BinaryExpression;
  readonly sourceFile: SourceFile;
  readonly left: boolean;
  readonly right: boolean;
}

function treeQuotientEdit(
  root: Expression,
  sourceFile: SourceFile,
  peer?: ShaderType,
  value = true,
  subjects?: { text: string; value?: number; readings?: boolean }[],
): string {
  const type = peer === undefined ? 'f32' : typeKey(peer);
  const written = (n: Expression): boolean => {
    const inner = skipParens(n);
    return isIntegerLiteralTree(inner) || (isNumericLiteral(inner) && peer === undefined);
  };
  const valueOf = (n: Expression): number | undefined => {
    if (isParenthesizedExpression(n)) return valueOf(n.expression);
    if (isNumericLiteral(n)) return Number(n.text);
    if (isPrefixUnaryExpression(n)) {
      const a = valueOf(n.operand);
      if (a === undefined) return undefined;
      return n.operator === SyntaxKind.MinusToken
        ? -a
        : n.operator === SyntaxKind.TildeToken
          ? ~a
          : undefined;
    }
    if (!isBinaryExpression(n)) return undefined;
    const a = valueOf(n.left);
    const b = valueOf(n.right);
    if (a === undefined || b === undefined) return undefined;
    switch (n.operatorToken.kind) {
      case SyntaxKind.PlusToken:
        return a + b;
      case SyntaxKind.MinusToken:
        return a - b;
      case SyntaxKind.AsteriskToken:
        return a * b;
      case SyntaxKind.SlashToken:
        return a / b;
      case SyntaxKind.PercentToken:
        return a % b;
      case SyntaxKind.BarToken:
        return a | b;
      case SyntaxKind.AmpersandToken:
        return a & b;
      case SyntaxKind.CaretToken:
        return a ^ b;
      case SyntaxKind.LessThanLessThanToken:
        return a << b;
      case SyntaxKind.GreaterThanGreaterThanToken:
        return a >> b;
      default:
        return undefined;
    }
  };
  let byValue = false;
  const twoReadings = (n: Expression): boolean => {
    const inner = skipParens(n);
    const big = (k: Expression) => {
      const x = skipParens(k);
      return isNumericLiteral(x) && Number(x.text) > 2147483647;
    };
    const bits =
      (isBinaryExpression(inner) &&
        [
          SyntaxKind.BarToken,
          SyntaxKind.AmpersandToken,
          SyntaxKind.CaretToken,
          SyntaxKind.LessThanLessThanToken,
          SyntaxKind.GreaterThanGreaterThanToken,
        ].includes(inner.operatorToken.kind) &&
        (big(inner.left) || big(inner.right))) ||
      (isPrefixUnaryExpression(inner) &&
        inner.operator === SyntaxKind.TildeToken &&
        big(inner.operand));
    const v = valueOf(n);
    return bits && v !== undefined && v < 0;
  };
  const convert = (n: Expression): string => {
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
    const walk = (n: Expression): { text: string; typed: boolean } => {
      if (isParenthesizedExpression(n)) {
        const r = walk(n.expression);
        return { text: `(${r.text})`, typed: r.typed };
      }
      if (isPrefixUnaryExpression(n) && n.operator === SyntaxKind.MinusToken) {
        const r = walk(n.operand);
        return { text: `-${r.text}`, typed: r.typed };
      }
      if (isBinaryExpression(n)) {
        const k = n.operatorToken.kind;
        const arith =
          k === SyntaxKind.PlusToken ||
          k === SyntaxKind.MinusToken ||
          k === SyntaxKind.AsteriskToken ||
          k === SyntaxKind.PercentToken;
        const between = sourceFile.text.slice(n.left.getEnd(), n.right.getStart(sourceFile));
        if (k === SyntaxKind.SlashToken) {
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
  root: Expression,
  sourceFile: SourceFile,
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
